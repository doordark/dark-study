# Dark Study 主题背景重构、更多页弹窗修复与 Tab 切换流畅度优化方案

> 文档日期：2026-12-01  
> 适用仓库：`d:\dark study`（Expo SDK 58 / React Native 0.88 / Expo Router 58 / Reanimated 4.7 / Android 原生 `DarkStudyLiquidGlass`）  
> 目标执行者：GPT（代码审校 + 实施 + 非真机自动化测试）  
> 测试边界：**本次不执行真机 / 模拟器构建与真机冒烟测试**（由用户后续自行真机验证），所有改动必须通过完整的 TypeScript、ESLint、项目回归脚本与新增单元测试校验。

---

## 0. 给 GPT 的执行前自查与纠错指令（必读）

在开始写任何代码前，请先完成以下 **Red-Team 审校**，切勿盲从文档：

1. **核对源码现状**：逐一读取本文涉及的所有文件，确认实际行号、导入路径、类型定义与现有逻辑是否与本方案一致；若代码已有变动，以仓库实时代码为准。
2. **检查遗漏引用（全仓 grep）**：
   - 全局搜索 `<PrismSheet`，确认除本文列出的 13 个调用点外是否还有新增或遗漏的 `PrismSheet`（尤其是带 `flex: 1` 子树的弹窗）。
   - 全局搜索 `backgroundMode`、`backgroundSolidColor`、`backgroundTint`、`backgroundEffect`、`colorStyle`、`useCardEnter`，确认所有读写、持久化、备份恢复与渲染路径均被覆盖且不破坏旧数据兼容。
   - 全局搜索 `<Backdrop`，确认哪些页面位于 `(tabs)` 内（应共享 Tab 壳背景），哪些页面位于 `(tabs)` 外（独立路由如 `/settings/[category]`、`/assistant`、`/import`、`/farm`、`/whale-settings`，必须继续保留自带 `<Backdrop>` 与顶部安全区）。
3. **主动纠偏**：如果发现本方案中任何设计细节存在潜在 Bug（例如 Yoga 布局高度、Android `BlurTarget` 嵌套递归采样、`display: 'none'` 恢复后原生模糊未刷新、安全区双倍 padding、或回归脚本断言冲突），**请直接修正为更稳妥的实现**，并在最终交付报告的「对原方案的修正与补充」一节中逐条说明原因。
4. **严格遵守仓库 `AGENTS.md` 与测试纪律**：
   - 不手动修改 `android/` 生成目录外无关配置；允许仅在必要且安全的情况下微调 `modules/liquid-glass/android/src/main/java/expo/modules/liquidglass/LiquidGlassModule.kt`（需保持与 `scripts/check-liquid-glass.cjs` 的静态契约同步）。
   - 改动完成后必须运行完整非真机测试矩阵并全部通过，不得跳过或放宽既有回归断言。

---

## 1. 需求总览与已确认的设计决策

本次迭代解决 5 个关联问题，所有交互与产品决策均已与用户对齐确认：

| 编号 | 问题 / 需求 | 已确认的最终方案 |
| :--- | :--- | :--- |
| **T1** | 「更多」页 5 个二级弹窗点击后只露出底部标题条，正文完全不显示（图一） | 修复 `PrismSheet` 高度塌陷 Bug（新增 `fillHeight` 支持并审计全仓 13 处调用点，为全部 7 个 `flex: 1` 高弹窗启用 `fillHeight`，保留 6 个自适应矮弹窗原高度） |
| **T2** | HCT 配色风格与背景材质冲突，需整合为「背景风格」三选一（灵动光效 / 纯净纯色 / 自选背景） | 「纯净纯色」完全对齐 FlClash：由「主题色 + 明暗外观 + 纯黑 OLED + 4 种 HCT 风格」自动生成页面背景，移除独立纯色调色板及深浅劫持；「灵动光效」与「自选背景」下 HCT 风格不生效（仅保留主题色作按钮/图标强调色），各自仅在选中时展开专属细节项 |
| **T3** | 「外观与主题」中课程卡片样式与背景设置混在同一个分组卡片内（图三） | 拆分为两个完全独立的 `PrismListGroup` 模块；页面顺序调整为：`ThemeLivePreview`（同步实时预览 3 种背景）→ `明暗外观` → `主题色板` → `背景风格` → `课程卡片样式` → `导航、动效与字体` |
| **T4** | 切换「更多」时卡片出现灰白方框与加载突兀感（图二），快速连点底栏卡顿掉帧 | 根治 5 重根因：① 禁止在玻璃卡片外层做 `opacity: 0→1` 离屏合成；② 共享单一 `<Backdrop>` 至 `(tabs)/_layout.tsx`；③ `<TabSlot detachInactiveScreens={false} />` 保持 Tab 常驻不卸载；④ 消除 `slotWrap` 整屏 `opacity < 1` 离屏层；⑤ 快速连点自动打断/跳过入场动效（并视需要微调 `LiquidGlassModule.kt` 避免每帧重复无效化静态 `BlurTarget`） |
| **T5** | 进入「课表 / 成绩 / 设置」Tab 时也需要像「更多」一样的动态入场效果 | 抽象统一的 `useTabEnterMotion` / `TabEnterSection`：四主 Tab 每次切入均触发「极速错峰微弹入场」（0ms 起手、紧凑错峰、轻位移+微缩放、玻璃模式下零 `opacity` 淡入、快速连点自动节流跳过） |

---

## 2. 模块一：修复「更多」页及全仓 `PrismSheet` 弹窗内容塌陷（T1）

### 2.1 根因定位
- `src/components/prism/PrismSheet.tsx`（约 L194-268、L309-360）：
  - `sheet` 容器仅设置了 `maxHeight: maxSheetHeight`，**未设置明确 `height`**；
  - `body` 容器样式仅为 `{ flexShrink: 1 }`，**无 `flex: 1` / `flexGrow: 1`**；
  - `keyboardHost` 样式为 `{ width: "100%", justifyContent: "flex-end" }`。
- 当弹窗内容根节点使用 `style={{ flex: 1 }}` 时（Yoga 中 `flex: 1` 等价于 `flexGrow: 1, flexShrink: 1, flexBasis: 0`），在无确定主轴高度的父容器内会**塌陷为高度 `0`**，最终屏幕上只剩约 56dp 的 handle + header 贴在底栏位置（与图一现象完全一致）。

### 2.2 全仓 13 处 `PrismSheet` 调用点审计清单

#### A. 需要启用 `fillHeight` 的 7 个高弹窗（根节点均含 `flex: 1`）
1. `src/components/CourseTaskSheet.tsx`（约 L414，`styles.root: { flex: 1 }`）——「更多 → 待办 / 考试」
2. `src/components/CourseStudyModal.tsx`（约 L83，`styles.root: { flex: 1 }`）——「更多 → 专注 / 考勤」
3. `src/components/PeerCompareModal.tsx`（约 L122，`styles.root: { flex: 1 }`）——「更多 → 空课对比」
4. `src/components/ScheduleExportModal.tsx`（约 L708，`exportStyles.root: { flex: 1 }`）——「更多 → 导出与分享」
5. `src/components/CourseSearchStatsModal.tsx`（约 L53，`styles.root: { flex: 1 }`）——「更多 → 搜索与统计」
6. `src/components/HolidayShiftModal.tsx`（约 L332，`styles.root: { flex: 1 }`）——顺带修复！
7. `src/components/CourseEditorPanel.tsx`（约 L432，`styles.scrollBody: { flex: 1 }`）——顺带修复！

> **GPT 自查要求**：请再检查上述 7 个文件内是否有 `ScrollView` / `FlatList` 直接作为 `root` 子项且依赖 `flex: 1` 撑开，以及 `ScheduleEditSheet.tsx` 是否使用 `PrismSheet` 或自有底部面板（如有同类塌陷一并修复）。

#### B. 必须保持自适应高度（`fillHeight={false}`，默认）的 6 个调用点
1. `src/components/ColorPickerSheet.tsx`（约 L67）
2. `src/components/PasteImportModal.tsx`（约 L52）
3. `src/components/GradeProjection.tsx`（约 L136，`styles.body` 仅含 padding）
4. `src/components/GradeEditorPanel.tsx`（约 L302、L632、L760，3 处均直接包裹无 `flex: 1` 的 `ScrollView`）
5. `src/components/GraduationProgressCard.tsx`（约 L594，直接包裹无 `flex: 1` 的 `ScrollView`）
6. `src/screens/ImportScreen.tsx`（约 L579，直接包裹无 `flex: 1` 的 `ScrollView`）

### 2.3 具体改动规格
- 修改 `src/components/prism/PrismSheet.tsx`：
  1. 在 `PrismSheetProps` 新增可选属性：`fillHeight?: boolean`（默认 `false`），附 JSDoc 说明：用于内部根容器为 `flex: 1` 或多 Tab 滚动列表的高弹窗。
  2. 当 `fillHeight` 为 `true` 时：
     - `sheet` 样式同时附加 `{ height: maxSheetHeight }`（保留 `maxHeight: maxSheetHeight`）；
     - `body` 容器样式附加 `{ flex: 1 }`（即 `[styles.body, fillHeight && styles.bodyFill]`，其中 `bodyFill: { flex: 1 }`）；
     - 确保 `keyboardHost` 在 `fillHeight` 下不裁切或挤压高度（注意 `KeyboardAvoidingView` 在 Android 上 `behavior={undefined}`、iOS 上 `behavior="padding"`，验证 `maxSheetHeight` 在软键盘弹起时仍正常收缩不溢出顶部安全区，建议 `maxSheetHeight = Math.min(Math.round(screenHeight * maxHeightRatio), Math.max(240, screenHeight - insets.top - 12))`）。
  3. 检查 `PrismSheet` 内 `Modal` 的 `statusBarTranslucent` 与 `inline` 模式下 `zIndex`：在 `MoreToolsScreen` 中 5 个弹窗走默认 `<Modal>`（独立原生窗口），不会再与底部 Dock 重叠。
- 修改上述 7 个高弹窗文件，在 `<PrismSheet ...>` 上传入 `fillHeight`。

---

## 3. 模块二：整合「背景风格」与 HCT 配色逻辑，拆分「课程卡片样式」（T2 + T3）

### 3.1 领域模型与向后兼容策略
- **持久化字段保持零破坏兼容**：
  - `src/constants/backgrounds.ts` 中 `BackgroundMode` 保持 `"gradient" | "solid" | "image"`（无需数据迁移，旧版存储与备份 JSON 无缝兼容）：
    - `"gradient"` → UI 文案：**「灵动光效」**
    - `"solid"` → UI 文案：**「纯净纯色」**
    - `"image"` → UI 文案：**「自选背景」**
  - `src/store/useSettings.ts` 与 `src/utils/backup.ts`：
    - 保留 `colorStyle`（默认 `"vivid"`）、`backgroundMode`、`backgroundTint`、`backgroundEffect`、`backgroundImage`、`backgroundDim`；
    - 对历史遗留字段 `backgroundSolidColor` 保留宽容反序列化与校验（旧备份导入含 `backgroundSolidColor` 时不报错），但不再在 UI 暴露独立纯色调色板，也不再让 `backgroundSolidColor` 驱动页面背景或明暗模式。

### 3.2 HCT 配色风格生效边界（核心联动逻辑）
1. **`src/theme/PrismThemeProvider.tsx`**：
   - 从 `useSettings` 读取 `backgroundMode`（`useSettings((s) => s.backgroundMode)`）。
   - 计算实际生效的 HCT 风格：
     ```ts
     const effectiveColorStyle: ColorStyle =
       backgroundMode === "solid" ? colorStyle : "vivid";
     ```
   - `generatePrismColorScheme({ seedColor: primaryColor, brightness, style: effectiveColorStyle, pureBlack })` 改为传入 `effectiveColorStyle`！
   - 在 `PrismThemeValue` 中：
     - 保留 `colorStyle`（持久化选择值）并新增 `effectiveColorStyle`（当前实际生效风格）与 `backgroundMode`（供 `Backdrop` / `ThemeLivePreview` / 子组件直接消费，避免重复订阅）。
   - 更新 `ThemeCrossFade()` 的 `signature`，纳入 `backgroundMode` 与 `effectiveColorStyle`：
     ```ts
     const signature = `${brightness}:${pureBlack ? 1 : 0}:${primaryColor}:${effectiveColorStyle}:${backgroundMode}`;
     ```
   - **效果核对**：
     - 选「灵动光效」或「自选背景」时：`effectiveColorStyle === "vivid"`，即使之前在纯色下选过 `monochrome`（单色灰阶）或 `soft` / `tinted`，也不会把按钮、图标或背景染灰/变色；主题色板仍控制全局按钮/开关/高亮强调色。
     - 切回「纯净纯色」时：自动恢复用户保存的 `colorStyle`（鲜艳 / 淡彩 / 柔和 / 单色），并由 HCT 引擎同步生成全站 `page / card / block / inset` 4 层明度表面色（与 FlClash 一致）。

2. **`src/app/_layout.tsx`（约 L224-257）**：
   - **移除**旧的 `solidColor` 劫持 `effectiveAppearance` 的逻辑：
     ```ts
     // 删除：
     // const solidColor = useSettings((s) => s.backgroundMode === "solid" ? s.backgroundSolidColor : null);
     // const effectiveAppearance = solidColor ? (getColorTone(solidColor) >= 50 ? "light" : "dark") : appearance;
     ```
     直接使用 `appearance` 驱动 `appColorScheme.set(appearance)`，确保「纯净纯色」下浅色 / 深色 / 跟随系统 / 纯黑 OLED 全部正常工作！
   - 检查 `navTheme.colors.background`：深色/纯黑/浅色下与 `Backdrop` 协调，无闪白或跳色。

3. **`src/components/Backdrop.tsx`**：
   - 从 `useSettings` 读取 `backgroundMode`（不再读取 `backgroundSolidColor`），从 `usePrismTheme()` 读取 `colorScheme`、`liquidGlassMode`、`effectiveColorStyle`、`pureBlack`。
   - 当 `backgroundMode === "solid"` 时：
     - 底色严格使用 `const solidPageColor = resolveSurfaceColor(colorScheme, "page");`（浅色下为 HCT `surfaceContainer`，深色下为 HCT `surface`，纯黑 OLED 下自动为 `#000000`）；
     - 渲染纯色底面 + 色温过渡薄纱 `Animated.View`（确保在「纯净纯色」内切换 4 种 HCT 风格或主题色时也能平滑过渡，不生硬跳变）；
     - 不渲染 `LinearGradient`、不渲染 `Svg` 径向光场、不渲染壁纸层。
   - 当 `backgroundMode === "gradient"`（灵动光效）时：
     - 保留现有 `BACKGROUND_PRESETS[resolveTint(tint)]` 三段渐变 + `backgroundEffect === "aurora"` 静态 SVG 径向光场（`plain` 时仅保留三段渐变），完全不受 `colorStyle` 影响。
   - 当 `backgroundMode === "image"`（自选背景）时：
     - 保留壁纸 `ImageBackground` + 可调可读性遮罩 `effectiveDim`（当未上传图片时优雅降级显示默认灵动光效渐变或提示底色，不出现黑屏）。
   - 检查 `themeSignature`：包含 `backgroundMode`、`solidPageColor` / `tint`、`isDark`、`richGlassBackdrop`，保证 3 模式互切均有平滑过渡。

4. **`src/components/prism/ThemeLivePreview.tsx`**：
   - 订阅 `backgroundMode`、`backgroundTint`、`backgroundEffect`、`backgroundImage`、`backgroundDim`（来自 `useSettings`）。
   - 让顶部迷你手机壳 (`phoneShell`) 内部底景实时同步反映当前背景风格：
     - `solid`（纯净纯色）：使用 `resolveSurfaceColor(colorScheme, "page")`（实时体现 4 种 HCT 风格 + 明暗 + 纯黑 OLED）。
     - `gradient`（灵动光效）：在 `phoneShell` 内渲染 `LinearGradient`（使用 `BACKGROUND_PRESETS[resolveTint(backgroundTint)]` 对应的 `glassLight/glassDark` 或 `light/dark` 色带）+ 当 `backgroundEffect === "aurora"` 时叠一层轻量柔和光斑指示（可用轻量双层圆形渐变或极简 View/LinearGradient，避免在预览小图里叠加过多 SVG）。
     - `image`（自选背景）：有 `backgroundImage` 时渲染 `Image` (`resizeMode="cover"`) + 与 `Backdrop` 一致的暗/亮遮罩层；无图时回退到默认底色。

5. **`src/screens/settings/AppearanceSettings.tsx` 与 `src/screens/SettingsScreen.tsx`**：
   - **严格按以下顺序组织 `AppearanceSettings.tsx` 的模块**（全部采用独立 `PrismListGroup`）：
     1. **顶部交互预览**：`<ThemeLivePreview />`
     2. **模块 1：`明暗外观`**（`header="明暗外观"`）：跟随系统 / 浅色 / 深色 + 纯黑模式（OLED）开关
     3. **模块 2：`主题色板`**（`header="主题色板"`）：仅保留色点网格、添加自定义色点、`管理` / `重置` 按钮；**移除此模块内的「HCT 配色风格」子区块**
     4. **模块 3：`背景风格`**（**独立新模块**，`header="背景风格"`）：
        - 顶部分段控制器：`BG_MODES` 文案更新为：
          - `{ key: "gradient", label: "灵动光效" }`
          - `{ key: "solid", label: "纯净纯色" }`
          - `{ key: "image", label: "自选背景" }`
        - **条件渲染对应细节项（三选一互斥，绝不混显）**：
          - 选中 **`灵动光效` (`gradient`)**：展示「背景氛围色调（6 套预设）」2x3 色块 + 「背景光效（极光柔光 / 纯净渐变）」分段开关；
          - 选中 **`纯净纯色` (`solid`)**：展示原「HCT 配色风格（鲜艳 / 淡彩 / 柔和 / 单色）」2x2 卡片 + 一行简短提示（如「基于当前主题色与明暗/纯黑模式动态生成全站纯色表面，对齐 FlClash 风格」）；**移除旧的「打开调色板」「使用纯白背景」按钮与对应 `<ColorPickerSheet>`**；
          - 选中 **`自选背景` (`image`)**：展示壁纸缩略图 +「上传背景图 / 更换背景图 / 移除背景图」按钮 +（有图时）「壁纸遮罩浓度（原图 / 轻柔 / 适中 / 深邃）」。
     5. **模块 4：`课程卡片样式`**（**完全拆出的独立模块**，`header="课程卡片样式"`）：
        - 仅保留 2x2 课程卡片材质预览网格（`玻璃` / `气泡` / `柔雾` / `扁平`）以及原有 `footer` 说明文案；
        - 彻底剥离背景切换分段器与所有背景子选项。
     6. **模块 5：`导航、动效与字体`**（`header="导航、动效与字体"`）：保持导航栏样式、Tab 切换动效、液态玻璃渲染档位、全局字体缩放。
   - **顺带检查 `GlassMaterialPreview.tsx`**：
     - 当 `backgroundMode === "solid"` 时，课程卡片材质预览里的背景波浪是否仍使用 `backgroundTint` 展示折射对比（建议保留彩色渐变纹理作为材质样品底图，否则在纯白/纯黑纯色底上看不出「玻璃 / 气泡 / 柔雾 / 扁平」的折射区别！请在代码注释中写明这一点）。
   - **顺带更新 `SettingsScreen.tsx`**：
     - L71「外观与主题」副标题调整为 `"主题色板、背景风格、课程卡片与液态玻璃"`。

---

## 4. 模块三：根治图二灰白方框伪影、快速切 Tab 卡顿，并统一四主 Tab 动态入场（T4 + T5）

### 4.1 根因全链条诊断（已通过源码验证）
1. **图二灰白方框与加载突兀感**：
   - `MoreToolsScreen.tsx`（L90-104）对包裹 `<PrismCard>`（内含 Android `NativeLiquidGlassView` + AGSL `RenderEffect` 模糊）的 `Animated.View` 执行 `opacity: 0 → 1` 且附加 `120 + index * 55` ms 延迟（第 5 张卡延迟高达 340ms）。
   - 在 Android `ultra` 液态玻璃档位下，对带 `RenderEffect` / `BlurView` 的子树父节点施加 `0 < opacity < 1` 会强制触发硬件离屏 `saveLayer` 混合，导致圆角内出现尖角白框与外围灰暗脏边（即图二视觉缺陷）。
   - `GradesScreen.tsx`（L638、L654）也使用了 `FadeInDown.springify()`（隐含 `opacity: 0 → 1`），存在同样隐患。
2. **快速点击底栏切换卡顿掉帧**：
   - **4 份重复背景与嵌套 `BlurTarget`**：当前 `CourseScheduleScreen`、`GradesScreen`、`MoreToolsScreen`、`SettingsScreen` 各自包裹一份 `<Backdrop>`（每份各自创建 `LinearGradient` + SVG 4 球径向光场 + `NativeLiquidGlassTargetView`），且全位于 `(tabs)/_layout.tsx` 的 `<PrismGlassHost>` 内。
   - **非活跃 Tab 默认卸载/重建**：`node_modules/expo-router/build/ui/TabSlot.js`（L61-63、L110-119）默认 `detachInactiveScreens = ['android', 'ios']`。每次切 Tab 时 `react-native-screens` 将旧 Tab 从原生视图树 detach、将新 Tab 重新 attach，迫使页面内所有 `LiquidGlassView` 触发 `onDetachedFromWindow` / `onAttachedToWindow`、`findNearestBlurTarget()`、`configureBlurTarget()`、`applyRenderEffect()` 与 `postBindRefreshRunnable` 延迟重绘风暴！
   - **整屏 `slotWrap` 离屏淡入**：`src/app/(tabs)/_layout.tsx`（L154-205、L226-231）在切换 Tab 时对整个 `<TabSlot />` 做 `opacity: 0.86 → 1`（或 `0.62 → 1`）+ `translateX: ±20 → 0`，再次触发整屏离屏 alpha 合成与每帧重模糊。
   - **原生 `capturePreDraw` 放大重绘**：`modules/liquid-glass/android/src/main/java/expo/modules/liquidglass/LiquidGlassModule.kt`（L578-595）在卡片位移动画的每一帧都对每张卡执行 `target.invalidate(); blurView.invalidate(); invalidate();`。当 5 张卡同时平移动画时，每帧会触发 5 次全屏 `target.invalidate()`。
3. **课表 / 成绩 / 设置页缺少一致的动态入场**：
   - `SettingsShared.tsx`（L51-56）的 `useCardEnter` 在 `glassMode === "ultra"` 时直接返回 `undefined`，导致设置页在极致玻璃模式下完全静止；
   - `CourseScheduleScreen` 顶栏与主体、`GradesScreen` 列表主体缺少统一且受控的切页入场微弹。

### 4.2 架构级优化方案（Shared Backdrop + Kept-Mounted Tabs）
1. **将 `<Backdrop>` 提升到 `src/app/(tabs)/_layout.tsx` 共享单一背景层**：
   ```tsx
   <PrismGlassHost transparentBackground overlay={...}>
     <Backdrop>
       <Animated.View style={[styles.slotWrap, slotAnimStyle]}>
         <TabSlot detachInactiveScreens={false} />
       </Animated.View>
     </Backdrop>
   </PrismGlassHost>
   ```
   - **采样层级验证（切勿破坏）**：
     - 外层 `PrismGlassHost` 的 `TargetContainer` 包裹 `[Shared Backdrop + TabSlot]`，并将该目标通过 `GlassTargetProvider` 提供给 `overlay`（`PrismNavigationDock` 底栏与 `AssistantFloatingOrb` 浮球），使其继续实时折射「背景 + 滚动正文」。
     - 内层共享 `<Backdrop>` 的 `TargetContainer` 仅包裹静态背景层（渐变/光场/纯色/壁纸），并通过其 `GlassTargetProvider` 提供给 `<TabSlot />` 内的 4 个 Tab，使所有 `PrismCard` / `CourseCard` / `GlassContainer` 共享同一个常驻静态背景模糊源，**零重复创建、零递归采样**。
   - **四主 Tab 去重 `<Backdrop>` 与安全区防双倍 padding**：
     - 共享 `<Backdrop>` 已经对内容区施加了 `paddingTop: insets.top`。
     - 为以下 4 个 Tab 屏幕支持 `inTabBar?: boolean`（其中 `GradesScreen` 与 `SettingsScreen` 已有 `inTabBar` 属性，给 `CourseScheduleScreen`、`MoreToolsScreen` 与 `SettingsPage` 补齐 `inTabBar` 或 `omitBackdrop` 属性）：
       - `src/app/(tabs)/index.tsx` → `<CourseScheduleScreen inTabBar ... />`
       - `src/app/(tabs)/grades.tsx` → `<GradesScreen inTabBar />`
       - `src/app/(tabs)/more.tsx` → `<MoreToolsScreen inTabBar />`
       - `src/app/(tabs)/settings.tsx` → `<SettingsScreen inTabBar />`（透传给 `SettingsPage` 的 `omitBackdrop={inTabBar}`）
     - 当 `inTabBar === true` 时，页面不再渲染嵌套 `<Backdrop>`（直接渲染透明 `<View style={{ flex: 1 }}>` 包裹正文），既消除 4 份重复背景，也避免顶部 `insets.top` 叠加双倍空白！
     - **非 Tab 独立页面不动**：`/settings/[category]`（`SettingsCategoryScreen` 传 `inTabBar={false}`）、`/assistant`、`/import`、`/farm`、`/whale-settings` 继续使用自带 `<Backdrop>`。

2. **关闭非活跃 Tab 卸载（`detachInactiveScreens={false}`）**：
   - 在 `src/app/(tabs)/_layout.tsx` 中将 `<TabSlot />` 改为 `<TabSlot detachInactiveScreens={false} />`。
   - 核查已确认的 Expo Router 实现（`node_modules/expo-router/build/ui/TabSlot.js` L110-146）：
     - 非活跃 Tab 保持挂载但样式切为 `display: 'none', zIndex: -1`，不拦截触摸、不参与绘制、原生 `isShown === false`（`capturePreDraw` 自动跳过），切回时零原生 detach/attach 开销。
   - **重要边界核查（请 GPT 特别验证）**：
     - 当 Tab A 处于 `display: 'none'` 时，用户在「外观与主题」修改了背景风格/背景色调，随后切回 Tab A 时，Tab A 中保持挂载的 `NativeLiquidGlassView` 是否会因 `(captureX, captureY)` 未变而停留在旧背景缓存？
     - 解决方案（双保险）：
       1. `Backdrop` 背景变更本身会重绘共享 `TargetContainer`；
       2. 在 `modules/liquid-glass/.../LiquidGlassModule.kt` 中检查 `onVisibilityAggregated(isVisible: Boolean)`（或 `onVisibilityChanged`）：当 `isVisible` 从 `false` 变为 `true` 且已绑定 `configuredTarget` 时，调用一次轻量的 `blurView.invalidate(); invalidate();`（不重复查找 target、不重建 RenderEffect），即可保证切回时 100% 与最新背景同步！

3. **清理 `(tabs)/_layout.tsx` 的整屏 `slotWrap` 冲突动画**：
   - 在 `src/app/(tabs)/_layout.tsx` 中：
     - 当 `liquidGlassMode !== "none"` 时，**严禁**对 `slotWrap` 设置 `slotOpacity < 1`（恒保持 `opacity: 1`），彻底消除切换瞬间的整屏离屏层和玻璃卡片灰框；
     - 每次切换前调用 `cancelAnimation(slotOpacity)` 与 `cancelAnimation(slotTranslateX)`；
     - 当 `tabAnimation === "slide"` 时，采用更短促跟手的微距滑入（如 `±12px → 0`，`150ms`，`Easing.out(Easing.cubic)`）；当连续切 Tab 间隔 `< 240ms` 时跳过位移动画直接瞬切到 `0`，确保快速狂点底栏 0 卡顿、0 掉帧。
     - 当 `tabAnimation === "fade"` 且 `liquidGlassMode !== "none"` 时，改用极轻缩放/微位移（如 `translateY: 6 → 0`）替代离屏 `opacity` 淡入，避免再次触发 Android `RenderEffect` 灰框。

4. **原生 `LiquidGlassModule.kt` 轻量性能护栏（仅在安全前提下微调）**：
   - 检查 `modules/liquid-glass/android/src/main/java/expo/modules/liquidglass/LiquidGlassModule.kt`（约 L578-595 `capturePreDraw`）：
     - 当 `captureX != x || captureY != y` 时，卡片在静态背景上平移本身并不改变背景内容；可评估移除或节流 `capturePreDraw` 中对 `target.invalidate()` 的高频调用（仅在 `target` 尚未绘制过或低频节流时调用，常规位移仅 `blurView.invalidate(); invalidate()`），避免 5 张卡入场时每帧触发 5 次全屏背景重绘！
     - 补充 `onVisibilityAggregated(isVisible: Boolean)` 恢复可见时的单次 `blurView.invalidate(); invalidate();`（配合 `detachInactiveScreens={false}` 防旧背景残留）。
     - **严禁破坏 `scripts/check-liquid-glass.cjs` 的所有 Kotlin 静态契约断言**（所有 AGSL uniform、`Color.TRANSPARENT`、`allowTargetLookup`、`findNearestBlurTarget`、`OnLayoutChangeListener`、`candidate.rootView === this.rootView` 等）。

### 4.3 四主 Tab 统一「极速错峰微弹入场」动效设计（T5）
1. **新增统一动效工具**：
   - 新建 `src/hooks/useTabEnterMotion.ts` 与 `src/components/prism/TabEnterSection.tsx`（并从 `src/components/prism/index.ts` 导出）：
     - 维护一个轻量模块级时间戳记录最近一次 Tab 焦点切换时间（如 `lastTabFocusAt`）与全局快速连点窗口（如 `RAPID_SWITCH_MS = 260`）。
     - 核心行为（由 `useIsFocused()` 驱动）：
       - 若 `reducedMotion || tabAnimation === "none"` 或命中快速连点节流（距离上次切 Tab `< 260ms`）：立即 `progress.set(1)`，零延迟、零动画堆积；
       - 常规切入：在 `useLayoutEffect`（或 focus 边沿触发）先 `cancelAnimation(progress)`，设为 `0`，随后 `withDelay(Math.min(index * 24, 96), withSpring(1, { damping: 22, stiffness: 280, mass: 0.72 }))`（**0ms 起手，24ms 紧凑错峰，总延迟封顶 96ms，不再有 120ms+340ms 的空窗突兀感**）。
       - **核心防灰框规则**：
         - 当 `liquidGlassMode !== "none"`（标准 / 极致玻璃）：
           ```ts
           // opacity 恒为 1！绝不对玻璃外层做 0->1 淡入
           return {
             transform: [
               { translateY: 14 * (1 - p) },
               { scale: 0.978 + 0.022 * p },
             ],
           };
           ```
         - 当 `liquidGlassMode === "none"`（纯色扁平，无原生 BlurView）：
           ```ts
           return {
             opacity: 0.72 + 0.28 * p,
             transform: [
               { translateY: 14 * (1 - p) },
               { scale: 0.98 + 0.02 * p },
             ],
           };
           ```
       - 离开 Tab（`!focused`）时：`cancelAnimation(progress)`，并重置为就绪态（切回时干净重播）。
       - 支持外部额外 `transform`（例如 `MoreToolsScreen` 的卡片按压缩放 `scale` 可组合进同一 `Animated.View` 或放在内层，避免 Reanimated transform 覆盖冲突）。

2. **四主 Tab 逐一接入规范**：
   - **更多 (`src/screens/MoreToolsScreen.tsx`)**：
     - 替换 `ToolTileCard` 中旧的 `withDelay(120 + index * 55, ...)` 与 `opacity: 0 → 1` 动画，接入 `useTabEnterMotion(index)`（标题区 `index = 0`，5 张工具卡 `index = 0..4`，按压 `scale` 保持跟手）。
   - **课表 (`src/screens/CourseScheduleScreen.tsx`)**：
     - 使用 `TabEnterSection` 分 2~3 个层级包裹：`ScheduleHeader`（`index = 0`）、日视图主体容器 / `WeekGrid` 容器（`index = 1`）；
     - 若需日视图单张课程卡轻微错峰，请确认不与 `ScheduleDayView` 的左右滑切日期手势及 `CourseCard` 自有按压/进入动效冲突（并检查 `CourseCard.tsx` 中的 `FadeInDown` 在玻璃模式下是否也应禁用 `opacity` 淡入，防止课表页出现同类方框伪影）。
   - **成绩 (`src/screens/GradesScreen.tsx`)**：
     - 使用 `TabEnterSection` 包裹头部总览区（`index = 0`）、毕业进度与分析槽位（`index = 1`）、列表主体容器（`index = 2`，或对 `ListHeaderComponent` 内主要分组做轻错峰，避免对 `FlatList` 每一行套重动画导致滚动掉帧）；
     - 同步修复 `GradesScreen.tsx` L638、L654 的 `FadeInDown`：在玻璃模式下关闭 `opacity` 淡入（改用纯位移或遵循 `useCardEnter`），消除潜在灰白方框。
   - **设置 (`src/screens/SettingsScreen.tsx` & `src/screens/settings/SettingsShared.tsx`)**：
     - 在 `SettingsScreen` 中，对 `SettingsOverview`（`index = 0`）、`偏好与管理` `PrismListGroup`（`index = 1`）、`UpdateCard`（`index = 2`）接入 `TabEnterSection`；
     - 保留设置二级子页（如 `AppearanceSettings`）的 `useCardEnter` 供非 Tab 路由进入使用，并可让 `useCardEnter` 在玻璃模式下也避免 `FadeIn` 的 `opacity` 伪影（无动画或纯轻微位移）。

---

## 5. 预计改动文件清单（供 GPT 逐项核对）

| 类别 | 文件路径 | 核心职责 |
| :--- | :--- | :--- |
| 弹窗修复 | `src/components/prism/PrismSheet.tsx` | 新增 `fillHeight` 支持（`height: maxSheetHeight` + `body: { flex: 1 }`）与顶部安全区高度封顶 |
| 弹窗修复 | `src/components/CourseTaskSheet.tsx` | 传入 `fillHeight` |
| 弹窗修复 | `src/components/CourseStudyModal.tsx` | 传入 `fillHeight` |
| 弹窗修复 | `src/components/PeerCompareModal.tsx` | 传入 `fillHeight` |
| 弹窗修复 | `src/components/ScheduleExportModal.tsx` | 传入 `fillHeight` |
| 弹窗修复 | `src/components/CourseSearchStatsModal.tsx` | 传入 `fillHeight` |
| 弹窗修复 | `src/components/HolidayShiftModal.tsx` | 传入 `fillHeight` |
| 弹窗修复 | `src/components/CourseEditorPanel.tsx` | 传入 `fillHeight` |
| 主题与背景 | `src/theme/PrismThemeProvider.tsx` | 新增 `effectiveColorStyle`（仅 `solid` 生效 HCT，其余固定 `"vivid"`）与 `backgroundMode` 暴露；更新 `ThemeCrossFade` 签名 |
| 主题与背景 | `src/app/_layout.tsx` | 移除 `solidColor` 对 `effectiveAppearance` 的劫持 |
| 主题与背景 | `src/components/Backdrop.tsx` | `solid` 模式改用 `resolveSurfaceColor(colorScheme, "page")`；完善过渡薄纱签名 |
| 主题与背景 | `src/components/prism/ThemeLivePreview.tsx` | 顶置迷你手机实时预览 3 种背景风格（灵动光效 / 纯净纯色 / 自选背景） |
| 主题与背景 | `src/screens/settings/AppearanceSettings.tsx` | 重组为 5 个独立模块：明暗外观 → 主题色板 → 背景风格（三选一互斥细节） → 课程卡片样式 → 导航动效字体；移除旧纯色调色板 |
| 主题与背景 | `src/screens/SettingsScreen.tsx` | 更新外观入口副标题；接入四主 Tab 统一入场动效与 `omitBackdrop={inTabBar}` |
| 性能与动效 | `src/app/(tabs)/_layout.tsx` | 共享单一 `<Backdrop>`；`<TabSlot detachInactiveScreens={false} />`；移除玻璃模式下 `slotWrap` 的 `opacity < 1` 与快速连点防堆积 |
| 性能与动效 | `src/hooks/useTabEnterMotion.ts`（新建） | 四主 Tab 统一「极速错峰微弹入场」Hook（玻璃模式零 `opacity` + 快速连点节流） |
| 性能与动效 | `src/components/prism/TabEnterSection.tsx`（新建） | 轻量封装组件，并从 `src/components/prism/index.ts` 导出 |
| 性能与动效 | `src/screens/MoreToolsScreen.tsx` | 支持 `inTabBar` 去重背景；替换旧 120ms+55ms*i `opacity` 卡片入场为统一动效 |
| 性能与动效 | `src/screens/CourseScheduleScreen.tsx` | 支持 `inTabBar` 去重背景；接入 `TabEnterSection`（不破坏手势与 `CourseCard`） |
| 性能与动效 | `src/screens/GradesScreen.tsx` | `inTabBar` 去重背景；接入 `TabEnterSection`；清理 `FadeInDown` 玻璃模式伪影 |
| 性能与动效 | `src/screens/settings/SettingsShared.tsx` | `SettingsPage` 支持 `omitBackdrop` 避免 Tab 内双层 `<Backdrop>` / 双倍 `insets.top` |
| 性能与动效 | `src/app/(tabs)/index.tsx`、`more.tsx` | 传递 `inTabBar` 属性（`grades.tsx`、`settings.tsx` 已传递，核对即可） |
| 原生护栏（按需） | `modules/liquid-glass/android/src/main/java/expo/modules/liquidglass/LiquidGlassModule.kt` | 评估节流 `capturePreDraw` 中对静态 `target.invalidate()` 的重复调用，并补充可见性恢复刷新 |
| 自动化测试 | `scripts/check-liquid-glass.cjs` + 新增校验脚本（并接入 `scripts/check-optimization.cjs`） | 更新旧断言 + 新增针对 T1~T5 的完整自动化回归校验 |

---

## 6. 关键陷阱与边界检查清单（GPT 实施时逐条防坑）

1. **避免双倍顶部安全区 (`insets.top`)**：
   - `Backdrop.tsx` L315 给子容器加了 `paddingTop: insets.top`。将 `<Backdrop>` 提升到 `(tabs)/_layout.tsx` 后，4 个主 Tab 自身不能再额外套 `<Backdrop>` 或重复加 `insets.top`；同时确认 `/settings/[category]` 等非 Tab 页面仍保留 `insets.top` 不会被状态栏遮挡。
2. **避免 `GlassTargetProvider` 递归采样**：
   - 必须保证 `<PrismGlassHost>` 在外、共享 `<Backdrop>` 在内：`PrismGlassHost` 的 `TargetContainer` 内对子级重置 `GlassTargetProvider(undefined)`，紧接着内部共享 `<Backdrop>` 为其兄弟 `<TabSlot />` 提供纯静态背景的 `GlassTargetProvider(backdropTarget)`，严禁卡片采到外层 `PrismGlassHost` 的 `TargetContainer`。
3. **检查 `backup.ts` 与 `useSettings.ts` 的历史备份兼容**：
   - 老用户的本地存储或 WebDAV / JSON 备份文件可能包含 `backgroundSolidColor: "#FFFFFF"`、`backgroundMode: "solid"` 或旧 `material: "clear"`。导入校验与 hydrate 必须继续宽容接受这些字段，不能因为移除纯色调色板 UI 而导致旧备份恢复失败。
4. **避免破坏 `scripts/check-liquid-glass.cjs` 的既有静态断言**：
   - 仔细检查 `scripts/check-liquid-glass.cjs` 全文（约 589 行），确认哪些断言检查了 `AppearanceSettings.tsx`、`Backdrop.tsx`、`LiquidGlassModule.kt` 的旧文案/旧结构，合理更新为新设计契约，同时不削弱任何光学参数、材质与原生模块防退化断言。
5. **检查 `CourseCard.tsx` 与 `ScheduleDayView.tsx` 的玻璃 `opacity` 动画**：
   - 搜索 `FadeIn` / `FadeInDown` / `opacity` 在主 Tab 卡片上的使用，确认在 `liquidGlassMode !== "none"` 时没有漏网的玻璃卡片淡入动画导致图二同款方框伪影。
6. **检查 `ThemeLivePreview` 内存与渲染开销**：
   - 预览组件应保持纯轻量视图，不额外挂载 `NativeLiquidGlassTargetView` 或重型 SVG。

---

## 7. 非真机测试与验收矩阵（GPT 必须全部执行并通过）

> **说明**：本次**不进行真机 / 模拟器安装与手工 UI 录制**，由用户后续真机验收；GPT 必须在本地完成以下全部静态检查与自动化测试，并在最终回复中贴出每条命令的真实执行结果。

### 7.1 必跑仓库既有命令
1. **TypeScript 类型检查**（必须 0 error）：
   ```bash
   npx tsc --noEmit
   ```
2. **ESLint 代码规范检查**（必须 0 error，尽量 0 新增 warning）：
   ```bash
   npx expo lint
   ```
3. **全量优化与回归测试套件**（必须全部 PASS）：
   ```bash
   npm run check:optimization
   ```

### 7.2 必须新增/更新的自动化回归验证项
请在 `scripts/check-liquid-glass.cjs` 中同步更新相关契约，并新增 `scripts/check-theme-background-and-sheets.cjs`（同时注册进 `scripts/check-optimization.cjs`），通过 `load-project-ts.cjs` 实际加载运行逻辑 + 源码契约断言覆盖以下场景：

1. **T1 弹窗高度防塌陷测试**：
   - 断言 `PrismSheet.tsx` 支持 `fillHeight` 且在 `fillHeight` 时赋予容器明确高度与 `body` `flex: 1`；
   - 断言 7 个高弹窗（`CourseTaskSheet`、`CourseStudyModal`、`PeerCompareModal`、`ScheduleExportModal`、`CourseSearchStatsModal`、`HolidayShiftModal`、`CourseEditorPanel`）全部传入 `fillHeight`；
   - 断言 6 个自适应矮弹窗（`ColorPickerSheet`、`PasteImportModal`、`GradeProjection`、`GradeEditorPanel`、`GraduationProgressCard`、`ImportScreen`）未误传 `fillHeight`。
2. **T2 HCT 与背景风格解耦逻辑单元测试**：
   - 直接测试 `effectiveColorStyle` 解析函数（建议抽成纯函数如 `resolveEffectiveColorStyle(backgroundMode, colorStyle)` 便于单测）：
     - `("gradient", "monochrome") -> "vivid"`
     - `("image", "soft") -> "vivid"`
     - `("solid", "monochrome") -> "monochrome"`
     - `("solid", "tinted") -> "tinted"`
     - `("solid", "soft") -> "soft"`
     - `("solid", "vivid") -> "vivid"`
   - 断言 `generatePrismColorScheme` 在 `solid` + 4 种 `colorStyle` + 浅/深/纯黑模式下，`resolveSurfaceColor(scheme, "page")` 产出正确页面底色（含 `dark + pureBlack === "#000000"`，且 `tinted` 与 `monochrome` 在浅色下色度存在预期差异）；
   - 断言 `src/app/_layout.tsx` 不再存在 `backgroundSolidColor` 覆写 `effectiveAppearance` 的逻辑；
   - 断言 `src/components/Backdrop.tsx` 在 `backgroundMode === "solid"` 时使用 `resolveSurfaceColor(colorScheme, "page")`；
   - 断言旧备份 JSON（含 `backgroundSolidColor` 与 `backgroundMode: "solid"`）仍可通过 `src/utils/backup.ts` 校验。
3. **T3 外观设置模块拆分与顺序断言**：
   - 断言 `AppearanceSettings.tsx` 包含独立的 `header="主题色板"`、`header="背景风格"`、`header="课程卡片样式"`、`header="导航、动效与字体"`，且出现顺序为：明暗外观 → 主题色板 → 背景风格 → 课程卡片样式 → 导航、动效与字体；
   - 断言 `BG_MODES` 文案为「灵动光效 / 纯净纯色 / 自选背景」，且 3 种模式的细节项严格互斥；
   - 断言旧纯色调色板按钮（`打开调色板` / `使用纯白背景`）已移除；
   - 断言 `ThemeLivePreview.tsx` 已消费 `backgroundMode` / `backgroundTint` / `backgroundImage`。
4. **T4 & T5 Tab 性能与四页统一动效断言**：
   - 断言 `src/app/(tabs)/_layout.tsx` 包裹共享 `<Backdrop>` 且设置 `detachInactiveScreens={false}`；
   - 断言 4 个主 Tab（`CourseScheduleScreen`、`GradesScreen`、`MoreToolsScreen`、`SettingsScreen`）均已接入统一 `TabEnterSection` / `useTabEnterMotion` 且在 `inTabBar` 时不重复渲染 `<Backdrop>`；
   - 断言 `MoreToolsScreen.tsx` 不再存在 `120 + index * 55` 延迟与玻璃卡片 `opacity: 0 → 1` 动画；
   - 断言 `useTabEnterMotion` 纯逻辑分支：玻璃模式下不输出 `< 1` 的 `opacity`，且快速连点节流函数在 `< RAPID_SWITCH_MS` 时判定跳过动画。

### 7.3 交付报告要求（供用户审阅）
请 GPT 在完成实施与测试后，输出简明交付报告，包含：
1. 对本方案的核查结果（发现了哪些漏项或需要修正之处，以及如何处理的）；
2. 实际修改/新增的文件清单与核心改动摘要；
3. `npx tsc --noEmit`、`npx expo lint`、`npm run check:optimization` 的实际运行结果；
4. 留给用户真机手测的简明 Checklist（5~6 条点检项即可）。
