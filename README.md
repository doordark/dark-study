# Dark Study

> 面向大学生的本地优先智能课程表与学习伴侣 App —— 融合 **Prism UI** 光学设计、Android 原生 **AGSL 液态玻璃**、多模型 AI 学习副驾「**大肥鱼**」与完整学习工具链。

[![Release](https://img.shields.io/github/v/release/doordark/dark-study?label=Release&color=3b82f6)](https://github.com/doordark/dark-study/releases/latest)
[![Expo SDK](https://img.shields.io/badge/Expo%20SDK-~58.0-000020?logo=expo)](https://expo.dev/)
[![React Native](https://img.shields.io/badge/React%20Native-0.88-61dafb?logo=react)](https://reactnative.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178c6?logo=typescript)](https://www.typescriptlang.org/)
[![License](https://img.shields.io/badge/License-MIT-22c55e)](LICENSE)

📦 **下载安装包**：前往 [GitHub Releases](https://github.com/doordark/dark-study/releases/latest) 获取最新签名 `app-release.apk`（附 `.sha256` 校验摘要），支持在 App 内「检查更新」自动测速并校验覆盖升级。

---

## ✨ 核心特性

### 📅 智能课程表与时间管理
- **双模式线性对齐视图**：支持「日视图 / 周网格」切换，按真实作息时间线性对齐；当前「进行中」课程实时精确高亮。
- **多课表与学期管理**：支持建立、命名、排序与一键切换多套课表；自定义开学 / 放假日期，自动推算当前教学周与总周数，支持多套作息时间预设。
- **精细化排课与调休**：支持单双周 / 自定义周次、节假日调休（`HolidayShiftModal`）与单次课程微调、实时时间冲突检测、课程搜索及学分分布统计。

### 📥 多模态智能导入与多格式导出
- **离线 OCR + AI 识图**：集成 `rn-mlkit-ocr`（内置中英识别模型）结合多模态大模型，支持相册选图、拍照识别课表 / 作息表 / 成绩单。
- **全格式文档解析**：支持 PDF、Excel（`.xls` / `.xlsx`）、HTML、纯文本粘贴以及 `.ics` 日历文件解析导入。
- **丰富导出与空课对比**：
  - **高清课表壁纸**：可自定义导出范围与排版样式的课表壁纸保存至系统相册；
  - **日历与成绩单导出**：支持标准 `.ics` 导出、一键写入系统日历与成绩单导出；
  - **好友空课对比**：通过离线压缩口令、相机扫码或相册识别导入多名好友课表（兼容旧版 `DS1` 口令），快速发现共同空闲时段。

### 📊 成绩管理与绩点分析
- **灵活学期与成绩类型**：支持自由增删学年及「上 / 下 / 短」学期；兼容百分制、等级制与文字成绩自动换算。
- **多 GPA 制式与定制规则**：内置多种常用 GPA 算法并支持自定义换算规则；可创建多套计算方案（如「保研绩点」），按课程类型或逐门勾选排除。
- **学业分析与预测**：提供成绩趋势图表、毕业学分进度追踪、假设成绩的**目标绩点反推**与所需分数测算。

### 🐋 AI 学习副驾「大肥鱼」与桌面桌宠
- **7 类模型源灵活切换**：原生预置 **DeepSeek 官方**（含官方联网搜索）、**硅基流动**、**通义千问 DashScope**、**Gemini**、**OpenRouter**、**本地 Ollama** 及**自定义 OpenAI 兼容网关**。
- **可执行式对话操作**：
  - 对话直接增删改课表（支持变更预览、提交与一键撤销）、新建学习待办；
  - 结合当前周空课、待办与出勤数据给出学习建议，并支持对话直接调节应用主题配色与背景模式。
- **人格记忆与多引擎语音**：独立配置「大肥鱼」人设与对话记忆；支持 **BreezeBlue**、**硅基流动 CosyVoice2**、**免 Key Edge**、**纯离线软萌拟声**及**系统朗读** 5 种语音引擎，并可在 Android 上开启**桌面悬浮桌宠**（`WhaleOverlay`）。

### 🎯 学习工具箱、原生小组件与放松空间
- **「更多工具」整合面板**：集中管理作业/考试倒计时、课程番茄钟专注计时与缺勤红线预警。
- **Android 原生桌面小组件**：支持「今日课程 / 即将上课 / 本周概览」等多种展示模式、多材质与配色，支持从桌面直接点击跳转对应课程详情；配套课前提醒与常驻上课进度通知。
- **课后放松空间**：内置**夜空星象（NightSky）**与支持联机对话、学习积分联动奖励的**像素农场小镇（FarmScreen）**。

### 🎨 Prism UI、HCT 动态色彩与 AGSL 液态玻璃
- **HCT 动态色彩引擎**：基于 `src/theme/hct/` 生成和谐色阶，支持「鲜明 / 染彩 / 柔和 / 单色」四种风格、浅色 / 深色 / 跟随系统，以及「炫彩渐变 / 纯色配色 / 自定义壁纸」三类背景。
- **四种卡片材质与原生液态玻璃**：支持「扁平 / Prism / 磨砂 / 玻璃」切换；自研 Android 原生模块 `modules/liquid-glass`（`LiquidGlassModule` + `DockContentLensView`）基于 **AGSL 着色器**实现悬浮胶囊底栏的真实光学折射质感。

### 本地备份与应用内更新
- **本地备份与恢复**：手机端可导出包含自定义背景和本机聊天图片的 ZIP，也可单独导出 JSON 数据。选择文件后可预览内容，再合并导入或覆盖恢复。历史 WebDAV 备份下载到设备后可直接选取。
- **应用内更新**：内置 GitHub Releases 检查更新、多镜像线路测速与安装包 SHA-256 完整性校验。

---

## 🛠️ 技术栈

| 领域 | 选型与版本 |
| :--- | :--- |
| **应用框架** | [Expo SDK 58](https://docs.expo.dev/) (`~58.0.12`) · [Expo Router](https://docs.expo.dev/router/introduction.md)（`typedRoutes` + `reactCompiler`） |
| **核心运行时** | React `19.3.0` · React Native `0.88.0` · TypeScript `~6.0.3` |
| **样式与动效** | NativeWind v4 (`tailwindcss`) · Reanimated `4.7.1` · Gesture Handler `~3.3.0` · `react-native-svg` |
| **状态与存储** | Zustand `^5.0.15` · AsyncStorage · `expo-secure-store` |
| **原生能力扩展** | 自研 `modules/liquid-glass`（Kotlin + AGSL）· Config Plugins（`withCourseWidgets` / `withWhaleOverlay` / `withReleaseSigning`）· `rn-mlkit-ocr` |

---

## 📁 目录结构

```text
dark-study/
├── src/
│   ├── app/          # Expo Router 页面路由（(tabs) 主标签、assistant、farm、import、settings 等）
│   ├── screens/      # 页面主体 UI（课表、成绩、更多工具、设置分类、大肥鱼、农场、导入）
│   ├── components/   # 通用与 Prism UI 组件、弹窗面板、夜空与农场组件
│   ├── store/        # Zustand 持久化状态（课表、成绩、设置、导入/更新任务、桌宠等）
│   ├── services/     # 多模型 AI 接入、OCR/文档导入、语音 TTS、本地备份、小组件与更新器
│   ├── theme/        # PrismThemeProvider、Token 定义与 HCT 动态色彩引擎
│   ├── constants/    # AI 预设、背景预设、调色板等
│   ├── hooks/        # 前台时钟、Tab 转场与底栏适配 Hooks
│   ├── types/        # TypeScript 业务类型定义
│   └── utils/        # 课表/时间/绩点/备份/导出/坐标存储等工具函数
├── modules/          # 本地原生模块（liquid-glass Android AGSL 液态玻璃）
├── plugins/          # Expo Config Plugins（桌面小组件、悬浮桌宠、正式版签名与优化）
├── scripts/          # 架构健康检查与全量回归测试脚本（60 项）
├── assets/           # 图标、音效、贴纸、农场与大肥鱼精灵图集
└── docs/             # 模块演进记录与设计文档
```

---

## 🚀 本地开发与校验

```bash
# 1. 安装依赖
npm install

# 2. 启动开发服务器
npx expo start

# 3. 编译并运行 Android 原生开发包（含小组件、悬浮桌宠与 AGSL 液态玻璃）
npx expo run:android

# 4. 代码规范、类型检查与全量回归测试
npx tsc --noEmit
npx expo lint
npm run check:optimization   # 运行 60 项回归与架构健康检查
```

> **关于 Android Release 签名**：项目通过 `plugins/withReleaseSigning.js` 固定读取本地 `keystore/dark-study-release.keystore`（已由 `.gitignore` 排除，切勿提交到仓库），以保证应用内更新下载的正式包可顺利覆盖安装。

运行 `npm run android:apk` 可构建供 ARM64 真机下载安装的签名 APK，产物位于 `android/app/build/outputs/apk/release/app-release.apk`。x86_64 模拟器请单独构建对应 ABI 的包。

---

## 🔐 隐私与安全须知

- **纯本地优先**：课表、成绩、待办、专注记录、农场存档与 AI 对话记忆默认仅保存在本地设备。
- **凭据隔离存储**：AI 服务商 API Key 与语音服务 Key 均由使用者在「设置」中自行填写，加密存储于设备原生 `expo-secure-store`，代码仓库与构建产物中**不包含任何密钥**。

---

## 📄 License

本项目基于 [MIT License](LICENSE) 开源。
