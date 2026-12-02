# 任务目标：将底部导航栏液态玻璃重构为 100% FlClash（`prism_ui`）同款「经过部位逐像素变色 + 双态立体透镜」效果

请严格按以下技术规格修改当前 Expo / React Native（Android + iOS）仓库代码，彻底解决底栏液态玻璃拖拽/切换时存在的以下问题：

1. **吞字死区 Bug**：透镜滑过相邻 Tab（如「设置」「编辑」）时，被遮住的半边图标与文字直接消失。
   - **根因**：`modules/liquid-glass/android/src/main/java/expo/modules/liquidglass/DockContentLensView.kt` 中先以整个透镜中心 `lensCenter` 为原点做 `local / (1.0 + 0.16 * lift)` 放大采样，又叠加 `source -= normal * (10.0 * density * lift * edge * edge)` 向内硬拉，在透镜外圈制造了约 `17dp` 的采样死区，导致滑到边缘 Tab 时向内采样到 Tab 间空白缝隙（`alpha == 0`）。
2. **红/紫/青霓虹色斑 Bug**：透镜边缘对文字/图标做色散时产生刺眼的红/紫/青霓虹糊块。
   - **根因**：`DockContentLensView.kt` 把单通道透明度 `a` 直接填进了 RGB（`half3(red, alpha, blue)`），抛弃了主题色 `inkColor`，再加上边缘大跨度拉伸导致严重偏色。
3. **静止态与抬升态未分离**：静止停在某 Tab 时背景透镜全强度常驻，未对齐 FlClash 的「静止柔色胶囊底托（`_Lens`）↔ 按压/拖动/切换时吹起透明立体玻璃气泡（`_GlassLens`）」双态过渡，且 `prismGlassStyles.ts` 中 `lens` 预设错误开启了 `blur: 2.5`、`lensZoom: 1.15` 而缺失 `endShade / dispersion / hairline`。
4. **图标割裂与点击抬升不足**：拖拽经过其他 Tab 时因「当前页实心 / 未选中页线框」导致视觉割裂，且点击切换时 `lift` 仅抬到 `0.55`；`DockContentLensView` 无外扩留白，抬升 `8dp` 时容易上下被裁切。
5. **降级路径不一致**：iOS / Android 12 降级路径（`DockItemLensFallback`）目前是整项中心 `interpolateColor` 变色，无法呈现「经过部位逐像素变色」。

---

## 核心设计规格（已确认，严禁擅自更改方向）

1. **100% 对齐 FlClash (`chen08209/prism_ui`) 视觉与光学分层**：
   - **经过变色**：胶囊外保持 `inactiveTint` 原色、1.0x 原位；胶囊内精准逐像素染为 `colorScheme.primary`（暗色模式在抬升态同步提亮 `1 + 0.33 * lift`）。
   - **放大中心**：放大 `1 + 0.16 * lift` 必须围绕**每个 Tab 槽位自身的中心点**，绝不允许围绕 `lensCenter` 缩放。
   - **档位差异**：
     - `standard` 档：内容层**纯净零扭曲、零色散**，只做精准胶囊切分变色 + 单项中心微放大；背景透镜无色散、无边缘微霜。
     - `ultra` 档：内容层仅在最外圈做**温和的圆弧剖面折弯**（`1 - sqrt(1 - rise^2)`，最大弯折深度严格控制在 `5.0dp` 以内，彻底避免吞字死区）+ **基于主题色 `inkColor.rgb` 的克制光学色散**（严禁把原始 alpha 直接填进 RGB 通道）。
2. **静止态 / 抬升态双态过渡（对齐 FlClash `_Lens` + `_GlassLens`）**：
   - **静止态（`lift == 0`）**：
     - 显示柔和半透明胶囊底托（使用 `src/theme/hct.ts` 的 `hexToHct(colorScheme.secondary)` 与 `hctToHex(hue, chroma, isDark ? 4 : 90)`，透明度 `0.85`；当 `liquidGlassMode === "none"` 时保持原无玻璃浅色托盘）。
     - 背景透明玻璃透镜 `_GlassLens` 在 `lift <= 0.001` 时完全隐藏且**暂停 BlurView 自动更新**（静止态零玻璃硬边、零额外 GPU 采集开销）。
   - **抬升/拖拽/点击切换态（`lift: 0 → 1 → 0`）**：
     - 底托透明度按 `1 - lift` 淡出。
     - 背景透明玻璃透镜按 `lift` 从 `0 → 1` 平滑渐入光学强度（对应 FlClash `LiquidGlassStyle.lens.scale(lift)`：`tint: transparent, blur: 0, refractionDepth: -4.3 * lift, bevel: 5.5, rimStrength: (dark ? 0.3 : 0.6) * lift, rimWidth: 1.1, endShade: 0.045 * lift, dispersion: (ultra ? 6.5 : 0) * lift, rimBlur: (ultra ? 1.5 : 0) * lift, hairline: 0.42 * lift, brightness: 1 + (dark ? 0.33 : 0) * lift, lensZoom: 1.0`）。
     - 松手或切换到位后，`lift` 平滑回落至 `0`，气泡无缝收回为静止底托。
3. **图标统一形态与点击切换完整抬升动画**：
   - 统一底栏图标形态（与 FlClash `GlyphIcon(fill: 1)` 一致）：在玻璃启用态下所有 5 个 Tab 统一渲染 `dest.selectedIcon ?? dest.icon`（统一实心几何，消除“拖走气泡后旧 Tab 仍孤零零保持实心加粗”的割裂感）。
   - 点击切换 Tab（非拖拽）时，`lift` 改为完整抬升 `1.0` 并在切换过渡末段平滑落回 `0`（`withSequence(withTiming(1, { duration: 90, easing: Easing.out(Easing.quad) }), withDelay(130, withSpring(0, LIFT_SPRING)))`），让点击切换也能看到完整流畅的气泡划过变色效果。
4. **全平台一致体验**：
   - Android 13+（API 33+）：原生 Kotlin AGSL `DockContentLensView` + `LiquidGlassView`（含 UI 线程驱动 `lensLift` 的高性能快速路径）。
   - iOS & Android 12（API 31–32）及无原生内容透镜环境：使用纯 Reanimated **双层反向平移胶囊裁剪（Dual-Layer Counter-Translated Overflow Clip）**，实现完全一致的「经过部位逐像素变色」且通过重叠加权避免双影重影。

---

## 逐文件改造清单（共 6 个文件，严格按顺序执行）

### 文件 1：`modules/liquid-glass/android/src/main/java/expo/modules/liquidglass/DockContentLensView.kt`

重写 `DockContentLensView` 及其 AGSL 着色器 `DOCK_CONTENT_AGSL`：

1. **新增属性与布局防裁切**：
   - 在 `init` 中设置 `clipChildren = false` 与 `clipToPadding = false`。
   - 保留 `lensFrame: FloatArray?`（5 元组：`[leftDp, topDp, widthDp, heightDp, lift]`，坐标位于 `track` 内部 dp 空间）。
   - 新增 `slotGeometry: FloatArray?`（5 元组：`[firstCenterDp, pitchDp, slotCount, trackHeightDp, bleedDp]`）：
     - `bleedDp` 默认为 `16f`（`DockContentLensView` 四周向外扩 `16dp` 留白，防止 `lift = 1` 时透镜上下各超出 `8dp` 或左右橡皮筋过拖被 Android `RenderEffect` 裁剪）。
   - 新增 `isDark: Boolean = false`（用于在抬升态按 FlClash 规则应用暗色提亮 `contentBrightness = 1f + (if (isDark) 0.33f else 0f) * lift`）。
   - 保留 `inkColor: Int = Color.WHITE`、`dispersionEnabled: Boolean = false`（作为 `ultra` 档 `warpEnabled` 开关：`standard` 为 `false`，`ultra` 为 `true`）。
2. **关键 AGSL 着色器公式（必须严格实现以下数学逻辑）**：
   ```glsl
   uniform shader artwork;
   uniform float2 lensCenterDp;   // (left + width/2, top + height/2) in track dp
   uniform float2 lensHalfDp;     // (width/2, height/2) in track dp
   uniform float4 slotMetrics;    // (firstCenterDp, pitchDp, slotCount, trackHeightDp)
   uniform float bleedDp;         // view overscan padding in dp (e.g. 16.0)
   uniform float density;
   uniform float lift;            // 0..1
   uniform float warpEnabled;     // 0.0 = standard (pure), 1.0 = ultra (bevel + dispersion)
   uniform float contentBrightness; // 1.0 (light) or 1.0 + 0.33 * lift (dark)
   layout(color) uniform half4 inkColor;

   half4 main(float2 xy) {
     float invDensity = 1.0 / max(density, 1.0);
     float2 ptDp = xy * invDensity - float2(bleedDp, bleedDp);

     // 1) 胶囊精确 SDF（track dp 空间）
     float2 localDp = ptDp - lensCenterDp;
     float radiusDp = max(min(lensHalfDp.x, lensHalfDp.y), 0.5);
     float2 segDp = max(lensHalfDp - float2(radiusDp), float2(0.0));
     float2 radialDp = localDp - clamp(localDp, -segDp, segDp);
     float radialLen = length(radialDp);
     float insetDp = radiusDp - radialLen;

     float aaDp = 0.65 * invDensity;
     float inside = smoothstep(-aaDp, aaDp, insetDp);
     if (inside <= 0.001) {
       return artwork.eval(xy);
     }

     // 2) 归属到当前像素所在的 Tab 槽位，并以该 Tab 自身中心做放大（彻底根除吞字死区）
     float firstCenterDp = slotMetrics.x;
     float pitchDp = slotMetrics.y;
     float maxSlot = max(slotMetrics.z - 1.0, 0.0);
     float trackCenterY = slotMetrics.w * 0.5;

     float slotIdx = (pitchDp > 0.001)
       ? clamp(floor((ptDp.x - firstCenterDp) / pitchDp + 0.5), 0.0, maxSlot)
       : 0.0;
     float2 itemCenterDp = float2(firstCenterDp + slotIdx * pitchDp, trackCenterY);
     float mag = 1.0 + 0.16 * lift;
     float2 sampleDp = itemCenterDp + (ptDp - itemCenterDp) / mag;

     // 3) Ultra 档圆弧斜边微折弯（FlClash 1 - sqrt(1 - rise^2)，上限 5.0dp，绝不跨槽串字）
     float2 normal = radialDp / max(radialLen, 0.001);
     if (warpEnabled > 0.5 && lift > 0.001) {
       float bevelDp = max(min(10.0, radiusDp * 0.5), 0.001);
       float rise = 1.0 - clamp(insetDp / bevelDp, 0.0, 1.0);
       float bendDp = min(5.0 * lift, radiusDp * 0.35) * (1.0 - sqrt(max(1.0 - rise * rise, 0.0)));
       float2 bentDp = sampleDp - normal * bendDp;
       // 限制在当前槽位左右半格内，避免极端边缘把相邻 Tab 的像素拉进来产生鬼影
       if (pitchDp > 0.001) {
         float cellMinX = itemCenterDp.x - pitchDp * 0.5;
         float cellMaxX = itemCenterDp.x + pitchDp * 0.5;
         bentDp.x = clamp(bentDp.x, cellMinX, cellMaxX);
       }
       sampleDp = bentDp;
     }

     float2 sourcePx = (sampleDp + float2(bleedDp, bleedDp)) * density;
     half alpha = artwork.eval(sourcePx).a;
     half3 tintedRgb = clamp(inkColor.rgb * half(contentBrightness), half3(0.0), half3(1.0));
     half4 ink = half4(tintedRgb * alpha, alpha);

     // 4) Ultra 档基于主题色 RGB 的克制色散（对齐 FlClash liquid_glass.frag，且严格满足预乘 alpha）
     if (warpEnabled > 0.5 && lift > 0.001 && insetDp < 10.0) {
       float2 partDp = normal.yx * (0.5 * 3.6 * lift)
         * (0.6 + 0.4 * abs(normal.y) * max(1.0 - insetDp / 7.0, 0.0))
         * (1.0 - smoothstep(7.0, 10.0, insetDp));
       float2 partPx = partDp * density;
       half aR = artwork.eval(sourcePx + partPx).a;
       half aB = artwork.eval(sourcePx - partPx).a;
       half cov = max(alpha, max(aR, aB));
       half3 dispRgb = min(
         half3(tintedRgb.r * aR, tintedRgb.g * alpha, tintedRgb.b * aB),
         half3(cov)
       );
       ink = half4(dispRgb, cov);
     }

     if (inside >= 0.999) {
       return ink;
     }
     return mix(artwork.eval(xy), ink, half(inside));
   }
   ```
3. **注意**：在 `updateLens()` 中校验 `frame != null && frame.size == 5` 以及 `slotGeometry`（为空时安全回退为单槽居中），设置所有 uniform 后调用 `setRenderEffect(RenderEffect.createRuntimeShaderEffect(effectShader, "artwork"))`。

---

### 文件 2：`modules/liquid-glass/android/src/main/java/expo/modules/liquidglass/LiquidGlassModule.kt`

1. **在 `View(DockContentLensView::class)` 中补充新 Props**：
   - `Prop("slotGeometry") { view: DockContentLensView, geo: FloatArray? -> view.slotGeometry = geo }`
   - `Prop("isDark") { view: DockContentLensView, dark: Boolean -> view.isDark = dark }`
2. **在 `View(LiquidGlassView::class)` 中新增 `lensLift` 动画属性与高性能快速更新通道**：
   - 在 `LiquidGlassView` 中新增：
     - `internal var lensLift = 1f`（默认 `1f`，不影响非底栏的其他玻璃组件）
     - `private var structuralDirty = true`（当 `blurTargetId / allowTargetLookup / preset / qualityTier / blurRadiusDp / haze / hazeBlur / cornerRadiusDp` 等变化时置为 `true`；仅 `lensLift` 变化且未跨越 `0.001f` 休眠阈值时置为 `false`）。
   - 在 `View(LiquidGlassView::class)` 注册：
     ```kotlin
     Prop("lensLift") { view: LiquidGlassView, lift: Float ->
       view.setLensLift(lift)
     }
     ```
   - `setLensLift(lift: Float)` 实现逻辑：
     - `val clamped = lift.coerceIn(0f, 1f)`
     - 判断 `wasActive = lensLift > 0.001f` 与 `nowActive = clamped > 0.001f`。
     - 更新 `lensLift = clamped`。
     - 若 `wasActive != nowActive`，置 `structuralDirty = true`（静止时调用 `disableSharpBlur(); disablePrimaryBlur(); setRenderEffect(null); visibility = View.INVISIBLE` 省电省 GPU；抬起时恢复 `visibility = View.VISIBLE` 并重新配置 BlurTarget）。
     - 若 `nowActive` 持续为 `true`，**严禁每帧调用 `configureBlurTarget()` 或 `target.invalidate()`**！仅在 `OnViewDidUpdateProps` 中走快速路径直接调用 `applyRenderEffect()` 更新 AGSL uniform，保证 60/120fps 跟手零掉帧。
   - 在 `applyPrismAgslLiquidGlass()` 中，当 `preset == "lens"` 时按 FlClash `LiquidGlassStyle.lens.scale(lensLift)` 动态缩放 uniform：
     - `val s = if (preset == "lens") lensLift.coerceIn(0f, 1f) else 1f`
     - `effectiveRefractionDepth = refractionDepth * s`
     - `effectiveBrightness = 1f + (brightness - 1f) * s`
     - `effectiveRimStrength = rimStrength * s`
     - `effectiveEndShade = endShade * s`
     - `effectiveDispersion = effectiveDispersion * s`
     - `effectiveRimBlur = effectiveRimBlur * s`
     - `effectiveHairline = hairline * s`
     - `effectiveHairlineSide = effectiveHairlineSide * s`
     - `effectiveLensZoom = 1f + (lensZoom - 1f) * s`
     - 若 `preset == "lens" && s <= 0.001f`，直接 `setRenderEffect(null)` 并返回 `false`（配合上层透明度 `0`，确保静止态完全不绘制玻璃气泡）。
   - 在 `PRISM_LIQUID_GLASS_AGSL` 的 `if (lens)` 分支中微调光学细节以对齐 FlClash `liquid_glass.frag`：
     - 当 `lens` 且 `abs(refractionDepth) > 0.001` 时：
       ```glsl
       float zoomGain = clamp(lensZoom - 1.0, 0.0, 0.45);
       float radialFactor = smoothstep(0.0, bevelDp * 1.1, inset);
       float2 magShiftDp = pDp * (1.0 / (1.0 + zoomGain * radialFactor) - 1.0);
       // 对齐 FlClash liquid_glass.frag: smoothstep(0, bevel, inset) * (1 - smoothstep(bevel, halfMinor, inset))
       float2 bevelShiftDp = n * (-refractionDepth)
         * smoothstep(0.0, bevelDp, inset)
         * (1.0 - smoothstep(bevelDp, halfMinor, inset));
       shiftDp = magShiftDp + bevelShiftDp;
       ```
     - 当 `lens` 且 `dispersion > 0.001 && inset < kPartReach` 时，统一采用 FlClash 的 `normal.yx` 切向色散（而非沿法线纯径向偏移），并与 `PRISM_LIQUID_GLASS_AGSL` 非 lens 分支保持一致的自然色散分布。

---

### 文件 3：`src/components/LiquidGlassNative.ts`

1. 在 `NativeLiquidGlassViewProps` 中新增可选字段：
   ```ts
   lensLift?: number;
   ```
2. 在 `NativeDockContentLensProps` 中新增字段：
   ```ts
   slotGeometry?: [
     firstCenter: number,
     pitch: number,
     slotCount: number,
     trackHeight: number,
     bleed: number,
   ];
   isDark?: boolean;
   ```

---

### 文件 4：`src/components/prism/prismGlassStyles.ts`

将 `buildPresetParams` 中的 `case "lens":` 参数精确对齐 FlClash `LiquidGlassStyle.lens(colorScheme)`（位于 `chen08209/prism_ui/lib/liquid_glass.dart`）：

```ts
case "lens":
  return {
    tintHex: dark ? colorScheme.darkGlassTint : colorScheme.surfaceBright,
    tintAlpha: 0, // FlClash 原版 lens 为纯透明折射气泡（静止底托由 _Lens 层独立负责）
    contrast: 0,
    blur: 0, // 零模糊，触发 LiquidGlassView 的 sharpBlurView 纯净抓拍
    haze: 0,
    hazeBlur: 0,
    refractionDepth: -4.3, // 负值表示凸起透镜，沿法线向外读取边缘
    bevel: 5.5,
    saturation: 1,
    brightness: dark ? 1.33 : 1,
    rimStrength: dark ? 0.3 : 0.6,
    rimWidth: 1.1,
    rimTail: 0,
    rimFocus: 0,
    rimAdded: 0,
    endShade: 0.045,
    dispersion: 6.5, // resolvePrismGlassStyle 会在 standard 档自动归零
    rimBlur: 1.5,    // resolvePrismGlassStyle 会在 standard 档自动归零
    hairline: 0.42,
    hairlineSide: 0.42,
    alertShine: 0,
    lensZoom: 1.0, // 背景透镜不再额外做 1.15x 整体放大，避免与底板错位
  };
```

> **检查**：确认 `resolvePrismGlassStyle` 在 `isStandard` 时已自动将 `dispersion` 和 `rimBlur` 归零（当前代码已实现，保持即可）。同时确认 `PrismSelectionTrack.tsx` 若也用到 `preset="lens"`，它传入的 `lensLift` 默认为 `1`，不受破坏。

---

### 文件 5：`src/components/prism/PrismLiquidGlass.tsx`

让 `PrismLiquidGlass` 支持 UI 线程驱动 `lensLift`（当传入 Reanimated `SharedValue<number>` 时使用 `Animated.createAnimatedComponent(NativeLiquidGlassView)` + `useAnimatedProps`）：

1. 在 `PrismLiquidGlassProps` 新增可选属性：
   ```ts
   lensLift?: SharedValue<number>;
   ```
2. 模块顶层创建：
   ```ts
   const AnimatedNativeLiquidGlassView = NativeLiquidGlassView
     ? Animated.createAnimatedComponent(NativeLiquidGlassView)
     : null;
   ```
3. 当 `lensLift` 传入且走原生 Android 路径时，用 `useAnimatedProps` 实时下发 `{ lensLift: lensLift.get() }`（注意：不传 `lensLift` 时仍渲染普通 `NativeLiquidGlassView`，`lensLift={1}`，零额外开销）。
4. 对非 Android 13+（iOS / Android 12）的 `preset === "lens"` 降级层，同步使用 `lensLift` 控制外层透明高光壳的 `opacity`（`lift` 为 0 时完全透明，抬起时浮现清透玻璃边缘与柔和阴影）。

---

### 文件 6：`src/components/prism/PrismNavigationDock.tsx`

按以下 6 点完整改造底栏组件：

1. **常量与留白**：
   - 定义 `const LENS_BLEED = 16;`（与 `DockContentLensView` 的 `bleedDp` 严格同步）。
2. **静止态底托色（精确对齐 FlClash `_Lens`）**：
   - 从 `@/theme/hct` 引入 `hexToHct, hctToHex, rgba`。
   - 计算：
     ```ts
     const restingPlatterColor = useMemo(() => {
       if (liquidGlassMode === "none") {
         return rgba(colorScheme.primary, isDark ? 0.2 : 0.12);
       }
       const secondaryHct = hexToHct(colorScheme.secondary);
       const platterHex = hctToHex(secondaryHct.hue, secondaryHct.chroma, isDark ? 4 : 90);
       return rgba(platterHex, 0.85);
     }, [liquidGlassMode, colorScheme.primary, colorScheme.secondary, isDark]);
     ```
   - `restingPlatterStyle` 改为严格 `opacity: Math.max(0, 1 - liftVal)`（`lift = 0` 时完全展示底托，`lift = 1` 时完全淡出让位给透明液态玻璃气泡）。
3. **抬升态玻璃气泡层（`_GlassLens` 双态过渡）**：
   - 将 `<PrismLiquidGlass preset="lens" clearLens lensLift={lift} ... />` 包裹在一个独立 `<Animated.View style={[StyleSheet.absoluteFill, glassLensVisibilityStyle]}>` 中：
     - `glassLensVisibilityStyle`: `opacity: Math.min(1, liftVal / 0.15)`（`lift == 0` 时彻底不可见，刚抬起 0→0.15 瞬间平滑显形，配合原生 `lensLift` 0→1 渐进折射，零跳变），并在 `lift > 0` 时叠加 FlClash 柔和投影（`offsetY: 8, blurRadius: 5, alpha: 0.055 * (isDark ? 3 : 1) * lift`）。
4. **统一图标形态 & 点击切换完整抬升气泡**：
   - 在 `DockItemFace` 中：当 `liquidGlassMode !== "none"` 时，所有 Tab 统一使用 `const iconName = dest.selectedIcon ?? dest.icon;`（统一实心图标形态，字重统一 `"600"` 或 `"500"`），仅靠底托与玻璃透镜变色区分激活态，彻底消除拖拽过程中旧 Tab 实心、经过 Tab 线框的割裂感。（`liquidGlassMode === "none"` 时保持原行为）。
   - 在 `commitSelection` 中，当 `!reducedMotion && !fromDrag && target !== clampedIndex` 时，将点击抬升动画改为完整抬起并平滑回落：
     ```ts
     lift.set(
       withSequence(
         withTiming(1, { duration: 90, easing: Easing.out(Easing.quad) }),
         withDelay(130, withSpring(0, LIFT_SPRING)),
       ),
     );
     ```
     （确保点击非相邻 Tab 如「课表 → 设置」时，玻璃气泡完整鼓起、一路划过「成绩」「编辑」「更多」逐字变色后精准落回「设置」并收回底托）。
   - 同时在 `useEffect` 监听 `clampedIndex` 变化时，若外部路由切换触发位置变化（非拖拽），同样触发一次轻量 `lift` 脉冲（避免直接设置 `lift = 0` 压掉点击动画）。
5. **Android 13+ 原生 `AnimatedDockContentLens` 接入新 Props 与 16dp 留白容器**：
   - 构造 `slotGeometry`：
     ```ts
     const slotGeometry = useMemo<NonNullable<NativeDockContentLensProps["slotGeometry"]>>(
       () => [
         geometry.firstCenter,
         geometry.pitch,
         count,
         PRISM_DOCK_METRICS.itemHeight,
         LENS_BLEED,
       ],
       [geometry.firstCenter, geometry.pitch, count],
     );
     ```
   - 渲染结构：
     ```tsx
     <AnimatedDockContentLens
       pointerEvents="box-none"
       style={{
         position: "absolute",
         left: -LENS_BLEED,
         top: -LENS_BLEED,
         width: geometry.span + LENS_BLEED * 2,
         height: PRISM_DOCK_METRICS.itemHeight + LENS_BLEED * 2,
       }}
       animatedProps={contentLensProps}
       slotGeometry={slotGeometry}
       inkColor={inkColor}
       isDark={isDark}
       dispersionEnabled={liquidGlassMode === "ultra"}
     >
       <View
         pointerEvents="box-none"
         style={{
           position: "absolute",
           left: LENS_BLEED,
           top: LENS_BLEED,
           width: geometry.span,
           height: PRISM_DOCK_METRICS.itemHeight,
         }}
       >
         {dockItems}
       </View>
     </AnimatedDockContentLens>
     ```
   - **关键检查**：`lensFrame` 依然保持在 `track` 内部 dp 坐标系（`[cx - width/2, (itemHeight - height)/2, width, height, lift]`），由 `DockContentLensView` 内部统一通过 `bleedDp` 映射，确保与 `lensWrap` 像素级严丝合缝！
6. **iOS / Android 12 降级路径升级为「双层反向平移胶囊裁剪」逐像素变色**：
   - 移除原有按整项中心 `interpolateColor` 的 `DockItemLensFallback`（它无法切分半个字）。
   - 当 `contentLens === "fallback"` 时渲染两层：
     - **底层（Inactive Layer，承接点击事件）**：正常渲染所有 `dockItems`（颜色 `inactiveTint`，scale `1.0`）。对每个槽位计算当前图标/文字区被透镜**完全包含**的比例 `fullCover`（当槽位完全落入透镜内部且 `lift > 0` 时，平滑把底层该槽位 `opacity` 从 `1 → 0`，防止放大时底层 1.0x 灰字透出重影；半遮挡跨边界时保持 `opacity = 1`，使外部灰字与内部蓝字无缝衔接）。
     - **顶层（Active Lens-Clipped Layer，`pointerEvents="none"`，`accessibilityElementsHidden` / `importantForAccessibility="no-hide-descendants"`）**：
       - 外层 `<Animated.View style={[styles.lensClipHost, lensAnimStyle]}>`（`position: "absolute"`, `borderRadius: AppCorner.full`, `overflow: "hidden"`）。
       - 内层 `<Animated.View style={[styles.lensClipInner, counterTranslateStyle, { width: geometry.span, height: PRISM_DOCK_METRICS.itemHeight }]}>`，其中 `counterTranslateStyle` 实时计算 `transform: [{ translateX: -lensLeft }, { translateY: -lensTop }]`。
       - 内层渲染所有 `dockItems` 的纯展示副本（颜色为 `activeTint`，暗色抬升态适度提亮），且每个槽位围绕自身中心做 `scale: 1 + 0.16 * lift * fullCover`（跨边界半遮挡时 `scale ≈ 1.0` 像素对齐零错位，完全进入透镜中心时平滑放大至 `1.16x` 且底层已淡出零重影）。

---

## 实现避坑提醒（执行前必读）

1. **Android 原生代码改动需要重新编译原生包**：修改 `DockContentLensView.kt` 和 `LiquidGlassModule.kt` 后，必须重新执行原生 Android 构建（`npx expo run:android` 或 Gradle 构建）才能在真机/模拟器生效，仅刷新 Metro JS Bundle 不会更新 Kotlin/AGSL 代码。
2. **禁止在 `lensLift` 每帧动画中触发 `configureBlurTarget()`**：`LiquidGlassView.setLensLift` 仅在跨越 `0.001f` 休眠/唤醒边界时切换 BlurView，中间帧只走 `applyRenderEffect()` 更新 uniform，否则拖拽会明显掉帧。
3. **预乘 Alpha 合规性**：Android AGSL `RuntimeShader` 必须返回合法的 Premultiplied Alpha（`rgb <= alpha`），色散输出必须保留 `min(rgb, half3(cov))`，否则 Skia 合成器会在边缘产生异常亮斑。
4. **不要破坏 `isAction`（「编辑」按钮）与 `isWhaleAnchor` 行为**：拖拽经过「编辑」时它应正常随透镜变色，但松手选在「编辑」上仍按原逻辑打开 `ScheduleEditSheet` 并将透镜弹回原真实 Tab 索引。
5. **Reanimated 4 规范**：确保 worklet 中继续使用 `.get()` / `.set()`（与仓库当前 Reanimated 4.7 API 一致）并正确导出清理 `cancelAnimation`。

---

## 验证与验收标准

### 1. 静态与编译检查（必须全部通过）
```bash
npx tsc --noEmit
npx expo lint
```
以及 Android 原生模块编译验证（确认 Kotlin / Expo Module 无编译错误）：
```bash
cd android && ./gradlew :dark-study-liquid-glass:compileDebugKotlin
```
（若模块 Gradle 项目名不同，先查 `android/settings.gradle` 中 `modules/liquid-glass` 对应的模块名后执行其 `compileDebugKotlin` 或整包 `assembleDebug`。）

### 2. 真机/模拟器视觉验收清单（Android 13+ 与降级路径逐项确认）
- [ ] **彻底消除吞字死区**：按住底栏气泡缓慢拖到「更多」与「设置」正中间，使胶囊右边缘精准压在「设置」图标和“设”字中间——左侧被气泡覆盖的半边「设置」必须**完整可见且即时变成主题蓝色**，右侧未被覆盖的半边保持原深灰色，中间衔接流畅无空白断层。
- [ ] **彻底消除红紫霓虹色斑**：在 `ultra` 档下慢速拖动经过所有 5 个 Tab，图标与文字边缘不再出现任何大红/洋红/霓虹紫糊块，仅在最外圈 2–3dp 有极克制、贴合当前主题色的微弱圆弧折弯与光学棱边；切换 `standard` 档后文字图标完全锐利零扭曲。
- [ ] **双态过渡符合 FlClash**：静止停在任意 Tab 时，仅显示柔和半透明胶囊底托，无生硬玻璃边框；手指按下、滑动或点击切换 Tab 时，底托淡出并平滑鼓起透明立体液态玻璃气泡，松手/落位后平滑收回为底托。
- [ ] **全 Tab 统一视觉**：5 个 Tab 图标形态统一，拖拽经过「编辑」时也会局部变蓝，松手触发编辑面板并平滑回弹。
- [ ] **深色/浅色双主题 & 换色验证**：切换浅色/深色主题及不同主色（蓝/粉/橙/绿）后，底托明度、暗色提亮与色散色调均自然协调。
