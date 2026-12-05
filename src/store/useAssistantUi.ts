import { create } from "zustand";
import { persist } from "zustand/middleware";

import { coordinatedJSONStorage } from "@/utils/storage";

export type OrbEdge = "left" | "right";

interface AssistantUiState {
  orbEdge: OrbEdge;
  orbNormY: number;
  setOrbPosition: (edge: OrbEdge, normY: number) => void;
}

function clampNormY(value: number): number {
  if (!Number.isFinite(value)) return 0.72;
  return Math.max(0, Math.min(1, value));
}

export const useAssistantUi = create<AssistantUiState>()(
  persist(
    (set) => ({
      orbEdge: "right",
      orbNormY: 0.72,
      setOrbPosition: (orbEdge, normY) =>
        set({
          orbEdge: orbEdge === "left" ? "left" : "right",
          orbNormY: clampNormY(normY),
        }),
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
