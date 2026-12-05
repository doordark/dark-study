const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const storage = new Map();
const load = require('./load-project-ts.cjs')({
  '@react-native-async-storage/async-storage': {
    getItem: async (key) => storage.get(key) ?? null,
    setItem: async (key, value) => { storage.set(key, value); },
    removeItem: async (key) => { storage.delete(key); },
  },
  'react-native': { Platform: { OS: 'android' } },
  'expo-secure-store': {
    getItemAsync: async () => null,
    setItemAsync: async () => {},
    deleteItemAsync: async () => {},
  },
  'expo-router': {},
  'react-native-reanimated': {},
  'react-native-worklets': {},
  '@/theme/PrismThemeProvider': {},
});

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const { generatePrismColorScheme, hexToHct, resolveEffectiveColorStyle } = load('src/theme/hct.ts');
const { resolveSurfaceColor, resolveTabAnimation } = load('src/theme/prismTokens.ts');
const { BACKGROUND_PRESETS, resolveBackgroundLayers } = load('src/constants/backgrounds.ts');
const { parseBackup } = load('src/utils/backup.ts');
const { getTabLayerStyle } = load('src/hooks/useTabEnterMotion.ts');
const { getPageTransitionStyle, pageSlideDistance, pageTransitionDuration } = load('src/theme/navigationMotion.ts');

const tallSheets = [
  'CourseTaskSheet', 'CourseStudyModal', 'PeerCompareModal', 'ScheduleExportModal',
  'CourseSearchStatsModal', 'HolidayShiftModal', 'CourseEditorPanel', 'PeriodSettings',
].map((name) => ['components/' + name + '.tsx', 1, true]);
const adaptiveSheets = [
  ['components/ColorPickerSheet.tsx', 1],
  ['components/ImportRowEditor.tsx', 1],
  ['components/PasteImportModal.tsx', 1],
  ['components/PeriodPresetNameSheet.tsx', 1],
  ['components/WhaleVoiceSettings.tsx', 1],
  ['components/GradeProjection.tsx', 1],
  ['components/GradeEditorPanel.tsx', 3],
  ['components/GraduationProgressCard.tsx', 1],
  ['components/grades/GradePickersModal.tsx', 2],
  ['components/grades/ScheduleGradeImportModal.tsx', 1],
  ['components/prism/PrismDatePickerSheet.tsx', 1],
  ['components/prism/PrismTimePickerSheet.tsx', 1],
  ['components/schedule/ScheduleEditSheet.tsx', 1],
  ['components/schedule/ScheduleQuickCourseModal.tsx', 1],
  ['components/schedule/ScheduleSwitcherModal.tsx', 1],
  ['screens/settings/AiPetSettings.tsx', 3],
  ['screens/settings/ScheduleSemesterSettings.tsx', 2],
].map(([file, count]) => [file, count, false]);
const auditedSheets = new Map([...tallSheets, ...adaptiveSheets].map(([file, count, tall]) => [file, { count, tall }]));
const seenSheets = new Map();
function visitSheets(directory) {
  for (const entry of fs.readdirSync(path.join(root, 'src', directory), { withFileTypes: true })) {
    const file = path.posix.join(directory, entry.name);
    if (entry.isDirectory()) {
      visitSheets(file);
    } else if (file.endsWith('.tsx')) {
      const ast = ts.createSourceFile(file, read('src/' + file), ts.ScriptTarget.Latest, true);
      const visit = (node) => {
        if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText(ast) === 'PrismSheet') {
          const expected = auditedSheets.get(file);
          assert(expected, 'Unaudited PrismSheet in ' + file);
          const prop = node.attributes.properties.find((attr) => ts.isJsxAttribute(attr) && attr.name.getText(ast) === 'fillHeight');
          assert.equal(prop ? prop.initializer?.getText(ast) ?? '{true}' : '{false}', expected.tall ? '{true}' : '{false}', file);
          if (expected.tall) {
            const limit = node.attributes.properties.find((attr) =>
              ts.isJsxAttribute(attr) && attr.name.getText(ast) === 'maxHeightRatio');
            assert.equal(limit?.initializer?.getText(ast), '{UNIFIED_SHEET_HEIGHT_RATIO}', file);
          }
          seenSheets.set(file, (seenSheets.get(file) ?? 0) + 1);
        }
        ts.forEachChild(node, visit);
      };
      visit(ast);
    }
  }
}
visitSheets('');
assert.deepEqual(seenSheets, new Map([...auditedSheets].map(([file, { count }]) => [file, count])));
const sheet = read('src/components/prism/PrismSheet.tsx');
assert.match(sheet, /fillHeight\?: boolean/);
assert.match(sheet, /fillHeight = false/);
assert.match(sheet, /maxHeight:\s*availableSheetHeight,\s+height:\s*fillHeight\s*\?\s*availableSheetHeight\s*:\s*undefined/);
assert.match(sheet, /style=\{\[styles\.body, fillHeight && styles\.bodyFill\]\}/);
assert.match(sheet, /bodyFill:\s*\{\s*flex: 1/);
assert.match(sheet, /topClearance = insets\.top \+ 12/);
assert.match(sheet, /screenHeight - topClearance/);
assert.match(sheet, /sheetViewport:\s*\{\s*flex: 1,\s*justifyContent: "flex-end"/);
assert.match(sheet, /sheet:\s*\{\s*position: "absolute",[\s\S]+?width: "100%",\s*flexShrink: 1/);
assert.match(sheet, /<CollapseViewport height=\{height\} progress=\{progress\} dragY=\{dragY\}>/);
assert.match(sheet, /behavior=\{Platform\.OS === "ios" \? "padding" : undefined\}/);
assert.match(sheet, /<Modal[\s\S]+?<GestureHandlerRootView[\s\S]+?<GlassTargetProvider>\s*\{sheet\}[\s\S]*?<\/GlassTargetProvider>/);
assert.match(sheet, /UNIFIED_SHEET_HEIGHT_RATIO = 0\.88/);
assert.match(sheet, /Gesture\.Pan\(\)[\s\S]+?\.onEnd/);
assert.match(sheet, /1000 \* remaining \/ Math\.max\(900, velocityY\)/);
assert.doesNotMatch(sheet, /settleReady/);

const styles = ['vivid', 'tinted', 'soft', 'monochrome'];
for (const style of styles) {
  assert.equal(resolveEffectiveColorStyle('gradient', style), 'vivid');
  assert.equal(resolveEffectiveColorStyle('image', style), 'vivid');
  assert.equal(resolveEffectiveColorStyle('solid', style), style);
}

const lightPages = {};
for (const style of styles) {
  for (const brightness of ['light', 'dark']) {
    const scheme = generatePrismColorScheme({
      seedColor: '#00C7BE', brightness, style: resolveEffectiveColorStyle('solid', style),
    });
    const page = resolveSurfaceColor(scheme, 'page');
    assert.equal(page, brightness === 'light' ? scheme.surfaceContainer : scheme.surface);
    if (brightness === 'light') lightPages[style] = page;
    if (brightness === 'dark') assert.notEqual(page, '#000000');
  }
}
assert.match(lightPages.monochrome, /^#([A-F0-9]{2})\1\1$/i);
assert(hexToHct(lightPages.tinted).chroma > hexToHct(lightPages.monochrome).chroma + 3);

const layerOptions = {
  tint: 'rose', effect: 'plain', image: 'file:///wallpaper.png', dim: 0.5,
  isDark: false, richGlass: true,
};
const gradient = resolveBackgroundLayers({ ...layerOptions, mode: 'gradient' });
assert.equal(gradient.wallpaper, null);
assert.equal(gradient.showAurora, false);
assert.deepEqual(gradient.gradientColors, BACKGROUND_PRESETS.rose.glassLight);
assert.equal(resolveBackgroundLayers({ ...layerOptions, mode: 'gradient', effect: 'aurora' }).showAurora, true);
const solid = resolveBackgroundLayers({ ...layerOptions, mode: 'solid', effect: 'aurora' });
assert.equal(solid.wallpaper, null);
assert.equal(solid.showAurora, false);
const image = resolveBackgroundLayers({ ...layerOptions, mode: 'image' });
assert.equal(image.wallpaper, layerOptions.image);
assert.equal(image.showAurora, false);
assert.equal(image.wallpaperDimColor, 'rgba(248,250,252,0.36)');
const noImage = resolveBackgroundLayers({ ...layerOptions, mode: 'image', image: null });
assert.equal(noImage.showAurora, true);
assert.deepEqual(noImage.gradientColors, BACKGROUND_PRESETS.sky.glassLight);
assert.equal(resolveBackgroundLayers({ ...layerOptions, mode: 'image', dim: 0, isDark: true }).wallpaperDimColor, 'rgba(6,10,20,0)');

const legacySettings = {
  backgroundMode: 'solid', backgroundSolidColor: '#123', colorStyle: 'monochrome',
  material: 'clear', appearance: 'dark', pureBlack: true, tabAnimation: 'none',
};
const legacyBackup = {
  format: 'dark-study-backup', version: 1, createdAt: '2026-12-01T00:00:00Z',
  data: { 'dark-study-settings': { version: 0, state: legacySettings } },
};
const parsed = parseBackup(JSON.stringify(legacyBackup)).data['dark-study-settings'].state;
assert.deepEqual(parsed, {
  backgroundMode: 'solid', backgroundSolidColor: '#112233', colorStyle: 'monochrome',
  material: 'clear', appearance: 'dark', tabAnimation: 'fade',
});
for (const value of ['none', 'invalid', null, true, 'fade']) assert.equal(resolveTabAnimation(value), 'fade');
assert.equal(resolveTabAnimation('slide'), 'slide');

async function checkSettings() {
  storage.set('dark-study-settings', JSON.stringify({ version: 0, state: legacySettings }));
  const { useSettings } = load('src/store/useSettings.ts');
  await useSettings.persist.rehydrate();
  const settings = useSettings.getState();
  assert.equal(settings.backgroundMode, 'solid');
  assert.equal(settings.backgroundSolidColor, '#112233');
  assert.equal(settings.material, 'prism');
  assert.equal(settings.appearance, 'dark');
  assert.equal(settings.tabAnimation, 'fade');
  assert(!Object.hasOwn(settings, 'pureBlack'));

  settings.setBackgroundImage('file:///wallpaper.png');
  assert.equal(useSettings.getState().backgroundMode, 'image');
  settings.applyGradientBackground('rose', 'plain');
  assert.equal(useSettings.getState().backgroundMode, 'gradient');
  assert.equal(useSettings.getState().backgroundTint, 'rose');
  assert.equal(useSettings.getState().backgroundEffect, 'plain');
  assert.equal(useSettings.getState().backgroundImage, 'file:///wallpaper.png');
  settings.applyGradientBackground('mint');
  assert.equal(useSettings.getState().backgroundEffect, 'plain');
  settings.setBackgroundMode('image');
  settings.setBackgroundImage(null);
  assert.equal(useSettings.getState().backgroundMode, 'image');
  assert.equal(useSettings.getState().backgroundImage, null);
  settings.resetThemeColors();
  settings.setBackgroundMode('solid');
  assert.equal(useSettings.getState().colorStyle, 'monochrome');
  const { flushPendingWrites } = load('src/utils/coalescedWriter.ts');
  await flushPendingWrites();
}

const app = read('src/app/_layout.tsx');
assert.doesNotMatch(app, /\b(?:backgroundSolidColor|effectiveAppearance)\b/);
assert.match(app, /appColorScheme\.set\(appearance\)/);
assert.match(app, /backgroundMode === "solid"\s*\?\s*resolveSurfaceColor\(colorScheme, "page"\)/);
const theme = read('src/theme/PrismThemeProvider.tsx');
assert.match(theme, /resolveEffectiveColorStyle\(backgroundMode, colorStyle\)/);
assert.match(theme, /style: effectiveColorStyle/);
assert(theme.includes('$' + '{effectiveColorStyle}:$' + '{backgroundMode}'));
const backdrop = read('src/components/Backdrop.tsx');
assert.doesNotMatch(backdrop, /\bbackgroundSolidColor\b/);
assert.match(backdrop, /solidPageColor=\{resolveSurfaceColor\(colorScheme, "page"\)\}/);
assert.match(backdrop, /const isSolid = mode === "solid"/);
assert.match(backdrop, /return isSolid \? \(\s*<View[^>]+backgroundColor: solidPageColor[^>]*\/>\s*\) : wallpaper/);
assert.match(backdrop, /<\/TargetContainer>[\s\S]+?paddingTop: insets\.top\s*\}\}>\{children\}/);

const appearance = read('src/screens/settings/AppearanceSettings.tsx');
const groupPattern = /<PrismListGroup\s+header="([^"]+)"[\s\S]*?<\/PrismListGroup>/g;
const groups = [...appearance.matchAll(groupPattern)];
assert.deepEqual(groups.map((group) => group[1]), [
  '明暗外观', '主题色板', '背景风格', '课程卡片样式', '导航、动效与字体',
]);
assert(appearance.indexOf('<ThemeLivePreview />') < groups[0].index);
const [, palette, background, materials] = groups.map((group) => group[0]);
assert.doesNotMatch(palette, /COLOR_STYLES|BG_MODES/);
assert.match(materials, /MATERIALS\.map/);
assert.doesNotMatch(materials, /backgroundMode|BG_MODES|COLOR_STYLES/);
for (const [key, label] of [['gradient', '灵动光效'], ['solid', '纯净纯色'], ['image', '自选背景']]) {
  assert(appearance.includes('key: "' + key + '", label: "' + label + '"'), key);
}
const modes = [...background.matchAll(/\{backgroundMode === "(gradient|solid|image)" \? \(([\s\S]*?)\n {10}\) : null\}/g)];
assert.deepEqual(modes.map(([, mode]) => mode), ['gradient', 'solid', 'image']);
const controls = ['BG_TINTS', 'COLOR_STYLES', 'BG_DIM_LEVELS'];
modes.forEach(([, mode, body], index) => {
  controls.forEach((control, controlIndex) => {
    assert.equal(body.includes(control), controlIndex === index, mode + '/' + control);
  });
});
assert.doesNotMatch(appearance, /打开调色板|使用纯白背景|setBackgroundSolidColor/);
const preview = read('src/components/prism/ThemeLivePreview.tsx');
assert.match(preview, /resolveBackgroundLayers\(\{\s*mode: backgroundMode, tint: backgroundTint, effect: backgroundEffect,\s*image: backgroundImage, dim: backgroundDim/);
assert.doesNotMatch(preview, /NativeLiquidGlassTargetView|<BlurTargetView|<Svg\b/);

const layout = read('src/app/(tabs)/_layout.tsx');
assert.match(layout, /<PrismGlassHost[\s\S]+?<Backdrop(?:\s+[^>]*)?>[\s\S]+?<TabSlot detachInactiveScreens=\{false\}[\s\S]+?<\/Backdrop>[\s\S]+?<\/PrismGlassHost>/);
assert.equal((layout.match(/<Backdrop\b/g) ?? []).length, 1);
assert.match(layout, /onLayout=\{[\s\S]+?if \(layout\.width > 0 && layout\.height > 0\) onReady\(index\)/);
assert.match(layout, /useTabTransition\(selectedIndex, tabAnimation, readyTabs\.has\(selectedIndex\)\)/);
assert.match(layout, /<TabPage[\s\S]+?frame=\{frame\}/);
assert.doesNotMatch(layout, /activityState=|freezeOnBlur=/);
assert.doesNotMatch(layout, /TabEnterMotionContext/);
assert.match(app, /from "expo-router\/js-stack"/);
assert.match(app, /<Stack\s+[\s\S]*?screenOptions=\{screenOptions\}/);
assert.match(app, /reducedMotion \|\| route\.name === "\(tabs\)"\) return \{ \.\.\.chrome, animation: "none" \}/);
assert.match(app, /duration: pageTransitionDuration\(tabAnimation\)/);
assert.match(app, /outputRange: \[pageSlideDistance\(layouts\.screen\.width\), 0\]/);
assert.doesNotMatch(app, /slide_from_right|fade_from_bottom|animationDuration/);
const farmScreen = read('src/screens/FarmScreen.tsx');
assert.match(farmScreen, /if \(!farmForeground \|\| !sceneReady \|\| entranceFinished\) return/);
assert.match(farmScreen, /getPageTransitionStyle\(entranceProgress\.get\(\), entranceMode, 1, width\)/);
assert.doesNotMatch(appearance + theme + read('src/theme/hct.ts'), /pureBlack|纯黑模式/);
for (const [route, screen] of [['index', 'CourseScheduleScreen'], ['grades', 'GradesScreen'], ['more', 'MoreToolsScreen'], ['settings', 'SettingsScreen']]) {
  assert.match(read('src/app/(tabs)/' + route + '.tsx'), new RegExp('<' + screen + '\\s+inTabBar'));
  const source = read('src/screens/' + screen + '.tsx');
  const sections = screen === 'GradesScreen' ? read('src/components/grades/GradesHeaderSection.tsx') : source;
  assert.match(sections, /<TabEnterSection index=\{0\}/, screen);
  assert.match(sections, /index=\{1\}|index=\{index\}/, screen);
  if (screen === 'GradesScreen') assert.match(source, /ListHeaderComponent=\{listHeader\}/);
  if (screen === 'SettingsScreen') {
    assert.match(source, /omitBackdrop=\{inTabBar\}/);
    assert.match(read('src/screens/settings/SettingsShared.tsx'), /ScreenBackground = omitBackdrop \? View : Backdrop/);
  } else {
    assert.match(source, /ScreenBackground = inTabBar \? View : Backdrop/);
  }
  assert.doesNotMatch(source, /<Backdrop\b|FadeInDown/);
}

const more = read('src/screens/MoreToolsScreen.tsx');
assert.doesNotMatch(more, /120\s*\+\s*index\s*\*\s*55|withDelay|opacity:\s*Math/);
const schedule = read('src/screens/CourseScheduleScreen.tsx');
assert.match(schedule, /containsGlass=\{material !== "flat"\}/);
const motion = read('src/hooks/useTabEnterMotion.ts');
assert.doesNotMatch(motion, /withSpring|withDelay|translateY|scale:/);
const distance = pageSlideDistance(392);
assert(distance > 0 && distance <= 36);
assert.equal(pageSlideDistance(900), 36);
assert(pageTransitionDuration('slide') < 220);
assert(pageTransitionDuration('fade') < 220);
assert.deepEqual(getPageTransitionStyle(0, 'slide', -1, 392), { opacity: 0, transform: [{ translateX: -distance }] });
assert.deepEqual(getPageTransitionStyle(0.5, 'slide', 1, 392), { opacity: 0.5, transform: [{ translateX: distance / 2 }] });
assert.deepEqual(getPageTransitionStyle(0.4, 'fade', 1, 392), { opacity: 0.4, transform: [{ translateX: 0 }] });
for (const mode of ['slide', 'fade']) {
  assert.deepEqual(getPageTransitionStyle(1, mode, 1, 392), { opacity: 1, transform: [{ translateX: 0 }] });
  const waitingForLayout = { from: null, to: 1, animation: mode };
  assert.equal(getTabLayerStyle(1, waitingForLayout, 1, 392).opacity, 1);
  assert.equal(getTabLayerStyle(3, waitingForLayout, 1, 392).opacity, 0);
  const start = { from: 1, to: 3, animation: mode };
  assert.equal(getTabLayerStyle(1, start, 0, 392).opacity, 1);
  assert.equal(getTabLayerStyle(1, start, 0, 392).transform[0].translateX + 0, 0);
  assert.equal(getTabLayerStyle(4, start, 0.5, 392).opacity, 0);
  assert.equal(getTabLayerStyle(3, start, 0, 392).transform[0].translateX, mode === 'slide' ? distance : 0);
  assert.equal(getTabLayerStyle(3, start, 0, 392).opacity, 0);
  assert.equal(getTabLayerStyle(1, start, 0.6, 392).opacity, mode === 'slide' ? 0 : 0.4);
  assert.equal(getTabLayerStyle(1, { ...start, from: 3, to: 1 }, 0, 392).transform[0].translateX, mode === 'slide' ? -distance : 0);
}
const { semesterEndForWeeks, weeksFromDates, addDays, mondayOf, parseIsoDate, toIsoDate } = load('src/utils/time.ts');
for (const start of ['2026-09-21', '2026-09-27', '2027-12-29']) {
  for (let week = 1; week <= 30; week++) {
    assert.equal(semesterEndForWeeks(start, week), toIsoDate(addDays(mondayOf(parseIsoDate(start)), week * 7 - 1)));
    assert.equal(weeksFromDates(start, semesterEndForWeeks(start, week)), week);
  }
}
assert.equal(semesterEndForWeeks('2026-09-21', 0), '2026-09-27');
assert.equal(semesterEndForWeeks('2026-09-21', 99), semesterEndForWeeks('2026-09-21', 30));
assert.match(read('src/screens/settings/ScheduleSemesterSettings.tsx'), /scrollGesture=\{nativeScroll\}/);
assert.match(preview, /key: "edit", label: "编辑", icon: "add-circle"/);
assert.match(preview, /编辑与管理/);
for (const file of ['AmbientCraft', 'AfterHours']) {
  const source = read('src/components/' + file + '.tsx');
  assert.match(source, /<EasterEggGlassModal/);
  assert.doesNotMatch(source, /#101f35|#193152|#34516b|#263e55/i);
}
assert.match(read('src/components/assistant/AssistantFloatingOrb.tsx'), /variant="orb"/);
assert.match(read('src/components/schedule/ScheduleHeader.tsx'), /itemWidth=\{30\}\s+insetX=\{4.5\}\s+insetY=\{4.5\}/);

checkSettings().then(() => {
  const totalSheetCount = [...seenSheets.values()].reduce((sum, n) => sum + n, 0);
console.log(`PASS: ${totalSheetCount} PrismSheet call sites, HCT background modes, legacy backup and hydration, appearance groups, and shared Tab motion verified`);
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

