import { create } from "zustand";
import { persist } from "zustand/middleware";

import { coordinatedJSONStorage } from "@/utils/storage";

export type OrbEdge = "left" | "right";

export interface AssistantLaunchOrigin {
  x: number;
  y: number;
  size: number;
  seq: number;
}

interface AssistantUiState {
  orbEdge: OrbEdge;
  orbNormY: number;
  launchOrigin: AssistantLaunchOrigin | null;
  setOrbPosition: (edge: OrbEdge, normY: number) => void;
  setLaunchOrigin: (origin: AssistantLaunchOrigin) => void;
  clearLaunchOrigin: () => void;
}

function clampNormY(value: number): number {
  if (!Number.isFinite(value)) return 0.72;
  return Math.max(0, Math.min(1, value));
}

export function readFreshLaunchOrigin(
  maxAgeMs = 3_000,
): AssistantLaunchOrigin | null {
  const current = useAssistantUi.getState().launchOrigin;
  if (!current) return null;
  return Date.now() - current.seq < maxAgeMs ? current : null;
}
export const useAssistantUi = create<AssistantUiState>()(
  persist(
    (set) => ({
      orbEdge: "right",
      orbNormY: 0.72,
      launchOrigin: null,
      setOrbPosition: (orbEdge, normY) =>
        set({
          orbEdge: orbEdge === "left" ? "left" : "right",
          orbNormY: clampNormY(normY),
        }),
      setLaunchOrigin: (launchOrigin) => set({ launchOrigin }),
      clearLaunchOrigin: () => set({ launchOrigin: null }),
    }),
    {
      name: "dark-study-assistant-ui",
      storage: coordinatedJSONStorage("courseflow-assistant-ui"),
      partialize: (s) => ({
        orbEdge: s.orbEdge,
        orbNormY: s.orbNormY,
      }),
    },
  ),
);
