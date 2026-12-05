import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

export const COLLAPSE_EASING = Easing.bezier(0.32, 0.72, 0, 1);
export const COLLAPSE_OPEN_DURATION = 400;
export const COLLAPSE_CLOSE_DURATION = 300;
export const COLLAPSE_DURATION = COLLAPSE_OPEN_DURATION;
export const SHEET_OPEN_DURATION = 440;
export const SHEET_CLOSE_DURATION = 340;
export const SHEET_EASING = COLLAPSE_EASING;
const EXIT_GRACE_MS = 120;

export function CollapseViewport({ height, progress, dragY, clip = false, children, style }: {
  height: SharedValue<number>;
  progress: SharedValue<number>;
  dragY?: SharedValue<number>;
  clip?: boolean;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const reveal = useAnimatedStyle(() => {
    const ratio = progress.get();
    return {
      height: height.get() * ratio,
      overflow: clip || ratio < 1 ? "hidden" : "visible",
      transform: dragY ? [{ translateY: ratio * dragY.get() }] : undefined,
    };
  });
  return <Animated.View style={[style, reveal]}>{children}</Animated.View>;
}

export function Collapse({ open, children, style }: {
  open: boolean;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const reducedMotion = useReducedMotion();
  const height = useSharedValue(0);
  const lastHeight = useRef(0);
  const waitingLayoutRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const openRef = useRef(open);
  const progress = useSharedValue(open ? 1 : 0);
  const [present, setPresent] = useState(open);
  if (open && !present) setPresent(true);

  const revealContentStyle = useAnimatedStyle(() => {
    const ratio = progress.get();
    return {
      opacity: ratio <= 0 ? 0 : Math.min(1, 0.15 + ratio * 0.85),
      transform: [{ translateY: (1 - ratio) * -6 }],
    };
  });

  useLayoutEffect(() => {
    openRef.current = open;
    let active = true;
    let exitTimeout: ReturnType<typeof setTimeout> | undefined;
    const cancelPendingRaf = () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
    const finish = () => {
      if (!active) return;
      active = false;
      clearTimeout(exitTimeout);
      if (!openRef.current) setPresent(false);
    };

    if (reducedMotion || !present) {
      cancelPendingRaf();
      waitingLayoutRef.current = false;
      progress.set(Number(open));
      if (!open) finish();
      return () => {
        active = false;
        clearTimeout(exitTimeout);
        cancelPendingRaf();
      };
    }

    if (open) {
      if (lastHeight.current > 0) {
        waitingLayoutRef.current = false;
        cancelPendingRaf();
        progress.set(withTiming(1, {
          duration: COLLAPSE_OPEN_DURATION,
          easing: COLLAPSE_EASING,
        }));
      } else if (progress.get() < 1) {
        // Wait for first non-zero onLayout before starting the expand timing.
        waitingLayoutRef.current = true;
        progress.set(0);
      }
    } else {
      cancelPendingRaf();
      waitingLayoutRef.current = false;
      exitTimeout = setTimeout(finish, COLLAPSE_CLOSE_DURATION + EXIT_GRACE_MS);
      progress.set(withTiming(0, {
        duration: COLLAPSE_CLOSE_DURATION,
        easing: COLLAPSE_EASING,
      }, (finished) => {
        if (finished) scheduleOnRN(finish);
      }));
    }

    return () => {
      active = false;
      clearTimeout(exitTimeout);
      cancelPendingRaf();
      cancelAnimation(progress);
    };
  }, [open, present, progress, reducedMotion]);

  useLayoutEffect(() => {
    if (present) return;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    waitingLayoutRef.current = false;
    lastHeight.current = 0;
    height.set(0);
  }, [height, present]);

  if (!present && !open) return null;
  return (
    <CollapseViewport height={height} progress={progress} clip style={style}>
      <Animated.View
        style={[styles.content, revealContentStyle]}
        pointerEvents={open ? "auto" : "none"}
        accessibilityElementsHidden={!open}
        importantForAccessibility={open ? "auto" : "no-hide-descendants"}
        onLayout={({ nativeEvent }) => {
          const next = nativeEvent.layout.height;
          if (next < 0) return;
          if (lastHeight.current === 0) {
            if (next === 0) return;
            lastHeight.current = next;
            height.set(next);
            if (waitingLayoutRef.current && openRef.current) {
              waitingLayoutRef.current = false;
              if (reducedMotion) {
                progress.set(1);
                return;
              }
              if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
              rafRef.current = requestAnimationFrame(() => {
                rafRef.current = null;
                if (!openRef.current) return;
                progress.set(withTiming(1, {
                  duration: COLLAPSE_OPEN_DURATION,
                  easing: COLLAPSE_EASING,
                }));
              });
            }
            return;
          }
          if (Math.abs(next - lastHeight.current) <= 0.5) return;
          lastHeight.current = next;
          height.set(reducedMotion ? next : withTiming(next, {
            duration: COLLAPSE_OPEN_DURATION,
            easing: COLLAPSE_EASING,
          }));
        }}
      >
        {children}
      </Animated.View>
    </CollapseViewport>
  );
}

const styles = StyleSheet.create({
  content: { position: "absolute", top: 0, left: 0, right: 0 },
});
