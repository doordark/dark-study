import { LinearGradient } from "expo-linear-gradient";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Pressable,
  StyleSheet,
  type GestureResponderEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { PrismLiquidGlass, usePrismGlassMode } from "@/components/prism/PrismLiquidGlass";
import {
  PRISM_JELLY_METRICS,
  PRISM_JELLY_SPRING,
  prismJellyStretch,
  prismMotionTime,
} from "@/components/prism/prismJelly";
import { rgba } from "@/theme/hct";
import { usePrismTheme } from "@/theme/PrismThemeProvider";
import { selectHaptic } from "@/utils/haptics";

export interface PrismSwitchProps {
  value: boolean;
  onValueChange: (next: boolean) => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  haptic?: boolean;
  activeTrackColor?: string;
  inactiveTrackColor?: string;
  thumbColor?: string;
}

const TRACK_WIDTH = 54;
const TRACK_HEIGHT = 31;
const TRACK_RADIUS = TRACK_HEIGHT / 2;
const PAD = 3;
const THUMB_BASE_W = 27;
const THUMB_BASE_H = 25;
const THUMB_RADIUS = THUMB_BASE_H / 2;
const TRAVEL = TRACK_WIDTH - PAD * 2 - THUMB_BASE_W;
const PRESS_EXPAND = 5.5;

const SWITCH_SPRING = { damping: 18, stiffness: 320, mass: 0.72 } as const;

const TOP_CENTER = { x: 0.5, y: 0 } as const;
const BOTTOM_CENTER = { x: 0.5, y: 1 } as const;

const TRACK_SHEEN_DARK = ["rgba(255,255,255,0.16)", "rgba(255,255,255,0)"] as const;
const TRACK_SHEEN_LIGHT = ["rgba(255,255,255,0.44)", "rgba(255,255,255,0)"] as const;
const TRACK_BOUNCE_DARK = ["rgba(255,255,255,0)", "rgba(255,255,255,0.10)"] as const;
const TRACK_BOUNCE_LIGHT = ["rgba(255,255,255,0)", "rgba(255,255,255,0.28)"] as const;

const THUMB_DOME_DARK = [
  "rgba(255,255,255,0.72)",
  "rgba(255,255,255,0.16)",
  "rgba(255,255,255,0)",
] as const;
const THUMB_DOME_LIGHT = [
  "rgba(255,255,255,0.95)",
  "rgba(255,255,255,0.28)",
  "rgba(255,255,255,0)",
] as const;
const THUMB_DOME_LOCATIONS = [0, 0.52, 1] as const;
const THUMB_BOUNCE_DARK = ["rgba(255,255,255,0)", "rgba(255,255,255,0.22)"] as const;
const THUMB_BOUNCE_LIGHT = ["rgba(255,255,255,0)", "rgba(255,255,255,0.52)"] as const;

function safeTint(color: string, alpha: number): string {
  return color.startsWith("#") ? rgba(color, alpha) : color;
}

export const PrismSwitch = React.memo(function PrismSwitch({
  value,
  onValueChange,
  disabled = false,
  accessibilityLabel,
  style,
  haptic = true,
  activeTrackColor,
  inactiveTrackColor,
  thumbColor,
}: PrismSwitchProps) {
  const { colorScheme, isDark } = usePrismTheme();
  const glassMode = usePrismGlassMode();
  const glassEnabled = glassMode !== "none";
  const reducedMotion = Boolean(useReducedMotion());

  const [dragRevision, setDragRevision] = useState(0);
  const suppressNextPressRef = useRef(false);
  const onValueChangeRef = useRef(onValueChange);
  const hapticRef = useRef(haptic);
  useEffect(() => {
    onValueChangeRef.current = onValueChange;
    hapticRef.current = haptic;
  }, [haptic, onValueChange]);

  const progress = useSharedValue(value ? 1 : 0);
  const target = useSharedValue(value ? 1 : 0);
  const pressed = useSharedValue(0);
  const lensLift = useSharedValue(0);
  const jelly = useSharedValue(0);
  const dragging = useSharedValue(false);
  const dragStartProgress = useSharedValue(value ? 1 : 0);
  const lastVelocity = useSharedValue(0);
  const lastDragTime = useSharedValue(0);

  const commitToggle = useCallback((next: boolean) => {
    if (hapticRef.current) selectHaptic();
    onValueChangeRef.current(next);
  }, []);

  const markSuppressNextPress = useCallback(() => {
    suppressNextPressRef.current = true;
  }, []);

  const bumpDragRevision = useCallback(() => {
    setDragRevision((n) => n + 1);
  }, []);

  useEffect(() => {
    const nextVal = value ? 1 : 0;
    if (dragging.get()) return;

    const prevTarget = target.get();
    target.set(nextVal);

    if (reducedMotion) {
      progress.set(withTiming(nextVal, { duration: 110 }));
      lensLift.set(0);
      jelly.set(0);
      return;
    }

    progress.set(withSpring(nextVal, SWITCH_SPRING));
    if (prevTarget !== nextVal) {
      lensLift.set(
        withSequence(
          withTiming(1, { duration: 65 }),
          withDelay(110, withTiming(0, { duration: 150 })),
        ),
      );
      jelly.set(
        withSequence(
          withTiming(0.14, { duration: 85 }),
          withTiming(-0.05, { duration: 65 }),
          withSpring(0, PRISM_JELLY_SPRING),
        ),
      );
    }
  }, [dragRevision, dragging, jelly, lensLift, progress, reducedMotion, target, value]);

  const offTrackColor = useMemo(() => {
    if (glassEnabled) {
      return inactiveTrackColor
        ? safeTint(inactiveTrackColor, isDark ? 0.56 : 0.72)
        : rgba(colorScheme.onSurface, isDark ? 0.22 : 0.16);
    }
    return inactiveTrackColor ?? rgba(colorScheme.onSurface, isDark ? 0.24 : 0.18);
  }, [colorScheme.onSurface, glassEnabled, inactiveTrackColor, isDark]);

  const onTrackColor = useMemo(() => {
    if (glassEnabled) {
      return activeTrackColor
        ? safeTint(activeTrackColor, isDark ? 0.86 : 0.90)
        : safeTint(colorScheme.primary, isDark ? 0.88 : 0.90);
    }
    return activeTrackColor ?? colorScheme.primary;
  }, [activeTrackColor, colorScheme.primary, glassEnabled, isDark]);

  const offBorderColor = useMemo(
    () => rgba("#FFFFFF", isDark ? 0.16 : 0.64),
    [isDark],
  );
  const onBorderColor = useMemo(
    () => rgba("#FFFFFF", isDark ? 0.30 : 0.48),
    [isDark],
  );

  const resolvedThumbColor = thumbColor ?? "#FFFFFF";

  const thumbShadowStyle = useMemo<ViewStyle>(
    () => ({
      boxShadow: [
        {
          offsetX: 0,
          offsetY: 2,
          blurRadius: 6,
          color: rgba("#000000", isDark ? 0.32 : 0.16),
        },
      ],
    }),
    [isDark],
  );

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!disabled)
        .activeOffsetX([-5, 5])
        .failOffsetY([-10, 10])
        .maxPointers(1)
        .onStart(() => {
          "worklet";
          dragging.set(true);
          dragStartProgress.set(progress.get());
          lastVelocity.set(0);
          lastDragTime.set(prismMotionTime());
          scheduleOnRN(markSuppressNextPress);
          if (!reducedMotion) {
            lensLift.set(withTiming(1, { duration: 80 }));
          }
        })
        .onUpdate((event) => {
          "worklet";
          const nextProgress = Math.max(
            0,
            Math.min(1, dragStartProgress.get() + event.translationX / TRAVEL),
          );
          progress.set(nextProgress);
          if (!reducedMotion) {
            const now = prismMotionTime();
            const vel = event.velocityX / TRAVEL;
            const rawStretch = prismJellyStretch(
              vel,
              lastVelocity.get(),
              (now - lastDragTime.get()) / 1000,
            );
            const clampedStretch = Math.max(-0.14, Math.min(0.2, rawStretch));
            jelly.set(withSpring(clampedStretch, PRISM_JELLY_SPRING));
            lastVelocity.set(vel);
            lastDragTime.set(now);
          }
        })
        .onEnd((event, success) => {
          "worklet";
          if (!success) return;
          const cur = progress.get();
          const next =
            Math.abs(event.velocityX) > 220 ? event.velocityX > 0 : cur >= 0.5;
          const prevBool = target.get() >= 0.5;
          if (next !== prevBool) {
            target.set(next ? 1 : 0);
            scheduleOnRN(commitToggle, next);
          }
        })
        .onFinalize(() => {
          "worklet";
          if (!dragging.get()) return;
          dragging.set(false);
          pressed.set(withTiming(0, { duration: 120 }));
          lensLift.set(reducedMotion ? 0 : withTiming(0, { duration: 160 }));
          jelly.set(reducedMotion ? 0 : withSpring(0, PRISM_JELLY_SPRING));
          scheduleOnRN(bumpDragRevision);
        }),
    [
      bumpDragRevision,
      commitToggle,
      disabled,
      dragStartProgress,
      dragging,
      jelly,
      lastDragTime,
      lastVelocity,
      lensLift,
      markSuppressNextPress,
      pressed,
      progress,
      reducedMotion,
      target,
    ],
  );

  const trackAnimatedStyle = useAnimatedStyle(() => {
    const p = progress.get();
    const bg = interpolateColor(p, [0, 1], [offTrackColor, onTrackColor]);
    if (!glassEnabled) {
      return { backgroundColor: bg };
    }
    return {
      backgroundColor: bg,
      borderColor: interpolateColor(p, [0, 1], [offBorderColor, onBorderColor]),
    };
  }, [glassEnabled, offBorderColor, offTrackColor, onBorderColor, onTrackColor]);

  const thumbAnimatedStyle = useAnimatedStyle(() => {
    const lift = Math.min(1, Math.max(pressed.get(), lensLift.get()));
    const stretch = jelly.get();
    const w = Math.max(
      THUMB_BASE_H,
      (THUMB_BASE_W + lift * PRESS_EXPAND) * (1 + stretch),
    );
    const h = Math.max(
      20,
      (THUMB_BASE_H + lift * 2.2) *
        (1 - stretch * PRISM_JELLY_METRICS.jellyAspect * 0.55),
    );
    const minLeft = PAD - lift * 0.6;
    const maxLeft = TRACK_WIDTH - PAD + lift * 0.6 - w;
    const left = minLeft + progress.get() * (maxLeft - minLeft);
    const top = (TRACK_HEIGHT - h) / 2;
    return {
      left,
      top,
      width: w,
      height: h,
      borderRadius: h / 2,
    };
  });

  const thumbBodyAnimatedStyle = useAnimatedStyle(() => {
    if (!glassEnabled) {
      return { opacity: 1 };
    }
    const lift = Math.min(1, Math.max(pressed.get(), lensLift.get()));
    const restOpacity = isDark ? 0.9 : 0.96;
    const liftedOpacity = isDark ? 0.28 : 0.36;
    return {
      opacity: restOpacity + (liftedOpacity - restOpacity) * lift,
    };
  }, [glassEnabled, isDark]);

  const thumbRimAnimatedStyle = useAnimatedStyle(() => {
    if (!glassEnabled) return { opacity: 0 };
    const lift = Math.min(1, Math.max(pressed.get(), lensLift.get()));
    return {
      opacity: 0.72 + lift * 0.28,
    };
  }, [glassEnabled]);

  const handlePressIn = useCallback(() => {
    suppressNextPressRef.current = false;
    if (disabled) return;
    pressed.set(withTiming(1, { duration: 75 }));
    if (!reducedMotion) {
      lensLift.set(withTiming(0.85, { duration: 75 }));
    }
  }, [disabled, lensLift, pressed, reducedMotion]);

  const handlePressOut = useCallback(() => {
    if (dragging.get()) return;
    pressed.set(withTiming(0, { duration: 130 }));
    if (!reducedMotion) {
      lensLift.set(withTiming(0, { duration: 160 }));
    }
  }, [dragging, lensLift, pressed, reducedMotion]);

  const handlePress = useCallback(
    (event: GestureResponderEvent) => {
      event?.stopPropagation?.();
      if (disabled) return;
      if (suppressNextPressRef.current) {
        suppressNextPressRef.current = false;
        return;
      }
      commitToggle(!value);
    },
    [commitToggle, disabled, value],
  );

  return (
    <GestureDetector gesture={pan}>
      <Pressable
        accessibilityRole="switch"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ checked: value, disabled: Boolean(disabled) }}
        disabled={disabled}
        hitSlop={6}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        onPress={handlePress}
        style={[
          styles.root,
          disabled ? styles.disabled : undefined,
          style,
        ]}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            styles.track,
            glassEnabled ? styles.glassTrackBorder : undefined,
            trackAnimatedStyle,
          ]}
        >
          {glassEnabled ? (
            <>
              <LinearGradient
                pointerEvents="none"
                colors={isDark ? TRACK_SHEEN_DARK : TRACK_SHEEN_LIGHT}
                start={TOP_CENTER}
                end={BOTTOM_CENTER}
                style={styles.trackTopSheen}
              />
              <LinearGradient
                pointerEvents="none"
                colors={isDark ? TRACK_BOUNCE_DARK : TRACK_BOUNCE_LIGHT}
                start={TOP_CENTER}
                end={BOTTOM_CENTER}
                style={styles.trackBottomBounce}
              />
            </>
          ) : null}
        </Animated.View>

        <Animated.View
          pointerEvents="none"
          style={[styles.thumb, thumbShadowStyle, thumbAnimatedStyle]}
        >
          {glassEnabled && !reducedMotion ? (
            <PrismLiquidGlass
              pointerEvents="none"
              preset="lens"
              clearLens
              lensLift={lensLift}
              radius={THUMB_RADIUS + 2}
              style={StyleSheet.absoluteFill}
            />
          ) : null}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.thumbClip,
              { backgroundColor: resolvedThumbColor },
              thumbBodyAnimatedStyle,
            ]}
          />
          {glassEnabled ? (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.thumbClip,
                styles.thumbSpecularLayer,
                {
                  borderColor: rgba("#FFFFFF", isDark ? 0.72 : 0.96),
                },
                thumbRimAnimatedStyle,
              ]}
            >
              <LinearGradient
                pointerEvents="none"
                colors={isDark ? THUMB_DOME_DARK : THUMB_DOME_LIGHT}
                locations={THUMB_DOME_LOCATIONS}
                start={TOP_CENTER}
                end={BOTTOM_CENTER}
                style={styles.thumbTopDome}
              />
              <LinearGradient
                pointerEvents="none"
                colors={isDark ? THUMB_BOUNCE_DARK : THUMB_BOUNCE_LIGHT}
                start={TOP_CENTER}
                end={BOTTOM_CENTER}
                style={styles.thumbBottomBounce}
              />
            </Animated.View>
          ) : null}
        </Animated.View>
      </Pressable>
    </GestureDetector>
  );
});

const styles = StyleSheet.create({
  root: {
    width: TRACK_WIDTH,
    height: TRACK_HEIGHT,
    justifyContent: "center",
    overflow: "visible",
  },
  disabled: {
    opacity: 0.45,
  },
  track: {
    width: TRACK_WIDTH,
    height: TRACK_HEIGHT,
    borderRadius: TRACK_RADIUS,
    borderCurve: "continuous",
    overflow: "hidden",
  },
  glassTrackBorder: {
    borderWidth: 1,
  },
  trackTopSheen: {
    position: "absolute",
    top: 0,
    left: 2,
    right: 2,
    height: "55%",
    borderTopLeftRadius: TRACK_RADIUS,
    borderTopRightRadius: TRACK_RADIUS,
  },
  trackBottomBounce: {
    position: "absolute",
    bottom: 0,
    left: 4,
    right: 4,
    height: "28%",
    borderBottomLeftRadius: TRACK_RADIUS,
    borderBottomRightRadius: TRACK_RADIUS,
  },
  thumb: {
    position: "absolute",
    borderCurve: "continuous",
    overflow: "visible",
  },
  thumbClip: {
    ...StyleSheet.absoluteFill,
    borderRadius: THUMB_RADIUS + 4,
    borderCurve: "continuous",
    overflow: "hidden",
  },
  thumbSpecularLayer: {
    borderWidth: 1,
  },
  thumbTopDome: {
    position: "absolute",
    top: 0.5,
    left: 1,
    right: 1,
    height: "52%",
    borderTopLeftRadius: THUMB_RADIUS,
    borderTopRightRadius: THUMB_RADIUS,
    borderBottomLeftRadius: THUMB_RADIUS,
    borderBottomRightRadius: THUMB_RADIUS,
  },
  thumbBottomBounce: {
    position: "absolute",
    bottom: 0.5,
    left: 2.5,
    right: 2.5,
    height: "26%",
    borderBottomLeftRadius: THUMB_RADIUS,
    borderBottomRightRadius: THUMB_RADIUS,
  },
});
