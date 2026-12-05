import { useLayoutEffect, useState } from "react";
import { cancelAnimation, Easing, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import { getPageTransitionStyle, PAGE_TRANSITION_CURVE, pageTransitionDuration } from "@/theme/navigationMotion";
import type { TabAnimationMode } from "@/theme/prismTokens";

export type TabTransition = {
  from: number | null;
  to: number;
  animation: TabAnimationMode;
};

const HIDDEN_TAB_STYLE = { opacity: 0, transform: [{ translateX: 0 }], zIndex: 0 };
const ACTIVE_TAB_STYLE = { ...HIDDEN_TAB_STYLE, opacity: 1, zIndex: 2 };

export function getTabLayerStyle(index: number, transition: TabTransition, progress: number, width: number) {
  "worklet";
  const { from, to, animation } = transition;
  if (index !== from && index !== to) return HIDDEN_TAB_STYLE;
  if (from === null) return ACTIVE_TAB_STYLE;
  const outgoing = index === from;
  const direction = to > from ? 1 : -1;
  // Clear the old content early during a slide so two transparent pages overlap for fewer frames.
  if (animation === "slide" && outgoing && progress >= 0.6) return HIDDEN_TAB_STYLE;
  const visibility = outgoing ? 1 - progress / (animation === "slide" ? 0.6 : 1) : progress;
  return {
    ...getPageTransitionStyle(visibility, animation, outgoing ? -direction : direction, width),
    zIndex: outgoing ? 1 : 2,
  };
}

export function useTabTransition(selected: number, animation: TabAnimationMode, ready = true) {
  const reducedMotion = useReducedMotion();
  const [transition, setTransition] = useState<TabTransition>(() => ({ to: selected, from: null, animation }));
  const frame = useSharedValue(transition);
  const progress = useSharedValue(1);
  if (ready && transition.to !== selected) {
    setTransition({ to: selected, from: transition.to, animation });
  }

  useLayoutEffect(() => {
    const { from, to, animation } = transition;
    if (from === null) return;
    let current = true;
    const settled = { to, from: null, animation };
    const duration = pageTransitionDuration(animation);
    const finish = () => {
      if (current) setTransition(settled);
    };
    scheduleOnUI(() => {
      "worklet";
      if (reducedMotion) {
        frame.set(settled);
        progress.set(1);
        scheduleOnRN(finish);
        return;
      }
      // Publish the page pair and its initial progress in the same UI update.
      progress.set(0);
      frame.set(transition);
      progress.set(withTiming(1, {
        duration,
        easing: Easing.bezier(...PAGE_TRANSITION_CURVE),
      }, finished => {
        if (finished) {
          frame.set(settled);
          scheduleOnRN(finish);
        }
      }));
    });
    return () => {
      current = false;
      cancelAnimation(progress);
    };
  }, [frame, progress, reducedMotion, transition]);

  return { frame, progress, from: transition.from, to: transition.to };
}
