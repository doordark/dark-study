import { create } from "zustand";
import { persist } from "zustand/middleware";

import type {
  BackgroundEffect,
  BackgroundMode,
  BackgroundTint,
} from "@/constants/backgrounds";
import type { CardMaterial } from "@/store/useSettings";
import { coordinatedJSONStorage } from "@/utils/storage";
import {
  resolveWallpaperCardStyle,
  type WallpaperBgMode,
  type WallpaperCardStyle,
} from "@/utils/scheduleWallpaperExport";

export interface WallpaperPosterStyleState {
  posterTint: BackgroundTint;
  posterDark: boolean;
  showWeekend: boolean;
  showAllWeeks?: boolean;
  bgMode: WallpaperBgMode;
  bgImageUri: string | null;
  bgImageDim: number;
  cardStyle: WallpaperCardStyle;
  showAccentBar: boolean;
  showClassroom: boolean;
  showTeacher: boolean;
  showPeriodTime: boolean;
}

export interface BuildAppThemePosterParams {
  backgroundMode: BackgroundMode;
  backgroundTint: BackgroundTint;
  backgroundEffect: BackgroundEffect;
  backgroundImage: string | null;
  backgroundDim: number;
  material?: CardMaterial;
  showCourseAccentBar?: boolean;
  showWeekend: boolean;
  posterDark: boolean;
}

export const DEFAULT_WALLPAPER_POSTER_STYLE: WallpaperPosterStyleState = {
  posterTint: "sky",
  posterDark: false,
  showWeekend: true,
  showAllWeeks: false,
  bgMode: "aurora",
  bgImageUri: null,
  bgImageDim: 0.35,
  cardStyle: "frosted",
  showAccentBar: true,
  showClassroom: true,
  showTeacher: true,
  showPeriodTime: true,
};

export function resolvePosterBgModeFromApp(
  backgroundMode: BackgroundMode,
  backgroundEffect: BackgroundEffect,
  backgroundImage: string | null,
): WallpaperBgMode {
  if (backgroundMode === "image" && backgroundImage) return "image";
  if (backgroundMode === "solid") return "solid";
  return backgroundEffect === "plain" ? "gradient" : "aurora";
}

export function buildAppThemePosterStyle(
  params: BuildAppThemePosterParams,
): WallpaperPosterStyleState {
  return {
    posterTint: params.backgroundTint,
    posterDark: params.posterDark,
    showWeekend: params.showWeekend,
    showAllWeeks: false,
    bgMode: resolvePosterBgModeFromApp(
      params.backgroundMode,
      params.backgroundEffect,
      params.backgroundImage,
    ),
    bgImageUri: params.backgroundImage,
    bgImageDim: params.backgroundDim,
    cardStyle: resolveWallpaperCardStyle(params.material ?? "frosted"),
    showAccentBar: params.showCourseAccentBar ?? true,
    showClassroom: true,
    showTeacher: true,
    showPeriodTime: true,
  };
}

interface WallpaperExportSettingsState {
  customized: boolean;
  style: WallpaperPosterStyleState;
  patchStyle: (
    patch: Partial<WallpaperPosterStyleState>,
    fallbackBase?: WallpaperPosterStyleState,
  ) => void;
  syncFromAppTheme: (themeStyle: WallpaperPosterStyleState) => void;
}

export const useWallpaperExportSettings = create<WallpaperExportSettingsState>()(
  persist(
    (set) => ({
      customized: false,
      style: DEFAULT_WALLPAPER_POSTER_STYLE,
      patchStyle: (patch, fallbackBase) =>
        set((state) => {
          const base = state.customized ? state.style : (fallbackBase ?? state.style);
          return {
            customized: true,
            style: { ...base, ...patch },
          };
        }),
      syncFromAppTheme: (themeStyle) =>
        set({
          customized: false,
          style: themeStyle,
        }),
    }),
    {
      name: "dark-study-wallpaper-export-settings",
      storage: coordinatedJSONStorage("dark-study-wallpaper-export-settings"),
      merge: (persisted, current) => {
        const raw =
          persisted && typeof persisted === "object"
            ? (persisted as Partial<WallpaperExportSettingsState>)
            : {};
        const rawStyle =
          raw.style && typeof raw.style === "object"
            ? (raw.style as Omit<
                Partial<WallpaperPosterStyleState>,
                "cardStyle"
              > & {
                cardStyle?: unknown;
              })
            : {};
        const legacyCardStyle = rawStyle.cardStyle;
        const normalizedCardStyle = resolveWallpaperCardStyle(legacyCardStyle);
        const normalizedShowAccentBar =
          legacyCardStyle === "bar"
            ? true
            : typeof rawStyle.showAccentBar === "boolean"
              ? rawStyle.showAccentBar
              : current.style.showAccentBar;
        return {
          ...current,
          customized:
            typeof raw.customized === "boolean"
              ? raw.customized
              : current.customized,
          style: {
            ...current.style,
            ...rawStyle,
            cardStyle: normalizedCardStyle,
            showAccentBar: normalizedShowAccentBar,
          },
        };
      },
    },
  ),
);
