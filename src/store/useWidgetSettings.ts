import { create } from "zustand";
import { persist } from "zustand/middleware";

import type { WidgetAccent } from "@/constants/widgetPalette";
import { setWidgetSyncExtras } from "@/services/courseWidget";
import {
  resolveWidgetSurfaceStyle,
  type WidgetDisplayMode,
  type WidgetShape,
  type WidgetSurfaceStyle,
  type WidgetTheme,
} from "@/utils/courseWidget";
import { coordinatedJSONStorage } from "@/utils/storage";

interface WidgetSettings {
  shape: WidgetShape;
  theme: WidgetTheme;
  accent: WidgetAccent;
  style: WidgetSurfaceStyle;
  mode: WidgetDisplayMode;
  count: number;
  setShape: (shape: WidgetShape) => void;
  setTheme: (theme: WidgetTheme) => void;
  setAccent: (accent: WidgetAccent) => void;
  setStyle: (style: WidgetSurfaceStyle) => void;
  setMode: (mode: WidgetDisplayMode) => void;
  setCount: (count: number) => void;
}

export const useWidgetSettings = create<WidgetSettings>()(
  persist(
    (set) => ({
      shape: "rectangle",
      theme: "system",
      accent: "theme",
      style: "prism",
      mode: "upcoming",
      count: 3,
      setShape: (shape) => set({ shape }),
      setTheme: (theme) => set({ theme }),
      setAccent: (accent) => set({ accent }),
      setStyle: (style) => {
        const normalized = resolveWidgetSurfaceStyle(style);
        setWidgetSyncExtras({ style: normalized });
        set({ style: normalized });
      },
      setMode: (mode) => {
        setWidgetSyncExtras({ mode });
        set({ mode });
      },
      setCount: (count) =>
        set({ count: Math.max(1, Math.min(5, Math.round(count))) }),
    }),
    {
      name: "dark-study-widget-settings",
      storage: coordinatedJSONStorage("dark-study-widget-settings"),
      onRehydrateStorage: () => (state) => {
        if (state) {
          const normalizedStyle = resolveWidgetSurfaceStyle(state.style);
          if (normalizedStyle !== state.style) {
            state.style = normalizedStyle;
          }
          setWidgetSyncExtras({
            style: normalizedStyle,
            mode: state.mode ?? "upcoming",
          });
        }
      },
    },
  ),
);
