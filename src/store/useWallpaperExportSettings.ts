import { create } from "zustand";
import { persist } from "zustand/middleware";

import type {
  BackgroundEffect,
  BackgroundMode,
  BackgroundTint,
} from "@/constants/backgrounds";
import { coordinatedJSONStorage } from "@/utils/storage";
import type {
  WallpaperBgMode,
  WallpaperCardStyle,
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
    cardStyle: "frosted",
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
    },
  ),
);
