# Dark Study UI / 液态玻璃 / 课表交互 Bug 修复与体验统一方案

> **适用项目**：`d:\dark study`（Expo 58 / React Native 0.88 / Reanimated 4 / Android 原生 `modules/liquid-glass` AGSL 模块）
> **任务目标**：按本方案修复 4 项用户明确反馈的视觉与交互 Bug，同时修复下文已定位的关联隐患，并对相邻模块做一次完整的自主 Bug 排查与修复，最终通过类型检查、Lint 与构建校验。

---

## 一、核心任务清单与精确根因定位

### 任务 1（图一）：底部胶囊 Tab 移动透镜禁止透出背景页面文字，仅作用于胶囊上方图标与文字

#### 1.1 问题现象
- 拖动或切换底部悬浮胶囊底栏时，移动中的透明玻璃透镜会把**胶囊背后滚动页面里的文字**（如设置页的“检查更新”）重新变得清晰锐利并折射出来，与胶囊上的 Tab 图标/文字（如“编辑”）严重重叠。
- **用户要求**：**胶囊本体现有的液态玻璃效果完全不要改变**；移动中的 Tab 透镜**只对胶囊上方的字体和图标有效，不要透背景**。

#### 1.2 源码根因
1. 底栏胶囊本体使用 `src/components/prism/PrismNavigationDock.tsx`（L1036–L1042）的 `<PrismLiquidGlass preset="pill" />`，负责对背后页面做双通道磨砂雾化（`haze: 0.72, hazeBlur: 15.6`）。**此层保持不动**。
2. 移动透镜目前叠加了两层：
   - **前景内容透镜**：`PrismNavigationDock.tsx`（L934–L962）中的 `<AnimatedDockContentLens>` → 原生 `modules/liquid-glass/android/src/main/java/expo/modules/liquidglass/DockContentLensView.kt`（`DOCK_CONTENT_AGSL`），**已经实现**了仅对底栏自身图标与标签进行放大（`mag = 1.0 + 0.16 * lift`）、边缘折射（`bendDp`）、色散（`warpEnabled`）和着色。
   - **背景捕获透镜（问题元凶）**：`PrismNavigationDock.tsx`（L911–L919）中的 `<PrismLiquidGlass preset="lens" clearLens lensLift={lift} />`。
     - `src/components/prism/prismGlassStyles.ts`（L223–L247）给 `preset="lens"` 配置了 `blur: 0, haze: 0, hazeBlur: 0, tintAlpha: 0`。
     - `LiquidGlassModule.kt`（L771–L775）判断 `isSharpOnly = blurRadiusDp <= 0.1f && effectiveHaze <= 0.001f`，直接调用 `ensureSharpBlur(target)`（`setBlurRadius(0.05f)`）**直接采样页面级的 `LiquidGlassTargetView`**（绕过了胶囊本体的磨砂层！）。
     - `PRISM_LIQUID_GLASS_AGSL`（L1295–L1375）把这份**未模糊的清晰背景图**以 `alpha = 1.0` 直接覆盖绘制在磨砂胶囊上方，相当于在磨砂胶囊上“挖了个清晰透视洞”，导致背后的“检查更新”与“编辑”重叠。

#### 1.3 修复方案
1. **保持 `preset="pill"` 胶囊本体 100% 不变**，保持 `DockContentLensView.kt` 对底栏图标和文字的透镜放大/折射/色散效果。
2. **改造 `preset="lens"` 为纯光学玻璃壳层（不采样页面 `BlurTarget` 背景）**：
   - 在 `modules/liquid-glass/android/src/main/java/expo/modules/liquidglass/LiquidGlassModule.kt` 中：
     - 当 `preset == "lens"`（或新增布尔属性 `captureBackdrop: Boolean`，默认 `preset != "lens"`）关闭背景采样时：
       - `configureBlurTarget()` 中直接 `disableSharpBlur()` + `disablePrimaryBlur()`，不再绑定页面 `BlurTarget`，彻底杜绝透背景文字，同时减少拖拽期间的额外 `BlurView` 每帧重绘开销。
       - **关键避坑**：**切勿**仅关掉 `sharpBlurView` 而继续沿用 `PRISM_LIQUID_GLASS_AGSL` + `setRenderEffect(...)`！因为没有背景像素时 `coverage = 0` 且 `tintAlpha = 0`，会导致 `alpha = 0`、整个透镜轮廓与高光完全消失。
       - **正确做法（Android 13+）**：在 `LiquidGlassView` 中为无背景采样的 `lens` 模式新增专用 AGSL 着色器（如 `LENS_SHELL_AGSL`），在 `draw(canvas)` 中直接用 `Paint().apply { shader = lensShellShader }` 绘制纯光学玻璃壳（不走 `setRenderEffect`）：
         - 精确 SDF 圆角胶囊裁剪 + 抗锯齿（`aa`）；
         - 轻透晶莹内底（浅色模式微弱白色玻璃提亮 `alpha ~ 0.08–0.14`，深色模式 `alpha ~ 0.06–0.12`，均乘以 `lensLift`），让下方已经磨砂好的 `pill` 胶囊自然透出，绝不锐化背后页面；
         - 保留对角镜面高光边（`rimStrength` / `rimWidth`）、微弱内倒角柔光、边缘细描边（`hairline` / `hairlineSide`），以及 `ultra` 模式下仅限于边沿高光的轻微色散光泽（不采样背景像素）；
         - 整体 alpha 与强弱严格跟随 `lensLift` 平滑过渡，`lensAsleep` 时跳过绘制。
       - **Android 12（API 31–32）与 iOS / 降级路径**：`PrismLiquidGlass.tsx` 的 `LiftedFallbackShell` + `fallbackFill` + `fallbackEdge` 原本就不采样背景，确认其在无 `BlurTarget` 捕获时同样呈现出清透的高光玻璃壳与投影（`glassLensShadowStyle` 保留）。
3. **调优 `DockContentLensView.kt` 与 `PrismNavigationDock.tsx`**：
   - 确认 `AnimatedDockContentLens` 位于光学玻璃壳层之上，放大倍率、边缘曲率折射与色散仅作用于 `dockItems`（图标 + 文字），并且 `LENS_BLEED = 16` 足够容纳放大后的边缘不产生裁切。
   - **同步修复关联 Bug**：`src/components/prism/PrismSelectionTrack.tsx`（L205–L212）同样使用了 `<PrismLiquidGlass preset="lens" clearLens />`（用于周次条、星期条、日/周视图切换），而且**漏传了 `lensLift={lift}`**！请一并补传 `lensLift={lift}`，并确认它在新的纯光学 `lens` 模式下既不透背景，也不在静止态空转。

---

### 任务 2（图二、图三、图四、图五）：彻底修复课表卡片显示 Bug（进行中课程看不清 + 切天滑动左右出现粗灰条）

#### 2.1 问题 A（图二、图五）：正在进行的课程变成“白字白底”完全看不清

##### 源码根因
1. 在 `src/components/CourseCard.tsx`（L86–L95）：
   ```ts
   const material = useSettings((s) => s.material); // 用户当前选的是 "frosted"（柔雾）
   const prismGlass = material === "prism" && prismMode !== "none";
   const translucent = material === "glass" || prismGlass; // ❌ 漏掉了 "frosted"！
   const useGlassSurface = material === "glass" || material === "frosted"; // ✅ 为 true
   const solidActive = active && !translucent; // ❌ frosted + active 时误判为 true！
   ```
2. 当 `solidActive === true` 时：
   - 卡片标题、时间、节次、周次、教室、倒计时胶囊全部变成纯白 `#FFFFFF`（L217–L220、L310、L333、L357）；
   - 左侧彩色竖条 `accentBar` 被隐藏（L237）；
   - L536–L549 渲染 `<GlassContainer material="frosted" style={{ backgroundColor: solidFill }} />`。
3. 然而在 `src/components/GlassContainer.tsx`（L437–L458）中，`hasFrostedOrGlassBackdrop === true` 会把 `backdropLayer`（`NativeLiquidGlassView` + `frostedWashColors` 奶白色渐变）作为 `StyleSheet.absoluteFill` 子节点**完整盖在 `style.backgroundColor`（`solidFill`）之上**！
4. 最终结果：奶白半透磨砂底 + 纯白文字 + 白色外框 = 彻底看不清。

##### 修复方案
1. **修正 `CourseCard.tsx` 的半透明材质判定**：
   - 将 `"frosted"` 纳入半透明材质体系，并结合 `useReducedTransparency()` 与渲染画质判断卡片是否真正处于半透明态：
     ```ts
     const glassCapable = !reduceTransparency && renderQuality(quality).blur;
     const frostedActiveSurface = material === "frosted" && !reduceTransparency;
     const glassActiveSurface = material === "glass" && glassCapable;
     const translucent = glassActiveSurface || frostedActiveSurface || prismGlass;
     const solidActive = active && !translucent;
     ```
   - **防御性约束**：当 `solidActive === true` 时，**严禁**走带 `backdropLayer` 的 `<GlassContainer>`，必须统一走实心 `<PrismCard glass={false} fill={solidFill}>`，从架构上杜绝 `backdropLayer` 覆盖 `solidFill` 的可能。
2. **优化进行中课程（`active === true`）在所有材质与深浅色下的可读性与质感**：
   - 当 `active && translucent`（涵盖 `prism` / `glass` / `frosted`）：
     - 课程色渐变氛围层适当增强辨识度（例如浅色 `${palette.solid}24 → ${palette.solid}06`，深色 `${palette.solid}34 → ${palette.solid}0A`），保持通透且一眼识别“正在上课”；
     - 保留左侧高亮彩色 `accentBar`（可略加宽或提高饱和度）；
     - 主文字始终使用高对比度 `colorScheme.onSurface`，次级文字用 `colorScheme.onSurfaceVariant`；
     - 状态胶囊（`剩 1时39分`）避免浅色/深色写死不协调色：浅色可用 `${palette.solid}1F` 或高对比浅底 + 课程主色/深色字，深色用 `${palette.solid}33` + 亮色文字，确保 WCAG 对比度清晰；
     - 呼吸边框 `glowBorder` 使用 `${palette.solid}88`（或深浅色自适应透明度），避免图二中发暗发灰的生硬描边。
   - **完整矩阵核验**：检查 `material ∈ {prism, glass, frosted, flat}` × `liquidGlassMode ∈ {ultra, standard, none}` × `theme ∈ {light, dark}` × `state ∈ {active, upcoming, finished}` 共 72 种组合，保证无任何白底白字或黑底黑字。

---

#### 2.2 问题 B（图三、图四、图五）：切换日期后卡片右侧（图三/四）或左侧（图五）残留粗灰竖条

##### 源码根因
1. 对比截图规律：
   - 首次进入周二（图二）与直接点周次切第 15 周（图八）：`dayState.dir === 0`，卡片不发生水平位移 → **无灰条**；
   - 切到周三（图三）、周四（图四）：`dayState.dir === +1`，`ScheduleDayView.tsx`（L204–L215）执行 `dayTx: +winW → 0` 从右侧滑入 → **卡片右侧出现粗灰条**；
   - 切回周二（图五）：`dayState.dir === -1`，执行 `dayTx: -winW → 0` 从左侧滑入 → **卡片左侧出现粗灰条**。
2. 底层原生与着色器三重叠加漏洞：
   - **漏洞 1（`GlassContainer.tsx` L328–L347 + `LiquidGlassModule.kt` L407–L410 & L761–L765）**：
     `GlassContainer` 渲染 `<NativeLiquidGlassView>` 时未传 `preset`，默认 `preset = "legacy"`。而 `LiquidGlassModule.kt` 中：
     - `stabilizesCapture` 仅为 `preset == "card" || preset == "sheet"` 返回 `true`，`legacy` 为 `false`，因此 `observeCaptureGeometry(false)`——**完全不监听卡片在窗口中位移时的重绘刷新**！
     - `legacy` 分支（L764）将 `window.decorView.background`（深色/灰色窗口底）作为 `frameClearDrawable` 传入 `BlurView`。当卡片滑入过程中边缘超出 `BlurTarget` 边界时，`BlurView` 用 `decorBg` / 透明黑填充越界区域。
   - **漏洞 2（`LiquidGlassModule.kt` L1087–L1105 `LIQUID_GLASS_AGSL`）**：
     `LIQUID_GLASS_AGSL` 采样 `backdrop.eval(...)` 时**完全忽略 `.a`（alpha 覆盖率）**！越界处的透明黑 `(0, 0, 0, 0)` 被直接当成纯黑 RGB `(0,0,0)`，经过 `shadowLift` 提亮并与浅色 `tintColor` 混合后，精准渲染成截图中那道**中等灰度的竖条**！
   - **漏洞 3（Reanimated `translateX` 终帧与 `BlurView` 缓存失步）**：
     在 `ScheduleDayView.tsx` 200ms `withTiming(0)` 收尾瞬间（`translationX` 仅剩最后十几像素时），`BlurView` 捕获到带 15–20px 越界灰条的倒数第二帧后停止自动刷新，该灰条就永久“冻结”在卡片左/右边缘，直到用户滚动或点击触发重绘。同时 `preset == "card"`（`ultraPrism`）在 `ScheduleDayView` 水平滑动时虽有 `capturePreDraw`，但也缺少动画彻底静止后的尾帧兜底刷新。

##### 修复方案（原生 + JS 双层兜底，彻底根治）
1. **原生层 `modules/liquid-glass/android/src/main/java/expo/modules/liquidglass/LiquidGlassModule.kt`**：
   - **统一清理色与覆盖率安全**：
     - `legacy` 分支不再把不可控的 `decorView.background` 塞进 `frameClearDrawable`，改用与 `card/sheet` 一致的基于 `tintRgba` 生成的 `frameClearDrawable`（或透明清理 + 着色器覆盖率混合）。
     - 升级 `LIQUID_GLASS_AGSL`（L1087–L1110）：读取完整 `float4`（含 `.a` 覆盖率），参照 `PRISM_LIQUID_GLASS_AGSL`（L1295–L1332）的处理方式：用 `coverage = clamp(sample.a, 0.0, 1.0)` 对未预乘/越界像素做安全保护，在 `coverage < 1.0` 时平滑退回到 `tintColor.rgb`（而非纯黑 `(0,0,0)`），从着色器数学层彻底消除黑边/灰块。
   - **增强位移追踪与动画静止后尾帧重采样**：
     - 将 `stabilizesCapture` 覆盖到 `preset == "legacy"`（或新增 `stabilizeCapture` prop，对卡片/容器默认开启 `observeCaptureGeometry`）。
     - 在 `capturePreDraw` 中记录移动状态：每次检测到 `captureX != x || captureY != y` 时，除了当前帧 `invalidate()` 外，**重新投递一个防抖的静止后刷新 Runnable**（例如 `postOnAnimation` + 延时 `~48ms` / `~100ms` 触发 `target.invalidate(); blurView.invalidate(); invalidate()`），确保 Reanimated RenderThread `translationX / translationY` 彻底归零后，一定会补抓一帧 100% 满幅的清晰快照！
     - 在 `onDetachedFromWindow()` 中务必清理该 Runnable，防止内存泄漏。
2. **JS 层 `GlassContainer.tsx` / `CourseCard.tsx` / `ScheduleDayView.tsx`**：
   - 给 `GlassContainerProps` 透传可选 `refreshToken?: number` 至 `NativeLiquidGlassView`；给 `CourseCardProps` 透传 `refreshToken?: number` 至 `PrismLiquidGlass` 与 `GlassContainer`。
   - 在 `ScheduleDayView.tsx` 中：
     - 维护一个 `captureRefreshToken` 状态（或在 `dayTx` 的 `withTiming(0, ..., (finished) => { if (finished) runOnJS(bumpRefreshToken)(); })` 以及手势未翻页回弹结束时递增），确保每次切天动画收尾后主动触发一次原生玻璃校准。
     - 审查 `CourseCard.tsx` L210：`entering` 的 `FadeInDown` 目前只对 `ultraPrism` 禁用，在 Android 上若 `useGlassSurface`（`glass`/`frosted`）与 `ScheduleDayView` 的水平滑入叠加会同时做 X+Y 双轴位移，确认在原生尾帧刷新生效后无闪烁/灰条；若仍有抖动，可在 `ScheduleDayView` 水平切换期间统一避免重复叠加垂直 `FadeInDown`。

---

### 任务 3（图六、图七）：更多页补齐左上角标题与入场动效 + 课表助手卡片统一三大视觉风格

#### 3.1 「更多」界面（图六：`src/screens/MoreToolsScreen.tsx`）
1. **左上角新增「更多」大标题（与「设置」「成绩」页面完全一致）**：
   - 参照 `src/screens/settings/SettingsShared.tsx`（L738、L771–L789、L812–L815）与 `src/components/grades/GradesHeaderSection.tsx`（L159、L608–L612、L1161–L1183）的统一规范：
     - 字号：`useScaledFont(30)`
     - 字重：`fontWeight: "800"`
     - 字距：`letterSpacing: -0.4`
     - 颜色：`colorScheme.onSurface`
     - 布局与留白：放在 `<Backdrop>` 内、`<ScrollView>` 上方（与 `SettingsPage` 的 `rootHeader` 像素级对齐：`paddingHorizontal: listInsets.margin` / `16`，`paddingTop: 10`，`paddingBottom: 8`），`ScrollView` 的 `paddingTop: 6`。
2. **进入「更多」界面时，卡片动效与「课表助手」完全一致**：
   - 参照 `src/components/AssistantEmptyState.tsx`（L36–L53）：
     - **交错弹簧入场**：`FadeInDown.delay(120 + index * 55).springify().damping(20)`（遵守 `useReducedMotion()`）。
     - **按压跟手弹性**：`useSharedValue(1)`，`onPressIn` 时 `withSpring(0.96, { damping: 24, stiffness: 260 })`，`onPressOut` 时 `withSpring(1, { damping: 24, stiffness: 260 })`，替换当前 `MoreToolsScreen.tsx` L476–L479 生硬的 `useState(pressed)` 跳变。
   - **关键避坑（Tab 持久化不会重新挂载）**：
     - `src/app/(tabs)/_layout.tsx` 使用 Expo Router `<Tabs>`，切换到其他 Tab 再切回「更多」时，`MoreToolsScreen` **不会 unmount/remount**！如果仅依赖一次性 `entering={FadeInDown...}`，只有首次打开有动效，再次切回就没动效了。
     - **实现方案**：使用 `useIsFocused()`（来自 `@react-navigation/native`）驱动每次聚焦回「更多」时的交错弹簧入场（推荐使用 Reanimated `useSharedValue` 控制每张卡的 `opacity: 0 → 1` 与 `translateY: 22 → 0`，配合 `withDelay(80 + index * 55, withSpring(..., { damping: 20, stiffness: 180 }))`，既能在每次切入 Tab 时稳定重播完全一致的弹簧节奏，又**无需销毁重建原生 `LiquidGlassView` 视图**，避免闪烁与性能损耗！并在动画完成后确保玻璃捕获正常）。
3. **统一「更多」卡片材质规范**：
   - 当前 `MoreToolsScreen.tsx`（L147–L182）在 `standard` 模式下也会直接渲染 5 个 `<PrismLiquidGlass preset="regular">`，与全站 `PrismCard`（`usePrismCardSurface`）不一致。
   - 建议将 `ToolTileCard` 统一基于 `PrismCard`（或 `usePrismCardSurface` + `preset="card"`）：
     - **极致玻璃（`ultra`）**：原生 `PrismLiquidGlass preset="card"` 实时折射；
     - **标准玻璃（`standard`）**：`resolvePrismCardFallbackStyle` 轻透玻璃 + 高光描边（无重 BlurView 开销）；
     - **扁平（`none`）**：`resolveSurfaceColor(colorScheme, "card")` 纯净实色卡片。

#### 3.2 「课表助手」界面卡片风格统一（图七：`src/components/AssistantEmptyState.tsx` 及关联组件）
1. **现状问题**：
   - `AssistantEmptyState.tsx`（L54–L69、L103、L156–L201）把 5 张建议卡片写死成了半不透明纯白卡片（`backgroundColor: "rgba(255,255,255,0.74)"`、`borderColor: "rgba(255,255,255,0.9)"`、`#1E293B` 等硬编码色），**完全没有接入 `极致玻璃 / 标准玻璃 / 扁平`（`liquidGlassMode: ultra / standard / none`）和 HCT 主题色系统**。
   - 查证 `src/screens/AssistantScreen.tsx`（L426）已包裹 `<Backdrop>`，因此页面内**已经具备有效的 `GlassTargetProvider`**，可以直接使用 `PrismCard` / `PrismLiquidGlass`。
2. **改造方案**：
   - 重构 `AssistantEmptyState.tsx` 中的 `SuggestionCard`：
     - 接入 `usePrismTheme()`、`usePrismCardSurface()`（或直接复用 `PrismCard` + 外层弹簧缩放 `Animated.View`）与 `useScaledFont()`：
       - **极致玻璃（`ultra`）**：`PrismLiquidGlass preset="card" radius={AppCorner.xl}`（与全站极致玻璃卡片完全一致）；
       - **标准玻璃（`standard`）**：`resolvePrismCardFallbackStyle(colorScheme, "standard", pureBlack)` 轻透玻璃质感；
       - **扁平（`none`）**：`resolveSurfaceColor(colorScheme, "card")` 扁平实色卡片；
     - 文字颜色替换为 `colorScheme.onSurface` / `colorScheme.onSurfaceVariant`，圆角统一为 `AppCorner.xl`（`20`）并保留 `borderCurve: "continuous"`；
     - 保留原有的 `FadeInDown.delay(120 + index * 55).springify().damping(20)` 入场动画与 `0.96` 弹簧按压；
     - 配合任务 2.2 的原生 `LiquidGlassModule.kt` 位移尾帧刷新，确保 `ultra` 模式下弹簧入场结束时卡片边缘绝不出现灰条或闪烁。
   - **同时修复课表助手页的其他材质不统一处**：
     - `src/components/ChatInputBar.tsx`（L279–L286）：`<GlassContainer variant="floating">` 内部硬塞了一层不透明的 `<View style={{ position: "absolute", inset: 0, backgroundColor: cardSurface }} />`，直接把底栏输入框的玻璃质感糊成了图七底部那样一整块实心白！请按 `liquidGlassMode` 区分：仅在 `none`（扁平）模式使用 `cardSurface`，在 `standard` / `ultra` 模式下移除这层不透明遮挡，让输入框真正跟随三大风格。
     - `src/components/AssistantMessage.tsx`（L72–L79）与 `src/components/assistant/AssistantChatWidgets.tsx`（`WhaleEmptyCard` L806–L991 及 `WHALE_STARTER_CARDS`）：排查并统一其卡片/气泡/快捷入口对 `ultra / standard / none` 三档位和 HCT `colorScheme` 的适配（`WhaleEmptyCard` 的内嵌子卡片改用 `usePrismNestedFill("block")` 等）。

---

### 任务 4（图八，亦见图三/图四）：非今日日期显示“今”按钮时，禁止课表顶栏整体缩小

#### 4.1 问题现象
- 当位于今天（图二）时，顶栏 `第 11 周`、`12月1日 周二`、日/周切换胶囊、时钟胶囊都处于正常较大尺寸，中间仍有明显空隙。
- 当切到其他日期（图三、图四、图八）出现“今”按钮时，**上方一整行组件集体变小**（字号缩小、切换按钮变窄、时钟变窄），视觉跳动非常突兀。
- **用户要求**：不要这个动态变小效果；可以把组件默认占用范围稍微收紧一点，让“今”按钮在不触发整体尺寸变化的前提下自然放上去。

#### 4.2 源码根因
1. `src/components/schedule/ScheduleHeader.tsx`（L307–L309、L334、L360）：
   ```tsx
   const compactHeader = winW < (showBackToToday ? 400 : 360); // ❌ 阈值直接绑在 showBackToToday 上！
   const weekTitleSize = useScaledFont(compactHeader ? 20 : 24);
   const dateSubSize = useScaledFont(compactHeader ? 10.5 : 12);
   // ...
   itemWidth={compactHeader ? 29 : 34}
   // ...
   compactHeader && styles.compactClock,
   ```
   主流手机逻辑宽度集中在 `360dp ~ 393dp`。平时 `showBackToToday = false` 时 `winW < 360` 为 `false`；一旦切到别的日期，`showBackToToday = true` 导致阈值瞬间抬到 `400`，`compactHeader` 立刻翻转为 `true`，整行标题与控件齐刷刷缩水！
2. 此外，L661–L673 对 `weekTitle` 和 `dateSub` 同时设置了 `flexShrink: 1` + `adjustsFontSizeToFit minimumFontScale={0.72}`，当右侧 `rightControls` 突然增加 `今` 胶囊宽度时，即使不切换 `compactHeader`，也可能挤压左侧文字触发二次缩放。

#### 4.3 修复方案
1. **彻底将 `compactHeader` 与 `showBackToToday` 解耦**：
   - `compactHeader`（或改名 `narrowScreen`）**只取决于屏幕本身宽度**（例如 `const narrowScreen = winW < 345;`），绝不随 `showBackToToday` 变化！无论在今天还是任何其他日期，所有字号、按钮宽度、内边距均保持**100% 恒定**。
2. **微调常规态各组件紧凑尺寸，让“今”按钮在常见屏幕（≥360dp）上无压力直放**：
   - 推荐宽度预算（按 `winW = 360dp`，左右 `paddingHorizontal: 16` 后可用 `328dp` 精算）：
     - `weekTitleSize`：固定 `useScaledFont(narrowScreen ? 20 : 22)`（不再在 24↔20 间跳动），样式设 `flexShrink: 0`，保证 `第 15 周`（约 `72dp`）永不缩小；
     - `dateSubSize`：固定 `useScaledFont(narrowScreen ? 10.5 : 11.5)`，样式保留 `flexShrink: 1` 与 `numberOfLines={1}`（仅在超大系统字体倍率/极窄屏兜底保护），常规态 `12月29日 周二` 约 `76dp`；
     - `weekDateRow`：`gap: 5`；`titleRow`：`gap: 6`；
     - `todayPill`（「今」按钮）：精巧紧凑胶囊，`height: 32`、`minWidth: 28`、`paddingHorizontal: 0`（约 `28dp`）；
     - 视图切换 `PrismSelectionTrack`：`itemWidth` 恒定为 `30`（替代 `34/29` 来回跳动，总宽约 `66dp`）；
     - 时钟胶囊 `clockBtn`：`paddingHorizontal` 恒定为 `8`（替代 `10/6` 来回跳动），`clockText` `marginLeft: 3`（总宽约 `64dp`）；
     - `rightControls`：`columnGap: 4`。
   - **核算总宽**：`72 + 5 + 76 + 6 + 28 + 4 + 66 + 4 + 64 = 325dp <= 328dp`（360dp 小屏刚好不挤，390–412dp 主流屏还有 30–50dp 呼吸余量！）。
   - 同时保留 `今` 按钮的轻量 `FadeIn` / `FadeOut`（避免 `LayoutAnimation` 剧烈挤推其他控件），切换日期时顶栏左侧标题和右侧视图切换/时钟**纹丝不动、零缩放**。

---

## 二、额外要求 GPT 主动排查与修复的隐藏 Bug 清单

除上述 4 项核心任务外，请一并检查并修复以下**已初步发现**及**潜在关联**问题：

### 2.1 已定位需一并修复的关联 Bug
1. **`src/components/prism/PrismSelectionTrack.tsx`（L205–L212）**：
   - `<PrismLiquidGlass preset="lens" clearLens radius={radius} />` 未传 `lensLift={lift}`，导致静止态原生视图无法进入 `lensAsleep`，持续执行 `BlurView` 捕获与 AGSL 渲染。修复：透传 `lensLift={lift}` 并复用新的无背景透视纯光学透镜。
2. **`src/components/ChatInputBar.tsx`（L279–L286）**：
   - `<GlassContainer variant="floating">` 内硬叠了一层不透明 `backgroundColor: cardSurface`，覆盖了液态玻璃效果。修复：按 `liquidGlassMode` 决定底色，玻璃模式下不再用不透明实色层盖死。
3. **`src/screens/MoreToolsScreen.tsx`（L147–L182）**：
   - `standard` 模式下仍挂载 5 个原生 `PrismLiquidGlass(preset="regular")`，与全站 `PrismCard` 性能与视觉层级不统一。修复：统一到 `PrismCard` / `usePrismCardSurface`。
4. **`src/components/CourseCard.tsx`（L270–L322）**：
   - 深色模式下 `active && translucent` 时，`statusPillGlassActive` 使用硬编码亮白胶囊 `rgba(255,255,255,0.88)`，在深色玻璃卡片上过刺眼；以及 `reduceTransparency` 开启时 `translucent` 判定需与实际渲染材质保持一致。

### 2.2 请 GPT 主动延伸审计并修复的检查面
在修改上述文件前后，请主动扫描并排查以下区域，发现任何真实 Bug 直接一并修复并在最终报告中列出：
1. **原生模块健壮性（`LiquidGlassModule.kt` & `DockContentLensView.kt`）**：
   - 检查所有 `Handler` / `postDelayed` / `OnPreDrawListener` / `OnLayoutChangeListener` 在 `onDetachedFromWindow` 或 `lensAsleep` 时是否全部注销，是否存在泄漏或空指针风险；
   - 检查 `stabilizesCapture` 开启后，在 `ScrollView` 快速滚动、Modal/Sheet 弹出、旋转屏幕、深浅色切换、切换壁纸时是否会出现采样偏移、黑闪、透明洞或残留灰块。
2. **课表周视图与预览一致性**：
   - 检查 `src/components/WeekGrid.tsx` 中“正在上课”课程块在 4 种 `material` × 3 种 `liquidGlassMode` × 深浅色下的对比度与可读性；
   - 检查 `src/components/GlassMaterialPreview.tsx`（外观设置里的 4 种卡片材质预览）与修复后的 `CourseCard.tsx` 是否保持视觉一致。
3. **跨模式与边界场景**：
   - 检查 `textScale` 调大到 `1.2x ~ 1.4x` 时，`ScheduleHeader`、`MoreToolsScreen` 卡片两行副标题、`AssistantEmptyState` 卡片文字是否出现截断错位或溢出；
   - 检查 `AssistantScreen` 键盘弹起（`compact = true`）与切换“大肥鱼模式 / 普通助手模式”时，卡片样式与入场动画是否正常、无闪烁。
4. **Expo / RN 兼容性规则**：
   - 严禁手改 `android/` 或 `ios/` 自动生成目录（只改 `modules/liquid-glass/` 与 `src/`）；
   - 如涉及 Expo API，请以 `package.json` 中 `expo ~58` 版本文档为准，不靠过时记忆猜 API。

---

## 三、验证与验收标准（必须逐项执行）

### 3.1 静态检查与自动化校验命令
修改完成后，必须在项目根目录 `d:\dark study` 依次执行并全部通过：
```bash
npx tsc --noEmit
npx expo lint
npm run check:optimization
```
若本地存在 Android 构建环境，建议编译校验原生 Kotlin 模块语法：
```bash
# 例如验证 liquid-glass Kotlin 编译无报错（或在执行 expo run:android 前检查）
```
> **重要提示**：因为本次修改了 `modules/liquid-glass/android/.../*.kt` 原生代码，真机验收前**必须重新构建 Android Dev Client / Release APK**（不能只靠 Metro 热重载验证原生 AGSL 修复）。

### 3.2 真机视觉验收清单
1. **底部胶囊与移动透镜（图一）**：
   - 在设置页/课表页将文字滚到胶囊正后方，按住并拖动底栏 Tab 透镜经过各个选项：
     - 胶囊本体磨砂玻璃质感与之前完全一致；
     - 移动透镜内**只能看到被放大/折射的 Tab 图标与文字**，完全看不到背后页面文字变清晰或重叠；
     - 拖到「周次条 / 星期条 / 日周切换」时同样不透背景。
2. **课表卡片（图二、图三、图四、图五）**：
   - 分别切换卡片材质为「玻璃 / 气泡 / 柔雾 / 扁平」，并分别切换「极致 / 标准 / 扁平」与「浅色 / 深色」：
     - **正在进行的课程**标题、时间、节次、地点、剩余时间清晰可读，层次分明；
     - **连续左滑/右滑/点击切换星期（如 周二→周三→周四→周二）**：动画结束静止后，卡片左侧与右侧边缘**均无任何灰条或黑边残留**。
3. **更多页与课表助手（图六、图七）**：
   - 进入「更多」页（含首次进入 & 从其他 Tab 切回）：左上角显示「更多」大标题，字号位置与「设置」「成绩」一致；5 张卡片依次呈交错弹簧入场动画，按压有跟手回弹；
   - 进入「课表助手」页：在「极致玻璃 / 标准玻璃 / 扁平」三档位间切换时，5 张建议卡片与底部输入框同步切换对应材质，视觉与全站高度统一。
4. **课表顶栏稳定性（图八）**：
   - 在「今天」与「其他日期 / 其他周次」间反复切换，「今」按钮平滑出现与消失，而 `第 X 周`、日期、日/周切换胶囊、时钟胶囊的**字号、宽高与位置均不发生缩小跳变**。
5. **输出要求**：
   - 完成修改后，请逐项汇报：① 核心 4 项改动明细（含文件路径与关键逻辑）；② 额外发现并顺手修复的所有隐藏 Bug 清单；③ `tsc` / `lint` / `check:optimization` 实跑结果；④ 需要重新编译原生 APK 才能验证的条目提醒。
