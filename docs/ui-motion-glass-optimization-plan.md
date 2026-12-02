# Dark Study 全量 UI、液态玻璃、动效与内存深度优化技术方案（GPT 审校与执行版）

> **文档用途**：本方案面向后续负责编码实施的 GPT 模型。**请先对照仓库真实代码逐章审校与纠错，再按 Phase 1 → Phase 5 顺序落地并跑通全部本地自动化测试（暂不执行真机测试）。**  
> **目标仓库**：`d:\dark study`（`dark-study` v3.8.0）  
> **技术栈基线**（实测自 `package.json` 与 `app.json`）：
> - `expo: ~58.0.12`、`expo-router: ~58.0.21`、`react: 19.3.0`、`react-native: 0.88.0`
> - `react-native-reanimated: 4.7.1`、`react-native-gesture-handler: ~3.3.0`、`react-native-worklets: 0.13.0`、`react-native-screens: ~4.30.0`
> - `expo-blur: ~58.0.5`、`expo-linear-gradient: ~58.0.3`、`react-native-svg: 15.16.0`、`zustand: ^5.0.15`
> - `app.json` 已开启 `"reactCompiler": true`、`"typedRoutes": true`
> - Android 原生液态玻璃模块：`modules/liquid-glass/android/src/main/java/expo/modules/liquidglass/LiquidGlassModule.kt` 与 `DockContentLensView.kt`

---

## 给 GPT 的审校、纠错与执行前置指引

### 1. 强制工作流程（先审校纠错，再编码验证）
1. **逐章对照仓库现状源码核查**，重点审校以下三类潜在问题：
   - **遗漏检查**：用全库搜索再次核实是否有本方案未列出的引用点、边界状态、备份字段或回归测试脚本断言（如 `pureBlack`、`tabAnimation`、`PrismSheet`、彩蛋触发点等）。
   - **API 与兼容纠错**：核查本方案中的 API 用法在 **Expo SDK 58 / React 19.3 / React Native 0.88 / Reanimated 4.7.1 / RNGH 3.3.0 / React Compiler / Android `PixelCopy` + `BlurView`** 下是否存在更稳妥或无警告的写法（例如 `Modal` 内手势根节点是否需要 `GestureHandlerRootView` 包裹、Worklets `scheduleOnRN` 与 `runOnJS` 在 Reanimated 4.7.1 + worklets 0.13.0 中的统一用法、`expo-router/ui` `TabSlot` 与 `freezeOnBlur` 兼容性等）。
   - **直接修正**：若发现方案中的行号、函数名、参数设计或边界条件有误或不完整，**直接在实现中改正**，并在最终交付报告开头输出 **「方案审校与修正清单」**。
2. **严格遵守项目 `AGENTS.md` 规范**：
   - 不手改 `android/` 与 `ios/` 生成目录（仅修改显式本地 Expo Module：`modules/liquid-glass/`）；
   - 不擅自引入新第三方 npm 依赖；如确需安装包必须用 `npx expo install`，但本方案全部改造均基于现有依赖完成；
   - 优先复用既有 `Prism*` 组件与 `usePrismTheme()` HCT 体系；
   - 保持老用户本地持久化设置（`useSettings`）和历史备份 JSON（`src/utils/backup.ts`）**100% 向后兼容**。
3. **测试范围红线**：
   - **必须**全部跑通本地静态检查与自动化测试脚本（`npx tsc --noEmit`、`npx expo lint`、`npm run check:optimization` 及本次新增/更新的回归校验）；
   - **禁止**执行真机/模拟器安装构建、ADB 实机跑测或长时间交互测试（真机测试由用户本人完成以节省额度）。

---

## 已与用户对齐的 6 项核心决策摘要

| 决策域 | 最终拍板方案 |
| :--- | :--- |
| **1. Tab 与设置二级页动效** | 外观设置改为**纯二选一胶囊（「滑动」 / 「淡入」）**，移除 UI 上的「无动效」项（系统无障碍 `reduceMotion` 仍自动生效）。Tab 改**整页级平滑过渡**彻底消灭“振一下”抖动；设置二级页（`settings/[category]` 等）严格同步这两套效果（滑动=`slide_from_right`，淡入=`fade`）。 |
| **2. 二级弹窗高度、手势与玻璃质感** | 功能级二级弹窗（`更多` 5 个工具页 + `添加/编辑课程` + `节假日调休`）统一固定 **88% 屏高**（`UNIFIED_SHEET_HEIGHT_RATIO = 0.88`）；`编辑与管理`入口菜单及极短小表单（重命名/选色/制式选择等）保持紧凑自适应高度；**全部 `PrismSheet`** 升级为通透液态玻璃卡片质感 + 顶部灰条（及标题栏）支持跟手上下拖拽与用力下滑关闭。 |
| **3. 学期总周数滑动胶囊** | 改为独占一行宽度的**横向可滑动周数胶囊轨（1~30 周）**，复用主页周次条视觉与交互风格，支持左右滑动、点选与拖拽选周，当前选中周自动滚动居中，右侧保留 `- / +` 微调按钮；选中任意周数后上方「放假日期」按开学周一实时推算更新。 |
| **4. 全站 7 个小彩蛋风格统一** | 6 个弹窗彩蛋（`AmbientCraft` 3 个 + `AfterHours` 3 个）全部重构为跟随明暗模式与主题色的液态玻璃弹窗与重绘插画；全屏「星空夜空 (`NightSky`)」保留深邃夜空舞台，将其内胶囊顶栏、大肥鱼气泡、信笺卡与图鉴/许愿二级弹窗升级为统一的深色液态玻璃质感。 |
| **5. 大肥鱼悬浮球视觉重塑** | **仅重构主页悬浮球（`AssistantFloatingOrb`）**：彻底移除代码中绘制的蓝色水池/水雾/浪花/青蓝外光晕与蓝星泡泡，直接将透明抠图 `assets/whale/avatar-sheet.png` 放入与底栏一致的系统液态玻璃球，边缘高光与微光跟随系统主题色，保留轻柔眨眼与微呼吸同时降低动效与内存开销。 |
| **6. 测试与交付约束** | 本地完成全部静态检查与自动化回归用例更新，不跑真机测试；文末输出结构化交付清单供用户真机核验。 |

---

## 10 大改造模块代码级详设

---

### 模块 1：外观与主题实时预览重构（1:1 对齐真实主页布局）— 对应图一

#### 1.1 现状问题与根因
- 目标文件：`src/components/prism/ThemeLivePreview.tsx`（当前 565 行）。
- 现存问题：
  1. `MINI_TABS`（L24-29）只有 4 项（`课表 / 成绩 / 更多 / 设置`），缺少底部导航栏真实的居中第 3 项「编辑 (`add-circle`)」；
  2. Tab 0「课表」预览区（L216-295）只画了一个「课表」文字标题 + 两个纯圆点 + 3 张抽象骨架横条卡片，完全不符合真实课表主页（大二上 ⌄、第 11 周、周次滑动胶囊条、星期胶囊条、课程卡色条与时间/节次标签、底部提示条与悬浮球）；
  3. 预览区切换动画沿用旧的 `TAB_ENTER_SPRING`（欠阻尼回弹）和玻璃模式下锁定 `opacity = 1` 的 `getTabEnterStyle`（L118-120），与图一及重做后的切换动效不匹配。

#### 1.2 设计与改造清单
- **文件**：`src/components/prism/ThemeLivePreview.tsx`
- **手机壳与背景透视**：
  - 适当微调尺寸（例如 `PHONE_WIDTH = 178`，`PHONE_HEIGHT = Math.round((PHONE_WIDTH * 17) / 9)` ≈ `336`），保证精细元素清晰可辨且不撑高页面；
  - 完整响应 `backgroundMode`（`gradient` / `solid` / `image`）、`backgroundTint`、`backgroundEffect`（`aurora` / `plain`）、`backgroundImage`、`liquidGlassMode`。
- **5 项迷你导航栏（1:1 对齐 `src/app/(tabs)/_layout.tsx` `DOCK_ITEMS`）**：
  - 顺序：`课表 (calendar)` · `成绩 (school)` · `编辑 (add-circle)` · `更多 (grid)` · `设置 (options)`；
  - 遵循 `floatingNavBar` 切换悬浮胶囊 / 贴底通栏样式，选中透镜高亮使用当前 `colorScheme.primary` 柔化玻璃态；
  - 点击 `课表 / 成绩 / 更多 / 设置`（索引 `0, 1, 3, 4`）切换预览页并播放对应的 **「滑动 / 淡入」** 过渡；
  - 点击居中 `编辑`（索引 `2`）不切换当前选中 Tab 高亮，而是在迷你手机底部轻柔弹出一个**微缩玻璃半屏弹窗剪影**（再次点击或点遮罩/切换 Tab 收起），直观预览二级弹窗玻璃卡片效果。
- **4 个迷你页面按真实布局重绘**：
  1. **Tab 0 · 课表（重点对齐图二）**：
     - 顶行微缩 `大二上 ⌄`；
     - 标题行：左侧 `第 11 周` + 日期微缩条，右侧微缩 **「视图切换双图标胶囊（内含缩小后的同心选中光圈）」** + 微缩 **「时钟胶囊」**；
     - 横向微缩**周次胶囊条**（多格数字块，第 11 周高亮）+ 微缩**星期胶囊条**（7 格，周二高亮）；
     - 2 张真实结构微缩课程卡：左侧 `colorScheme.primary` 竖条 + 粗标题条 + 时间文本与浅色节次微缩胶囊 + 蓝色圆点教室条 + 右侧「已结束」小胶囊；
     - 底部 1 条「今天没有其他安排」微缩胶囊条（半透至悬浮底栏下方，体现悬浮玻璃透视）；
     - 右下侧边缘微缩玻璃悬浮球剪影（同步去蓝底）。
  2. **Tab 1 · 成绩**：`成绩` 标题 + 学年筛选胶囊行 + `2.84` 成绩汇总大玻璃卡 + 2 行微缩成绩单卡。
  3. **Tab 3 · 更多**：`更多` 标题 + `2×2 + 1` 矩形玻璃工具磁贴（带彩色图标方框与角标圆点）。
  4. **Tab 4 · 设置**：`设置` 标题 + 概览卡 + 分组列表行（带左侧色块图标）。
- **预览切换动画对齐模块 9**：
  - 放弃 `TAB_ENTER_SPRING` 与 `getTabEnterStyle` 旧逻辑，接入与真实 Tab 一致的整页级「滑动 (`slide`) / 淡入 (`fade`)」曲线（无回弹、无 `scale` 缩放、开启液态玻璃时淡入同样有效）；
  - 当用户在下方切换 `tabAnimation` 时，自动重播一次清晰可辨的预览动画。

#### 1.3 边界与自检点
- 校验 `ThemeLivePreview.tsx` 中不再解构或传递 `pureBlack`；
- 确保迷你手机内部全部使用轻量 `View` / `LinearGradient` / `Text`（`numberOfLines={1}` + 固定微缩字号），不额外挂载原生 `BlurView` 避免设置页卡顿。

---

### 模块 2：彻底移除「纯黑模式 (OLED)」— 对应图一

#### 2.1 全库受影响文件盘点（18 个源码文件 + 2 个回归脚本）
GPT 实现前务必再执行一次全库检索确认无新增遗漏：
1. **设置 UI 与预览**：
   - `src/screens/settings/AppearanceSettings.tsx`（L276, L345, L356-365）：删除「明暗外观」卡片下的「纯黑模式 (OLED)」开关行、分隔线及相关状态引用；
   - `src/components/prism/ThemeLivePreview.tsx`（L36, L44, L71）；
   - `src/components/GlassMaterialPreview.tsx`（L26, L111）；
   - `src/components/CourseWidgetSettings.tsx`（L263, L279, L280）；
   - `src/components/DesktopPetSettings.tsx`（L103, L153, L154）。
2. **主题引擎与玻璃体系**：
   - `src/theme/hct.ts`（L488-501）：移除 `GeneratePrismSchemeOptions.pureBlack` 及 `#000000` 纯黑阶梯分支，深色模式统一采用默认 HCT 深灰表面阶梯；
   - `src/theme/PrismThemeProvider.tsx`（L52, L66, L76, L137, L150, L152, L168, L183, L262, L265, L270）：从 `PrismThemeValue`、Provider 和 `ThemeCrossFade` signature 中移除 `pureBlack`；
   - `src/components/prism/PrismLiquidGlass.tsx`（L150, L158, L170, L173, L178, L188, L190, L242, L268, L294）：移除 `resolvePrismCardFallbackStyle` 的 `pureBlack` 形参与相关样式分支；
   - `src/components/prism/PrismSheet.tsx`（L73, L297）：更新注释，不再提及纯黑模式。
3. **业务组件与根路由**：
   - `src/app/_layout.tsx`（L224, L230, L242, L245, L252, L299, L349）：启动占位背景与 `AppNavigationTheme` 统一使用 `#0F1014`（暗色）/#EFEFF4（浅色）或 `resolveSurfaceColor`；
   - `src/components/CourseCard.tsx`（L90, L540）；
   - `src/components/grades/GradeRowCard.tsx`（L50, L71）；
   - `src/components/grades/GradesHeaderSection.tsx`（L157, L167）；
   - `src/components/assistant/AssistantOverlays.tsx`（L205）；
   - `src/components/CourseWidgetSync.tsx`（L20, L23, L24）；
   - `src/utils/courseWidget.ts`（L243, L249, L255）。
4. **状态管理与备份兼容性（关键）**：
   - `src/store/useSettings.ts`（L132, L133, L185, L227, L320, L510, L590, L730-732, L770）：从 `SettingsState` 类型与默认值中移除 `pureBlack` 和 `setPureBlack`；但在 `persist` `merge` / `migrate` 阶段**安全忽略老存储中残留的 `pureBlack` 键**，保证老用户升级不报错；
   - `src/utils/backup.ts`（L33, L256）：导出时不再写入 `pureBlack`；**解析导入旧备份 JSON 时，若包含 `pureBlack` 字段静默剥离或忽略，绝不因多出旧字段而拒收历史备份**。
5. **回归测试脚本同步**：
   - `scripts/check-liquid-glass.cjs`（L355, L363, L369, L378, L379, L467）；
   - `scripts/check-theme-background-and-sheets.cjs`（L93-103）。

---

### 模块 3：根治「灵动光效」切换背景卡顿 & 换主题色“闪一下”卡顿（对标 FlClash 丝滑变色）— 对应图一

#### 3.1 代码级根因定位
1. **原生 `captureThemeCrossFade` 阻塞主线程 + 丢失玻璃着色器 + 淡出抢跑**（`modules/liquid-glass/android/src/main/java/expo/modules/liquidglass/LiquidGlassModule.kt` L80-130）：
   - L80-82：`Bitmap.createBitmap(content.width, content.height, ARGB_8888)` + `content.draw(canvas)` 在 UI 线程做全分辨率软件重绘：一方面主线程耗时且分配 ~13MB 内存；另一方面 **`View.draw(canvas)` 会丢失 Android 12+/13+ 硬件加速的 `RenderEffect` / AGSL 着色器模糊**，导致旧画面盖上去的那一瞬间玻璃卡片骤然变硬/白闪！
   - L107-110：只盲等了 2 个 `postOnAnimation`（约 33ms）就开始 `1 → 0` 淡出，此时 React + HCT 色板重算 + Fabric 提交新树可能尚未落地，于是半途出现旧色→未渲染帧→新色的二次跳闪。
2. **三重过渡效果叠打互掐**：
   - 切换主题色或背景时，同时触发了：① `runThemeCrossFade`（原生截屏 240ms 淡出）、② `Backdrop.tsx` L105-115 的 `veilOpacity = 0.62`（460ms 遮罩覆盖在背景上，反而在原生截屏淡出后把背景盖住发灰闪烁！）、③ `src/app/_layout.tsx` L122-130 `WhaleWaveCoordinator`（监听 `backgroundTint` / `appearance` / `material` 自动发射全屏径向波纹！）。
3. **后台隐藏页全部同步重渲染 + 原生模糊每帧空转**：
   - `(tabs)/_layout.tsx` L171 使用 `<TabSlot detachInactiveScreens={false} />`，且页面未隔离不可见更新，在「外观与主题」页面点击一次色卡，底层隐藏的 4 个页面同步重绘；
   - `LiquidGlassModule.kt` L990 `onVisibilityAggregated(false)` 没有停用 `BlurView.setBlurAutoUpdate(false)`，所有隐藏页上的模糊视图仍在每帧抽帧。
4. **`Backdrop.tsx` 切换光效重建 SVG**：
   - `AppearanceSettings.tsx` L542 `onChange={setBackgroundEffect}` 直接硬切状态，且 `Backdrop.tsx` L159-245 在 `aurora <-> plain` 切换时销毁/重建 4 组全屏 `<Svg><RadialGradient>`，造成明显的布局与采样卡顿。

#### 3.2 FlClash 级丝滑优化方案
1. **改造原生 `ThemeCrossFade` 为 `PixelCopy` + 0.5x 降采样 + 两段式确认揭幕**：
   - 修改文件：`modules/liquid-glass/android/src/main/java/expo/modules/liquidglass/LiquidGlassModule.kt`、`src/components/LiquidGlassNative.ts`、`src/theme/PrismThemeProvider.tsx`。
   - **硬件合成帧抓取（`PixelCopy`）**：
     - 在 `Build.VERSION.SDK_INT >= Build.VERSION_CODES.O` 上使用 `PixelCopy.request(window, srcRect, bitmap, { copyResult -> ... }, Handler(Looper.getMainLooper()))` 直接读取 Window 合成缓冲（完整保留 `LiquidGlassView` 的 AGSL 折射与模糊质感，零软件重绘丢效白闪）；API < 26 时降级回 `content.draw(canvas)`。
     - `srcRect` 精确裁取 `android.R.id.content` 在 Window 中的位置区域（避免状态栏/导航栏错位）。
   - **0.5x 降采样 Bitmap**：
     - `val bmpW = (content.width / 2).coerceAtLeast(1)`，`val bmpH = (content.height / 2).coerceAtLeast(1)`，使用 `Bitmap.Config.ARGB_8888`（内存从 ~13MB 降至 ~3.2MB，配合 `ImageView.ScaleType.FIT_XY` 双线性放大，220ms 淡出肉眼无锯齿）。
   - **两段式同步门控（彻底消灭抢跑闪跳）**：
     - 原生提供两个方法：
       1. `captureThemeCrossFade(maxHoldMs: Int): Promise<Boolean>`：抓取当前帧盖到 `decorView` 顶层（`alpha = 1f`），并挂载一个防死锁超时（如 `maxHoldMs = 260ms`，超时仍未收到 `reveal` 则自动淡出清理）；
       2. `revealThemeCrossFade(durationMs: Int): Promise<Boolean>`：收到 JS 新帧就绪信号后，启动 `ObjectAnimator.ofFloat(overlay, View.ALPHA, 1f, 0f)`（`duration = 220ms`，`PathInterpolator(0.22f, 1f, 0.36f, 1f)`），动画结束或取消立即调用 `clearActiveCrossFade()` 并 `bmp.recycle()`。
     - JS 侧 `runThemeCrossFade(apply, durationMs = 220)`（`src/theme/PrismThemeProvider.tsx`）：
       - 加并发防重入令牌（`crossFadeSeq`），高频连点多个主题色时立即取消前一次延迟揭幕并直接复用/刷新遮罩，不堆积动画；
       - 流程：`const ok = await captureNativeThemeCrossFade(260)` -> 执行 `apply()`（状态变更） -> 等待双 `requestAnimationFrame`（确保 React + Fabric 新主题颜色已真正光栅提交） -> 调用 `revealNativeThemeCrossFade(durationMs)`。
2. **清除三重过渡叠打**：
   - `src/components/Backdrop.tsx`：移除与原生 `ThemeCrossFade` 冲突的 460ms `veilOpacity = 0.62` 全屏遮罩（仅在不支持原生快照的 Web / 降级平台保留极轻 `180ms` 兜底淡出，Android 原生直接 0 干扰）；
   - `src/app/_layout.tsx`（L122-131 `WhaleWaveCoordinator`）：监听设置变化时，若当前路由处于 `/settings`（例如在「外观与主题」里调试颜色和背景），**跳过自动触发 `fireWave({ kind: "theme" })`**（仅在用户身处主页或助手页通过对话让大肥鱼切换氛围时播放水波纹仪式）。
3. **优化 `Backdrop.tsx` 灵动光效（`aurora` ↔ `plain` / 色调切换）**：
   - 把背景底层提取为 `React.memo` 组件 `BackdropSurface`，隔离子节点重渲染；
   - `aurora` 极光 SVG 层改用外层 `<Animated.View style={[StyleSheet.absoluteFill, auroraOpacityStyle]}>` 承接 `0 ↔ 1` 过渡（`200ms`, `Easing.out(Easing.cubic)`）：当处于 `gradient` 模式时直接渐变显隐光效而不销毁重建 `<Svg><RadialGradient>`，切换到 `image` 或 `solid` 模式或动画收尾后再按需释放；
   - `AppearanceSettings.tsx` L542 的 `背景光效` 分段控件切换改用 `runThemeCrossFade(() => setBackgroundEffect(next))`（或由 `Backdrop` 极光层内部平滑 `opacity` 过渡，二者择一不要叠加——推荐：切换 `backgroundEffect` 走 `Backdrop` 内部极光层 200ms 渐变不触发全屏截屏，切换 `backgroundMode` / `backgroundTint` 走 `runThemeCrossFade`）。
4. **协同性能底座**：配合模块 10 的原生 `BlurView` 不可见自动休眠 + 非激活页面防重渲染，换色与切背景达到 FlClash 同款一帧切换、丝滑融色。

---

### 模块 4：主页右上角视图切换选中淡色光圈缩小 — 对应图二

#### 4.1 现状问题与根因
- 目标文件：`src/components/schedule/ScheduleHeader.tsx`（L332-354, L923-925）、`src/components/prism/PrismSelectionTrack.tsx`（L70-72, L182-194）。
- 现存问题：`ScheduleHeader.tsx` 中 `viewSwitcherContent` 的 `PrismSelectionTrack` 高度为 `32`，`itemWidth={30}`，而 `PrismSelectionTrack` 默认 `insetX = 2, insetY = 2, radius = 10`，导致内部高亮光圈尺寸 `26 × 28`，几乎贴死外层胶囊壁，视觉显得偏大膨胀。

#### 4.2 具体改造
- 修改 `src/components/schedule/ScheduleHeader.tsx`：
  - `viewSwitcherContent` 的 `PrismSelectionTrack` 增加并调整属性：`itemWidth={30}`、`insetX={4.5}`、`insetY={4.5}`、`radius={AppCorner.full}`，同时给 `styles.switcherRow` 增加 `paddingHorizontal: 2`（让整颗胶囊内圈呈约 `21×23` 精致圆角胶囊，四周留白均匀）；
  - 图标保持 `size={14}` 居中对齐；
  - 可同步微调 `ScheduleHeader.tsx` 的 `PrismSelectionTrack` 非玻璃态浅色指示底色透明度（若当前走 `PrismSelectionTrack.tsx` L227 `rgba(colorScheme.primary, isDark ? 0.28 : 0.17)`，保持柔和通透不过重）。
- 核查 `src/components/prism/PrismSelectionTrack.tsx` L183：`growth = lift.get() * Math.min(insetX, insetY, 2.5)`，确保拖拽抬起放大时仍与外胶囊保持至少 `2dp` 安全边距。

---

### 模块 5：学期总周数可左右滑动胶囊 + 放假日期实时联动 — 对应图三

#### 5.1 现状问题与根因
- 目标文件：`src/screens/settings/ScheduleSemesterSettings.tsx`（L91-96, L308-342），数据层：`src/store/useStore.ts`（L466-487）、`src/utils/time.ts`。
- 现存问题：`ScheduleSemesterSettings.tsx` L320-325 使用了固定宽 `112dp` 且只有 `[16, 18, 20]` 3 个固定选项的 `PrismSegmentedControl`，右侧接 `-` / `+` 按钮，导致 16~20 以外的周数不可见且完全不支持横向滑动选择。

#### 5.2 具体改造
- 修改 `src/screens/settings/ScheduleSemesterSettings.tsx`：
  1. 将「学期总周数」区域改为**上下两行布局**：
     - **第一行（标题 + 当前值 + 微调）**：左侧「学期总周数」标签 + 当前副标（如 `共 ${schedule.totalWeeks} 周`，使用 `colorScheme.primary` 轻量化标出）；右侧保留紧凑的 `-` / `+` 按钮（`disabled` 边界：`<= 1` / `>= 30`）。
     - **第二行（1~30 周横向可滑动胶囊轨）**：独占整行宽度，复用与主页顶部周次条一致的胶囊容器（`PrismPill` 风格或胶囊圆角底槽 + `GestureDetector(scrollGesture)` + 横向 `ScrollView` + `PrismSelectionTrack`）：
       - 选项覆盖 `1 ~ 30` 周（`Array.from({ length: 30 }, (_, i) => i + 1)`，每格 `itemWidth={44}`、`gap={4}`，胶囊内清晰展示 `16周` / `18周` 或数字+`周`）；
       - 支持左右自由滑动浏览全部周数、点击任意周次选中、以及按住当前选中胶囊左右拖拽快速滑选（与主页 `ScheduleHeader.tsx` L412-449 完全一致的 `scrollGesture` + `blocksExternalGesture` 协同）；
       - **自动滚动居中**：进入页面、点击 `- / +` 或修改开学/放假日期引起 `schedule.totalWeeks` 变化时，自动 `scrollTo` 将当前选中周居中对齐视口中央。
  2. **放假日期实时联动校验**：
     - 当选中或拖拽选定周数 `w` 时，立即调用 `setTotalWeeksQuick(w)`：`start = mondayOf(parseIsoDate(schedule.startDate))`，`end = addDays(start, Math.max(1, Math.min(30, w)) * 7 - 1)`，调用 `updateScheduleMeta(schedule.id, { endDate: toIsoDate(end) })`；
     - `useStore.ts` L484 已自动同步计算 `totalWeeks: weeksFromDates(startDate, endDate)`，上方「放假日期」行（L301-306 `formatDateLabel(schedule.endDate)`）和底部 `footer={statusText}` 会瞬间实时变化；
     - **边界防护**：若用户先前通过系统日期选择器手动把放假日期拉长到超过 30 周，轨道高亮夹紧到 `Math.min(30, Math.max(1, schedule.totalWeeks))`，同时显示实际总周数文字提示，不崩溃不越界。

---

### 模块 6：全站 7 个小彩蛋液态玻璃风格统一重构 — 对应图四

#### 6.1 全库彩蛋完整清单（核实无遗漏）
| 分类 | 组件路径 | 包含彩蛋 | 现有风格缺陷 |
| :--- | :--- | :--- | :--- |
| **AmbientCraft（3 个）** | `src/components/AmbientCraft.tsx` | 1. `lantern`（空堂萤火罐，即图四）<br>2. `musicbox`（设置版本号八音盒）<br>3. `fortune`（成绩页校园求签筒） | 全量硬编码深蓝实底 `#101F35` / `#193152`、灰框 `#34516B`、暗底白字，与全站浅/深色及主题色液态玻璃严重割裂。 |
| **AfterHours（3 个）** | `src/components/AfterHours.tsx` | 4. `platform`（末班星光列车）<br>5. `coffee`（云朵冲泡处）<br>6. `permission`（一张特别的请假条） | 全量硬编码 `#101f35`、`#15283e`、`#263e55`、`#34516b`，按钮和弹框无任何液态玻璃质感与主题色适配。 |
| **NightSky（1 个全屏）** | `src/components/NightSky.tsx` + `src/components/nightSky/NightSkyOverlays.tsx` | 7. 全屏沉浸式星空夜空（含星图鉴 `StarAtlasModal` & 许愿弹窗 `WishComposerModal`） | 夜空舞台本身保留，但顶部胶囊、大肥鱼气泡、星语信笺卡及两个二级弹窗仍用硬编码 `rgba(12,18,38,0.78)` 死黑蓝底与生硬边框。 |

#### 6.2 统一改造方案
1. **抽离共享液态玻璃弹窗外壳**：新建 `src/components/prism/EasterEggGlassModal.tsx`（或扩展复用 `PrismDialog`）：
   - 接入 `usePrismTheme()`（读取 `colorScheme`、`isDark`、`liquidGlassMode`、`primaryColor`）与 `useReducedMotion()`；
   - **彻底移除所有 `#101F35`、`#193152`、`#34516B`、`#263E55` 硬编码底色**；
   - 遮罩使用统一 `rgba(colorScheme.scrim, isDark ? 0.56 : 0.32)`，进出场采用顺滑 Reanimated `opacity (0→1) + scale (0.94→1)` `220ms` 临界阻尼过渡；
   - 弹窗主体：连续圆角 `AppCorner.alert`（`32~34dp`）+ 液态玻璃半透底板（浅色：`rgba(colorScheme.surfaceBright, 0.80)` 叠加 `1px rgba("#FFFFFF", 0.85)` 高光边 + 顶部极淡 `rgba(colorScheme.primary, 0.08)` 氛围光晕；深色：`rgba(colorScheme.darkGlassTint, 0.84)` 叠加 `1px rgba("#FFFFFF", 0.16)` 柔亮边）；若在有效 `GlassTarget` 或启用 `ExpoBlur` 的场景可平滑叠加柔和磨砂层；
   - 顶部保留小标题眉标 + 右上角标准圆形玻璃关闭按钮（与 `PrismSheet` 关闭按钮同款 `usePrismNestedFill("block")` + `Ionicons "close"`）；
   - 内部主/次按钮统一替换 `CraftButton` / `SecretButton` 为 `PrismButton`（`variant="filled"` / `variant="tonal"`，自动吃满当前主题色）。
2. **6 个弹窗彩蛋内部插画与配色全面重塑（明暗双态清晰通透）**：
   - **`LanternCraft`（空堂萤火罐）**：去掉深灰底圆；用柔和双层玻璃描边与渐变高光重绘通透玻璃瓶身（浅色为清亮水润白玻璃瓶、深色为柔光夜玻璃瓶），内部萤火微尘保留暖金+主题主色双色径向光晕；4-2-6 呼吸引导圈跟随 `colorScheme.primary` 与柔和琥珀金；提示文字改用 `colorScheme.onSurface` / `onSurfaceVariant`。
   - **`MusicBoxCraft`（八音盒）**：7 枚琴键改用半透玻璃键帽（未按为 `usePrismNestedFill("inset")` + 玻璃细边，按下为高亮音色柔光）；音轨纸带改为圆角磨砂卡片。
   - **`FortuneCraft`（校园求签筒）**：签筒使用清透主题色/琥珀玻璃质感，签文纸卡改用温和适配浅/深色的磨砂暖白卡/暗暖卡，朱砂印章保持精致点缀。
   - **`Platform`（末班星光列车）**：4×4 星阵方块改为玻璃圆角小砖（未亮为 `inset` 玻璃块，点亮为 `colorScheme.primaryContainer` + 星芒主色边框，提示格用高对比柔和描边）；车票区用适配明暗的暖纸玻璃卡。
   - **`Coffee`（云朵冲泡处）**：杯体、奶泡和盘托采用柔雾玻璃渐变与温和奶咖色（告别硬色块撞色），保证浅/深色下都温馨通透。
   - **`Permission`（一张特别的请假条）**：磨砂半透信纸卡 + 清晰朱砂印章 + 柔和盖章微弹动效。
3. **全屏 `NightSky` 局部深色玻璃对齐**（`src/components/NightSky.tsx`、`src/components/nightSky/NightSkyOverlays.tsx`）：
   - 保留深邃夜空、月亮、森林与流星交互舞台；
   - 将顶部返回/操作胶囊、大肥鱼悬浮对话气泡、星语信笺卡以及 `StarAtlasModal` / `WishComposerModal` 面板由硬编码深蓝黑框升级为统一深色液态玻璃卡片规范（`rgba(18, 26, 46, 0.72)` 叠加 `1px rgba(255,255,255,0.16)` 玻璃描边 + 统一圆角 + 交互态跟随当前 `colorScheme.primary`）。
4. **不可破坏的纯逻辑与定时器审计**：
   - `src/utils/ambientCraft.ts`、`src/utils/afterHours.ts`、`src/utils/nightSkyData.ts` 所有纯函数、音效 ID、常量保持不变；
   - 确认 `AmbientCraft.tsx` 关闭时所有 `setInterval` 严格 `clearInterval`。

---

### 模块 7：大肥鱼悬浮球视觉优化（去蓝底 + 抠图融入系统玻璃风）— 对应图五

#### 7.1 现状核实
- 原图 `assets/whale/avatar-sheet.png` 已经是透明底 `2×2` 眨眼立绘精灵图（非矩形蓝底图片）。
- 悬浮球组件 `src/components/assistant/AssistantFloatingOrb.tsx`（L272-298）外层已经包了 `<PrismLiquidGlass preset="pill" radius={AppCorner.full} shadow="dock" />`，内部在 `whaleActive === true` 时渲染 `<WhaleAvatar size={38} variant="dock" />`。
- 图五中突兀的蓝底、蓝雾、蓝圈和蓝星泡泡全部来自 `src/components/WhaleAvatar.tsx` L213-605 `DockWhaleAvatar` 硬编码的 3 层 `<Svg>`（`#E6F6FF / #8BD6FF / #0D2B4C / #38BDF8`）。
- 另有 `src/components/CourseStudyModal.tsx` L1030 也调用了 `<WhaleAvatar size={38} variant="dock" />`（考勤警报横幅）。

#### 7.2 具体改造
- 修改 `src/components/WhaleAvatar.tsx` 与 `src/components/assistant/AssistantFloatingOrb.tsx`：
  1. 在 `WhaleAvatar.tsx` 中新增 `variant="orb"`（专供桌面悬浮球使用，亦可让 `CourseStudyModal.tsx` 根据视觉效果决定是否同步或保持独立，`variant="plain"` 聊天页头像完全不动）：
     - **彻底删除悬浮球内所有硬编码蓝色水池、蓝色水雾、浪花弧、青蓝外光晕、蓝星光与蓝泡泡的 `<Svg>` 图层**；
     - 直接在透明圆形裁剪区中居中展示抠图大肥鱼 `AnimatedAtlas`（适配 `54dp` 悬浮球，立绘渲染尺寸约 `46~48dp`，微调 `translateY` 使头顶呆毛、蝴蝶结与脸颊完整居中，底部边缘可选极微弱透明遮罩或随圆弧自然裁切，零多余色块）；
     - 保留温和的眨眼（`AnimatedAtlas`）与极轻呼吸缩放（仅主页激活且非降级画质/非减弱动效时运行），同时移除 `halo`/`shimmer`/`bubbleFloat` 3 个无限 Reanimated 动画与 3 个 `<Svg>`，大幅节省常驻渲染开销。
  2. 优化 `AssistantFloatingOrb.tsx` 外层玻璃球质感：
     - 保留 `<PrismLiquidGlass preset="pill" radius={AppCorner.full} shadow="dock" />` 让球体底座完美折射页面当前背景色；
     - 在球体边缘叠加一层极轻跟随主题的玻璃高光环（如 `borderWidth: 1`、`borderColor: isDark ? rgba("#FFFFFF", 0.22) : rgba("#FFFFFF", 0.86)`，内缘可叠加极淡 `rgba(colorScheme.primary, isDark ? 0.14 : 0.08)` 主题微光，非强蓝色）。

---

### 模块 8：二级弹窗玻璃卡片统一、统一高度、顶条跟手拖拽关闭 & 丝滑开合动效 — 对应图六 & 图八

#### 8.1 解决图六「编辑与管理」没有玻璃卡片感的问题
- **根因排查**：`src/components/prism/PrismLiquidGlass.tsx` L134 与 L196-200：
  - 当前 `resolvePrismSheetFill` 在浅色模式下底板为 `rgba(surfaceBright, 0.84)`（原生 `sheet` 预设为 `0.78`），而内部 `PrismListGroup` 处于 `<SheetScope inSheet>` 中，命中 `resolvePrismNestedFill(..., "card", ..., { inSheet: true })` 返回 `rgba("#FFFFFF", 0.68)` 且无高光描边——`0.68` 的纯白叠在 `0.84` 的白底上合成接近 `95%` 不透明实心白块，完全看不到玻璃透视与卡片边界！
- **具体改造**（`src/components/prism/prismGlassStyles.ts`、`src/components/prism/PrismLiquidGlass.tsx`、`src/components/prism/PrismSheet.tsx`、`src/components/schedule/ScheduleEditSheet.tsx`）：
  1. 调校 `preset="sheet"` 与 `resolvePrismSheetFill`：
     - 浅色：`tintAlpha = 0.66~0.70`、`blur = 16`、`saturation = 1.24`（原生不可用兜底 `rgba(colorScheme.surfaceBright, 0.78)`）；
     - 深色：`tintAlpha = 0.74~0.78`、`blur = 16`、`saturation = 1.28`（兜底 `rgba(colorScheme.darkGlassTint, 0.84)`）；
     - 顶边统一保留 `1px` 高光亮边（`rgba("#FFFFFF", isDark ? 0.16 : 0.86)`）。
  2. 调校 `inSheet` 内部玻璃卡片（`resolvePrismNestedFill` & `resolvePrismCardFallbackStyle`）：
     - 浅色模式下 `inSheet` `card` 改为 `rgba("#FFFFFF", 0.50)` + `1px` `rgba("#FFFFFF", 0.84)` 亮白玻璃描边（搭配极轻 `rgba(colorScheme.onSurface, 0.05)` 外轮廓，确保在纯白/浅背景上依然边界分明）；
     - 深色模式下 `inSheet` `card` 改为 `rgba("#FFFFFF", 0.095)` + `1px` `rgba("#FFFFFF", 0.15)` 柔亮描边；
     - 卡片内嵌 `block` / `inset` 层对应调透（浅色 `rgba(colorScheme.onSurface, 0.045)`，深色 `rgba("#FFFFFF", 0.06)`），形成「半透玻璃大弹窗 → 亮边悬浮玻璃卡组 → 轻盈内嵌块」清晰三阶玻璃层次！
  3. 同步检查 `ScheduleEditSheet.tsx`（图六）与 `MoreToolsScreen.tsx` 5 个工具页内的 `PrismListGroup` / `PrismCard`，确保视觉质感 100% 统一（尤其 `ScheduleEditSheet` 底部按钮与切换列表组）。

#### 8.2 统一功能级二级弹窗高度（对应图八）
- 在 `src/components/prism/PrismSheet.tsx`（或 `src/theme/prismTokens.ts`）导出统一常量：
  ```ts
  export const UNIFIED_SHEET_HEIGHT_RATIO = 0.88;
  ```
- 将以下全部功能级二级弹窗统一为 `fillHeight` + `maxHeightRatio={UNIFIED_SHEET_HEIGHT_RATIO}`（消除此前 `0.88` 与 `0.90` 不齐问题）：
  - 「更多」全部 5 个工具页：`CourseTaskSheet.tsx`、`CourseStudyModal.tsx`、`PeerCompareModal.tsx`、`CourseSearchStatsModal.tsx`、`ScheduleExportModal.tsx`；
  - 「编辑」功能级二级弹窗：`CourseEditorPanel.tsx`、`HolidayShiftModal.tsx`；
  - 「成绩」高面板视需要对齐：`GradeProjection.tsx`、`ScheduleGradeImportModal.tsx`（若本身为 `fillHeight` 或大表单一并设为 `0.88`）。
- 轻量入口菜单与小表单（`ScheduleEditSheet.tsx`、`ScheduleSwitcherModal.tsx`、重命名、选色器、制式选择等）维持紧凑自适应高度，但同样共享统一的玻璃质感与拖拽关闭能力。

#### 8.3 顶部灰条 & 标题栏跟手上下拖拽与用力下滑关闭（对应图八）
- 目标文件：`src/components/prism/PrismSheet.tsx`
- **具体交互设计**：
  1. **拖拽热区**：将 `handleWrap`（扩大顶部灰条触控高度至 ≥ `28dp`，视觉灰条 `38×4.5dp` 更清晰）与 `header`（标题+两侧空白区，按钮自己仍响应点击）统一包裹在 `GestureDetector(dragToCloseGesture)` 中。**正文区不挂外层垂直 Pan，绝对避免与内部 `ScrollView` / `FlatList` 抢手势**；
  2. **跟手数学与阻尼**：
     - 共享变量 `dragY = useSharedValue(0)` 与通过 `onLayout` 测得的 `sheetHeightSV`；
     - `activeOffsetY([-6, 6])`、`failOffsetX([-18, 18])`；
     - **向下拖动（`translationY > 0`）**：`dragY.set(e.translationY)` **1:1 实时跟手下移**；背景遮罩 `scrimStyle` 透明度实时联动：`opacity = progress.get() * Math.max(0, 1 - dragY.get() / Math.max(240, sheetHeightSV.get()))`；
     - **向上拖动（`translationY < 0`）**：使用温和橡胶阻尼（如 `-22 * (1 - 1 / (1 + Math.abs(translationY) / 90))`），Sheet 底部增加同材质下延裙边（如底部多留 `32dp` 负 `marginBottom` + `paddingBottom` 补偿），防止上拉时底部露黑缝！
     - **松手判定**：
       - 若 `dismissible && (e.translationY > Math.min(sheetHeightSV.get() * 0.24, 140) || (e.velocityY > 750 && e.translationY > 18))`：不回弹，直接从当前 `dragY` 用 `withTiming(sheetHeightSV.get() + 40, { duration: clamp(remaining / max(velocityY, 900), 130, 220), easing: Easing.out(Easing.cubic) })` 顺滑退出屏幕底部，完成后回调 `onClose()`；
       - 否则用临界阻尼动画平滑回弹至 `dragY = 0`（`withTiming(0, { duration: 200, easing: Easing.bezier(0.22, 1, 0.36, 1) })` 或临界阻尼弹簧）。
  3. **Android `<Modal>` 内手势保障（GPT 必核查点）**：在 `React Native` `<Modal>` 内部创建的是独立原生 Window，**`react-native-gesture-handler` 的 `GestureDetector` 在 `<Modal>` 内在 Android 上通常需要在 Modal 根节点内嵌套 `<GestureHandlerRootView style={{ flex: 1 }}>`** 才能识别手势！GPT 务必在实现时核查 `PrismSheet.tsx` L282-292 并在非 `inline` 的 `<Modal>` 内部包一层 `<GestureHandlerRootView style={{ flex: 1 }}>`（`inline` 模式已在主树 `GestureHandlerRootView` 下，无需重复包）。

#### 8.4 根治弹窗打开/关闭不流畅与首次点击卡顿
- 修改 `src/components/prism/PrismSheet.tsx`、`src/screens/MoreToolsScreen.tsx` 及所有弹窗挂载点：
  1. **删除 `settleReady` 动画结束再挂载 `<PrismLiquidGlass>` 的闪跳/掉帧逻辑**（`PrismSheet.tsx` L84, L169, L217）：从打开第一帧就保持组件树稳定一致（若需要刷新玻璃位置，仅在首帧或布局稳定后轻量更新，绝不在动画最后一帧动态插入原生 `BlurView` 造成最后一帧大卡顿）。
  2. **真实高度位移 + 临界阻尼顺滑入场**：
     - 消除目前 `useGlass ? screenHeight : 280` 硬塞整屏位移的问题，用 `measuredHeight`（首帧默认 `maxSheetHeight`）作为真实滑动距离；
     - 入场使用无过冲临界阻尼曲线（`Easing.bezier(0.22, 1, 0.36, 1)`，时长 `270ms`，或 `damping: 36, stiffness: 360, mass: 0.9`）；退场 `210ms` `Easing.out(Easing.cubic)`。
  3. **修复退场动画被直接卸载截断 & 首次点击卡顿**：
     - **现状问题**：`MoreToolsScreen.tsx` L412-470（及 `ScheduleEditSheet.tsx`、`CourseScheduleScreen.tsx` 等多处）采用 `{taskSheetOpen ? <LazyCourseTaskSheet visible ... /> : null}`，一旦 `onClose` 把 state 设为 `false`，组件立刻从树上销毁，导致 `PrismSheet` 的关闭动画**根本没有机会播放**！同时首次点击才 `import()` 2,142 行的 `CourseTaskSheet.tsx` 等大模块，引起明显冻结。
     - **改造方案**：
       - 在 `MoreToolsScreen.tsx`（及同类父容器）中：
         1. 页面进入且交互空闲后（`InteractionManager.runAfterInteractions`），静默预热 5 个懒加载工具页的 JS module（仅执行 `import(...)` 预加载代码缓存，不渲染组件）；
         2. 改用「`mounted` 延迟卸载」模式（或把 `shouldRender` 与 `visible` 分离：打开时 `render=true, visible=true`；`onClose` 时仅设为 `visible=false` 播放退场动画；弹窗 `onExited` / 240ms 动画结束后再设 `render=false` 彻底卸载重型内容释放内存，同时保留模块缓存，二次打开飞快且退场丝滑！）。

---

### 模块 9（最核心）：根治点击胶囊切换 Tab 卡顿与“振一下”Bug + FlClash 胶囊二选一 + 同步设置二级页 — 对应图七

#### 9.1 完整根因诊断（已代码级核实）
1. **欠阻尼分段回弹导致“振一下”**（`src/hooks/useTabEnterMotion.ts` L16, L49-53, L81-82）：
   - `TAB_ENTER_SPRING = { damping: 22, stiffness: 280, mass: 0.72 }` 的阻尼比 $\zeta = \frac{22}{2\sqrt{280 \times 0.72}} \approx 0.774 < 1$（明显欠阻尼过冲震荡）；
   - 同时叠加 `translateX` + `translateY(12dp)` + `scale(0.978 → 1)`，并对每个页面内 5~8 个 `<TabEnterSection>` 分别施以 `withDelay(index * 24)` 交错触发——在真机上表现为点击底部胶囊后整页元件分批抽搐弹一下！
2. **首帧闪跳竞态**：
   - 切 Tab 时 `TabSlot` 先把目标页切为聚焦并按上一轮 `progress = 1` 绘制一帧，紧接着 `useLayoutEffect` 才把 `progress` 复位为 `0` 再开始弹簧动画，产生“先闪一下终态再缩回去弹回来”的 Bug。
3. **玻璃模式下「淡入」失效**：
   - `useTabEnterMotion.ts` L86 `transformOnly = liquidGlassMode !== "none" || containsGlass` 直接把 `opacity` 硬锁死为 `1`，导致用户在设置里选「淡入」时实际根本没有淡入效果，只剩僵硬位移。
4. **Context 引用变化触发全树重渲染风暴**：
   - `src/app/(tabs)/_layout.tsx` L141 `getTabTransition` 依赖 `[selectedIndex]`，每次切 Tab 更新 `TabEnterMotionContext.Provider` 的 `value`，强迫 4 个常驻 Tab 里的所有 26 个 `<TabEnterSection>` 同步 re-render。
5. **底栏切换双动画冲突**：
   - `src/components/prism/PrismNavigationDock.tsx` 中 `commitSelection`（L604-614）会立刻启动 `lift` 动画，紧接着 `onSelect(target)` 更新 `selectedIndex` 后 `useEffect([clampedIndex])`（L515-554）又再算一遍 `lensPos` / `jelly` / `pendingSelection`，与路由切换和原生 AGSL 透镜重绘抢同一帧，加剧掉帧手感。
6. **设置二级页动效未同步**：
   - `src/app/_layout.tsx` L326 `<Stack.Screen name="settings/[category]" options={{ animation: "slide_from_right" }} />` 写死了右侧滑入；
   - `src/screens/settings/SettingsShared.tsx` L51-56 的 `useCardEnter` 在进入二级设置页时还额外叠了一层 `FadeIn.delay(delayMs)`，造成二级页打开时画面再次闪烁。

#### 9.2 FlClash 对标重构方案
1. **将「选项卡动画」改为纯二选一胶囊（「滑动」 / 「淡入」）**：
   - `src/theme/prismTokens.ts` L51：
     ```ts
     export type TabAnimationMode = "slide" | "fade";
     ```
   - `src/store/useSettings.ts` & `src/utils/backup.ts`：
     - 默认值保留 `"slide"`；
     - 在 `normalizeTabAnimation(v)` 中，若持久化或旧备份里读取到 `"none"` 或非法值，静默迁移为 `"fade"`（系统无障碍 `useReducedMotion()` 为 `true` 时，动效层自动降级为立即切换，无需在界面暴露第 3 个选项）；
   - `src/screens/settings/AppearanceSettings.tsx`（L86-90, L791-807）：
     - 标题可写为 `页面切换动画`（或保留 `选项卡动画` + 副标题 `同步作用于底栏 Tab 与设置二级页`）；
     - `TAB_ANIMATIONS` 仅保留 2 项：`{ key: "slide", label: "滑动" }`、`{ key: "fade", label: "淡入" }`，对齐图七 FlClash 双项布局。
2. **重写整页级 Tab 切换容器（彻底替代 26 个 `<TabEnterSection>` 分段弹簧）**：
   - **清理分段抖动**：
     - 将 `src/components/prism/TabEnterSection.tsx` 简化为纯透传容器（或直接移除其中 `useTabEnterMotion` 调用），彻底消除页面内卡片分批延迟震动；
     - 保留 `src/hooks/useTabEnterMotion.ts` 必要的共享常量/类型或将其改造为整页级控制器 `useWholeTabTransition`（注意同步更新相关检查脚本）。
   - **整页级 100% UI 线程平滑过渡（在 `src/app/(tabs)/_layout.tsx` `TabsGlassChrome` 中控制 `TabSlot` 外层动画容器）**：
     - **消除首帧闪跳的关键时序**：
       - 在 `handleSelect(index)` 中（路由调用 `switchTab` **之前**）：先计算方向 `dir = targetDockIndex > currentDockIndex ? 1 : -1`，同步把共享 Reanimated `SharedValue` `transitionProgress.set(0)`、`transitionDirection.set(dir)` 预设为起始帧，然后再调用 `switchTab(target.tabName, {})`（同时用 `requestAnimationFrame` 或 `useLayoutEffect` 在新页渲染首帧启动 `withTiming(1, ...)`），确保**绝对不会闪现一帧终态再跳回**！
       - **禁止 `Context` 触发 4 个 Tab 重渲染**：动画只作用于 `TabSlot` 承载层（或单一稳定的 `Animated.View`），不再通过变化的 Context 回调通知 26 个子组件。
     - **模式 A：`slide`（对标 FlClash 流畅水平滑入）**：
       - **严禁 `translateY`、严禁 `scale` 缩放、严禁欠阻尼弹簧！**
       - 纯水平微移 + 轻柔显隐：`translateX: direction * 28 * (1 - progress)`、`opacity: 0.25 + 0.75 * progress`（在 `progress` 从 `0 → 1` 时使用 `withTiming(1, { duration: 220, easing: Easing.bezier(0.22, 1, 0.36, 1) })`）。
       - *进阶审校建议给 GPT*：若希望更贴近原生双页同滑，可核实 `expo-router/ui` `TabSlot` 是否适合在切换前用轻量双槽/快照叠层做「旧页轻推 + 新页滑入」；若 `TabSlot` 单槽同步切换更稳健且零状态错乱风险，则采用上述单槽整页水平滑入 + 轻微透明衔接（实测非常干脆跟手，零振感）。
     - **模式 B：`fade`（对标 FlClash 纯净淡入）**：
       - **零位移、零缩放、零回弹**！仅执行整页透明度过渡：`opacity: progress`，`withTiming(1, { duration: 190, easing: Easing.out(Easing.cubic) })`；
       - 解除此前在玻璃模式下对 `opacity` 的封锁！如果 Android 实测硬件加速透明容器叠加 `BlurView` 时有合成注意点，可在 `Animated.View` 动画期间临时设置 `needsOffscreenAlphaCompositing` / 硬件纹理层保护或先测试其纯淡入效果，确保肉眼看到的是真正顺滑的淡入而不是瞬切。
3. **底栏 `PrismNavigationDock.tsx` 协同优化**：
   - 核查 L515-554 与 L584-625：点击 Tab 时立即乐观响应胶囊位置，避免 `commitSelection` 和 `useEffect([clampedIndex])` 对 `lift`/`jelly` 做互相覆盖的重复动画；
   - 微调 `PRISM_JELLY_SPRING` / `TRACK_SPRING`：保持微微弹性但阻尼更克制顺滑（减少生硬弹跳），且与页面过渡的 220ms 时序协调一致。
4. **设置二级页完全同步这两种切换效果**：
   - 修改 `src/app/_layout.tsx`：
     - 读取 `useSettings((s) => s.tabAnimation)` 与 `useReducedMotion()`；
     - 动态设置 `<Stack.Screen name="settings/[category]" ... />`（建议同步覆盖 `name="whale-settings"` 等同级设置二级页）：
       ```ts
       const settingsAnimation = reducedMotion
         ? "none"
         : tabAnimation === "slide"
           ? "slide_from_right"
           : "fade";
       ```
       并设定协调时长（如 `animationDuration: tabAnimation === "slide" ? 240 : 190`）；
   - 修改 `src/screens/settings/SettingsShared.tsx` L51-56：`useCardEnter` 直接返回 `undefined`（移除每个设置分组额外的 `FadeIn.delay(delayMs)` 二次动画），让设置二级页严格只呈现干净利落的「滑动」或「淡入」一气呵成的转场！

---

### 模块 10：全链路内存与渲染性能优化（确保全部动效满帧流畅运行）

1. **Android 原生 `LiquidGlassView` 不可见自动休眠（最大性能与内存收益）**：
   - 目标文件：`modules/liquid-glass/android/src/main/java/expo/modules/liquidglass/LiquidGlassModule.kt`（L990-998 `onVisibilityAggregated`）。
   - **当前漏洞**：`onVisibilityAggregated(false)` 直接 `return`，导致隐藏在背后的 3 个 Tab 页面以及被二级设置页盖住的主页上的所有 `LiquidGlassView`、`sharpBlurView`、`blurView` **依然保持 `blurAutoUpdate = true`，每帧持续抓取和模糊屏幕**！
   - **改造逻辑**：
     - 当 `isVisible == false` 时：立即暂停 `sharpBlurView.setBlurAutoUpdate(false)`、`sharpBlurView.setBlurEnabled(false)`、`blurView.setBlurAutoUpdate(false)`、`blurView.setBlurEnabled(false)`；
     - 当 `isVisible == true` 时：仅对当前仍处于激活目标绑定状态的视图恢复 `setBlurEnabled(true)`、`setBlurAutoUpdate(true)` 并触发一次 `invalidate()`。
2. **原生 `ThemeCrossFade` Bitmap 内存减负 75%+ & 生命周期安全**：
   - 0.5x 降采样（~13MB → ~3.2MB），`clearActiveCrossFade()` 在每次新截屏、动画结束、动画取消、`OnDestroy` 时严格执行 `overlay.setImageDrawable(null)` 与 `bmp.recycle()`，零 Bitmap 泄漏。
3. **非激活页面重渲染隔离**：
   - 核查并测试 `react-native-screens` 的 `freezeOnBlur`（例如在根 `Stack` 或未激活 Tab 屏幕上的兼容性；若发现与 `expo-router/ui` `TabSlot` 焦点回调有冲突，则退而用 `useIsFocused()` 门控重型列表/时钟订阅渲染），确保在「外观与主题」高频切换配色时，底层不可见页面不触发同步布局重算；
   - 移除每切一次 Tab 就变更引用的 `TabEnterMotionContext.Provider`。
4. **常驻动画与 SVG 减负**：
   - 大肥鱼悬浮球（模块 7）直接删除 3 层 `<Svg>` 与 3 个无限 `withRepeat` 动画；
   - `Backdrop.tsx` 用 `React.memo` 隔离纯背景层，切换 `aurora`/`plain` 不重复销毁重建 SVG；
   - 审计全库 `setInterval`（`AmbientCraft.tsx`、`CourseStudyModal.tsx`、`useForegroundClock.ts`、`FocusMiniBanner.tsx`），确保仅在弹窗可见/App 处于 `active` 前台时运行，离开即停。
5. **重型二级弹窗内存按需释放 + Chunk 预热**：
   - `MoreToolsScreen.tsx` 进入空闲后静默 `import()` 预热 5 个工具模块（消除首次点击解析卡顿）；
   - 关闭弹窗播放完退场动画后卸载重型弹窗子树（释放如 `CourseTaskSheet.tsx` 2,142 行级别的 View 节点内存），JS 模块继续留在内存中保证二次打开瞬间响应。
6. **图片解码内存安全**：
   - 复查 `Backdrop.tsx` 与 `ThemeLivePreview.tsx` 的自定义壁纸 `<Image>` / `<ImageBackground>`，确保保留 `resizeMethod="resize"`、`fadeDuration={0}`，防止超高分辨率相册图原始解码导致 OOM。

---

## 分阶段实施路线图（供 GPT 有序推进）

1. **Phase 1：底座清理与变色/内存根治**
   - 全库移除 `pureBlack`（含 `useSettings` / `backup.ts` 向后兼容）；
   - 升级 `LiquidGlassModule.kt`（`onVisibilityAggregated(false)` 模糊休眠 + `PixelCopy` 0.5x 两段式 `ThemeCrossFade`）及 `LiquidGlassNative.ts`、`PrismThemeProvider.tsx`；
   - 修复 `Backdrop.tsx` 与 `_layout.tsx` `WhaleWaveCoordinator` 变色三重打架及 `aurora` 平滑显隐。
2. **Phase 2：Tab 与设置二级页核心动效重构**
   - `TabAnimationMode` 改为 `"slide" | "fade"` 二选一（含设置 UI、store 与备份迁移）；
   - 废除碎片化 `<TabEnterSection>` 欠阻尼抖动，改为整页级无回弹无闪跳滑动/淡入（支持玻璃模式淡入）；
   - 同步 `src/app/_layout.tsx` 中 `settings/[category]`（及同级设置页）动效，清理 `SettingsShared.tsx` `useCardEnter` 重复闪烁，协调 `PrismNavigationDock.tsx` 点击与透镜动画。
3. **Phase 3：二级弹窗体系全面升级**
   - 调校 `PrismSheet` 与 `inSheet` 玻璃卡片通透层次，修复「编辑与管理」及全部弹窗视觉；
   - 引入 `UNIFIED_SHEET_HEIGHT_RATIO = 0.88` 拉齐全部功能级二级弹窗高度；
   - 实现顶部灰条 + 标题栏跟手上下拖拽与用力下滑关闭（含 `<Modal>` 内 `GestureHandlerRootView` 保障）；
   - 移除 `settleReady` 延后挂模糊逻辑，修复 `MoreToolsScreen.tsx` 预加载与退场后卸载机制。
4. **Phase 4：视觉细节与交互重塑**
   - 1:1 重绘 `ThemeLivePreview.tsx`（真实课表布局 + 5 项底栏 + 新版切换演示）；
   - 缩小 `ScheduleHeader.tsx` 右上角视图切换胶囊内选中光圈；
   - 重做 `ScheduleSemesterSettings.tsx` 学期总周数 `1~30` 周可左右滑动居中胶囊 + 放假日期实时联动；
   - 重构 `WhaleAvatar.tsx` 悬浮球（去蓝底抠图融入系统玻璃风）与 `AssistantFloatingOrb.tsx`；
   - 新建共享液态玻璃彩蛋弹窗壳，重塑全站 6 个弹窗彩蛋与 `NightSky` 深色玻璃控件。
5. **Phase 5：回归测试脚本同步、新增断言与本地全量验收**。

---

## 受影响回归脚本与自动化测试验收矩阵（严禁真机测试）

### A. 必须同步修改的既有回归脚本
1. `scripts/check-liquid-glass.cjs`：
   - 更新原对 `pureBlack` 的断言（L355-379, L467），改为验证已从 `AppearanceSettings.tsx`、`PrismThemeProvider.tsx`、`hct.ts` 移除；
   - 更新原 `tabAnimation === "none"`（L323）与 `"tabAnimation"`（L471）断言，改为验证 `"slide" | "fade"` 二选一；
   - 更新 `resolvePrismGlassStyle("sheet", ...)` 的新版通透度/模糊参数断言；
   - 校验 `ThemeLivePreview.tsx` 包含 5 项底栏导航、`ScheduleEditSheet` 预览等关键结构。
2. `scripts/check-theme-background-and-sheets.cjs`：
   - 移除 L93-103 的 `pureBlack: true` 测试分支；
   - 更新 `auditedSheets` 高度断言为共享 `UNIFIED_SHEET_HEIGHT_RATIO = 0.88`；
   - 更新 `PrismSheet.tsx` 正则断言以匹配新增顶部拖拽手势与移除 `settleReady` 后的结构；
   - 更新对 `useTabEnterMotion.ts` 的导出函数和行为断言（无欠阻尼弹簧，玻璃下不再强锁 `opacity = 1`）。
3. 核查并确保以下关联脚本全绿：
   - `scripts/check-ambient-craft.cjs`、`scripts/check-after-hours.cjs`、`scripts/check-night-sky.cjs`
   - `scripts/check-architecture-health.cjs`、`scripts/check-modular-refactor.cjs`、`scripts/check-app-performance.cjs`、`scripts/check-app-backup.cjs`

### B. 建议新增的专项回归脚本
建议新增 `scripts/check-ui-motion-glass-upgrade.cjs` 并注册进 `scripts/check-optimization.cjs`，覆盖以下自动化断言：
1. **纯黑模式彻底清除 & 兼容迁移**：
   - `AppearanceSettings.tsx` 不再出现 `纯黑模式` 或 `pureBlack`；
   - `useSettings` 与 `parseBackup` 导入含 `pureBlack: true` 和 `tabAnimation: "none"` 的老配置时能正常加载，且 `tabAnimation` 自动迁移为 `"fade"`。
2. **动效契约与同步**：
   - `TabAnimationMode` 仅允许 `"slide" | "fade"`；
   - Tab 切换动效曲线不含 `scale` 缩放与欠阻尼回弹（`damping < 2*sqrt(stiffness*mass)`）；
   - `src/app/_layout.tsx` 中 `settings/[category]` 动画模式与 `tabAnimation` 绑定；`SettingsShared.tsx` 不再叠加强延迟 `FadeIn.delay`。
3. **二级弹窗统一性**：
   - 7 个功能级二级弹窗（5 个「更多」工具页 + `CourseEditorPanel` + `HolidayShiftModal`）全部使用 `fillHeight` 与统一高度比例 `0.88`；
   - `PrismSheet.tsx` 包含 `Gesture.Pan` 拖拽关闭逻辑、在 `<Modal>` 内包裹 `GestureHandlerRootView`、且不含 `settleReady` 延后挂玻璃逻辑。
4. **学期总周数逻辑单测**：
   - 验证 `1~30` 周区间内任意周次 `w` 计算出的 `endDate === toIsoDate(addDays(mondayOf(parseIsoDate(startDate)), w * 7 - 1))`；`ScheduleSemesterSettings.tsx` 不再硬编码 `[16, 18, 20]` 截断列表。
5. **视觉统一静态检查**：
   - `AmbientCraft.tsx` 与 `AfterHours.tsx` 不再包含 `#101F35` / `#193152` 硬编码暗蓝实底且接入 `usePrismTheme`；
   - 悬浮球实现不含蓝色水池 `#8BD6FF` / `#C5EAFF`；
   - `ScheduleHeader.tsx` 视图切换 `PrismSelectionTrack` 已缩小指示圈内边距。
6. **原生性能优化检查**：
   - `LiquidGlassModule.kt` 包含 `PixelCopy`（带 `Build.VERSION.SDK_INT >= Build.VERSION_CODES.O` 守卫）、`revealThemeCrossFade`、Bitmap 降采样与 `recycle()` 清理，且 `onVisibilityAggregated` 在 `!isVisible` 分支显式调用 `setBlurAutoUpdate(false)`。

### C. GPT 最终必跑命令清单（仅本地测试，不执行真机测试）
```bash
npx tsc --noEmit
npx expo lint
npm run check:optimization
```
全部命令退出码必须为 **0**。

---

## 对 GPT 最终交付报告的要求

全部改造与本地测试完成后，请向用户输出以下 4 部分内容：
1. **方案审校与修正清单**：如实列出对照仓库真实代码后发现本方案中遗漏、过时或需微调的地方及你的修正做法；
2. **改动文件总览**：按模块分组列出新增与修改的文件路径及核心变更摘要；
3. **本地自动化测试实测结果**：完整列出 `npx tsc --noEmit`、`npx expo lint`、`npm run check:optimization` 的实际运行命令与真实通过结果（注明未进行真机测试）；
4. **真机自测验收清单**：给用户提供一份清晰逐项勾选手册（覆盖：外观预览与纯黑删除、灵动光效与主题色丝滑切换、主页视图切换小光圈、学期总周数滑动与放假日期联动、全部彩蛋浅/深色玻璃效果、大肥鱼去蓝底悬浮球、编辑与更多弹窗玻璃卡与统一高度、弹窗顶部灰条上下拖动与下滑关闭、Tab 滑动/淡入无振动与设置二级页同步、长时切页内存流畅度）。
