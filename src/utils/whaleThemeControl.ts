import {
  BACKGROUND_PRESETS,
  type BackgroundEffect,
  type BackgroundMode,
  type BackgroundTint,
} from "@/constants/backgrounds";
import { useSettings, type CardMaterial } from "@/store/useSettings";
import { normalizeHexColor, type ColorStyle } from "@/theme/hct";
import {
  MAX_TEXT_SCALE,
  MIN_TEXT_SCALE,
  type LiquidGlassMode,
  type TabAnimationMode,
} from "@/theme/prismTokens";
import type { WhaleThemePatch } from "@/types";

const APPEARANCE_VALUES = new Set(["system", "light", "dark"]);
const BG_MODE_VALUES = new Set(["gradient", "solid", "image"]);
const COLOR_STYLE_VALUES = new Set(["vivid", "tinted", "soft", "monochrome"]);
const BG_TINT_VALUES = new Set(["sky", "rose", "mint", "amber", "violet", "noir"]);
const BG_EFFECT_VALUES = new Set(["aurora", "plain"]);
const MATERIAL_VALUES = new Set(["flat", "prism", "frosted", "glass"]);
const LIQUID_GLASS_VALUES = new Set(["none", "standard", "ultra"]);
const TAB_ANIMATION_VALUES = new Set(["slide", "fade"]);

const APPEARANCE_LABELS: Record<"system" | "light" | "dark", string> = {
  system: "跟随系统",
  light: "浅色",
  dark: "深色",
};

const BG_MODE_LABELS: Record<BackgroundMode, string> = {
  gradient: "炫彩渐变",
  solid: "纯色配色",
  image: "自定义壁纸",
};

const COLOR_STYLE_LABELS: Record<ColorStyle, string> = {
  vivid: "鲜明",
  tinted: "染彩",
  soft: "柔和",
  monochrome: "纯灰",
};

const BG_EFFECT_LABELS: Record<BackgroundEffect, string> = {
  aurora: "极光柔光",
  plain: "纯净平滑",
};

const MATERIAL_LABELS: Record<CardMaterial, string> = {
  flat: "扁平",
  prism: "清透",
  frosted: "柔雾",
  glass: "玻璃",
};

const LIQUID_GLASS_LABELS: Record<LiquidGlassMode, string> = {
  none: "扁平",
  standard: "标准",
  ultra: "极致",
};

const TAB_ANIMATION_LABELS: Record<TabAnimationMode, string> = {
  slide: "滑动",
  fade: "渐隐",
};

function clampNumber(value: unknown, min: number, max: number): number | undefined {
  if (typeof value !== "number" && typeof value !== "string") return undefined;
  const n = Number(value);
  if (!Number.isFinite(n)) return undefined;
  return Math.round(Math.max(min, Math.min(max, n)) * 100) / 100;
}

/** 校验并清洗大肥鱼「调整主题与背景」传入的参数对象 */
export function sanitizeWhaleThemePatch(raw: unknown): WhaleThemePatch | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const patch: WhaleThemePatch = {};
  let hasAny = false;

  if (typeof obj.appearance === "string" && APPEARANCE_VALUES.has(obj.appearance)) {
    patch.appearance = obj.appearance as WhaleThemePatch["appearance"];
    hasAny = true;
  }

  if (typeof obj.primaryColor === "string") {
    const cleanHex = normalizeHexColor(obj.primaryColor);
    if (cleanHex) {
      patch.primaryColor = cleanHex;
      hasAny = true;
    }
  }

  if (obj.resetThemeColors === true) {
    patch.resetThemeColors = true;
    hasAny = true;
  }

  if (typeof obj.backgroundMode === "string" && BG_MODE_VALUES.has(obj.backgroundMode)) {
    patch.backgroundMode = obj.backgroundMode as BackgroundMode;
    hasAny = true;
  }

  if (typeof obj.colorStyle === "string" && COLOR_STYLE_VALUES.has(obj.colorStyle)) {
    patch.colorStyle = obj.colorStyle as ColorStyle;
    hasAny = true;
  }

  if (typeof obj.backgroundTint === "string" && BG_TINT_VALUES.has(obj.backgroundTint)) {
    patch.backgroundTint = obj.backgroundTint as BackgroundTint;
    hasAny = true;
  }

  if (typeof obj.backgroundEffect === "string" && BG_EFFECT_VALUES.has(obj.backgroundEffect)) {
    patch.backgroundEffect = obj.backgroundEffect as BackgroundEffect;
    hasAny = true;
  }

  const dim = clampNumber(obj.backgroundDim, 0, 0.65);
  if (dim !== undefined) {
    patch.backgroundDim = dim;
    hasAny = true;
  }

  if (obj.clearBackgroundImage === true) {
    patch.clearBackgroundImage = true;
    hasAny = true;
  }

  if (typeof obj.material === "string") {
    const normalizedMaterial = obj.material === "clear" ? "prism" : obj.material;
    if (MATERIAL_VALUES.has(normalizedMaterial)) {
      patch.material = normalizedMaterial as CardMaterial;
      hasAny = true;
    }
  }

  if (typeof obj.liquidGlassMode === "string" && LIQUID_GLASS_VALUES.has(obj.liquidGlassMode)) {
    patch.liquidGlassMode = obj.liquidGlassMode as LiquidGlassMode;
    hasAny = true;
  }

  if (typeof obj.floatingNavBar === "boolean") {
    patch.floatingNavBar = obj.floatingNavBar;
    hasAny = true;
  }

  if (typeof obj.tabAnimation === "string" && TAB_ANIMATION_VALUES.has(obj.tabAnimation)) {
    patch.tabAnimation = obj.tabAnimation as TabAnimationMode;
    hasAny = true;
  }

  const scale = clampNumber(obj.textScale, MIN_TEXT_SCALE, MAX_TEXT_SCALE);
  if (scale !== undefined) {
    patch.textScale = scale;
    hasAny = true;
  }

  return hasAny ? patch : null;
}

/** 生成当前新版外观与主题设置的只读摘要，供 Agent 理解“字调大点/换回浅色”等相对指令 */
export function describeCurrentAppearanceSettings(): string {
  const s = useSettings?.getState?.();
  if (!s) return "";
  const parts = [
    `明暗外观=${APPEARANCE_LABELS[s.appearance] ?? s.appearance}(${s.appearance})`,
    `主题主色=${s.primaryColor}`,
    `背景模式=${BG_MODE_LABELS[s.backgroundMode] ?? s.backgroundMode}(${s.backgroundMode})`,
    `配色风格=${COLOR_STYLE_LABELS[s.colorStyle] ?? s.colorStyle}(${s.colorStyle})`,
    `渐变色调=${BACKGROUND_PRESETS[s.backgroundTint]?.label ?? s.backgroundTint}(${s.backgroundTint})`,
    `背景光效=${BG_EFFECT_LABELS[s.backgroundEffect] ?? s.backgroundEffect}(${s.backgroundEffect})`,
    `壁纸=${s.backgroundImage ? `已上传(遮罩${Math.round((s.backgroundDim ?? 0.18) * 100)}%)` : "无"}`,
    `课程卡片材质=${MATERIAL_LABELS[s.material] ?? s.material}(${s.material})`,
    `液态玻璃档位=${LIQUID_GLASS_LABELS[s.liquidGlassMode] ?? s.liquidGlassMode}(${s.liquidGlassMode})`,
    `导航栏=${s.floatingNavBar ? "悬浮胶囊(true)" : "贴底栏(false)"}`,
    `切换动画=${TAB_ANIMATION_LABELS[s.tabAnimation] ?? s.tabAnimation}(${s.tabAnimation})`,
    `全局字体=${Number(s.textScale ?? 1).toFixed(2)}x`,
  ];
  return parts.join("；");
}

function triggerCrossFade(apply: () => void) {
  try {
    // 延迟读取 .tsx 主题容器，避免纯 Node 脚本加载 .ts 依赖图时误解析 .tsx
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("@/theme/PrismThemeProvider") as {
      runThemeCrossFade?: (fn: () => void) => void;
    };
    if (typeof mod?.runThemeCrossFade === "function") {
      mod.runThemeCrossFade(apply);
      return;
    }
  } catch {
    // 测试或非 UI 环境直接同步应用
  }
  apply();
}

/** 将清洗后的新版外观设置补丁即时应用到 store，返回人类可读的改动项列表 */
export function applyWhaleThemePatch(rawPatch: WhaleThemePatch): string[] {
  const clean = sanitizeWhaleThemePatch(rawPatch);
  if (!clean) return [];
  const state = useSettings?.getState?.();
  if (!state) return [];

  const changes: string[] = [];
  const wantsVisualCrossFade = Boolean(
    clean.resetThemeColors ||
      clean.appearance ||
      clean.primaryColor ||
      clean.backgroundMode ||
      clean.colorStyle ||
      clean.backgroundTint ||
      clean.clearBackgroundImage ||
      clean.liquidGlassMode,
  );

  const applyAll = () => {
    const current = useSettings.getState();

    if (clean.resetThemeColors) {
      current.resetThemeColors();
      changes.push("主题色板已重置");
    }

    if (clean.appearance) {
      current.setAppearance(clean.appearance);
      changes.push(`外观：${APPEARANCE_LABELS[clean.appearance]}`);
    }

    if (clean.primaryColor) {
      const hasColor = current.customColors.some(
        (c) => normalizeHexColor(c) === clean.primaryColor,
      );
      if (hasColor) {
        current.setPrimaryColor(clean.primaryColor);
      } else {
        current.addCustomColor(clean.primaryColor);
      }
      changes.push(`主题色：${clean.primaryColor}`);
    }

    if (clean.clearBackgroundImage) {
      current.setBackgroundImage(null);
      if (current.backgroundMode === "image" && !clean.backgroundMode) {
        current.setBackgroundMode("gradient");
      }
      changes.push("已移除背景图");
    }

    let resolvedBgMode: BackgroundMode | undefined = clean.backgroundMode;
    if (resolvedBgMode === "image" && !useSettings.getState().backgroundImage) {
      resolvedBgMode = undefined;
    }

    const hasGradientSpec = Boolean(clean.backgroundTint || clean.backgroundEffect);
    if (!resolvedBgMode) {
      if (hasGradientSpec) {
        resolvedBgMode = "gradient";
      } else if (clean.colorStyle) {
        resolvedBgMode = "solid";
      }
    }

    if (resolvedBgMode) {
      current.setBackgroundMode(resolvedBgMode);
      changes.push(`背景模式：${BG_MODE_LABELS[resolvedBgMode]}`);
    }

    if (clean.backgroundTint) {
      current.setBackgroundTint(clean.backgroundTint);
      changes.push(`色调：${BACKGROUND_PRESETS[clean.backgroundTint].label}`);
    }

    if (clean.backgroundEffect) {
      current.setBackgroundEffect(clean.backgroundEffect);
      changes.push(`光效：${BG_EFFECT_LABELS[clean.backgroundEffect]}`);
    }

    if (clean.colorStyle) {
      current.setColorStyle(clean.colorStyle);
      changes.push(`配色风格：${COLOR_STYLE_LABELS[clean.colorStyle]}`);
    }

    if (clean.backgroundDim !== undefined) {
      current.setBackgroundDim(clean.backgroundDim);
      changes.push(`壁纸遮罩：${Math.round(clean.backgroundDim * 100)}%`);
    }

    if (clean.material) {
      current.setMaterial(clean.material);
      changes.push(`卡片材质：${MATERIAL_LABELS[clean.material]}`);
    }

    if (clean.liquidGlassMode) {
      current.setLiquidGlassMode(clean.liquidGlassMode);
      changes.push(`液态玻璃：${LIQUID_GLASS_LABELS[clean.liquidGlassMode]}`);
    }

    if (clean.floatingNavBar !== undefined) {
      current.setFloatingNavBar(clean.floatingNavBar);
      changes.push(`导航栏：${clean.floatingNavBar ? "悬浮胶囊" : "贴底栏"}`);
    }

    if (clean.tabAnimation) {
      current.setTabAnimation(clean.tabAnimation);
      changes.push(`切换动画：${TAB_ANIMATION_LABELS[clean.tabAnimation]}`);
    }

    if (clean.textScale !== undefined) {
      current.setTextScale(clean.textScale);
      changes.push(`字体缩放：${clean.textScale.toFixed(2)}x`);
    }
  };

  if (wantsVisualCrossFade) {
    triggerCrossFade(applyAll);
  } else {
    applyAll();
  }

  return changes;
}
