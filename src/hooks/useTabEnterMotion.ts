import { Easing, withTiming } from "react-native-reanimated";
import type { TabAnimationMode } from "@/theme/prismTokens";

export function getTabEnterStyle(progress: number, animation: TabAnimationMode, direction: number) {
  "worklet";
  return {
    opacity: animation === "slide" ? 0.25 + 0.75 * progress : progress,
    transform: [{ translateX: animation === "slide" ? direction * 28 * (1 - progress) : 0 }],
  };
}

export function tabEnterTiming(animation: TabAnimationMode) {
  return withTiming(1, {
    duration: animation === "slide" ? 220 : 190,
    easing: animation === "slide"
      ? Easing.bezier(0.22, 1, 0.36, 1)
      : Easing.out(Easing.cubic),
  });
}
