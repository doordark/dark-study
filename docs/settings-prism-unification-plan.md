# 任务目标：全量统一设置页卡片、弹窗、组件原语与「极致 / 标准 / 扁平」三档玻璃渲染方案

> **适用仓库**：`dark-study`（Expo / React Native，Android + iOS，FlClash `prism_ui` 体系）  
> **执行方式**：请严格按照本文档的架构规格、文件改造顺序、接口契约与红线约束逐一修改代码，**严禁仅做局部修补或偏离已确认的设计决策**。

---

## 一、任务背景与现存问题根因（对应 4 张实机截图）

当前版本在设置模块、底部半屏弹窗以及部分复用组件中存在明显的视觉割裂、渲染断层与新旧体系混用问题：

1. **设置卡片内 1px 蓝/白硬切横线断层（图 2「备份与恢复」、图 3「外观与主题」、图 4「课表与学期」）**
   - **根因 A（原生脏矩形局部捕获撕裂）**：`src/components/prism/PrismListGroup.tsx` 与 `src/components/prism/PrismCard.tsx` 为 `ScrollView` 内且包裹在 Reanimated `Animated.View entering={FadeInDown}` 中的顶层卡片挂载了 `<PrismLiquidGlass style={StyleSheet.absoluteFill} />`。在 `modules/liquid-glass/android/src/main/java/expo/modules/liquidglass/LiquidGlassModule.kt` 中，`ensurePrimaryBlur()` 的 `prismMode` 分支把 `frameClearDrawable` 置为 `null`（`ensurePrimaryBlur(target, null, ...)`）。当卡片内部单个子控件（如 `Switch`、`PrismRow`、`TextInput`）状态变化、入场动画位移或滚动裁切触发 Android HWUI 局部脏矩形重绘时，`eightbitlab.com.blurview.BlurView` 会出现同一张卡片内「已采样区域（`capture.a == 1`）」与「未采样透明区域（`capture.a == 0`）」并存的撕裂状态。
   - **根因 B（过饱和色偏放大双分支色差）**：`src/components/prism/prismGlassStyles.ts` 的浅色 `regular` 预设将 `saturation` 设为 `2.08`、`contrast` 设为 `0.4`、`tintHex` 设为 `#FDFDFD`（alpha `138/255 ≈ 0.54`）。在 `PRISM_LIQUID_GLASS_AGSL` 中，`coverage = 1` 的像素会把薄荷绿背景（`#C7F2E2 / #D0EEF5` + 青色光斑）过饱和成刺眼的亮天蓝色，而 `coverage = 0` 的像素则直接退化为纯奶白 `#FDFDFD @ 54%`。两者在子控件边界形成 1px 锐利水平刀切线，造成卡片上半截发蓝、下半截变白的断层 Bug。
2. **底部半屏弹窗下方整条变灰 & 首行发灰断层（图 1「编辑与管理」）**
   - **根因 A（动画越界与脏区错位）**：`src/components/schedule/ScheduleEditSheet.tsx` 使用 `<PrismSheet inline>`，`src/components/prism/PrismSheet.tsx` 在带有 `translateY: (1 - p) * 280` 弹簧动画的 `Animated.View` 内直接挂载 `<PrismLiquidGlass preset="menu" radius={0} />`。入场滑入期间面板底部越出 `BlurTarget` 边界，加之局部脏区重绘对底层暗色课表卡片及 scrim 遮罩采样错位，导致底部 `footer`（「管理课表与学期」整条）和首行「添加课程」出现明显灰色断层。
   - **根因 B（`SurfaceScope` 在浅色弹窗中误用半透明黑墨）**：`PrismSheet.tsx` 将内部 `SurfaceScope` 设为 `level="card"`，导致弹窗内的 `PrismListGroup` 和 `PrismButton(variant="tonal")` 走 `resolvePrismSurfaceFill`（即 `rgba(colorScheme.onSurface, 0.065)` 半透明灰黑叠层），在浅色模式下发灰发脏，与设置页浅色洁净卡片不统一。
3. **设置模块新旧两套卡片、硬编码蓝灰与散装控件严重割裂**
   - 仍使用旧 `GlassContainer`（`radius=24`）+ 硬编码 Tailwind 蓝灰（`bg-sky-500` / `border-sky-500/45` / `border-slate-300/35` / `text-slate-*` / `#38BDF8` / `#0EA5E9` / `#94A3B8`）：
     - `src/components/WebdavSyncCard.tsx`（图 2 在薄荷绿主题下仍为天蓝色按钮与边框，且和上下「本地备份与恢复」「危险操作」卡片质感完全不同）
     - `src/components/DesktopPetSettings.tsx`
     - `src/components/WhaleVoiceSettings.tsx`
   - 外框已半迁移至 `PrismCard`，但内部仍充斥硬编码 Tailwind 蓝灰与自绘控件：
     - `src/components/PeriodSettings.tsx`
     - `src/components/CourseReminderSettings.tsx`（例如自绘「已开启/开启」`Pressable` 开关，未统一为标准开关）
     - `src/components/SystemCourseReminders.tsx`
     - `src/components/CourseWidgetSettings.tsx`
   - 废弃遗留文件提示：`src/components/BackupSettings.tsx` 与 `src/components/PerformanceSettings.tsx` 已不再被设置路由页面引用，但 `scripts/check-architecture-health.cjs` 第 349 行仍包含 `"PerformanceSettings"` 白名单校验，改动时需妥善处理，防止误删导致回归检查失败。
4. **课程卡片四材质命名与全局玻璃档位混淆**
   - 原 `CardMaterial = "flat" | "glass" | "frosted" | "clear"`（UI 文案为「液态玻璃 / 柔雾玻璃 / 清透 / 扁平」）中的「液态玻璃」与全局「液态玻璃渲染档位（极致 / 标准 / 扁平）」重名，且缺少能跟随全局玻璃档位联动切换的「玻璃」选项。

---

## 二、已确认的核心设计规格（不可擅自更改方向）

### 2.1 改造覆盖范围与保护红线
- **覆盖范围**：全部 6 个设置子页（课表与学期、提醒与小组件、外观与主题、AI 与桌宠、备份与恢复、性能与诊断）、设置首页、大肥鱼/桌宠/语音独立设置页，以及全局共用的 Prism 卡片/列表/弹窗/按钮/输入/开关/胶囊原语、Android 原生 `LiquidGlassModule.kt`、`ScheduleEditSheet` 底部编辑弹窗和课程卡片四材质体系。
- **保护红线**：
  1. **严禁破坏底栏胶囊动效**：`docs/dock-liquid-glass-optimization.md` 已定型的 `PrismNavigationDock`（`preset="pill"` / `preset="lens"` / `DockContentLensView` 经过部位逐像素变色与双态透镜）必须保持 100% 完好。
  2. **保留 `GlassContainer` 课程卡片材质能力**：`GlassContainer.tsx` 继续服务于 `CourseCard` 的气泡/柔雾等材质与既有弹窗；不要删除 `GlassContainer.tsx` 或破坏其 `material` 分支逻辑。

### 2.2 三档全局渲染模式分层统一矩阵（`liquidGlassMode`: `"ultra" | "standard" | "none"`）

| 界面层级 / 组件 | 极致玻璃 (`ultra`) | 标准玻璃 (`standard`) | 扁平 (`none`) |
| --- | --- | --- | --- |
| **页面顶层卡片**<br>(`PrismListGroup` / `PrismCard`) | 启用原生 `BlurView` + AGSL 液态玻璃，但切换至**专用 `preset="card"`**（低饱和不发蓝、温和折射、整块防撕裂刷新） | **不挂载原生 `BlurView` / AGSL**（架构级 0 断层 + 0 滚动 GPU 开销），渲染**主题自适应轻量半透明柔光玻璃壳**（见下方色值规格） | **100% 实色 HCT 四层明度阶梯**（`resolveSurfaceColor(colorScheme, raisedLevel)`），零透明、零 `BlurView`、零 AGSL；OLED 纯黑模式下保留极细 1px 轮廓边防融黑 |
| **卡片内嵌套块 / 输入框**<br>(`block` / `inset`) | 统一走 `usePrismNestedFill(level)`：亮色为极轻白净微透表面，暗色为柔和提亮表面（彻底弃用泛灰的 `onSurface` 高透明叠层） | 同左，跟随 `standard` 半透明基底协调对比度 | 走 `resolveSurfaceColor(colorScheme, "block" | "inset")` 实色阶梯 |
| **底部半屏弹窗**<br>(`PrismSheet`，含图 1「编辑与管理」） | 启用**专用 `preset="sheet"`** 高可读磨砂玻璃（仅在入场动画落定后触发整帧捕获，动画期用同色温稳态基底防底部灰条） | 启用**专用 `preset="sheet"`（`qualityTier="standard"`）** 单通道清晰磨砂玻璃（动画期同样保护） | 100% 实色 HCT 抬升主题基底（`ElevatedSurfaceTheme` + `resolveSurfaceColor`） |
| **Sheet 弹窗内部卡片与按钮**<br>(`inSheet` 作用域) | 亮色：**洁净纯白微透卡片**（`rgba("#FFFFFF", 0.78)` + `rgba(onSurface, 0.06)` 细边）；暗色：`rgba("#FFFFFF", 0.09)` 抬升层；`tonal` 按钮同质协调 | 同左，保持弹窗内亮色卡片纯白洁净、暗色抬升清晰 | `resolveSurfaceColor(elevatedScheme, "card")` 纯实色抬升卡片 |
| **悬浮底栏与顶栏玻璃按钮**<br>(`PrismNavigationDock` / `PrismButton(glass)`) | 保持现有双通道折射、色散与 `lens` / `pill` / `regular` 光学表现 | 保持 `qualityTier="standard"` 单通道清晰玻璃 | 100% 实色无玻璃降级 |
| **页面背景 (`Backdrop`)** | `richGlassBackdrop = true`（高层次极光光场 + 渐变 / 壁纸） | `richGlassBackdrop = true`（保证标准玻璃壳透出柔和极光底色） | `richGlassBackdrop = false`（安静低对比扁平底色渐变） |

#### 精确光学与色彩参数规格

1. **`preset="card"`（新增，专用于极致玻璃下的页面卡片与分组列表）**
   - **浅色 (`light`)**：
     - `tintHex: colorScheme.surfaceBright`
     - `tintAlpha: 0.72`
     - `contrast: 0.10`
     - `blur: 8`
     - `haze: 0`, `hazeBlur: 0`
     - `refractionDepth: 26`, `bevel: 14`
     - `saturation: 1.18`, `brightness: 1.02`
     - `rimStrength: 0.22`, `rimWidth: 1.1`, `rimTail: 0.14`, `rimFocus: 0.8`, `rimAdded: 0.24`
     - `endShade: 0`, `dispersion: 0`, `rimBlur: 0`
     - `hairline: 0.08`, `hairlineSide: 0.12`, `alertShine: 0`
   - **深色 (`dark`)**：
     - `tintHex: colorScheme.darkGlassTint`
     - `tintAlpha: 0.68`
     - `contrast: -0.15`
     - `blur: 10`
     - `haze: 0`, `hazeBlur: 0`
     - `refractionDepth: 26`, `bevel: 14`
     - `saturation: 1.32`, `brightness: 1.04`
     - `rimStrength: 0.24`, `rimWidth: 1.1`, `rimTail: 0.14`, `rimFocus: 0.8`, `rimAdded: 0.28`
     - `endShade: 0`, `dispersion: 0`, `rimBlur: 0`
     - `hairline: 0.04`, `hairlineSide: 0.10`, `alertShine: 0`

2. **`preset="sheet"`（新增，专用于 `PrismSheet` 底部半屏弹窗基底）**
   - **浅色 (`light`)**：
     - `tintHex: colorScheme.surfaceBright`
     - `tintAlpha: 0.86`
     - `contrast: 0`
     - `blur: 16`
     - `haze: 0`, `hazeBlur: 0`
     - `refractionDepth: 0`, `bevel: 12`
     - `saturation: 1.12`, `brightness: 1.0`
     - `rimStrength: 0.18`, `rimWidth: 1.0`, `rimTail: 0`, `rimFocus: 0`, `rimAdded: 0`
     - `endShade: 0`, `dispersion: 0`, `rimBlur: 0`
     - `hairline: 0.08`, `hairlineSide: 0.08`, `alertShine: 0`
   - **深色 (`dark`)**：
     - `tintHex: colorScheme.darkGlassTint`（自动继承 `ElevatedSurfaceTheme` 抬升后的 `colorScheme`）
     - `tintAlpha: 0.88`
     - `contrast: 0`
     - `blur: 16`
     - `haze: 0`, `hazeBlur: 0`
     - `refractionDepth: 0`, `bevel: 12`
     - `saturation: 1.18`, `brightness: 1.0`
     - `rimStrength: 0.20`, `rimWidth: 1.0`, `rimTail: 0`, `rimFocus: 0`, `rimAdded: 0`
     - `endShade: 0`, `dispersion: 0`, `rimBlur: 0`
     - `hairline: 0.05`, `hairlineSide: 0.08`, `alertShine: 0`

3. **`standard` 模式下页面卡片的轻量柔光玻璃表面（无原生 `BlurView`）**：
   - **浅色**：`backgroundColor: rgba(colorScheme.surfaceBright, 0.82)`，`borderWidth: StyleSheet.hairlineWidth`，`borderColor: rgba("#FFFFFF", 0.72)`。
   - **深色**：`backgroundColor: rgba(colorScheme.surfaceContainer, pureBlack ? 0.86 : 0.80)`，`borderWidth: StyleSheet.hairlineWidth`，`borderColor: rgba("#FFFFFF", pureBlack ? 0.12 : 0.10)`。

4. **卡片内嵌套填充 `resolvePrismNestedFill(scheme, level, mode, options)` 规范**：
   - 当 `mode === "none"`：直接返回 `resolveSurfaceColor(scheme, level)`。
   - 当在普通页面卡片内（`inSheet === false`）：
     - 浅色玻璃（`ultra` / `standard`）：
       - `block`（嵌套块/小卡片/未选中选项）：`rgba("#FFFFFF", 0.56)`（若需要轻微区分可用 `rgba(scheme.onSurface, 0.045)`，严禁高于 `0.06` 避免脏灰）
       - `inset`（输入框/最内层槽位）：`rgba("#FFFFFF", 0.72)` 配合 1px 描边 `rgba(scheme.onSurface, 0.10)`
     - 深色玻璃（`ultra` / `standard`）：
       - `block`：`rgba("#FFFFFF", 0.075)`
       - `inset`：`rgba("#FFFFFF", 0.105)` 配合 1px 描边 `rgba("#FFFFFF", 0.10)`
   - 当在弹窗内（`inSheet === true`）：
     - 浅色玻璃下，`card` 级子容器（如 `PrismListGroup` / `PrismCard`）强制使用 **洁净纯白微透表面**：`backgroundColor: rgba("#FFFFFF", 0.78)`，`borderWidth: StyleSheet.hairlineWidth`，`borderColor: rgba(scheme.onSurface, 0.06)`。
     - 浅色玻璃下，弹窗内 `block` / `inset` / `tonal` 按钮：`rgba(scheme.onSurface, 0.05)` 或 `rgba(scheme.primary, 0.11)`（按钮聚焦更通透）。
     - 深色玻璃下，弹窗内 `card` 级子容器使用 `rgba("#FFFFFF", 0.09)` + `rgba("#FFFFFF", 0.09)` 极细边。

---

### 2.3 底部半屏弹窗（`PrismSheet`）防底部变灰与首行变灰 3 重保障
1. **动画落定保护（避免滑入期间采集越界脏帧）**：
   - `PrismSheet` 在入场动画期间（`visible` 刚为 `true`，`translateY` 从 `280` 向 `0` 收敛的约 `240ms` 内），先用与 `sheet` 完全同色温的平滑半透明底色承接（浅色 `rgba(colorScheme.surfaceBright, 0.92)`，深色 `rgba(colorScheme.darkGlassTint, 0.94)`），**避免对屏幕外区域采样**。
   - 待入场弹簧动画基本落定（约 `240ms` 后，可结合 `runOnJS` 或 `setTimeout` 安全清理），将 `settleReady` 置为 `true` 并递增 `refreshToken`，触发 `PrismLiquidGlass(preset="sheet")` 挂载/执行一次完整 bounds 捕获与刷新。
   - 关闭退场动画触发时立即切回稳态底色，避免退场平移中出现底边灰条闪烁。
2. **原生层 `frameClearDrawable` 与 `coverage` 保护**：
   - 在 `LiquidGlassModule.kt` 中，为 `"card"` / `"sheet"` 预设向 `BlurView.setupWith(target, ...)` 传入基于当前 `tintRgba` 合成的 `ColorDrawable` 作为 `frameClearDrawable`，杜绝未捕获区域变成透明黑洞。
   - 在 `PRISM_LIQUID_GLASS_AGSL` 中，当 `coverage < 1` 时平滑过渡到 `tintColor.rgb`（而非留出暗角或半透断层），确保任何像素在任意刷新瞬间色温一致。
3. **弹窗作用域分离（`inSheet`）**：
   - 在 `PrismThemeProvider.tsx` 中扩展 `SheetScope` / `useIsInSheet()`，`PrismSheet` 内部包裹 `<SheetScope inSheet>`，让 `PrismListGroup`、`PrismCard`、`PrismButton` 自动识别自己身处弹窗内部，不挂载嵌套 `BlurView`，且亮色模式渲染洁净纯白微透卡片。

---

### 2.4 全量组件原语设计规范（统一 Token + 3 个新原语）

#### 设计 Token 硬性铁律
- **顶层分组卡圆角**：统一 `AppCorner.listGroup`（`26dp`），连续圆角 `borderCurve: "continuous"`。
- **嵌套子卡 / 输入框 / 选项块圆角**：统一 `AppCorner.md`（`16dp`）。
- **胶囊 / 标签 Chip 圆角**：统一 `AppCorner.full`（或紧凑标签 `12dp`），必须通过 `PrismChip` 渲染，严禁各页面手写 `rounded-xl border border-sky-500/...`。
- **按钮**：全量统一使用 `PrismButton`（`bar: 44dp` / `md: 48dp` / `section: 36dp` / `compact: 32dp`）。
- **色彩铁律**：所有设置页面、设置共享组件及底部弹窗内 **0 硬编码 `bg-sky-*`、`bg-slate-*`、`bg-white/*`、`border-slate-*`、`text-slate-*`、`text-sky-*`、`#38BDF8`、`#0EA5E9`、`#94A3B8`**，100% 绑定 `usePrismTheme().colorScheme` 语义令牌。

#### 必须新增的 3 个标准原语（置于 `src/components/prism/` 并从 `index.ts` 导出）
1. **`PrismSwitch.tsx`**
   - Props：`value: boolean`, `onValueChange: (next: boolean) => void`, `disabled?: boolean`, `accessibilityLabel?: string`, `haptic?: boolean`。
   - 统一样式：`trackColor={{ true: colorScheme.primary, false: rgba(colorScheme.onSurface, isDark ? 0.24 : 0.18) }}`，`thumbColor="#FFFFFF"`；内置 `selectHaptic()`（可关）。
2. **`PrismTextField.tsx`**
   - Props：`label?: string`, `hint?: string`, `trailingLabel?: string`, `onTrailingLabelPress?: () => void`, `value: string`, `onChangeText: (text: string) => void`, `placeholder?: string`, `secureTextEntry?: boolean`, `passwordToggle?: boolean`, `editable?: boolean`, `error?: string`, `trailing?: React.ReactNode`, `style?: StyleProp<ViewStyle>`, 透传常用 `TextInputProps`。
   - 统一样式：
     - 容器圆角 `AppCorner.md (16)`，底色走 `usePrismNestedFill("inset")`，默认 1px 细边 `rgba(colorScheme.onSurface, isDark ? 0.12 : 0.10)`，聚焦态高亮 `colorScheme.primary`（`1.5px` 描边），错误态使用 `colorScheme.error`。
     - 字号随 `useScaledFont` 缩放，占位符颜色统一 `rgba(colorScheme.onSurfaceVariant, 0.72)`。
3. **`PrismChip.tsx`**
   - Props：`label: string`, `selected?: boolean`, `disabled?: boolean`, `icon?: keyof typeof Ionicons.glyphMap`, `size?: "sm" | "md"`, `tone?: "primary" | "neutral" | "destructive"`, `onPress?: () => void`, `accessibilityRole?: "radio" | "checkbox" | "button"`, `style?: StyleProp<ViewStyle>`。
   - 统一样式：
     - `selected === true`：`tone="primary"` 使用 `rgba(colorScheme.primary, isDark ? 0.24 : 0.14)` 底 + `colorScheme.primary` 描边与文字（或实心 `colorScheme.primary` + `colorScheme.onPrimary` 可选 `variant="filled" | "tonal"`）；`tone="destructive"` 使用 `colorScheme.destructive`。
     - `selected === false`：使用 `usePrismNestedFill("block")` + `rgba(colorScheme.onSurface, isDark ? 0.10 : 0.08)` 描边，文字 `colorScheme.onSurfaceVariant`。

---

### 2.5 课程卡片四选一材质改造规格（已确认）

将课程卡片四材质从原来的 `"flat" | "glass" | "frosted" | "clear"` 升级为：
`export type CardMaterial = "prism" | "glass" | "frosted" | "flat";`

1. **「玻璃」(`prism`)**：
   - 副标题提示：`随主题切换标准 / 极致玻璃`
   - 行为规则：
     - 当全局 `liquidGlassMode === "ultra"`：按极致玻璃渲染（`PrismLiquidGlass preset="card" mode="ultra"` + 课程色柔和染层）。
     - 当全局 `liquidGlassMode === "standard"`：按标准轻玻璃渲染（半透明柔光玻璃壳 + 细高光边，无 `BlurView` 脏区断层）。
     - 当全局 `liquidGlassMode === "none"`：**自动回退为标准轻玻璃**（保证「玻璃」卡片本身名副其实；仅在系统开启「降低透明度 `reduceTransparency`」或性能画质关闭模糊 `renderQuality(quality).blur === false` 时才降级为扁平实色）。
2. **「气泡」(`glass`)**：
   - 原「液态玻璃」改名，保留 `"glass"` 内部键值。
   - 副标题提示：`水滴折射与镜面反光`
3. **「柔雾」(`frosted`)**：
   - 原「柔雾玻璃」简称，保留 `"frosted"` 内部键值。
   - 副标题提示：`奶润柔光磨砂质感`
4. **「扁平」(`flat`)**：
   - 保留 `"flat"` 内部键值。
   - 副标题提示：`纯色简洁清晰`
5. **向后兼容迁移**：
   - `resolveMaterial(value)`（`src/store/useSettings.ts`）：若遇到老版本持久化值 `"clear"`，**自动映射返回 `"prism"`**；遇到 `"prism" | "glass" | "frosted" | "flat"` 原样返回；其余非法值回退 `"flat"`。
   - `src/utils/backup.ts`：导入备份校验同时接受 `"prism" | "glass" | "frosted" | "flat" | "clear"`，导入时由 `resolveMaterial` 平滑迁至 `"prism"`。

---

## 三、逐文件改造清单（严格按 Phase 1 → Phase 5 顺序执行）

### Phase 1：Android 原生层与光学预设根治断层

#### 1. `modules/liquid-glass/android/src/main/java/expo/modules/liquidglass/LiquidGlassModule.kt`
- **关键改动**：
  1. 为 `LiquidGlassView` 新增属性 `fallbackColor: Int = Color.TRANSPARENT`（或从 `tintRgba` 自动推导不透明兜底背景色 `fallbackBgColor`）与 `refreshToken: Int = 0`。
     - 当 `refreshToken` 变化时，调用 `markStructuralDirty()` 并在 `syncGlassState()` 中执行整 View 重刷新（`targetView?.invalidate()`、`sharpBlurView.invalidate()`、`blurView.invalidate()`、`applyRenderEffect()`、`invalidate()`）。
  2. 修复 `ensurePrimaryBlur()` 在 `preset == "card"` 或 `"sheet"` 时的 `frameClearDrawable`：
     - 不再对 `card` / `sheet` 传 `null`！改用 `ColorDrawable` 填充与当前 `tintRgba` 同色系的柔和基底色（例如将 `tintRgba` 混合浅/深背景底色合成不透明色），防止 `BlurView` 在部分重绘时采集出透明黑洞。
  3. 加固完整边界刷新，防止子控件局部重绘造成半截撕裂：
     - 在 `LiquidGlassView` 中重写 `dispatchDraw(canvas: Canvas)` 或借助 `ViewTreeObserver.OnPreDrawListener`（注意在 `onDetachedFromWindow` 解绑避免泄漏）：当 `preset == "card" || preset == "sheet"` 且 `blurView.visibility == View.VISIBLE` 时，若检测到父容器/兄弟节点滚动或尺寸变化，确保对 `blurView` 触发整帧重绘而不滞留脏矩形。
     - 在 `onSizeChanged`、`onLayout` 结束后补充 `postOnAnimation(postBindRefreshRunnable)`，避免首次挂载帧局部空白。
  4. 修复 `PRISM_LIQUID_GLASS_AGSL` 中 `coverage` 低值退化色差：
     - 当 `coverage < 1.0` 时，不直接退化为与采样区对比强烈的颜色；当 `refractionDepth >= 0`（卡片/面板类预设）时，结合柔和 `tintColor` 平滑插值，避免 `coverage=0` 与 `coverage=1` 边界产生 1px 刀切线。
  5. **必须保留的检查符号**：`PRISM_LIQUID_GLASS_AGSL`、`sharpBlurView`、`isAncestorOfSelf`、`allowTargetLookup`、`findNearestBlurTarget`、`OnLayoutChangeListener`、`removeOnLayoutChangeListener`、`candidate.rootView === this.rootView`、`qualityTier`、`refractionDepth`、`hazeBlur`、`rimAdded`、`rimFocus`、`alertShine`、`hairlineSide`、`lensZoom` 以及完整 `DockContentLensView`。

#### 2. `src/components/LiquidGlassNative.ts`
- **关键改动**：
  - 将 `PrismGlassPreset` 扩展为：
    ```ts
    export type PrismGlassPreset =
      | "regular"
      | "pill"
      | "lens"
      | "alert"
      | "menu"
      | "tinted"
      | "card"
      | "sheet";
    ```
  - `NativeLiquidGlassViewProps` 新增可选字段 `refreshToken?: number;`。

#### 3. `src/components/prism/prismGlassStyles.ts`
- **关键改动**：
  - 在 `buildPresetParams()` 的 `switch (preset)` 中新增 `"card"` 和 `"sheet"` 分支，严格填入 **2.2 节** 中的亮/暗光学参数（彻底降低浅色卡片 `saturation` 至 `1.18`，禁止 `2.08` 过饱和）。
  - 保留 `"regular"`、`"pill"`、`"lens"`、`"alert"`、`"menu"`、`"tinted"` 原有逻辑不改动（保障底栏胶囊和悬浮按钮）。

#### 4. `src/components/prism/PrismLiquidGlass.tsx`
- **关键改动**：
  1. `PrismLiquidGlassProps` 新增 `refreshToken?: number;` 并透传至 `NativeLiquidGlassView`。
  2. 新增并导出 **`resolvePrismCardFallbackStyle(scheme, mode, pureBlack, options?: { inSheet?: boolean })`**：
     - 负责返回在 `standard` 模式（无原生 `BlurView`）或无 `glassTarget` 兜底下的统一背景色与 `1px/hairline` 描边色，确保亮色/暗色/OLED 纯黑/`inSheet` 全部严格对齐 **2.2 节** 规格。
  3. 新增并导出 **`resolvePrismNestedFill(scheme, level, mode, inSheet?: boolean)`** 与 Hook **`usePrismNestedFill(level)`**：
     - 替换旧的 `resolvePrismSurfaceFill` 泛灰叠层逻辑（若外部仍有调用 `resolvePrismSurfaceFill`，可内部转发或同步改进亮色下 `onSurface` 过灰问题，同时保持导出名兼容）。
  4. 当 `preset === "sheet"` 且降级到 `BlurView`（iOS / Android 12）或纯色兜底时，使用高不透明度洁净底色（浅色 `rgba(colorScheme.surfaceBright, 0.92)`，深色 `rgba(colorScheme.darkGlassTint, 0.94)`）。

---

### Phase 2：主题作用域与 Prism 基础原语体系补全

#### 5. `src/theme/PrismThemeProvider.tsx`
- **关键改动**：
  - 新增 `SheetScopeContext = createContext(false)`、`<SheetScope inSheet?: boolean>` 与 `useIsInSheet(): boolean`。
  - 在 `ElevatedSurfaceTheme` 或 `PrismSheet` 内提供 `inSheet = true`，使弹窗内部的 `PrismListGroup`、`PrismCard`、`PrismButton`、`PrismTextField`、`PrismChip` 能准确区分「弹窗内卡片」与「普通页面卡片」。

#### 6. `src/components/prism/PrismCard.tsx`
- **关键改动**：
  - 读取 `const inSheet = useIsInSheet();` 与 `const { pureBlack } = usePrismTheme();`。
  - **三档分层统一判定**：
    - `ultra`（且 `glass && surfaceLevel === "page" && !inSheet && !isError && !filledSelection && fill == null`）：挂载 `<PrismLiquidGlass preset="card" radius={radius} ... />`。
    - `standard`（或 `inSheet` 下的玻璃卡片，或无 `BlurTarget`）：**不挂载 `BlurView`**，直接使用 `resolvePrismCardFallbackStyle(colorScheme, glassMode, pureBlack, { inSheet })` 提供的半透明柔光表面 + 极细亮边（`inSheet` 亮色下呈现洁净纯白微透卡片）。
    - `none`（扁平）：直接使用 `resolveSurfaceColor(colorScheme, raisedLevel)`（100% 实色），OLED 纯黑模式下保留 `rgba("#FFFFFF", 0.08)` 极细边界。
  - 修复 `filledSelection` 选中态背景：使用 `colorScheme.primary`，无阴影或轻微柔和态，确保三档一致。

#### 7. `src/components/prism/PrismListGroup.tsx`
- **关键改动**：
  - 与 `PrismCard` 保持 100% 同源渲染逻辑：
    - `ultra && surfaceLevel === "page" && !inSheet`：挂载 `<PrismLiquidGlass preset="card" radius={AppCorner.listGroup} ... />`。
    - `standard` 或 `inSheet`（且 `glassMode !== "none"`）：使用 `resolvePrismCardFallbackStyle(colorScheme, glassMode, pureBlack, { inSheet })`，无 `BlurView`，0 断层。
    - `none`：使用 `resolveSurfaceColor(colorScheme, raisedLevel)` 实色（`pureBlack` 下保留 `rgba("#FFFFFF", 0.08)` 极细轮廓）。
  - 统一保留 `AppCorner.listGroup (26dp)` 与 `colorScheme.divider` 缩进细分隔线。

#### 8. `src/components/prism/PrismSheet.tsx`
- **关键改动**：
  1. 用 `<SheetScope inSheet>` 包裹弹窗内容，并保留 `<ElevatedSurfaceTheme>` 抬升深色阶梯。
  2. 为底部 `sheet` 容器增加 `settleReady` 与 `refreshToken` 状态：
     - `visible === true` 期间先以同色温稳态背景铺底；在入场弹簧动画基本落定后（例如 `240ms` 后）置 `settleReady = true` 并递增 `refreshToken`。
     - 当 `useGlass && settleReady` 时挂载 `<PrismLiquidGlass preset="sheet" radius={0} refreshToken={refreshToken} style={StyleSheet.absoluteFill} />`（底色透明或叠加极低遮罩），从而彻底根除图 1 中底部整条变灰与首行采样错位的断层问题。
     - 同步优化弹窗顶部圆角 `borderTopLeftRadius: 32, borderTopRightRadius: 32` 下的顶部 1px 高光边。
  3. 关闭按钮 `closeBtn` 背景改用 `usePrismNestedFill("block")`。

#### 9. `src/components/prism/PrismButton.tsx`
- **关键改动**：
  - `variant === "tonal"` 不再使用旧泛灰半透明，改为调用 `usePrismNestedFill("block")`（或在 `inSheet` 浅色下采用 `rgba("#FFFFFF", 0.84)` + `rgba(colorScheme.onSurface, 0.08)` 极细描边，或按传入语义色计算 `rgba(tintColor, 0.14)`），保证图 1 底部的「管理课表与学期」按钮与上方卡片风格一致、绝不发灰。
  - 补全 `variant="glass"` 与 `variant="destructive"` 在 `none`（扁平）下的纯实色/低对比清晰表现。

#### 10. 新增 `src/components/prism/PrismSwitch.tsx`
- 封装标准开关控件，统一 `trackColor`、`thumbColor`、`disabled` 态与 `selectHaptic()`。

#### 11. 新增 `src/components/prism/PrismTextField.tsx`
- 封装标准表单输入框：支持顶部标签、右侧辅助文字按钮（如「恢复默认路径」/「仅存本机系统安全存储」）、前缀/后缀图标、密码显隐切换、`usePrismNestedFill("inset")` 背景、聚焦态 `colorScheme.primary` 描边与报错文案。

#### 12. 新增 `src/components/prism/PrismChip.tsx`
- 封装标准选项胶囊/Tag：用于服务商预设、作息预设、星期/时间筛选、桌宠尺寸/透明度预设等场景，彻底替代各组件手写的 `rounded-xl border border-sky-500/...`。

#### 13. `src/components/prism/index.ts`
- 统一导出 `PrismSwitch`、`PrismTextField`、`PrismChip`、`useIsInSheet`、`SheetScope`、`resolvePrismNestedFill`、`usePrismNestedFill`、`resolvePrismCardFallbackStyle`。

#### 14. `src/components/schedule/ScheduleEditSheet.tsx`
- **关键改动**：
  - 验证在更新后的 `PrismSheet` + `inSheet` 作用域下，顶部「添加课程 / 导入课表 / 节假日调休」分组、中间「切换当前课表」分组与底部「管理课表与学期」按钮在浅色/深色/OLED 纯黑 × 极致/标准/扁平 全部组合下均干净统一、无底部灰条。
  - 若需微调图标徽章与底部间距，统一走 `colorScheme` 令牌。

---

### Phase 3：全部设置主页面与子模块全量视觉统一（清零旧 `GlassContainer` 与硬编码蓝灰）

> **统一要求**：Phase 3 中所有文件 **严禁出现 `GlassContainer`、严禁出现任何 `bg-sky-*`/`bg-slate-*`/`bg-white/*`/`border-slate-*`/`text-slate-*`/`text-sky-*`/`#38BDF8`/`#0EA5E9`/`#94A3B8`**。全部外层容器使用 `PrismListGroup` 或 `PrismCard`（`radius={AppCorner.listGroup}`），开关使用 `PrismSwitch`，输入框使用 `PrismTextField`，选项胶囊使用 `PrismChip`，操作按钮使用 `PrismButton`。

#### 15. `src/screens/settings/SettingsShared.tsx`
- **`useCardEnter` 修复**：移除 `FadeInDown` 的纵向位移（改为轻量 `FadeIn.delay(delayMs).duration(180)` 或在原生玻璃模式下禁用动画位移），彻底避免 `ScrollView` 内卡片入场平移导致 `BlurView` 坐标滞后撕裂。
- **`ToggleRow`**：内部 `Switch` 替换为 `PrismSwitch`。
- **`SettingsOverview` 与 `UpdateCard`**：内部嵌套块底色从 `usePrismSurfaceFill` 迁移至 `usePrismNestedFill("block" / "inset")`，核验统计条、进度条与状态横幅在三档玻璃下均干净通透。

#### 16. `src/screens/SettingsScreen.tsx`
- 核验设置首页概览卡、「偏好与管理」列表组、`UpdateCard` 与底部版本号交互在三档下与主题色 100% 同步。

#### 17. `src/screens/settings/AppearanceSettings.tsx`
- 内部 `Switch` 替换为 `PrismSwitch`，内部选项卡片底色统一改用 `usePrismNestedFill("block")`（含明暗外观、HCT 配色风格、导航栏样式、Tab 动效、玻璃渲染档位、字号预设、背景模式、背景预设、背景光效、壁纸遮罩）。
- 课程卡片四材质数组 `MATERIALS` 与 `MATERIAL_LABELS` 更新为：
  - `prism` → **「玻璃」**（`跟随主题标准 / 极致玻璃`）
  - `glass` → **「气泡」**（`水滴折射与镜面反光`）
  - `frosted` → **「柔雾」**（`奶润柔光磨砂质感`）
  - `flat` → **「扁平」**（`纯色简洁清晰`）
- 移除多余外层 `Animated.View` 位移入场对卡片玻璃的干扰。

#### 18. `src/screens/settings/ScheduleSemesterSettings.tsx`
- 「新建 / 重命名」弹窗中的 `TextInput` 替换为 `PrismTextField`；课表行内迷你操作按钮统一使用 `usePrismNestedFill("block")` 与 `colorScheme` 语义色。

#### 19. `src/components/PeriodSettings.tsx`
- 彻底重构 UI 层：移除全部 Tailwind 硬编码（`bg-white/65` / `bg-slate-*` / `border-slate-*` / `text-sky-*` 等）。
- 外框使用 `PrismListGroup`（或 `PrismCard radius={AppCorner.listGroup}`）；预设模板横滑改用 `PrismChip`；节次起止时间输入统一使用紧凑版 `PrismTextField` 或按 `usePrismNestedFill("inset")` 统一定制的语义输入框；底部操作按钮使用 `PrismButton`。

#### 20. `src/screens/settings/ReminderWidgetSettings.tsx` + `src/components/CourseReminderSettings.tsx` + `src/components/SystemCourseReminders.tsx`
- `CourseReminderSettings.tsx`：外框使用 `PrismListGroup`，顶部自绘「已开启 / 开启」`Pressable` **统一替换为 `PrismSwitch`**；全部 `text-slate-*` / `bg-sky-*` / `border-slate-*` 清除，按钮改用 `PrismButton`。
- `SystemCourseReminders.tsx`：全部筛选标签（「本周 / 今日 / 全部 / 可设闹钟」）改用 `PrismChip`，课程多选列表项改用 `PrismCard` / `PrismRow` + `SelectionCheck`，导入/清理按钮改用 `PrismButton`。

#### 21. `src/components/CourseWidgetSettings.tsx`
- **保留独立画布**：小组件本身的「真实桌面预览沙盒」内部颜色维持 `widgetPalette` 预览逻辑不动。
- **统一外壳与设置控件**：外层设置面板、模式/形状/表面风格/主题色选择、权限状态条与固定桌面按钮全部迁移至 `PrismListGroup` / `PrismCard` / `PrismChip` / `PrismSwitch` / `PrismButton` 与 `colorScheme` 语义色，清除全部 Tailwind 蓝灰硬编码。

#### 22. `src/screens/settings/AiPetSettings.tsx`
- 服务商预设选择区、API Key 弹窗、自定义接口与模型输入框、召唤口令输入框全部替换为 `PrismTextField` + `PrismButton` + `usePrismNestedFill`。

#### 23. `src/screens/settings/BackupSyncSettings.tsx` + `src/components/WebdavSyncCard.tsx`（图 2 重点改造）
- `WebdavSyncCard.tsx` 彻底移除 `<GlassContainer radius={24} ...>`，改用 `<PrismListGroup header="WebDAV 云端同步" ...>`（或与其上「本地备份与恢复」、其下「危险操作」完全对齐的 `PrismListGroup` 区块）。
- 清除全部硬编码天蓝与灰白（`#38BDF8`、`#0EA5E9`、`#94A3B8`、`bg-sky-500`、`border-sky-500/45`、`bg-white/40`、`bg-rose-*`、`bg-emerald-*`、`text-slate-*`）：
  - 服务商预设（「坚果云 / Nextcloud / Alist / 自定义」）→ `PrismChip`
  - 服务器地址 / 用户名 / 应用密码（带显隐） / 远程备份路径 → `PrismTextField`
  - 「保存密码」「清除密码」「测试连接」「上传到云端」「从云端拉取并预览」「确认恢复」→ `PrismButton`（分别对应 `tonal` / `filled` / `destructive` 语义变体）
  - 「启动时自动同步」→ `PrismRow` + `PrismSwitch`（或标准 `ToggleRow`）
  - 恢复方式选择（「合并导入 / 覆盖恢复」）→ 嵌套卡片 + `PrismRow(selected={...})`（完全复用 `BackupSyncSettings.tsx` 的统一样式）

#### 24. `src/screens/settings/PerformanceDiagSettings.tsx`
- 核验全部 `PrismListGroup`、`PrismRow`、`PrismButton` 在三档材质与折叠记录块展开时视觉一致。

#### 25. `src/screens/WhaleSettingsScreen.tsx` + `src/components/DesktopPetSettings.tsx` + `src/components/WhaleVoiceSettings.tsx`
- `DesktopPetSettings.tsx`：移除全部 4 个 `<GlassContainer radius={24}>`，迁移为 `PrismListGroup` / `PrismCard`，开关改用 `PrismSwitch`，缩放/透明度/主题/点击动作选项改用 `PrismChip` / `PrismCard`，按钮改用 `PrismButton`，清除全部 `#38BDF8` 与 `slate`/`sky` 硬编码。
- `WhaleVoiceSettings.tsx`：将内部自定义 `<Card>`（内含 `<GlassContainer>`）替换为 `PrismListGroup`，开关改用 `PrismSwitch`，声线方案/试听/API Key 输入改用 `PrismCard` + `PrismTextField` + `PrismChip` + `PrismButton`，清除全部 `#38BDF8` / `#64748B` / `sky` / `slate` 硬编码。
- `WhaleSettingsScreen.tsx`：核验顶部 Tab 切换、内嵌卡片与弹窗在三档下完全统一。

#### 26. 遗留文件处理说明（防止架构检查误报）
- `src/components/BackupSettings.tsx` 与 `src/components/PerformanceSettings.tsx` 目前未被页面路由引用，但 `scripts/check-architecture-health.cjs` 第 349 行引用了 `"PerformanceSettings"`。
- 处理方式：**推荐将这两个遗留文件的旧 `GlassContainer` 也同步清理或标记 `@deprecated` 并对齐 `PrismListGroup`**；若选择删除它们，必须同步更新 `scripts/check-architecture-health.cjs` 移除 `"PerformanceSettings"` 条目，否则 `npm run check:optimization` 会报错。

---

### Phase 4：课程卡片四选一材质同步落地

#### 27. `src/store/useSettings.ts`
- 更新类型：`export type CardMaterial = "prism" | "glass" | "frosted" | "flat";`
- 更新 `resolveMaterial(value: unknown): CardMaterial`：
  ```ts
  export function resolveMaterial(value: unknown): CardMaterial {
    if (value === "clear") return "prism";
    return value === "prism" || value === "glass" || value === "frosted"
      ? value
      : "flat";
  }
  ```

#### 28. `src/utils/backup.ts`
- 更新 `material` 校验列表为 `['prism', 'flat', 'glass', 'frosted', 'clear']`，确保历史备份（含 `"clear"`）可顺利导入并通过 `resolveMaterial` 自动升级为 `"prism"`。

#### 29. `src/components/CourseCard.tsx`
- 读取 `const liquidGlassMode = useSettings((s) => s.liquidGlassMode);`（或从 `usePrismTheme()` 读取）以及降透/画质状态。
- 当 `material === "prism"` 时：
  - 若系统开启 `reduceTransparency` 或 `!renderQuality(quality).blur`：走扁平 `PrismCard(glass={false})`。
  - 若 `liquidGlassMode === "ultra"`：挂载 `<PrismLiquidGlass preset="card" mode="ultra" radius={AppCorner.xl} ... />` + 课程主题淡彩微染叠加层（保留课程自身色块辨识度，同时享受极致玻璃折射）。
  - 若 `liquidGlassMode === "standard"` 或 `"none"`（全局扁平时自动回退为标准轻玻璃）：渲染轻玻璃表面壳（对应课程色微透底色 + 1px 高光描边，无 `BlurView` 脏区断层）。
- 更新 `translucent` 判定为 `material === "glass" || material === "prism"`，使活动课程边框与文字对比度在「玻璃」材质下同样清晰。

#### 30. `src/components/GlassMaterialPreview.tsx`
- 更新 `material === "prism"` 分支（替代原 `"clear"`）：
  - 读取当前 `liquidGlassMode`（当 `liquidGlassMode === "none"` 时预览展示标准轻玻璃），在 2×2 预览格中直观展示「玻璃（随主题标准/极致）」vs「气泡」vs「柔雾」vs「扁平」的差异，并将内部硬编码预览条色值改为随 `usePrismTheme().colorScheme.primary` 动态变化。

---

### Phase 5：自动化静态回归脚本同步升级

#### 31. `scripts/check-liquid-glass.cjs`
- **更新既有断言**：
  - 将 `resolveMaterial` 断言更新为：`resolveMaterial('prism') === 'prism'`、`resolveMaterial('clear') === 'prism'`、`resolveMaterial('glass') === 'glass'`、`resolveMaterial('frosted') === 'frosted'`、`resolveMaterial('flat') === 'flat'`、`resolveMaterial('invalid') === 'flat'`。
  - 将 `AppearanceSettings.tsx` 文案断言从 `'clear' / '清透' / 'frosted' / '柔雾玻璃'` 同步更新为 `'prism' / '玻璃'`、`'glass' / '气泡'`、`'frosted' / '柔雾'`、`'flat' / '扁平'`。
  - 保留并更新 `CourseCard.tsx` 与 `GlassMaterialPreview.tsx` 针对 `"prism"` / `"frosted"` / `"glass"` 的断言。
- **新增统一样式回归守护断言**：
  1. 校验 `prismGlassStyles.ts` 导出并定义了 `"card"` 与 `"sheet"` 两个 preset。
  2. 校验 `PrismSwitch.tsx`、`PrismTextField.tsx`、`PrismChip.tsx` 存在且在 `src/components/prism/index.ts` 中导出。
  3. 静态扫描禁止回归：断言 `WebdavSyncCard.tsx`、`DesktopPetSettings.tsx`、`WhaleVoiceSettings.tsx`、`PeriodSettings.tsx`、`CourseReminderSettings.tsx`、`SystemCourseReminders.tsx`、`CourseWidgetSettings.tsx` 中 **不再包含 `<GlassContainer`、不再包含 `#38BDF8`、`#0EA5E9`、`bg-sky-`、`border-sky-`**。

---

## 四、关键陷阱与防错指南（给 GPT 的红线约束）

1. **严禁破坏底栏胶囊动效**：不要修改 `PrismNavigationDock.tsx` 与 `DockContentLensView.kt` 的胶囊居中算法、双态切换（`lift`）与 AGSL 逐像素变色逻辑。
2. **不要删除或残废 `GlassContainer.tsx`**：首页课程卡片的「气泡 (`glass`)」「柔雾 (`frosted`)」以及 `GlassMaterialPreview` 仍依赖 `GlassContainer`，且 `check-liquid-glass.cjs` 会检查其核心标记。
3. **禁止在原生 `BlurView` 外层套纵向位移动画**：设置页 `ScrollView` 内如果卡片在 `ultra` 模式下挂载了原生 `BlurView`，其外层绝不能再用 `FadeInDown` 做 `translateY` 位移入场，否则必现采样错位断层。
4. **禁止在设置页保留任何硬编码色值**：所有颜色必须从 `usePrismTheme().colorScheme` 取用（包括 `primary`、`primaryContainer`、`onSurface`、`onSurfaceVariant`、`divider`、`destructive`、`warning`、`success`）。
5. **Kotlin 原生改动需要重新打包才会生效**：修改 `LiquidGlassModule.kt` 后，仅刷新 Metro JS Bundle 无法更新原生着色器与 `frameClearDrawable`；提交验证前必须重新编译 Android 原生包（`npx expo run:android` 或 EAS Development Build）。
6. **必须保证旧数据无损迁移**：老用户的本地缓存与历史 JSON/WebDAV 备份可能存有 `material: "clear"`，务必在 `resolveMaterial` 和 `backup.ts` 中无感映射为 `"prism"`。
7. **不得跳过或削弱静态健康检查**：每次改动必须跑通 `npm run check:optimization`，脚本中的规则只能随新规范同步增强，严禁为图省事删减既有合法检查项。

---

## 五、验收标准与验证清单

### 5.1 自动化验证命令（全部必须退出码 `0`）
在仓库根目录 `d:\dark study` 下依次执行：
```bash
npx tsc --noEmit
npx expo lint
npm run check:optimization
```

### 5.2 真机手工验收矩阵（Android 真机重构安装包后逐项勾选）

#### 场景 A：历史 Bug 专项核验（对应原 4 张截图）
- [ ] **图 1（「编辑与管理」`ScheduleEditSheet`）**：浅色/深色 × 极致/标准/扁平下，打开半屏弹窗时底部「管理课表与学期」整条及首行「添加课程」均无变灰断层；浅色玻璃下内部卡片呈洁净纯白微透，不发灰发脏。
- [ ] **图 2（「备份与恢复」`BackupSyncSettings` + `WebdavSyncCard`）**：卡片内部无 1px 蓝/白硬切横线；上方「本地备份与恢复」、中间「WebDAV 云端同步」、下方「危险操作」三张卡片背景材质与圆角 100% 一致；切换到薄荷绿/晚霞粉/紫罗兰主题色时，WebDAV 的预设芯片、按钮、输入框聚焦边与开关同步变为当前主题色，不再残留天蓝色。
- [ ] **图 3（「外观与主题」`AppearanceSettings`）**：滚动及切换开关（「纯黑模式」等）时，卡片内部无蓝/白撕裂横线；所有选卡、开关、步进器风格统一。
- [ ] **图 4（「课表与学期」`ScheduleSemesterSettings` + `PeriodSettings`）**：展开/收起作息时间表及滚动页面时，卡片内部无横线断层；作息预设芯片、输入框、按钮与下方学期/课表管理卡片风格完全统一。

#### 场景 B：全设置入口与独立页核验
- [ ] 设置首页（概览卡 + 偏好与管理列表组 + 检查更新卡）在三档模式下一致。
- [ ] 「提醒与小组件」（含上课提醒、系统闹钟/日程、桌面小组件设置）全部开关、芯片、输入框、按钮风格统一。
- [ ] 「AI 与桌宠」「性能与诊断」「大肥鱼设置 / 桌面宠物 / 鱼语设置」全部移除旧 `GlassContainer` 与蓝灰硬编码，统一为 `PrismListGroup` + 标准原语。

#### 场景 C：三档材质 × 明暗模式 × 课程卡片四材质交叉核验
- [ ] **浅色（薄荷绿 / 天空蓝）× 极致玻璃**：卡片通透自然不发蓝、无断层。
- [ ] **浅色 × 标准玻璃**：卡片轻柔半透明且与底部/壁纸对比清晰、滚动零卡顿、零断层。
- [ ] **深色 & OLED 纯黑 × 极致 / 标准 / 扁平**：所有卡片、弹窗与嵌套块轮廓清晰、不融黑。
- [ ] **课程卡片四材质（「玻璃 / 气泡 / 柔雾 / 扁平」）**：切换「玻璃」时，在全局「极致」下呈极致玻璃、在「标准」下呈标准轻玻璃、在全局「扁平」下自动回退为标准轻玻璃；「气泡」「柔雾」「扁平」各自表现正确，且旧备份导入（含 `"clear"`）正常。
- [ ] **底栏胶囊回归**：底部 5 项导航栏拖拽/点击时，经过部位逐像素变色与双态立体透镜效果与改前 100% 一致。
