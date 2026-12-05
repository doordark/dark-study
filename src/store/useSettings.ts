import { Platform } from "react-native";
import { create } from "zustand";
import { persist } from "zustand/middleware";

import {
  DEFAULT_AI_PROVIDER,
  isAiProviderId,
  normalizeBaseUrl,
  sanitizeAiModelName,
  type AiProviderId,
  type AiRuntimeConfig,
} from "@/constants/aiProviders";
import {
  DEFAULT_SOLID_BACKGROUND,
  resolveBackgroundMode,
  resolveEffect,
  resolveTint,
  type BackgroundEffect,
  type BackgroundMode,
  type BackgroundTint,
} from "@/constants/backgrounds";
import {
  canUseAiApiKey,
  deleteAiApiKey,
  getAiApiKey,
  getAiCredentialSlot,
  LEGACY_AI_API_KEY_SLOT,
  rememberAiKeySlot,
  setAiApiKey,
} from "@/services/aiCredentials";
import { areWritesSuspended } from "@/utils/coalescedWriter";
import { getStoredText, removeStoredKeys } from "@/utils/coordinatedStorage";
import { isGpaScaleId } from "@/utils/grades";
import type { RenderQuality } from "@/utils/renderQuality";
import { coordinatedJSONStorage } from "@/utils/storage";
import { normalizeHexColor, type ColorStyle } from "@/theme/hct";
import {
  DEFAULT_PRIMARY_COLOR,
  DEFAULT_PRIMARY_COLORS,
  DEFAULT_TEXT_SCALE,
  MAX_TEXT_SCALE,
  MIN_TEXT_SCALE,
  type LiquidGlassMode,
  resolveTabAnimation,
  type TabAnimationMode,
} from "@/theme/prismTokens";
import type { GpaScaleId } from "@/types";

/** 卡片材质：扁平实心 / 液态玻璃（毛玻璃折射） / 柔雾玻璃（奶润磨砂） / 清透（零模糊通透） */
export type CardMaterial = "prism" | "glass" | "frosted" | "flat";

export function resolveMaterial(value: unknown): CardMaterial {
  if (value === "clear") return "prism";
  return value === "prism" || value === "glass" || value === "frosted"
    ? value
    : "flat";
}

export function resolveColorStyle(value: unknown): ColorStyle {
  return value === "tinted" || value === "soft" || value === "monochrome"
    ? value
    : "vivid";
}

export function resolveLiquidGlassMode(value: unknown): LiquidGlassMode {
  return value === "none" || value === "standard" || value === "ultra"
    ? value
    : "ultra";
}

export function sanitizePrimaryColor(value: unknown): string {
  return normalizeHexColor(value) ?? DEFAULT_PRIMARY_COLOR;
}

export function sanitizeCustomColors(value: unknown): string[] {
  if (!Array.isArray(value)) return [...DEFAULT_PRIMARY_COLORS];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    const clean = normalizeHexColor(item);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 24) break;
  }
  return out.length > 0 ? out : [...DEFAULT_PRIMARY_COLORS];
}

export function sanitizeTextScale(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return DEFAULT_TEXT_SCALE;
  const clamped = Math.max(MIN_TEXT_SCALE, Math.min(MAX_TEXT_SCALE, num));
  return Math.round(clamped * 100) / 100;
}

interface SettingsState {
  renderQuality: RenderQuality;
  setRenderQuality: (quality: RenderQuality) => void;
  gpaScale: GpaScaleId;
  setGpaScale: (scale: GpaScaleId) => void;
  apiKey: string;
  apiKeyHydrated: boolean;
  hydrateApiKey: () => Promise<void>;
  legacyAiKeyAvailable: boolean;
  recoverLegacyAiApiKey: (slot: string) => Promise<boolean>;
  canUseAiApiKey: (key: string, runtime: AiRuntimeConfig) => boolean;
  /** AI 服务商预设 */
  aiProvider: AiProviderId;
  /** 自定义 Base URL（空字符串表示使用当前预设默认地址） */
  aiBaseUrl: string;
  /** 自定义文本模型（空字符串表示使用当前预设默认模型） */
  aiTextModel: string;
  /** 自定义视觉模型（空字符串表示使用当前预设默认模型） */
  aiVisionModel: string;
  /** 应用更新下载镜像前缀（空字符串表示 GitHub 直连） */
  updateMirrorPrefix: string;
  farmWebSearch: boolean;
  setFarmWebSearch: (enabled: boolean) => void;
  reminderEnabled: boolean;
  reminderMinutes: number;
  reminderCount: number;
  setReminder: (
    patch: Partial<
      Pick<SettingsState, "reminderEnabled" | "reminderMinutes" | "reminderCount">
    >,
  ) => void;
  /** 主题：跟随系统 / 浅色 / 深色 */
  appearance: "system" | "light" | "dark";
  /** FlClash 主色种子 (#RRGGBB) */
  primaryColor: string;
  /** 用户色板列表 (#RRGGBB[]) */
  customColors: string[];
  /** FlClash HCT 配色风格 */
  colorStyle: ColorStyle;
  /** 导航栏样式：true=悬浮胶囊，false=贴底栏 */
  floatingNavBar: boolean;
  /** Tab 页面切换动效 */
  tabAnimation: TabAnimationMode;
  /** 是否启用应用内触感反馈（震动） */
  hapticsEnabled: boolean;
  /** 液态玻璃渲染档位 */
  liquidGlassMode: LiquidGlassMode;
  /** 极简模式：隐藏顶层卡片、顶栏与底栏胶囊的玻璃框体，呈现无边框通透质感 */
  minimalMode: boolean;
  /** 全局字体缩放倍率 (0.8 ~ 1.4) */
  textScale: number;
  /** 高级兼容开关：是否启用旧版极光/自定义壁纸与全卡片玻璃 */
  useLegacyBackdrop: boolean;
  /** 卡片材质：扁平实心 / 液态玻璃（毛玻璃折射） / 柔雾玻璃（奶润磨砂） / 清透（零模糊通透） */
  material: CardMaterial;
  /** 课程卡片与总览是否显示左侧色条 */
  showCourseAccentBar: boolean;
  backgroundMode: BackgroundMode;
  backgroundSolidColor: string;
  /** 自定义背景图 uri */
  backgroundImage: string | null;
  /** 自定义背景图遮罩强度（0 ~ 0.65），提高文字对比度 */
  backgroundDim: number;
  /** 默认背景的色调（大肥鱼可代改） */
  backgroundTint: BackgroundTint;
  /** 默认背景的光效 */
  backgroundEffect: BackgroundEffect;
  /** 课表默认/上次使用的视图模式 */
  defaultScheduleView: "day" | "week";
  /** 周视图是否显示周六周日 */
  showWeekend: boolean;
  /** 周视图是否半透明展示非本周课程 */
  showOtherWeeks: boolean;
  /** 周视图是否按节次等高紧凑排布（折叠大段午休/晚休空白） */
  compactWeekGrid: boolean;
  /** 大肥鱼当前的召唤口令（大爹可代改） */
  whalePhrase: string;
  /** 是否允许大肥鱼在对话中参考成绩与空课概况 */
  whaleShareGrades: boolean;
  /** 是否开启常驻上课进度通知 */
  liveClassNotification: boolean;
  /** 毕业学分目标：课程类型 id（或 "_total" 总目标覆写）-> 目标学分 */
  graduationCreditTargets: Record<string, number>;
  setApiKey: (key: string) => Promise<boolean>;
  setAiProvider: (provider: AiProviderId) => void;
  setAiBaseUrl: (url: string) => void;
  setAiTextModel: (model: string) => void;
  setAiVisionModel: (model: string) => void;
  setUpdateMirrorPrefix: (prefix: string) => void;
  setAppearance: (a: SettingsState["appearance"]) => void;
  setPrimaryColor: (hex: string) => void;
  setCustomColors: (colors: string[]) => void;
  addCustomColor: (hex: string) => void;
  removeCustomColor: (hex: string) => void;
  resetThemeColors: () => void;
  setColorStyle: (style: ColorStyle) => void;
  setFloatingNavBar: (floating: boolean) => void;
  setTabAnimation: (anim: TabAnimationMode) => void;
  setHapticsEnabled: (enabled: boolean) => void;
  setLiquidGlassMode: (mode: LiquidGlassMode) => void;
  setMinimalMode: (enabled: boolean) => void;
  setTextScale: (scale: number) => void;
  setUseLegacyBackdrop: (enabled: boolean) => void;
  setMaterial: (m: SettingsState["material"]) => void;
  setShowCourseAccentBar: (enabled: boolean) => void;
  setBackgroundMode: (mode: BackgroundMode) => void;
  setBackgroundSolidColor: (hex: string) => void;
  setBackgroundImage: (uri: string | null) => void;
  setBackgroundDim: (dim: number) => void;
  setBackgroundTint: (t: BackgroundTint) => void;
  setBackgroundEffect: (e: BackgroundEffect) => void;
  applyGradientBackground: (tint: BackgroundTint, effect?: BackgroundEffect) => void;
  setDefaultScheduleView: (v: "day" | "week") => void;
  setShowWeekend: (v: boolean) => void;
  setShowOtherWeeks: (v: boolean) => void;
  setCompactWeekGrid: (v: boolean) => void;
  setWhalePhrase: (p: string) => void;
  setWhaleShareGrades: (v: boolean) => void;
  setLiveClassNotification: (v: boolean) => void;
  setGraduationCreditTargets: (targets: Record<string, number>) => void;
  setGraduationCreditTarget: (typeId: string, target: number | null) => void;
}

type PersistedSettingsState = Pick<
  SettingsState,
  | "renderQuality"
  | "gpaScale"
  | "aiProvider"
  | "aiBaseUrl"
  | "aiTextModel"
  | "aiVisionModel"
  | "updateMirrorPrefix"
  | "farmWebSearch"
  | "reminderEnabled"
  | "reminderMinutes"
  | "reminderCount"
  | "appearance"
  | "primaryColor"
  | "customColors"
  | "colorStyle"
  | "floatingNavBar"
  | "tabAnimation"
  | "hapticsEnabled"
  | "liquidGlassMode"
  | "minimalMode"
  | "textScale"
  | "useLegacyBackdrop"
  | "material"
  | "showCourseAccentBar"
  | "backgroundMode"
  | "backgroundSolidColor"
  | "backgroundImage"
  | "backgroundDim"
  | "backgroundTint"
  | "backgroundEffect"
  | "defaultScheduleView"
  | "showWeekend"
  | "showOtherWeeks"
  | "compactWeekGrid"
  | "whalePhrase"
  | "whaleShareGrades"
  | "liveClassNotification"
  | "graduationCreditTargets"
>;

const SETTINGS_STORAGE_KEY = "dark-study-settings";
const LEGACY_SETTINGS_STORAGE_KEY = "courseflow-settings";
const MAX_MIRROR_PREFIX_LENGTH = 256;

export function sanitizeUpdateMirrorPrefix(value: unknown): string {
  if (typeof value !== "string") return "";
  const normalized = normalizeBaseUrl(value);
  if (!normalized || normalized.length > MAX_MIRROR_PREFIX_LENGTH) return "";
  return `${normalized}/`;
}

export function sanitizeGraduationCreditTargets(
  value: unknown,
): Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  const clean: Record<string, number> = {};
  for (const [rawKey, rawVal] of Object.entries(
    value as Record<string, unknown>,
  )) {
    const key = rawKey.trim();
    if (
      !key ||
      key.length > 100 ||
      key === "__proto__" ||
      key === "constructor" ||
      key === "prototype"
    ) {
      continue;
    }
    const num = Number(rawVal);
    if (!Number.isFinite(num) || num <= 0) continue;
    clean[key] = Math.min(500, Math.round(num * 100) / 100);
  }
  return clean;
}

function syncUpdateMirrorPrefix(prefix: string): void {
  try {
    // 延迟加载避免未注入 Expo 原生模块的纯 Node 单测触发 updater 依赖链
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("./useUpdateTask") as {
      useUpdateTask?: {
        getState?: () => { setMirrorPrefix?: (p: string) => void };
      };
    };
    mod?.useUpdateTask?.getState?.().setMirrorPrefix?.(prefix);
  } catch {
    // 非完整原生运行环境下忽略同步
  }
}

function pickPersistedSettings(s: SettingsState): PersistedSettingsState {
  return {
    renderQuality: s.renderQuality,
    gpaScale: s.gpaScale,
    aiProvider: s.aiProvider,
    aiBaseUrl: s.aiBaseUrl,
    aiTextModel: s.aiTextModel,
    aiVisionModel: s.aiVisionModel,
    updateMirrorPrefix: s.updateMirrorPrefix,
    farmWebSearch: s.farmWebSearch,
    reminderEnabled: s.reminderEnabled,
    reminderMinutes: s.reminderMinutes,
    reminderCount: s.reminderCount,
    appearance: s.appearance,
    primaryColor: s.primaryColor,
    customColors: s.customColors,
    colorStyle: s.colorStyle,
    floatingNavBar: s.floatingNavBar,
    tabAnimation: s.tabAnimation,
    hapticsEnabled: s.hapticsEnabled,
    liquidGlassMode: s.liquidGlassMode,
    minimalMode: s.minimalMode,
    textScale: s.textScale,
    useLegacyBackdrop: s.useLegacyBackdrop,
    material: s.material,
    showCourseAccentBar: s.showCourseAccentBar,
    backgroundMode: s.backgroundMode,
    backgroundSolidColor: s.backgroundSolidColor,
    backgroundImage: s.backgroundImage,
    backgroundDim: s.backgroundDim,
    backgroundTint: s.backgroundTint,
    backgroundEffect: s.backgroundEffect,
    defaultScheduleView: s.defaultScheduleView,
    showWeekend: s.showWeekend,
    showOtherWeeks: s.showOtherWeeks,
    compactWeekGrid: s.compactWeekGrid,
    whalePhrase: s.whalePhrase,
    whaleShareGrades: s.whaleShareGrades,
    liveClassNotification: s.liveClassNotification,
    graduationCreditTargets: s.graduationCreditTargets,
  };
}

const rawSettingsStorage = coordinatedJSONStorage<PersistedSettingsState>(
  LEGACY_SETTINGS_STORAGE_KEY,
);

let apiKeyRevision = 0;
let pendingLegacyApiKey = "";
let legacyAiKeyOwner: "deepseek" | "unknown" | undefined;
const OFFICIAL_DEEPSEEK_SLOT = getAiCredentialSlot();
let needsPlaintextScrub = false;
let credentialWriteChain: Promise<void> = Promise.resolve();
let inFlightScrub: Promise<void> = Promise.resolve();

const settingsStorage: typeof rawSettingsStorage = {
  getItem: (name) => rawSettingsStorage.getItem(name),
  setItem: (name, value) => {
    // Never overwrite AsyncStorage while a legacy plaintext key is still waiting to
    // finish migrating into SecureStore (prevents losing the key if SecureStore fails).
    if (pendingLegacyApiKey) return Promise.resolve();
    return rawSettingsStorage.setItem(name, value);
  },
  removeItem: (name) => rawSettingsStorage.removeItem(name),
};

function queueCredentialTask<T>(task: () => Promise<T>): Promise<T> {
  const next = credentialWriteChain.then(task);
  credentialWriteChain = next.then(() => {}, () => {});
  return next;
}

async function migrateLegacyAiKey(): Promise<boolean> {
  const legacy = await getAiApiKey(LEGACY_AI_API_KEY_SLOT);
  if (legacyAiKeyOwner === "deepseek") {
    // These settings predate provider selection, when the only destination was DeepSeek.
    const existing = await getAiApiKey(OFFICIAL_DEEPSEEK_SLOT);
    const key = existing || legacy || pendingLegacyApiKey;
    if (!existing && key) await setAiApiKey(key, OFFICIAL_DEEPSEEK_SLOT);
    if (legacy) await deleteAiApiKey(LEGACY_AI_API_KEY_SLOT);
    pendingLegacyApiKey = "";
    legacyAiKeyOwner = "unknown";
    return false;
  }

  // The old shared slot never recorded which preset the user entered the key for.
  if (!legacy && pendingLegacyApiKey) await setAiApiKey(pendingLegacyApiKey, LEGACY_AI_API_KEY_SLOT);
  const available = Boolean(legacy || pendingLegacyApiKey);
  pendingLegacyApiKey = "";
  return available;
}

async function scrubPlaintextSettingsNow(): Promise<void> {
  if (Platform.OS === "web" && typeof window === "undefined") return;
  if (areWritesSuspended()) return;
  await settingsStorage.setItem(SETTINGS_STORAGE_KEY, {
    state: pickPersistedSettings(useSettings.getState()),
    version: 0,
  });
  const legacyRaw = await getStoredText(LEGACY_SETTINGS_STORAGE_KEY);
  if (legacyRaw !== null) {
    await removeStoredKeys(LEGACY_SETTINGS_STORAGE_KEY, [
      LEGACY_SETTINGS_STORAGE_KEY,
    ]);
  }
}

function runPlaintextScrub(): Promise<void> {
  const next = inFlightScrub.then(
    () => scrubPlaintextSettingsNow(),
    () => scrubPlaintextSettingsNow(),
  );
  inFlightScrub = next.catch(() => {});
  return next;
}

export const useSettings = create<SettingsState>()(
  persist(
    (set, get) => ({
      renderQuality: "standard",
      setRenderQuality: (renderQuality) => set({ renderQuality }),
      gpaScale: "five",
      setGpaScale: (scale) =>
        set({ gpaScale: isGpaScaleId(scale) ? scale : "five" }),
      // 默认为空：API Key 由用户在「设置」中填写，仅存系统安全存储（SecureStore），
      // 永远不要写入明文 AsyncStorage 或提交到仓库
      apiKey: "",
      apiKeyHydrated: false,
      aiProvider: DEFAULT_AI_PROVIDER,
      aiBaseUrl: "",
      aiTextModel: "",
      aiVisionModel: "",
      updateMirrorPrefix: "",
      legacyAiKeyAvailable: false,
      canUseAiApiKey,
      hydrateApiKey: () => {
        const revision = apiKeyRevision;
        const slot = getAiCredentialSlot(get());

        return queueCredentialTask(async () => {
          if (revision !== apiKeyRevision) return;
          try {
            const available = await migrateLegacyAiKey();
            if (get().legacyAiKeyAvailable !== available) {
              set({ legacyAiKeyAvailable: available });
            }
          } catch {
            // Keep pending plaintext on disk until SecureStore can safely migrate it.
          }
          if (revision === apiKeyRevision) {
            const stored = await getAiApiKey(slot).catch(() => "");
            const fallback = legacyAiKeyOwner === "deepseek" && slot === OFFICIAL_DEEPSEEK_SLOT
              ? pendingLegacyApiKey
              : "";
            if (revision === apiKeyRevision) {
              const key = stored || fallback;
              rememberAiKeySlot(key, slot);
              set({ apiKey: key, apiKeyHydrated: true });
            }
          }
          if (needsPlaintextScrub && !pendingLegacyApiKey) {
            await runPlaintextScrub().catch(() => {});
            needsPlaintextScrub = false;
          }
        });
      },
      recoverLegacyAiApiKey: (slot) => queueCredentialTask(async () => {
        const revision = apiKeyRevision;
        if (slot !== getAiCredentialSlot(get()) || get().apiKey) return false;
        const key = await getAiApiKey(LEGACY_AI_API_KEY_SLOT);
        if (!key || revision !== apiKeyRevision) return false;
        await setAiApiKey(key, slot);
        rememberAiKeySlot(key, slot);
        if (slot === getAiCredentialSlot(get())) {
          set({ apiKey: key, apiKeyHydrated: true });
        }
        await deleteAiApiKey(LEGACY_AI_API_KEY_SLOT);
        set({ legacyAiKeyAvailable: false });
        return true;
      }).catch(() => false),
      farmWebSearch: false,
      setFarmWebSearch: (farmWebSearch) => set({ farmWebSearch }),
      reminderEnabled: false,
      reminderMinutes: 15,
      reminderCount: 1,
      setReminder: (patch) => set(patch),
      appearance: "system",
      primaryColor: DEFAULT_PRIMARY_COLOR,
      customColors: [...DEFAULT_PRIMARY_COLORS],
      colorStyle: "vivid",
      floatingNavBar: true,
      tabAnimation: "slide",
      hapticsEnabled: true,
      liquidGlassMode: "ultra",
      minimalMode: false,
      textScale: DEFAULT_TEXT_SCALE,
      useLegacyBackdrop: false,
      material: "flat",
      showCourseAccentBar: true,
      backgroundMode: "gradient",
      backgroundSolidColor: DEFAULT_SOLID_BACKGROUND,
      backgroundImage: null,
      backgroundDim: 0.18,
      backgroundTint: "sky",
      backgroundEffect: "aurora",
      defaultScheduleView: "day",
      showWeekend: true,
      showOtherWeeks: false,
      compactWeekGrid: false,
      whalePhrase: "大爹来了",
      whaleShareGrades: true,
      liveClassNotification: false,
      graduationCreditTargets: {},
      setApiKey: (value) => {
        const key = value.trim();
        const slot = getAiCredentialSlot(get());
        apiKeyRevision += 1;
        return queueCredentialTask(async () => {
          await setAiApiKey(key, slot);
          rememberAiKeySlot(key, slot);
          if (slot === getAiCredentialSlot(get())) {
            set({ apiKey: key, apiKeyHydrated: true });
          }
          return true;
        }).catch(() => {
          if (slot === getAiCredentialSlot(get()) && !get().apiKeyHydrated) {
            void get().hydrateApiKey();
          }
          return false;
        });
      },
      setAiProvider: (provider) => {
        const aiProvider = isAiProviderId(provider) ? provider : DEFAULT_AI_PROVIDER;
        if (aiProvider === get().aiProvider) return;
        apiKeyRevision += 1;
        set({
          aiProvider,
          aiBaseUrl: "",
          aiTextModel: "",
          aiVisionModel: "",
          apiKey: "",
          apiKeyHydrated: false,
        });
        void get().hydrateApiKey();
      },
      setAiBaseUrl: (url) => {
        const aiBaseUrl = normalizeBaseUrl(url);
        const previous = get();
        if (previous.aiBaseUrl === aiBaseUrl) return;
        const next = { aiProvider: previous.aiProvider, aiBaseUrl };
        if (getAiCredentialSlot(previous) === getAiCredentialSlot(next)) {
          set(next);
          return;
        }
        apiKeyRevision += 1;
        set({ ...next, apiKey: "", apiKeyHydrated: false });
        void get().hydrateApiKey();
      },
      setAiTextModel: (model) => set({ aiTextModel: sanitizeAiModelName(model) }),
      setAiVisionModel: (model) =>
        set({ aiVisionModel: sanitizeAiModelName(model) }),
      setUpdateMirrorPrefix: (prefix) => {
        const clean = sanitizeUpdateMirrorPrefix(prefix);
        set({ updateMirrorPrefix: clean });
        syncUpdateMirrorPrefix(clean);
      },
      setAppearance: (appearance) => set({ appearance }),
      setPrimaryColor: (hex) =>
        set({ primaryColor: sanitizePrimaryColor(hex) }),
      setCustomColors: (colors) =>
        set({ customColors: sanitizeCustomColors(colors) }),
      addCustomColor: (hex) =>
        set((s) => {
          const clean = normalizeHexColor(hex);
          if (!clean) return {};
          const next = s.customColors.includes(clean)
            ? s.customColors
            : [...s.customColors.slice(-23), clean];
          return { customColors: next, primaryColor: clean };
        }),
      removeCustomColor: (hex) =>
        set((s) => {
          const clean = normalizeHexColor(hex);
          if (!clean) return {};
          const filtered = s.customColors.filter((c) => c !== clean);
          const customColors =
            filtered.length > 0 ? filtered : [DEFAULT_PRIMARY_COLOR];
          const primaryColor =
            s.primaryColor === clean
              ? customColors.includes(DEFAULT_PRIMARY_COLOR)
                ? DEFAULT_PRIMARY_COLOR
                : customColors[0]
              : s.primaryColor;
          return { customColors, primaryColor };
        }),
      resetThemeColors: () =>
        set({
          customColors: [...DEFAULT_PRIMARY_COLORS],
          primaryColor: DEFAULT_PRIMARY_COLOR,
        }),
      setColorStyle: (colorStyle) =>
        set({ colorStyle: resolveColorStyle(colorStyle) }),
      setFloatingNavBar: (floatingNavBar) =>
        set({ floatingNavBar: Boolean(floatingNavBar) }),
      setTabAnimation: (tabAnimation) =>
        set({ tabAnimation: resolveTabAnimation(tabAnimation) }),
      setHapticsEnabled: (enabled) =>
        set({ hapticsEnabled: Boolean(enabled) }),
      setLiquidGlassMode: (liquidGlassMode) =>
        set({ liquidGlassMode: resolveLiquidGlassMode(liquidGlassMode) }),
      setMinimalMode: (minimalMode) =>
        set({ minimalMode: Boolean(minimalMode) }),
      setTextScale: (scale) => set({ textScale: sanitizeTextScale(scale) }),
      setUseLegacyBackdrop: (useLegacyBackdrop) =>
        set({ useLegacyBackdrop: Boolean(useLegacyBackdrop) }),
      setMaterial: (material) => set({ material: resolveMaterial(material) }),
      setShowCourseAccentBar: (enabled) =>
        set({ showCourseAccentBar: Boolean(enabled) }),
      setBackgroundMode: (backgroundMode) =>
        set({ backgroundMode: resolveBackgroundMode(backgroundMode) }),
      setBackgroundSolidColor: (hex) => {
        const clean = normalizeHexColor(hex);
        if (clean) set({ backgroundMode: "solid", backgroundSolidColor: clean });
      },
      setBackgroundImage: (backgroundImage) =>
        set((state) => ({
          backgroundImage,
          backgroundMode: backgroundImage ? "image" : state.backgroundMode,
        })),
      setBackgroundDim: (dim) =>
        set({
          backgroundDim: Number.isFinite(dim)
            ? Math.max(0, Math.min(0.65, Math.round(dim * 100) / 100))
            : 0.18,
        }),
      setBackgroundTint: (backgroundTint) =>
        set({ backgroundTint: resolveTint(backgroundTint) }),
      setBackgroundEffect: (backgroundEffect) =>
        set({ backgroundEffect: resolveEffect(backgroundEffect) }),
      applyGradientBackground: (tint, effect) =>
        set((state) => ({
          backgroundMode: "gradient",
          backgroundTint: resolveTint(tint),
          backgroundEffect: effect ? resolveEffect(effect) : state.backgroundEffect,
        })),
      setDefaultScheduleView: (defaultScheduleView) =>
        set({ defaultScheduleView }),
      setShowWeekend: (showWeekend) => set({ showWeekend }),
      setShowOtherWeeks: (showOtherWeeks) => set({ showOtherWeeks }),
      setCompactWeekGrid: (compactWeekGrid) => set({ compactWeekGrid }),
      setWhalePhrase: (whalePhrase) => {
        const phrase = whalePhrase.replace(/[\s「」"“”'']/g, "").slice(0, 12);
        if (phrase.length >= 2) set({ whalePhrase: phrase });
      },
      setWhaleShareGrades: (whaleShareGrades) =>
        set({ whaleShareGrades: Boolean(whaleShareGrades) }),
      setLiveClassNotification: (liveClassNotification) =>
        set({ liveClassNotification: Boolean(liveClassNotification) }),
      setGraduationCreditTargets: (targets) =>
        set({
          graduationCreditTargets: sanitizeGraduationCreditTargets(targets),
        }),
      setGraduationCreditTarget: (typeId, target) =>
        set((s) => {
          const key = typeId.trim();
          if (
            !key ||
            key.length > 100 ||
            key === "__proto__" ||
            key === "constructor" ||
            key === "prototype"
          ) {
            return {};
          }
          const next = { ...s.graduationCreditTargets };
          if (target == null || !Number.isFinite(target) || target <= 0) {
            delete next[key];
          } else {
            next[key] = Math.min(500, Math.round(target * 100) / 100);
          }
          return { graduationCreditTargets: next };
        }),
    }),
    {
      name: SETTINGS_STORAGE_KEY,
      storage: settingsStorage,
      partialize: pickPersistedSettings,
      merge: (persisted, current) => {
        const raw =
          persisted && typeof persisted === "object"
            ? (persisted as Partial<SettingsState> & Record<string, unknown>)
            : {};
        const legacyKey =
          typeof raw.apiKey === "string" ? raw.apiKey.trim() : "";
        const hasPlaintextKeyField = Object.hasOwn(raw, "apiKey");
        if (!legacyAiKeyOwner) {
          legacyAiKeyOwner = persisted && !Object.hasOwn(raw, "aiProvider") && !Object.hasOwn(raw, "aiBaseUrl")
            ? "deepseek"
            : "unknown";
        }
        if (legacyKey) pendingLegacyApiKey = legacyKey;
        if (hasPlaintextKeyField) needsPlaintextScrub = true;
        const {
          apiKey: _ignoredKey,
          apiKeyHydrated: _ignoredHydrated,
          legacyAiKeyAvailable: _ignoredLegacy,
          pureBlack: _legacyOled,
          ...safePersisted
        } = raw;
        const mergedAiProvider = Object.hasOwn(raw, "aiProvider")
          ? isAiProviderId(raw.aiProvider)
            ? raw.aiProvider
            : current.aiProvider
          : current.aiProvider;
        const mergedAiBaseUrl = Object.hasOwn(raw, "aiBaseUrl")
          ? typeof raw.aiBaseUrl === "string"
            ? normalizeBaseUrl(raw.aiBaseUrl)
            : ""
          : current.aiBaseUrl;
        const sameCredentialSlot = getAiCredentialSlot(current) === getAiCredentialSlot({
          aiProvider: mergedAiProvider,
          aiBaseUrl: mergedAiBaseUrl,
        });
        if (!sameCredentialSlot) apiKeyRevision += 1;
        const mergedAiTextModel = Object.hasOwn(raw, "aiTextModel")
          ? sanitizeAiModelName(raw.aiTextModel)
          : current.aiTextModel;
        const mergedAiVisionModel = Object.hasOwn(raw, "aiVisionModel")
          ? sanitizeAiModelName(raw.aiVisionModel)
          : current.aiVisionModel;
        const mergedUpdateMirrorPrefix = Object.hasOwn(raw, "updateMirrorPrefix")
          ? sanitizeUpdateMirrorPrefix(raw.updateMirrorPrefix)
          : current.updateMirrorPrefix;
        const mergedWhaleShareGrades =
          typeof raw.whaleShareGrades === "boolean"
            ? raw.whaleShareGrades
            : current.whaleShareGrades;
        const mergedLiveClassNotification =
          typeof raw.liveClassNotification === "boolean"
            ? raw.liveClassNotification
            : current.liveClassNotification;
        const mergedMaterial = Object.hasOwn(raw, "material")
          ? resolveMaterial(raw.material)
          : current.material;
        const mergedShowCourseAccentBar =
          typeof raw.showCourseAccentBar === "boolean"
            ? raw.showCourseAccentBar
            : current.showCourseAccentBar;
        const mergedPrimaryColor = Object.hasOwn(raw, "primaryColor")
          ? sanitizePrimaryColor(raw.primaryColor)
          : current.primaryColor;
        const mergedCustomColors = Object.hasOwn(raw, "customColors")
          ? sanitizeCustomColors(raw.customColors)
          : current.customColors;
        const mergedColorStyle = Object.hasOwn(raw, "colorStyle")
          ? resolveColorStyle(raw.colorStyle)
          : current.colorStyle;
        const mergedFloatingNavBar =
          typeof raw.floatingNavBar === "boolean"
            ? raw.floatingNavBar
            : current.floatingNavBar;
        const mergedTabAnimation = Object.hasOwn(raw, "tabAnimation")
          ? resolveTabAnimation(raw.tabAnimation)
          : current.tabAnimation;
        const mergedHapticsEnabled =
          typeof raw.hapticsEnabled === "boolean"
            ? raw.hapticsEnabled
            : current.hapticsEnabled;
        const mergedLiquidGlassMode = Object.hasOwn(raw, "liquidGlassMode")
          ? resolveLiquidGlassMode(raw.liquidGlassMode)
          : current.liquidGlassMode;
        const mergedMinimalMode =
          typeof raw.minimalMode === "boolean"
            ? raw.minimalMode
            : current.minimalMode;
        const mergedTextScale = Object.hasOwn(raw, "textScale")
          ? sanitizeTextScale(raw.textScale)
          : current.textScale;
        const hasPersistedWallpaper =
          typeof raw.backgroundImage === "string" &&
          raw.backgroundImage.trim().length > 0;
        const mergedUseLegacyBackdrop =
          typeof raw.useLegacyBackdrop === "boolean"
            ? raw.useLegacyBackdrop
            : hasPersistedWallpaper
              ? true
              : current.useLegacyBackdrop;
        const mergedGraduationCreditTargets = Object.hasOwn(
          raw,
          "graduationCreditTargets",
        )
          ? sanitizeGraduationCreditTargets(raw.graduationCreditTargets)
          : current.graduationCreditTargets;
        return {
          ...current,
          ...safePersisted,
          material: mergedMaterial,
          showCourseAccentBar: mergedShowCourseAccentBar,
          primaryColor: mergedPrimaryColor,
          customColors: mergedCustomColors.includes(mergedPrimaryColor)
            ? mergedCustomColors
            : [...mergedCustomColors.slice(-23), mergedPrimaryColor],
          colorStyle: mergedColorStyle,
          floatingNavBar: mergedFloatingNavBar,
          tabAnimation: mergedTabAnimation,
          hapticsEnabled: mergedHapticsEnabled,
          liquidGlassMode: mergedLiquidGlassMode,
          minimalMode: mergedMinimalMode,
          textScale: mergedTextScale,
          useLegacyBackdrop: mergedUseLegacyBackdrop,
          backgroundMode: resolveBackgroundMode(raw.backgroundMode, hasPersistedWallpaper),
          backgroundSolidColor:
            normalizeHexColor(raw.backgroundSolidColor) ?? DEFAULT_SOLID_BACKGROUND,
          aiProvider: mergedAiProvider,
          aiBaseUrl: mergedAiBaseUrl,
          aiTextModel: mergedAiTextModel,
          aiVisionModel: mergedAiVisionModel,
          updateMirrorPrefix: mergedUpdateMirrorPrefix,
          whaleShareGrades: mergedWhaleShareGrades,
          liveClassNotification: mergedLiveClassNotification,
          graduationCreditTargets: mergedGraduationCreditTargets,
          apiKey: sameCredentialSlot ? current.apiKey : "",
          apiKeyHydrated: sameCredentialSlot && current.apiKeyHydrated,
          legacyAiKeyAvailable: current.legacyAiKeyAvailable,
        };
      },
      onRehydrateStorage: () => (state, error) => {
        if (error || !state) return;
        syncUpdateMirrorPrefix(state.updateMirrorPrefix);
        void state.hydrateApiKey().catch(() => {});
      },
    },
  ),
);
