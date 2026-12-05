import { create } from "zustand";

import type { NightSkyProps } from "@/components/NightSky";

interface NightSkyHostState {
  props: NightSkyProps | null;
}

export const useNightSkyHost = create<NightSkyHostState>(() => ({
  props: null,
}));

export function setNightSkyOverlay(props: NightSkyProps | null) {
  useNightSkyHost.setState({ props });
}
