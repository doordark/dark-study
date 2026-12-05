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
    tabsLayoutSrc.includes('useTabTransition') &&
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
  !assistantScreenSrc.includes('AssistantOriginTransition') &&
    assistantScreenSrc.includes('UnifiedChatView') &&
    assistantScreenSrc.includes('usePrismTheme'),
  'AssistantScreen.tsx must use the shared stack transition with UnifiedChatView and usePrismTheme',
);
for (const assistantFile of [
  'AssistantFloatingOrb.tsx',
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

// Verify Phase 7: Native LiquidGlassView state-machine recovery & minimalMode behavioral invariants
{
  const targetInit = ktSource.slice(
    ktSource.indexOf('private class UIManagerCompatibleLiquidBlurTarget'),
    ktSource.indexOf('class LiquidGlassTargetView'),
  );
  assert.match(
    targetInit,
    /setWillNotDraw\(false\)/,
    'UIManagerCompatibleLiquidBlurTarget must clear WILL_NOT_DRAW so target.invalidate() actually triggers dispatchDraw',
  );
  assert.match(ktSource, /private var blurCaptureEnabled = false/);
  const samplingPauseFn = ktSource.slice(
    ktSource.indexOf('fun setSamplingPaused(paused: Boolean)'),
    ktSource.indexOf('fun setLensLift'),
  );
  assert.match(
    samplingPauseFn,
    /if \(!isAttachedToWindow \|\| lensAsleep \|\| !isShown \|\| windowVisibility != View\.VISIBLE\)\s*\{\s*needsWakeRefresh = true\s*return\s*\}/,
    'setSamplingPaused(false) while hidden/unshown must record needsWakeRefresh before returning',
  );
  assert.match(
    samplingPauseFn,
    /target\.drawGeneration == 0 \|\| target\.drawGeneration != pausedTargetGeneration/,
    'setSamplingPaused(false) must refresh BlurTarget when drawGeneration is still 0',
  );
  assert.match(
    samplingPauseFn,
    /structuralDirty \|\| !blurCaptureEnabled/,
    'setSamplingPaused(false) must reconfigure when blurCaptureEnabled was disabled while hidden',
  );
  assert.match(
    visibilityRefresh,
    /configuredTarget != null \|\| configuredSharpTarget != null \|\| preset != "lens"/,
    'onVisibilityAggregated(true) must bind & configure even if initial mount was paused/unbound',
  );
  assert.match(
    ktSource.slice(ktSource.indexOf('fun setBlurTargetId'), ktSource.indexOf('internal inline fun updateRenderFloat')),
    /if \(resolved === existing\)\s*\{\s*if \(blurCaptureEnabled/,
    'setBlurTargetId must not short-circuit before blurCaptureEnabled is active on a sized target',
  );
  assert.match(
    ktSource.slice(ktSource.indexOf('fun syncGlassState()'), ktSource.indexOf('override fun onAttachedToWindow')),
    /if \(blurCaptureEnabled && !structuralDirty && !renderEffectDirty\)/,
    'syncGlassState must still apply theme/structural updates while samplingPaused is true',
  );
  assert.match(
    ktSource.slice(ktSource.indexOf('fun syncGlassState()'), ktSource.indexOf('override fun onAttachedToWindow')),
    /syncPausedSnapshot\(\)/,
    'syncGlassState must resync pausedTargetGeneration after updating while samplingPaused so Back does not double-invalidate',
  );
  assert.match(
    ktSource.slice(ktSource.indexOf('private fun ensureSharpBlur'), ktSource.indexOf('private fun schedulePostBindRefresh')),
    /if \(configuredSharpTarget != null\)\s*\{\s*sharpBlurView\.setBlurAutoUpdate\(false\)\s*\}[\s\S]+?if \(configuredTarget != null\)\s*\{\s*blurView\.setBlurAutoUpdate\(false\)\s*\}/,
    'ensureSharpBlur/ensurePrimaryBlur must detach previous RenderNodeBlurController OnPreDrawListener before setupWith',
  );
  assert.match(
    targetInit,
    /LiquidGlassView\.clearPendingTargetInvalidate\(this\)/,
    'UIManagerCompatibleLiquidBlurTarget must clear pendingTargets on dispatchDraw and detach',
  );
  assert.match(
    ktSource.slice(ktSource.indexOf('private fun requestTargetInvalidate'), ktSource.indexOf('private const val LENS_SHELL_AGSL')),
    /target\.post\s*\{\s*pendingTargets\.remove\(target\)\s*\}/,
    'requestTargetInvalidate must clear pendingTargets before next-frame postOnAnimation callbacks',
  );
  assert.match(
    capturePreDraw,
    /if \(sharpBlurView\.visibility == View\.VISIBLE\) sharpBlurView\.invalidate\(\)/,
    'capturePreDraw must also invalidate sharpBlurView for two-stage pill surfaces',
  );
  assert.doesNotMatch(
    tabsLayoutSrc,
    /samplingPaused=\{[^}]*from !== null/,
    '(tabs)/_layout.tsx must not freeze incoming tab sampling during 190ms slide or trigger a post-transition invalidation storm',
  );
  assert.match(ktSource, /private fun hasValidChildBounds\(\)/);
  assert.match(ktSource, /private fun syncChildBlurBounds\(\)/);
  assert.match(ktSource, /private fun hasValidCapturedFrame\(/);
  assert.match(
    samplingPauseFn,
    /val missingValidCapture = !hasValidCapturedFrame\(target\)[\s\S]+?shouldInvalidate = needsWakeRefresh \|\| targetRedrew \|\| effectNeedsUpdate \|\|\s*missingValidCapture[\s\S]+?missingValidCapture \|\|[\s\S]+?requestTargetInvalidate\(target\)/,
    'setSamplingPaused(false) must detect uncaptured paused mounts and refresh target/child bounds on wake',
  );
  assert.match(
    ktSource.slice(ktSource.indexOf('fun syncGlassState()'), ktSource.indexOf('override fun onAttachedToWindow')),
    /if \(!hasValidCapturedFrame\(\)\)\s*\{\s*needsWakeRefresh = true\s*\}[\s\S]+?if \(hasValidCapturedFrame\(\)\)\s*\{\s*needsWakeRefresh = false\s*syncPausedSnapshot\(\)\s*\}\s*else\s*\{\s*needsWakeRefresh = true\s*\}/,
    'syncGlassState must not clear needsWakeRefresh or stamp paused snapshot before a valid frame is drawn',
  );
  assert.match(
    ktSource.slice(ktSource.indexOf('private fun configureBlurTarget()'), ktSource.indexOf('fun syncGlassState()')),
    /!hasValidCapturedFrame\(target\)[\s\S]+?requestTargetInvalidate\(target\)/,
    'configureBlurTarget must refresh sized targets when no valid frame has been captured yet',
  );
  assert.match(
    ktSource.slice(ktSource.indexOf('private fun runPostBindRefresh()'), ktSource.indexOf('// Underlying sharp capture layer')),
    /!hasValidCapturedFrame\(target\)[\s\S]+?requestTargetInvalidate\(target\)/,
    'runPostBindRefresh must refresh sized targets when no valid frame has been captured yet',
  );
  assert.match(
    visibilityRefresh,
    /!hasValidCapturedFrame\(\)[\s\S]+?schedulePostBindRefresh\(force = true\)/,
    'onVisibilityAggregated(true) must schedule wake refresh if the view became visible without a valid frame capture',
  );
  assert.match(
    ktSource.slice(ktSource.indexOf('private fun findNearestBlurTarget()'), ktSource.indexOf('private fun resolveBlurTarget')),
    /depth < 48/,
    'findNearestBlurTarget depth limit must cover deeply nested TabPage CourseCard trees',
  );
  assert.match(
    dockSrc,
    /refreshToken=\{refreshToken\}/,
    'PrismNavigationDock must forward refreshToken to pill PrismLiquidGlass surfaces',
  );
  assert.match(
    tabsLayoutSrc,
    /refreshToken=\{dockRefreshToken\}/,
    '(tabs)/_layout.tsx must pass dockRefreshToken to PrismNavigationDock for post-transition and minimalMode wake refraction',
  );

  // Behavioral evaluation of minimalMode across Prism surfaces, CourseCard (all 4 materials), EmptySlotCard, GradeRowCard & ThemeLivePreview
  const lightScheme = generatePrismColorScheme({ seedColor: '#007AFF', brightness: 'light', style: 'vivid' });
  const darkScheme = generatePrismColorScheme({ seedColor: '#007AFF', brightness: 'dark', style: 'vivid' });
  const mockState = {
    minimalMode: false,
    liquidGlassMode: 'ultra',
    material: 'prism',
    showCourseAccentBar: true,
    backgroundMode: 'gradient',
    backgroundTint: 'sky',
    backgroundEffect: 'aurora',
    backgroundImage: null,
    backgroundDim: 0.18,
    floatingNavBar: true,
    tabAnimation: 'slide',
    surfaceLevel: 'page',
    inSheet: false,
    hasTarget: true,
    isDark: false,
  };
  const jsx = (type, props, key) => ({ type, props: key !== undefined ? { ...props, key } : (props || {}) });
  const flattenStyle = (style) => {
    const out = {};
    const visit = (item) => {
      if (!item || typeof item !== 'object') return;
      if (Array.isArray(item)) item.forEach(visit);
      else Object.assign(out, item);
    };
    visit(style);
    return out;
  };
  const uiLoad = require('./load-project-ts.cjs')({
    react: {
      createElement: (type, props, ...children) => ({
        type,
        props: { ...(props || {}), children: children.length <= 1 ? children[0] : children },
      }),
      Fragment: 'Fragment',
      Children: { toArray: (c) => (Array.isArray(c) ? c : c != null ? [c] : []) },
      memo: (fn) => fn,
      useMemo: (fn) => fn(),
      useCallback: (fn) => fn,
      useState: (init) => [typeof init === 'function' ? init() : init, () => {}],
      useRef: (init) => ({ current: init }),
      useEffect: () => {},
      useLayoutEffect: () => {},
      useId: () => 'test-id',
      createContext: (def) => ({ _currentValue: def, Provider: 'Provider' }),
      useContext: (ctx) => ctx._currentValue,
    },
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
    'react-native': {
      Platform: { OS: 'android', Version: 35, select: (o) => o.android ?? o.default },
      StyleSheet: {
        create: (s) => s,
        hairlineWidth: 0.5,
        absoluteFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
      },
      View: 'View',
      Text: 'Text',
      Pressable: 'Pressable',
      Image: 'Image',
      ActivityIndicator: 'ActivityIndicator',
      useWindowDimensions: () => ({ width: 392, height: 844 }),
      processColor: () => 0xff007aff,
    },
    'react-native-reanimated': {
      __esModule: true,
      default: {
        View: 'Animated.View',
        createAnimatedComponent: (c) => c,
      },
      View: 'Animated.View',
      createAnimatedComponent: (c) => c,
      Easing: {
        out: (fn) => fn,
        inOut: (fn) => fn,
        cubic: (t) => t,
        quad: (t) => t,
        sin: (t) => t,
      },
      FadeInDown: { delay: () => ({ duration: () => ({ easing: () => ({}) }) }) },
      cancelAnimation: () => {},
      runOnJS: (fn) => fn,
      useAnimatedProps: (fn) => fn(),
      useAnimatedStyle: (fn) => fn(),
      useDerivedValue: (fn) => ({ get: fn, value: fn() }),
      useReducedMotion: () => false,
      useSharedValue: (v) => ({ value: v, get: () => v, set: () => {} }),
      withDelay: (_d, v) => v,
      withRepeat: (v) => v,
      withSequence: (v) => v,
      withSpring: (v) => v,
      withTiming: (v) => v,
    },
    'react-native-gesture-handler': (() => {
      const makeGesture = () => {
        const g = new Proxy({}, { get: () => () => g });
        return g;
      };
      return {
        Gesture: {
          Tap: makeGesture,
          LongPress: makeGesture,
          Pan: makeGesture,
          Race: () => ({}),
        },
        GestureDetector: ({ children }) => children,
      };
    })(),
    'react-native-safe-area-context': {
      useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
    },
    'expo-blur': { BlurView: 'BlurView', BlurTargetView: 'BlurTargetView' },
    'expo-linear-gradient': { LinearGradient: 'LinearGradient' },
    '@expo/vector-icons/Ionicons': Object.assign(function Ionicons() { return null; }, { glyphMap: {} }),
    '@/components/LiquidGlassNative': {
      NativeLiquidGlassView: 'NativeLiquidGlassView',
      NativeDockContentLensView: 'NativeDockContentLensView',
      supportsNativeLiquidGlassPause: true,
      hasNativeLiquidGlass: true,
      hasAgslLiquidGlass: true,
    },
    '@/components/prism/GlassTargetContext': {
      useGlassTarget: () => (mockState.hasTarget ? { current: {} } : undefined),
      useGlassTargetId: () => (mockState.hasTarget ? 101 : undefined),
      useGlassSamplingPaused: () => false,
      useGlassSamplingHidden: () => false,
      GlassTargetProvider: ({ children }) => children,
    },
    '@/hooks/useReducedTransparency': { useReducedTransparency: () => false },
    '@/hooks/useAnimationActive': { useAnimationActive: () => false },
    '@/services/soundEffects': { playSfx: () => {} },
    '@/utils/haptics': { tapHaptic: () => {}, selectHaptic: () => {}, thumpHaptic: () => {} },
    '@/components/WhaleSummonFX': { reportWhaleDockOrigin: () => {}, triggerWhaleWave: () => {} },
    '@/components/AmbientCraft': { AmbientCraftModal: 'AmbientCraftModal' },
    '@/components/GlassContainer': { GlassContainer: 'GlassContainer' },
    '@/components/Collapse': {
      CollapseViewport: 'CollapseViewport',
      SHEET_CLOSE_DURATION: 180,
      SHEET_OPEN_DURATION: 220,
      SHEET_EASING: (t) => t,
    },
    'react-native-worklets': { scheduleOnRN: (fn) => fn, scheduleOnUI: (fn) => fn() },
    '@/components/prism': {
      get PrismCard() {
        return PrismCard;
      },
      SelectionBadge: 'SelectionBadge',
      getDockBottomClearance: () => 96,
    },
    '@/store/useSettings': {
      useSettings: (sel) => sel(mockState),
    },
    '@/store/useWhaleMemory': { useWhaleMemory: (sel) => sel({ active: false }) },
    '@/store/useWhalePet': { useWhalePet: (sel) => sel({ visible: false }) },
    '@/theme/PrismThemeProvider': {
      SurfaceScope: ({ children }) => children,
      useIsInSheet: () => mockState.inSheet,
      useSurfaceLevel: () => mockState.surfaceLevel,
      useRaisedSurfaceLevel: () => 'card',
      useScaledFont: (s) => s,
      usePrismTheme: () => ({
        brightness: mockState.isDark ? 'dark' : 'light',
        isDark: mockState.isDark,
        colorScheme: mockState.isDark ? darkScheme : lightScheme,
        elevatedColorScheme: mockState.isDark ? darkScheme : lightScheme,
        liquidGlassMode: mockState.liquidGlassMode,
        minimalMode: mockState.minimalMode,
        backgroundMode: mockState.backgroundMode,
        floatingNavBar: mockState.floatingNavBar,
        tabAnimation: mockState.tabAnimation,
      }),
    },
  });

  const {
    PrismLiquidGlass,
    usePrismCardSurface,
    usePrismSurfaceFill,
    usePrismNestedFill,
  } = uiLoad('src/components/prism/PrismLiquidGlass.tsx');
  const { PrismCard } = uiLoad('src/components/prism/PrismCard.tsx');
  const { PrismListGroup } = uiLoad('src/components/prism/PrismListGroup.tsx');
  const { PrismPill } = uiLoad('src/components/prism/PrismPill.tsx');
  const { PrismButton } = uiLoad('src/components/prism/PrismButton.tsx');
  const { PrismNavigationDock } = uiLoad('src/components/prism/PrismNavigationDock.tsx');
  const { CourseCard, EmptySlotCard } = uiLoad('src/components/CourseCard.tsx');
  const { GradeRowCard } = uiLoad('src/components/grades/GradeRowCard.tsx');
  const { ThemeLivePreview } = uiLoad('src/components/prism/ThemeLivePreview.tsx');

  const findNodes = (node, pred, out = []) => {
    if (!node || typeof node !== 'object') return out;
    if (Array.isArray(node)) {
      node.forEach((n) => findNodes(n, pred, out));
      return out;
    }
    if (pred(node)) out.push(node);
    if (typeof node.type === 'function' && node.type !== PrismLiquidGlass) {
      try {
        findNodes(node.type(node.props || {}), pred, out);
      } catch {
        // Ignore components requiring unmocked internals
      }
    } else if (node.props?.children) {
      const ch = typeof node.props.children === 'function' ? node.props.children({ pressed: false }) : node.props.children;
      findNodes(ch, pred, out);
    }
    return out;
  };

  // 1) Default mode (minimalMode = false, ultra): page surfaces & dock mount PrismLiquidGlass
  assert.equal(usePrismCardSurface().useGlass, true);
  assert.equal(usePrismCardSurface().minimal, false);
  const defaultPill = PrismPill({ children: 'pill' });
  assert.equal(findNodes(defaultPill, (n) => n.type === PrismLiquidGlass).length, 1, 'default PrismPill mounts PrismLiquidGlass');
  const defaultGlassBtn = PrismButton({ icon: 'chevron-back', variant: 'glass', size: 'bar', onPress: () => {} });
  assert.equal(findNodes(defaultGlassBtn, (n) => n.type === PrismLiquidGlass).length, 1, 'default page glass PrismButton mounts PrismLiquidGlass');
  const defaultGroup = PrismListGroup({ header: '偏好与管理', children: ['r1', 'r2'] });
  assert.equal(findNodes(defaultGroup, (n) => n.type === PrismLiquidGlass).length, 1, 'default PrismListGroup mounts PrismLiquidGlass');
  const sampleDestinations = [
    { key: 'index', label: '课表', icon: 'calendar-outline', selectedIcon: 'calendar' },
    { key: 'settings', label: '设置', icon: 'options-outline', selectedIcon: 'options' },
  ];
  const defaultDock = PrismNavigationDock({ destinations: sampleDestinations, selectedIndex: 0, onSelect: () => {}, refreshToken: 2 });
  const defaultDockPills = findNodes(defaultDock, (n) => n.type === PrismLiquidGlass && n.props.preset === 'pill');
  assert.ok(
    defaultDockPills.length === 1 && defaultDockPills[0].props.refreshToken === 2,
    'default floating PrismNavigationDock mounts pill PrismLiquidGlass and forwards refreshToken',
  );

  // 2) minimalMode = true: top-level page surfaces & dock become frameless transparent with zero elevation artifacts
  mockState.minimalMode = true;
  const minSurface = usePrismCardSurface();
  assert.equal(minSurface.useGlass, false);
  assert.equal(minSurface.minimal, true);
  assert.equal(minSurface.fallbackStyle.backgroundColor, 'transparent');
  const minGroup = PrismListGroup({ header: '偏好与管理', children: ['r1', 'r2'] });
  assert.equal(findNodes(minGroup, (n) => n.type === PrismLiquidGlass).length, 0, 'minimalMode PrismListGroup skips PrismLiquidGlass');
  const minFloatingDock = PrismNavigationDock({ destinations: sampleDestinations, selectedIndex: 0, onSelect: () => {}, refreshToken: 3 });
  assert.equal(
    findNodes(minFloatingDock, (n) => n.type === PrismLiquidGlass && n.props.preset === 'pill').length,
    0,
    'minimalMode floating PrismNavigationDock skips pill PrismLiquidGlass',
  );
  const minAttachedDock = PrismNavigationDock({ destinations: sampleDestinations, selectedIndex: 0, floating: false, onSelect: () => {} });
  assert.equal(
    findNodes(minAttachedDock, (n) => n.type === PrismLiquidGlass && n.props.preset === 'pill').length,
    0,
    'minimalMode attached PrismNavigationDock skips pill PrismLiquidGlass',
  );

  const minShadowCard = PrismCard({ shadow: true, children: 'tile' });
  const minCardStyle = flattenStyle(minShadowCard.props.style);
  assert.equal(minCardStyle.backgroundColor, 'transparent');
  assert.equal(minCardStyle.elevation, undefined, 'minimalMode PrismCard must omit Android elevation on transparent surface');
  assert.equal(minCardStyle.borderWidth, undefined, 'minimalMode PrismCard must omit card border');

  // Error, filled selection, explicit fill, nested, and inSheet cards preserve legible surfaces
  const errCardStyle = flattenStyle(PrismCard({ isError: true, children: 'err' }).props.style);
  assert.equal(errCardStyle.backgroundColor, lightScheme.errorContainer);
  const selCardStyle = flattenStyle(PrismCard({ isSelected: true, fillsSelection: true, children: 'sel' }).props.style);
  assert.equal(selCardStyle.backgroundColor, lightScheme.primary);

  mockState.inSheet = true;
  assert.notEqual(usePrismCardSurface().fallbackStyle.backgroundColor, 'transparent', 'inSheet cards must stay legible in minimalMode');
  const sheetPillStyle = flattenStyle(PrismPill({ children: 'sheet-pill' }).props.style);
  assert.ok(sheetPillStyle.backgroundColor && sheetPillStyle.backgroundColor !== 'transparent', 'inSheet PrismPill retains nested fill');
  mockState.inSheet = false;

  const minPill = PrismPill({ children: 'page-pill' });
  assert.equal(findNodes(minPill, (n) => n.type === PrismLiquidGlass).length, 0, 'minimalMode page PrismPill skips PrismLiquidGlass');
  assert.equal(flattenStyle(minPill.props.style).backgroundColor, undefined, 'minimalMode page PrismPill is frameless');
  const minGlassBtn = PrismButton({ icon: 'chevron-back', variant: 'glass', size: 'bar', onPress: () => {} });
  assert.equal(findNodes(minGlassBtn, (n) => n.type === PrismLiquidGlass).length, 0, 'minimalMode page glass PrismButton skips PrismLiquidGlass');
  assert.equal(flattenStyle(minGlassBtn.props.style).backgroundColor, 'transparent', 'minimalMode page glass PrismButton is frameless transparent');
  const tintedGlassBtn = PrismButton({ label: '保存', variant: 'glass', tintColor: lightScheme.primary, onPress: () => {} });
  assert.equal(findNodes(tintedGlassBtn, (n) => n.type === PrismLiquidGlass).length, 1, 'tinted glass PrismButton preserves tinted surface');

  // Nested fills stay translucent in minimalMode even when liquidGlassMode === 'none'
  mockState.liquidGlassMode = 'none';
  assert.match(usePrismSurfaceFill('block'), /^rgba\(/);
  assert.match(usePrismNestedFill('block'), /^rgba\(/);

  // EmptySlotCard omits dashed outline in minimalMode even when liquidGlassMode === 'none'
  const emptyCardTree = EmptySlotCard({ label: '空闲' });
  const emptyPrismCards = findNodes(emptyCardTree, (n) => n.type === PrismCard);
  assert.equal(emptyPrismCards.length, 1);
  assert.equal(emptyPrismCards[0].props.style, undefined, 'minimalMode EmptySlotCard must omit dashed outline');

  // CourseCard across all 4 materials in minimalMode skips PrismLiquidGlass, GlassContainer, and opaque flat PrismCard
  const sampleCourse = {
    id: 'c1', name: '离散数学', teacher: '王老师', classroom: '计C403',
    weekday: 5, startPeriod: 6, endPeriod: 7, weeks: [1, 2, 3], color: 'violet',
  };
  const samplePeriods = Array.from({ length: 8 }, (_, idx) => ({
    index: idx + 1, startTime: '08:00', endTime: '08:45',
  }));
  mockState.liquidGlassMode = 'ultra';
  for (const mat of ['prism', 'glass', 'frosted', 'flat']) {
    mockState.material = mat;
    const tree = CourseCard({ course: sampleCourse, periods: samplePeriods, active: true });
    assert.equal(findNodes(tree, (n) => n.type === PrismLiquidGlass).length, 0, `minimalMode CourseCard (${mat}) must skip PrismLiquidGlass`);
    assert.equal(findNodes(tree, (n) => n.type === 'GlassContainer').length, 0, `minimalMode CourseCard (${mat}) must skip GlassContainer`);
    assert.equal(findNodes(tree, (n) => n.type === PrismCard).length, 0, `minimalMode CourseCard (${mat}) must skip opaque flat PrismCard`);
  }

  // GradeRowCard in minimalMode uses frameless transparent shell
  const gradeTree = GradeRowCard({
    grade: { id: 'g1', name: '高等数学', credit: 4, score: '95', scoreType: 'numeric', gpa: 4.0, typeId: 'req', yearId: 'y1', semester: 'fall' },
    typeLabel: '必修',
    termLabel: '大一上',
    included: true,
    isOverridden: false,
    selectMode: false,
    selected: false,
    onPressEdit: () => {},
    onToggleSelect: () => {},
    onLongPressSelect: () => {},
  });
  const gradeStyle = flattenStyle(gradeTree.props.style);
  assert.equal(gradeStyle.backgroundColor, 'transparent');
  assert.equal(gradeStyle.borderTopWidth, 0);
  assert.equal(gradeStyle.borderBottomWidth, 0);

  // ThemeLivePreview in minimalMode renders transparent card/pill/bar while preserving legible edit sheet
  const previewTree = ThemeLivePreview();
  const previewViews = findNodes(previewTree, (n) => n.type === 'View');
  assert.ok(
    previewViews.some((v) => flattenStyle(v.props.style).backgroundColor === 'transparent'),
    'minimalMode ThemeLivePreview must render transparent mini surfaces',
  );
  assert.match(settingsScreenSource, /accessibilityLabel="极简模式"/, 'AppearanceSettings must expose the 极简模式 switch');
}

console.log('PASS: liquid glass & frosted optical profiles, 4-material pipeline, FlClash prism_ui AGSL & CAM16 HCT presets, Prism UI upgrades, minimalMode surfaces, and Android native contract verified');
