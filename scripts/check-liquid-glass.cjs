const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const load = require('./load-project-ts.cjs')();

const { BACKGROUND_PRESETS } = load('src/constants/backgrounds.ts');
const {
  GLASS_DEPTH,
  resolveFrostedOpticalProfile,
  resolveGlassOpticalProfile,
} = load('src/constants/glassThemes.ts');

const root = path.join(__dirname, '..');
const tints = Object.keys(BACKGROUND_PRESETS);

assert.equal(tints.length, 6, 'expected 6 background theme presets');

for (const tint of tints) {
  const preset = BACKGROUND_PRESETS[tint];
  assert.equal(preset.glassLight.length, 3, `${tint}.glassLight must have 3 stops`);
  assert.equal(preset.glassDark.length, 3, `${tint}.glassDark must have 3 stops`);
  assert.equal(preset.glassLightGlowRgb.length, 4, `${tint}.glassLightGlowRgb must have 4 orbs`);
  assert.equal(preset.glassDarkGlowRgb.length, 4, `${tint}.glassDarkGlowRgb must have 4 orbs`);

  for (const isDark of [false, true]) {
    for (const hasWallpaper of [false, true]) {
      const profile = resolveGlassOpticalProfile(tint, isDark, hasWallpaper);
      assert.equal(profile.tintRgb.length, 3);
      assert.equal(profile.accentRgb.length, 3);
      assert.equal(profile.reflectionRgb.length, 3);
      for (const ch of [...profile.tintRgb, ...profile.accentRgb, ...profile.reflectionRgb]) {
        assert(ch >= 0 && ch <= 1, `${tint} normalized color channel out of [0,1]: ${ch}`);
      }
      assert(profile.saturation >= 1.15 && profile.saturation <= 1.7, `${tint} saturation out of optical range`);
      assert(profile.tintAlpha.surface < profile.tintAlpha.sheet, `${tint} sheet must be denser than surface`);
      assert(profile.tintAlpha.floating <= 0.25, `${tint} floating glass must stay highly translucent`);
      assert.equal(profile.rimStops.length, 4);
      assert.equal(profile.sheenColors.length, 3);
    }

    const base = resolveGlassOpticalProfile(tint, isDark, false);
    const wallpaper = resolveGlassOpticalProfile(tint, isDark, true);
    assert(wallpaper.tintAlpha.surface <= base.tintAlpha.surface, `${tint} wallpaper mode should stay more transparent`);
    assert(wallpaper.saturation >= base.saturation, `${tint} wallpaper mode should keep or boost vibrancy`);

    // Verify frosted ("柔雾玻璃") optical profile across all 6 tints
    const frostedBase = resolveFrostedOpticalProfile(tint, isDark, false);
    const frostedWallpaper = resolveFrostedOpticalProfile(tint, isDark, true);
    assert.equal(frostedBase.dispersion, 0, `${tint} frosted must disable chromatic dispersion`);
    assert(
      frostedBase.tintAlpha.surface >= 0.38 && frostedBase.tintAlpha.surface <= 0.48,
      `${tint} frosted surface tintAlpha should be creamy mist (0.38..0.48), got ${frostedBase.tintAlpha.surface}`,
    );
    assert(
      frostedBase.tintAlpha.floating >= 0.36 && frostedBase.tintAlpha.floating <= 0.48,
      `${tint} frosted floating tintAlpha should be creamy mist (0.36..0.48), got ${frostedBase.tintAlpha.floating}`,
    );
    assert(frostedBase.tintAlpha.sheet > frostedBase.tintAlpha.surface, `${tint} frosted sheet must be denser than surface`);
    assert(frostedWallpaper.tintAlpha.surface <= frostedBase.tintAlpha.surface, `${tint} frosted wallpaper must not increase veil`);
  }
}

// Verify unknown theme fallback resolves safely to sky
assert.deepEqual(
  resolveGlassOpticalProfile('unknown-theme', false, false),
  resolveGlassOpticalProfile('sky', false, false),
);
assert.deepEqual(
  resolveFrostedOpticalProfile('unknown-theme', false, false),
  resolveFrostedOpticalProfile('sky', false, false),
);

// Verify optical depth hierarchy
assert(GLASS_DEPTH.floating.refraction > GLASS_DEPTH.surface.refraction);
assert(GLASS_DEPTH.surface.refraction > GLASS_DEPTH.sheet.refraction);
assert(GLASS_DEPTH.sheet.blurRadius <= 25 && GLASS_DEPTH.surface.blurRadius >= 10);
assert(
  GLASS_DEPTH.surface.frostedBlurRadius >= 20 &&
    GLASS_DEPTH.floating.frostedBlurRadius >= 20 &&
    GLASS_DEPTH.sheet.frostedBlurRadius <= 24,
  'frostedBlurRadius must stay within soft 20..24 range',
);

// Verify native Android module manifest & Kotlin AGSL uniforms stay in sync
const moduleRoot = path.join(root, 'modules', 'liquid-glass');
const config = JSON.parse(fs.readFileSync(path.join(moduleRoot, 'expo-module.config.json'), 'utf8'));
assert.deepEqual(config.platforms, ['android']);
assert.deepEqual(config.android.modules, ['expo.modules.liquidglass.LiquidGlassModule']);

const ktSource = fs.readFileSync(
  path.join(moduleRoot, 'android', 'src', 'main', 'java', 'expo', 'modules', 'liquidglass', 'LiquidGlassModule.kt'),
  'utf8',
);
const requiredUniforms = [
  'backdrop',
  'size',
  'radius',
  'density',
  'isDark',
  'tintColor',
  'accentColor',
  'reflectionTint',
  'refractionStrength',
  'dispersion',
  'saturation',
  'rimStrength',
  'reflectionStrength',
  'luminanceLift',
];
for (const u of requiredUniforms) {
  assert(ktSource.includes(u), `missing AGSL uniform ${u} in LiquidGlassModule.kt`);
}
assert(ktSource.includes('Color.TRANSPARENT'), 'BlurView must use transparent overlay to avoid muddy gray veil');
assert(ktSource.includes('createRuntimeShaderEffect'), 'API 33+ must use RuntimeShader RenderEffect');
assert(ktSource.includes('createColorFilterEffect'), 'API 31-32 fallback must use ColorMatrix vibrancy RenderEffect');
assert(ktSource.includes('allowTargetLookup'), 'LiquidGlassModule must expose allowTargetLookup prop for native self-healing');
assert(ktSource.includes('findNearestBlurTarget'), 'LiquidGlassModule must support native ancestor-sibling BlurTarget discovery');
assert(ktSource.includes('OnLayoutChangeListener'), 'LiquidGlassModule must observe target layout readiness');
assert(ktSource.includes('removeOnLayoutChangeListener'), 'LiquidGlassModule must clean up layout listener on detach');
assert(ktSource.includes('candidate.rootView === this.rootView'), 'LiquidGlassModule must isolate BlurTarget lookup to the same Android window');
assert(!fs.existsSync(path.join(root, 'modules', 'glass-refraction')), 'obsolete glass-refraction directory must be removed');

// Verify all 4 card materials ("prism", "glass", "frosted", "flat") across settings, backup, backdrop, container, preview, and UI
const settingsSource = fs.readFileSync(path.join(root, 'src', 'store', 'useSettings.ts'), 'utf8');
assert(settingsSource.includes('"prism" | "glass" | "frosted" | "flat"'), 'useSettings.ts must expose all four course materials');
const memStorage = {
  getItem: async () => null,
  setItem: async () => {},
  removeItem: async () => {},
  multiGet: async keys => keys.map(k => [k, null]),
  multiSet: async () => {},
  multiRemove: async () => {},
};
const settingsLoad = require('./load-project-ts.cjs')({
  '@react-native-async-storage/async-storage': memStorage,
  'react-native': { Platform: { OS: 'android' } },
});
const { resolveMaterial } = settingsLoad('src/store/useSettings.ts');
assert.equal(resolveMaterial('prism'), 'prism');
assert.equal(resolveMaterial('clear'), 'prism');
assert.equal(resolveMaterial('frosted'), 'frosted');
assert.equal(resolveMaterial('glass'), 'glass');
assert.equal(resolveMaterial('flat'), 'flat');
assert.equal(resolveMaterial('invalid'), 'flat');

const backupSource = fs.readFileSync(path.join(root, 'src', 'utils', 'backup.ts'), 'utf8');
assert(backupSource.includes("['prism', 'flat', 'glass', 'frosted', 'clear']"), 'backup.ts must accept all course materials and the legacy clear value');

const settingsScreenSource = fs.readFileSync(path.join(root, 'src', 'screens', 'settings', 'AppearanceSettings.tsx'), 'utf8');
for (const [id, label] of [['prism', '玻璃'], ['glass', '气泡'], ['frosted', '柔雾'], ['flat', '扁平']]) {
  assert(settingsScreenSource.includes('key: "' + id + '", label: "' + label + '"'), 'AppearanceSettings is missing the ' + label + ' material');
}
assert(settingsScreenSource.includes('flex-wrap') && settingsScreenSource.includes('48%'), 'AppearanceSettings must arrange 4 materials in a 2x2 grid');

const backdropSource = fs.readFileSync(path.join(root, 'src', 'components', 'Backdrop.tsx'), 'utf8');
assert(
  backdropSource.includes('liquidGlassMode !== "none"') &&
    backdropSource.includes('resolveBackgroundLayers') &&
    backdropSource.includes('GlassTargetProvider'),
  'Backdrop must use the shared gradient/aurora/wallpaper pipeline on liquidGlassMode and expose GlassTargetProvider',
);

const capturePreDraw = ktSource.slice(
  ktSource.indexOf('private val capturePreDraw'),
  ktSource.indexOf('private fun observeCaptureGeometry'),
);
assert.match(capturePreDraw, /blurView\.visibility == View\.VISIBLE && isShown/);
assert.match(capturePreDraw, /blurView\.invalidate\(\)/);
assert.doesNotMatch(capturePreDraw, /target\.invalidate\(|postBindRefreshRunnable/);
const visibilityRefresh = ktSource.slice(
  ktSource.indexOf('override fun onVisibilityAggregated'),
  ktSource.indexOf('override fun onSizeChanged', ktSource.indexOf('override fun onVisibilityAggregated')),
);
assert.match(visibilityRefresh, /super\.onVisibilityAggregated\(isVisible\)/);
assert.match(visibilityRefresh, /if \(!isVisible\)[\s\S]+?sharpBlurView\.setBlurEnabled\(false\)[\s\S]+?blurView\.setBlurEnabled\(false\)/);
assert.match(visibilityRefresh, /configuredTarget != null \|\| configuredSharpTarget != null/);
assert.match(visibilityRefresh, /sharpBlurView\.invalidate\(\)/);
assert.match(visibilityRefresh, /blurView\.invalidate\(\)/);
assert.match(visibilityRefresh, /resolveAndConfigure/);
assert.doesNotMatch(visibilityRefresh, /target\.invalidate/);

const courseCardSource = fs.readFileSync(path.join(root, 'src', 'components', 'CourseCard.tsx'), 'utf8');
assert(
  courseCardSource.includes('material={material}') &&
    courseCardSource.includes('material === "glass" || material === "frosted"') &&
    courseCardSource.includes('material === "prism"') &&
    courseCardSource.includes('preset="card" mode="ultra"') &&
    courseCardSource.includes('resolvePrismCardFallbackStyle(colorScheme, "standard"'),
  'CourseCard must keep bubble and frosted legacy optics and resolve the Prism course surface independently',
);

const glassContainerSource = fs.readFileSync(path.join(root, 'src', 'components', 'GlassContainer.tsx'), 'utf8');
assert(glassContainerSource.includes('allowTargetLookup={!!glassTarget}'), 'GlassContainer must forward allowTargetLookup to native view');
assert(glassContainerSource.includes('material === undefined'), 'GlassContainer must delegate un-typed containers to unified PrismLiquidGlass');
assert(glassContainerSource.includes('effectiveMaterial === "clear"'), 'GlassContainer must handle clear material without blur');
assert(glassContainerSource.includes('effectiveMaterial === "frosted"') && glassContainerSource.includes('resolveFrostedOpticalProfile'), 'GlassContainer must handle frosted material with soft blur and creamy sheen');

const previewSource = fs.readFileSync(path.join(root, 'src', 'components', 'GlassMaterialPreview.tsx'), 'utf8');
for (const material of ['prism', 'glass', 'frosted', 'flat']) {
  assert(previewSource.includes('material === "' + material + '"'), 'GlassMaterialPreview must render ' + material);
}

// Verify Phase 2 FlClash prism_ui AGSL extensions, dual-layer frosting & primitives
for (const symbol of [
  'PRISM_LIQUID_GLASS_AGSL',
  'sharpBlurView',
  'isAncestorOfSelf',
  'qualityTier',
  'refractionDepth',
  'hazeBlur',
  'rimAdded',
  'rimFocus',
  'alertShine',
  'hairlineSide',
  'lensZoom',
]) {
  assert(ktSource.includes(symbol), `LiquidGlassModule.kt missing Phase 2 Prism symbol: ${symbol}`);
}

const settingsModules = [
  'components/BackupRestoreOptions.tsx',
  'components/WebdavSyncCard.tsx',
  'components/DesktopPetSettings.tsx',
  'components/WhaleVoiceSettings.tsx',
  'components/PeriodSettings.tsx',
  'components/CourseReminderSettings.tsx',
  'components/SystemCourseReminders.tsx',
  'components/CourseWidgetSettings.tsx',
  'components/schedule/ScheduleEditSheet.tsx',
  'screens/SettingsScreen.tsx',
  'screens/WhaleSettingsScreen.tsx',
  ...['SettingsShared', 'AppearanceSettings', 'ScheduleSemesterSettings', 'ReminderWidgetSettings',
    'AiPetSettings', 'BackupSyncSettings'].map((name) => 'screens/settings/' + name + '.tsx'),
];
for (const file of settingsModules) {
  const source = fs.readFileSync(path.join(root, 'src', file), 'utf8');
  assert.doesNotMatch(source, /<GlassContainer\b|FadeInDown|#(?:38BDF8|0EA5E9|94A3B8)\b|(?:bg|border|text)-(?:sky|slate)-|bg-white\//i,
    file + ' must use the Prism settings surfaces and semantic colors');
  assert.doesNotMatch(source, /<(?:TextInput|Switch)\b/, file + ' must use shared Prism controls');
}

const prismDir = path.join(root, 'src', 'components', 'prism');
const prismExports = fs.readFileSync(path.join(prismDir, 'index.ts'), 'utf8');
for (const symbol of ['PrismSwitch', 'PrismTextField', 'PrismChip', 'SheetScope',
  'useIsInSheet', 'resolvePrismNestedFill', 'usePrismNestedFill', 'resolvePrismCardFallbackStyle']) {
  assert.match(prismExports, new RegExp('\\b' + symbol + '\\b'));
}
for (const symbol of ['refreshToken', 'setFrameClearDrawable', 'stabilizeCoverage', 'removeOnPreDrawListener']) {
  assert(ktSource.includes(symbol), 'Android capture is missing ' + symbol);
}
const sharedPrismGlass = fs.readFileSync(path.join(prismDir, 'PrismLiquidGlass.tsx'), 'utf8');
assert.match(sharedPrismGlass, /!inSheet && mode === "ultra"/, 'Standard and sheet cards must skip native capture');
const prismSheet = fs.readFileSync(path.join(prismDir, 'PrismSheet.tsx'), 'utf8');
assert.doesNotMatch(prismSheet, /settleReady/);
assert.match(prismSheet, /preset="sheet"/);
assert.match(ktSource, /PixelCopy\.request/);
assert.match(ktSource, /AsyncFunction\("revealThemeCrossFade"\)/);
assert.match(ktSource, /createBitmap\(\(width \/ 2\)/);
assert.match(ktSource, /activeBitmap\?\.recycle\(\)/);
assert.match(ktSource, /onVisibilityAggregated[\s\S]+?if \(!isVisible\)[\s\S]+?setBlurAutoUpdate\(false\)/);

for (const file of [
  'GlassTargetContext.tsx',
  'prismGlassStyles.ts',
  'PrismGlassHost.tsx',
  'PrismLiquidGlass.tsx',
  'SelectionMark.tsx',
  'PrismCard.tsx',
  'PrismChip.tsx',
  'PrismSwitch.tsx',
  'PrismTextField.tsx',
  'PrismListGroup.tsx',
  'PrismRow.tsx',
  'PrismButton.tsx',
  'PrismSheet.tsx',
  'PrismDialog.tsx',
  'PrismNavigationDock.tsx',
  'index.ts',
]) {
  assert(fs.existsSync(path.join(prismDir, file)), `missing prism primitive file: ${file}`);
}

// Verify Phase 3 floating liquid-glass dock, (tabs) routing & schedule header glass buttons
const dockSrc = fs.readFileSync(path.join(prismDir, 'PrismNavigationDock.tsx'), 'utf8');
for (const token of [
  'preset="pill"',
  'preset="lens"',
  'shadow="dock"',
  'prismJellyStretch',
  'reportWhaleDockOrigin',
  'triggerWhaleWave',
  'floatingNavBar',
]) {
  assert(dockSrc.includes(token), `PrismNavigationDock.tsx missing Phase 3 token: ${token}`);
}
const dockTrack = dockSrc.slice(dockSrc.indexOf('const trackContent ='));
const dockContentLayer = dockTrack.indexOf('<AnimatedDockContentLens');
assert(dockContentLayer > dockTrack.indexOf('preset="lens"'), 'The artwork lens must composite above the background lens');
assert(dockTrack.includes('animatedProps={contentLensProps}'), 'The artwork lens must follow the animated capsule frame');
assert(!dockSrc.includes('LocalTargetContainer'), 'Dock glass must keep tab artwork out of the page blur target');
const { PRISM_JELLY_METRICS, prismJellyStretch } = load('src/components/prism/prismJelly.ts');
assert.equal(PRISM_JELLY_METRICS.jellyStretch, 0.2);
assert.equal(PRISM_JELLY_METRICS.jellySquash, 0.15);
assert.equal(prismJellyStretch(0, 0, 0.016), 0);
assert(prismJellyStretch(3, 2, 0.016) > 0, 'The lens should stretch as it accelerates');
assert(prismJellyStretch(0, 3, 0.016) < 0, 'The lens should squash on braking');

const tabsDir = path.join(root, 'src', 'app', '(tabs)');
for (const file of ['_layout.tsx', 'index.tsx', 'grades.tsx', 'more.tsx', 'settings.tsx']) {
  assert(fs.existsSync(path.join(tabsDir, file)), `missing (tabs) route file: ${file}`);
}
assert(!fs.existsSync(path.join(tabsDir, 'assistant.tsx')), 'assistant.tsx should be moved out of (tabs) to standalone route');
assert(fs.existsSync(path.join(root, 'src', 'app', 'assistant.tsx')), 'standalone src/app/assistant.tsx route must exist');
for (const legacyFile of ['index.tsx', 'grades.tsx', 'settings.tsx']) {
  assert(!fs.existsSync(path.join(root, 'src', 'app', legacyFile)), `legacy top-level route should be removed after (tabs) migration: ${legacyFile}`);
}
const tabsLayoutSrc = fs.readFileSync(path.join(tabsDir, '_layout.tsx'), 'utf8');
assert(
  tabsLayoutSrc.includes('PrismGlassHost') &&
    tabsLayoutSrc.includes('PrismNavigationDock') &&
    tabsLayoutSrc.includes('<AssistantFloatingOrb') &&
    tabsLayoutSrc.includes('slotMotion') &&
    tabsLayoutSrc.includes('ScheduleEditSheet') &&
    tabsLayoutSrc.includes('isAction: true'),
  'The tabs glass host must contain the dock, assistant orb, and edit sheet overlay',
);
const tabEnterSource = fs.readFileSync(path.join(root, 'src', 'hooks', 'useTabEnterMotion.ts'), 'utf8');
assert.doesNotMatch(tabEnterSource, /withSpring|translateY/,  'Shared Tab motion must use horizontal timing');
const rootLayoutSrc = fs.readFileSync(path.join(root, 'src', 'app', '_layout.tsx'), 'utf8');
assert(
  rootLayoutSrc.includes('name="(tabs)"') &&
    rootLayoutSrc.includes('name="assistant"'),
  'src/app/_layout.tsx must mount (tabs) and the standalone assistant route',
);

const scheduleHeaderSrc = fs.readFileSync(path.join(root, 'src', 'components', 'schedule', 'ScheduleHeader.tsx'), 'utf8');
assert(
  !scheduleHeaderSrc.includes('topActionsRow') && !scheduleHeaderSrc.includes('quickToolsRow'),
  'ScheduleHeader.tsx must remove top circular action buttons and quickToolsRow capsule bar',
);
const scheduleScreenSrc = fs.readFileSync(path.join(root, 'src', 'screens', 'CourseScheduleScreen.tsx'), 'utf8');
assert(
  !scheduleScreenSrc.includes('<ActionBar') && !scheduleScreenSrc.includes('onAddCourse='),
  'CourseScheduleScreen.tsx must remove ActionBar and migrated ScheduleHeader tool callbacks',
);
const moreToolsSrc = fs.readFileSync(path.join(root, 'src', 'screens', 'MoreToolsScreen.tsx'), 'utf8');
assert(
  moreToolsSrc.includes('PrismCard') && moreToolsSrc.includes('getDockBottomClearance'),
  'MoreToolsScreen.tsx must render adaptive PrismCard tiles with dock clearance',
);

const { generatePrismColorScheme } = load('src/theme/hct.ts');
// FlClash CAM16 HCT verification: white onPrimary across light-mode presets & distinct reds
for (const style of ['vivid', 'tinted', 'soft']) {
  for (const hex of ['#3B82F6', '#9D4EDD', '#FF2D55', '#FF383C', '#FF8D28', '#FFCC00', '#34C759']) {
    const scheme = generatePrismColorScheme({
      seedColor: hex,
      brightness: 'light',
      style,
    });
    assert.equal(scheme.onPrimary, '#FFFFFF', `${hex} (${style}) light onPrimary must be #FFFFFF`);
  }
  const roseScheme = generatePrismColorScheme({
    seedColor: '#FF2D55',
    brightness: 'light',
    style,
  });
  const crimsonScheme = generatePrismColorScheme({
    seedColor: '#FF383C',
    brightness: 'light',
    style,
  });
  assert.notEqual(
    roseScheme.primary,
    crimsonScheme.primary,
    `#FF2D55 and #FF383C must stay distinct in ${style} mode`,
  );
}
const { resolvePrismGlassStyle, glassFillOf } = load('src/components/prism/prismGlassStyles.ts');
const lightScheme = generatePrismColorScheme({ seedColor: '#007AFF', brightness: 'light', style: 'vivid' });
const darkScheme = generatePrismColorScheme({ seedColor: '#007AFF', brightness: 'dark', style: 'vivid' });

const pillUltraLight = resolvePrismGlassStyle('pill', lightScheme, 'ultra');
assert.equal(pillUltraLight.enabled, true);
assert.equal(pillUltraLight.blur, 0);
assert.equal(pillUltraLight.haze, 0.72);
assert.equal(pillUltraLight.hazeBlur, 15.6);

const pillStandardDark = resolvePrismGlassStyle('pill', darkScheme, 'standard');
assert.equal(pillStandardDark.enabled, true);
assert.equal(pillStandardDark.haze, 0);
assert.equal(pillStandardDark.blur, 15.6);

const lensUltraDark = resolvePrismGlassStyle('lens', darkScheme, 'ultra');
assert.equal(lensUltraDark.tintColor, 'transparent');
assert.equal(lensUltraDark.blur, 0);
assert.equal(lensUltraDark.refractionDepth, -4.3);
assert.equal(lensUltraDark.bevel, 5.5);
assert.equal(lensUltraDark.endShade, 0.045);
assert.equal(lensUltraDark.dispersion, 6.5);
assert.equal(lensUltraDark.rimBlur, 1.5);
assert.equal(lensUltraDark.hairline, 0.42);
assert.equal(lensUltraDark.hairlineSide, 0.42);
assert.equal(lensUltraDark.lensZoom, 1);
assert.equal(lensUltraDark.brightness, 1.33);

const lensStandardDark = resolvePrismGlassStyle('lens', darkScheme, 'standard');
assert.equal(lensStandardDark.dispersion, 0);
assert.equal(lensStandardDark.rimBlur, 0);
for (const [scheme, cardAlpha, cardBlur, cardSaturation, sheetAlpha] of [
  [lightScheme, 0.5, 4.5, 1.38, 0.68], [darkScheme, 0.52, 6, 1.48, 0.76],
]) {
  const card = resolvePrismGlassStyle('card', scheme, 'ultra');
  assert.equal(card.tintRgba[3], cardAlpha);
  assert.equal(card.blur, cardBlur);
  assert.equal(card.saturation, cardSaturation);
  assert.equal(card.dispersion, 0);
  for (const tier of ['ultra', 'standard']) {
    const sheet = resolvePrismGlassStyle('sheet', scheme, tier);
    assert.equal(sheet.tintRgba[3], sheetAlpha);
    assert.equal(sheet.qualityTier, tier);
    assert.equal(sheet.blur, 16);
    assert.equal(sheet.saturation, scheme.brightness === "dark" ? 1.28 : 1.24);
    assert.equal(sheet.refractionDepth, 0);
    assert.equal(sheet.haze, 0);
  }
}
const clearLens = resolvePrismGlassStyle('lens', darkScheme, 'ultra', undefined, true);
assert.equal(clearLens.tintColor, 'transparent');
assert.equal(clearLens.tintRgba[3], 0);
assert.equal(clearLens.refractionDepth, lensUltraDark.refractionDepth);
assert.equal(clearLens.lensZoom, lensUltraDark.lensZoom);

const regularNone = resolvePrismGlassStyle('regular', lightScheme, 'none');
assert.equal(regularNone.enabled, false);

const alertLight = resolvePrismGlassStyle('alert', lightScheme, 'ultra');
assert.equal(alertLight.blur, 16);
assert(alertLight.alertShine > 0);
assert(glassFillOf(lightScheme).startsWith('rgba('));

// Verify Phase 4-5 Settings, Schedule, Grades, Assistant & Import Prism upgrades
const settingsRootSource = fs.readFileSync(path.join(root, 'src', 'screens', 'SettingsScreen.tsx'), 'utf8');
for (const token of ['PrismListGroup', 'PrismRow', 'getDockBottomClearance', 'router.canGoBack()']) {
  assert(settingsRootSource.includes(token), `SettingsScreen.tsx missing Phase 4-5 Prism token: ${token}`);
}

const settingsSharedSource = fs.readFileSync(path.join(root, 'src', 'screens', 'settings', 'SettingsShared.tsx'), 'utf8');
for (const token of [
  'PrismCard',
  'PrismListGroup',
  'PrismRow',
  'PrismButton',
  'getListInsets',
  'getDockBottomClearance',
  'usePrismTheme',
]) {
  assert(settingsSharedSource.includes(token), `SettingsShared.tsx missing Phase 4-5 Prism token: ${token}`);
}

for (const token of [
  'DEFAULT_PRIMARY_COLORS',
  'addCustomColor',
  'removeCustomColor',
  'SelectionBadge',
  '"vivid"',
  '"tinted"',
  '"soft"',
  '"monochrome"',
  'floatingNavBar',
  '悬浮胶囊',
  '贴底栏',
  'tabAnimation',
  'liquidGlassMode',
  'textScale',
  'MIN_TEXT_SCALE',
  'MAX_TEXT_SCALE',
  'header="背景风格"',
  '课程卡片样式',
  '极致',
  '标准',
  '扁平',
]) {
  assert(settingsScreenSource.includes(token), `AppearanceSettings.tsx missing Phase 4-5 Prism token: ${token}`);
}

for (const catFile of [
  'ScheduleSemesterSettings.tsx',
  'ReminderWidgetSettings.tsx',
  'AiPetSettings.tsx',
  'BackupSyncSettings.tsx',
]) {
  const catSrc = fs.readFileSync(path.join(root, 'src', 'screens', 'settings', catFile), 'utf8');
  assert(
    (catSrc.includes('PrismListGroup') && (
      catSrc.includes('PrismRow') || catSrc.includes('ToggleRow') ||
      (catFile === 'BackupSyncSettings.tsx' &&
        catSrc.includes('<BackupRestoreOptions') &&
        fs.readFileSync(path.join(root, 'src', 'components', 'BackupRestoreOptions.tsx'), 'utf8').includes('<PrismRow'))
    )) ||
      (catFile === 'ReminderWidgetSettings.tsx' &&
        catSrc.includes('<CourseReminderSettings') &&
        fs.readFileSync(path.join(root, 'src', 'components', 'CourseReminderSettings.tsx'), 'utf8').includes('PrismListGroup')),
    `${catFile} must integrate PrismListGroup / PrismRow`,
  );
}

const dayViewSrc = fs.readFileSync(path.join(root, 'src', 'components', 'schedule', 'ScheduleDayView.tsx'), 'utf8');
const weekGridSrc = fs.readFileSync(path.join(root, 'src', 'components', 'WeekGrid.tsx'), 'utf8');
assert(
  dayViewSrc.includes('getDockBottomClearance') && dayViewSrc.includes('usePrismTheme'),
  'ScheduleDayView.tsx must use getDockBottomClearance and usePrismTheme',
);
assert(
  weekGridSrc.includes('getDockBottomClearance') && weekGridSrc.includes('usePrismTheme'),
  'WeekGrid.tsx must use getDockBottomClearance and usePrismTheme',
);

const gradesHeaderSrc = fs.readFileSync(path.join(root, 'src', 'components', 'grades', 'GradesHeaderSection.tsx'), 'utf8');
for (const token of ['router.canGoBack()', 'getDockBottomClearance', 'ElevatedSurfaceTheme', 'PrismButton']) {
  assert(gradesHeaderSrc.includes(token), `GradesHeaderSection.tsx missing Phase 4-5 Prism token: ${token}`);
}
const gradeRowSrc = fs.readFileSync(path.join(root, 'src', 'components', 'grades', 'GradeRowCard.tsx'), 'utf8');
assert(
  gradeRowSrc.includes('AppCorner.listGroup') && gradeRowSrc.includes('SelectionBadge') && gradeRowSrc.includes('usePrismTheme'),
  'GradeRowCard.tsx must use AppCorner.listGroup, SelectionBadge, and usePrismTheme',
);

const assistantHeaderSrc = fs.readFileSync(path.join(root, 'src', 'components', 'assistant', 'AssistantHeader.tsx'), 'utf8');
const assistantScreenSrc = fs.readFileSync(path.join(root, 'src', 'screens', 'AssistantScreen.tsx'), 'utf8');
assert(
  assistantHeaderSrc.includes('router.canGoBack()') &&
    assistantHeaderSrc.includes('SurfaceScope') &&
    !assistantHeaderSrc.includes('<GlassContainer'),
  'AssistantHeader.tsx must blend directly onto Backdrop without outer GlassContainer box',
);
assert(
  assistantScreenSrc.includes('AssistantOriginTransition') &&
    assistantScreenSrc.includes('UnifiedChatView') &&
    assistantScreenSrc.includes('usePrismTheme'),
  'AssistantScreen.tsx must integrate AssistantOriginTransition, UnifiedChatView, and usePrismTheme',
);
for (const assistantFile of [
  'AssistantFloatingOrb.tsx',
  'AssistantOriginTransition.tsx',
  'UnifiedChatView.tsx',
]) {
  assert(
    fs.existsSync(path.join(root, 'src', 'components', 'assistant', assistantFile)),
    `missing Phase 3 assistant component: ${assistantFile}`,
  );
}

const importScreenSrc = fs.readFileSync(path.join(root, 'src', 'screens', 'ImportScreen.tsx'), 'utf8');
const whaleSettingsSrc = fs.readFileSync(path.join(root, 'src', 'screens', 'WhaleSettingsScreen.tsx'), 'utf8');
assert(
  importScreenSrc.includes('PrismCard') && importScreenSrc.includes('PrismButton') && importScreenSrc.includes('usePrismTheme'),
  'ImportScreen.tsx must use PrismCard, PrismButton, and usePrismTheme',
);
assert(
  whaleSettingsSrc.includes('PrismCard') && whaleSettingsSrc.includes('PrismDialog') && whaleSettingsSrc.includes('usePrismTheme'),
  'WhaleSettingsScreen.tsx must use PrismCard, PrismDialog, and usePrismTheme',
);

// Verify obsolete ActionBar.tsx has no remaining runtime imports across src/
const actionBarUsagePattern = /from\s+["']@\/components\/ActionBar["']|<ActionBar\b/;
function walkSrc(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) walkSrc(abs, out);
    else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) out.push(abs);
  }
  return out;
}
for (const file of walkSrc(path.join(root, 'src'))) {
  const content = fs.readFileSync(file, 'utf8');
  assert(!actionBarUsagePattern.test(content), `Legacy ActionBar must not be imported/mounted in ${path.relative(root, file)}`);
}

// Verify Phase 6 final polish: ThemeLivePreview & non-nested PrismGlassHost capture
assert(fs.existsSync(path.join(prismDir, 'ThemeLivePreview.tsx')), 'missing ThemeLivePreview.tsx');
assert(
  settingsScreenSource.includes('ThemeLivePreview'),
  'AppearanceSettings.tsx must mount ThemeLivePreview',
);
const glassHostSrc = fs.readFileSync(path.join(prismDir, 'PrismGlassHost.tsx'), 'utf8');
assert(
  glassHostSrc.includes('Boolean(overlay)'),
  'PrismGlassHost.tsx must gate native BlurTarget capture on Boolean(overlay) to avoid nested captures',
);

for (const modalFile of [
  'CourseStudyModal.tsx',
  'CourseTaskSheet.tsx',
  'PeerCompareModal.tsx',
  'CourseSearchStatsModal.tsx',
  'ScheduleExportModal.tsx',
  'CourseEditorPanel.tsx',
  'CourseExceptionForm.tsx',
  'HolidayShiftModal.tsx',
]) {
  const modalSrc = fs.readFileSync(path.join(root, 'src', 'components', modalFile), 'utf8');
  assert.doesNotMatch(
    modalSrc,
    /<GlassContainer\b|#(?:38BDF8|0EA5E9)\b|(?:bg|border|text)-(?:sky|slate)-/i,
    `${modalFile} must use Prism surfaces & semantic colorScheme tokens`,
  );
}

console.log('PASS: liquid glass & frosted optical profiles, 4-material pipeline, FlClash prism_ui AGSL & CAM16 HCT presets, Prism UI upgrades, and Android native contract verified');
