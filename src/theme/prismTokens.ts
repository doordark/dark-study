import type { ViewStyle } from "react-native";

import type { PrismColorScheme, ThemeBrightness } from "@/theme/hct";

export const DEFAULT_PRIMARY_COLOR = "#007AFF";

export const DEFAULT_PRIMARY_COLORS = [
  DEFAULT_PRIMARY_COLOR,
  "#CB30E0",
  "#FF2D55",
  "#FF383C",
  "#FF8D28",
  "#FFCC00",
  "#34C759",
  "#00C7BE",
  "#8E8E93",
] as const;

export const MIN_TEXT_SCALE = 0.8;
export const MAX_TEXT_SCALE = 1.4;
export const DEFAULT_TEXT_SCALE = 1.0;

export const AppCorner = {
  none: 0,
  xs: 4,
  sm: 8,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 28,
  /** iOS 27 / FlClash 分组列表区块圆角 */
  listGroup: 26,
  /** UIAlertController / 居中弹窗圆角 */
  alert: 34,
  full: 9999,
} as const;

export const PrismSpacing = {
  mainTabTitleGap: 16,
  mainTabSectionGap: 12,
  infoSectionSpacing: 16,
  infoSectionContentGap: 8,
  listHeaderGap: 6,
  viewSwitcherHeight: 44,
  dockHeight: 62,
  dockEdgeMargin: 21,
  dockPadding: 4,
  dockBottomClearance: 96,
} as const;

export type SurfaceLevel = "page" | "card" | "block" | "inset";
export type LiquidGlassMode = "none" | "standard" | "ultra";
export type TabAnimationMode = "slide" | "fade";

export function resolveTabAnimation(value: unknown): TabAnimationMode {
  return value === "slide" ? "slide" : "fade";
}

export function nextSurfaceLevel(level: SurfaceLevel): SurfaceLevel {
  switch (level) {
    case "page":
      return "card";
    case "card":
      return "block";
    case "block":
    case "inset":
      return "inset";
  }
}

export function floatingSurfaceLevel(brightness: ThemeBrightness): SurfaceLevel {
  return brightness === "dark" ? "block" : "card";
}

export function resolveSurfaceColor(
  scheme: PrismColorScheme,
  level: SurfaceLevel,
): string {
  const dark = scheme.brightness === "dark";
  switch (level) {
    case "page":
      return dark ? scheme.surface : scheme.surfaceContainer;
    case "card":
      return dark ? scheme.surfaceContainer : scheme.surfaceBright;
    case "block":
      return dark ? scheme.surfaceContainerHigh : scheme.surfaceContainer;
    case "inset":
      return scheme.surfaceContainerHighest;
  }
}

export function getListInsets(width: number): {
  margin: number;
  leading: number;
  trailing: number;
} {
  if (width > 402) {
    return { margin: 20, leading: 20, trailing: 20 };
  }
  if (width >= 400) {
    return { margin: 20, leading: 16, trailing: 20 };
  }
  return { margin: 16, leading: 16, trailing: 16 };
}

export const PrismShadows = {
  dock(brightness: ThemeBrightness): ViewStyle {
    const dark = brightness === "dark";
    return {
      shadowColor: "#000000",
      shadowOffset: { width: 0, height: 6.5 },
      shadowOpacity: dark ? 0.24 : 0.08,
      shadowRadius: dark ? 14 : 9,
      elevation: dark ? 10 : 6,
    };
  },
  menu(brightness: ThemeBrightness): ViewStyle {
    const dark = brightness === "dark";
    return {
      shadowColor: "#000000",
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: dark ? 0.36 : 0.14,
      shadowRadius: 24,
      elevation: dark ? 14 : 10,
    };
  },
  card(brightness: ThemeBrightness): ViewStyle {
    const dark = brightness === "dark";
    return {
      shadowColor: "#000000",
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: dark ? 0.2 : 0.06,
      shadowRadius: 12,
      elevation: dark ? 6 : 3,
    };
  },
} as const;
