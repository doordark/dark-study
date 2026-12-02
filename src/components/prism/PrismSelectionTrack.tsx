import React, { useEffect, useMemo, useState } from "react";
import {
  Pressable,
  StyleSheet,
  View,
  type AccessibilityRole,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Easing,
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
  prismSaturate,
} from "@/components/prism/prismJelly";
import { rgba } from "@/theme/hct";
import { useIsInSheet, usePrismTheme, useSurfaceLevel } from "@/theme/PrismThemeProvider";

export interface PrismSelectionOption {
  label: string;
  content: React.ReactNode;
  onLongPress?: () => void;
  delayLongPress?: number;
}

interface PrismSelectionTrackProps {
  options: readonly PrismSelectionOption[];
  selectedIndex: number;
  markedIndex?: number;
  itemWidth?: number;
  gap?: number;
  insetX?: number;
  insetY?: number;
  radius?: number;
  draggable?: boolean;
  /** "glass" keeps the homepage refractive lens; "filled" renders a solid primary jelly capsule. */
  indicatorVariant?: "glass" | "filled";
  accessibilityRole?: AccessibilityRole;
  /** In a scroll view only a drag starting on the selection moves the lens. */
  scrollGesture?: ReturnType<typeof Gesture.Native>;
  style?: StyleProp<ViewStyle>;
  itemStyle?: StyleProp<ViewStyle>;
  onSelect: (index: number) => void;
}

const slide = { duration: 230, easing: Easing.out(Easing.cubic) };
const settle = { duration: 140, easing: Easing.out(Easing.cubic) };

export function PrismSelectionTrack({
  options,
  selectedIndex,
  markedIndex,
  itemWidth,
  gap = 0,
  insetX = 2,
  insetY = 2,
  radius = 10,
  draggable = false,
  indicatorVariant = "glass",
  accessibilityRole = "button",
  scrollGesture,
  style,
  itemStyle,
  onSelect,
}: PrismSelectionTrackProps) {
  const { colorScheme, isDark, backgroundMode } = usePrismTheme();
  const mode = usePrismGlassMode();
  const isPage = useSurfaceLevel() === "page";
  const inSheet = useIsInSheet();
  const filledIndicator = indicatorVariant === "filled";
  const glassEnabled = !filledIndicator && mode !== "none" && isPage && !inSheet;
  const useGlassLens = glassEnabled && backgroundMode !== "solid";
  const reducedMotion = useReducedMotion();
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState(0);
  const lastIndex = options.length - 1;
  const cellWidth = itemWidth ?? Math.max(0,
    (width - Math.max(0, lastIndex) * gap) / Math.max(1, options.length),
  );
  const pitch = cellWidth + gap;
  const target = useSharedValue(selectedIndex);
  const position = useSharedValue(selectedIndex);
  const lift = useSharedValue(0);
  const jelly = useSharedValue(0);
  const lastVelocity = useSharedValue(0);
  const lastDragTime = useSharedValue(0);
  const dragging = useSharedValue(false);

  useEffect(() => {
    const previous = target.get();
    if (previous === selectedIndex) return;
    target.set(selectedIndex);
    if (dragging.get()) return;

    if (reducedMotion || previous < 0 || selectedIndex < 0) {
      position.set(selectedIndex);
      lift.set(0);
      jelly.set(0);
      return;
    }

    position.set(withTiming(selectedIndex, slide));
    lift.set(withSequence(
      withTiming(1, { duration: 65 }),
      withDelay(100, withTiming(0, settle)),
    ));
    const distance = Math.abs(selectedIndex - previous);
    jelly.set(withSequence(
      withTiming(PRISM_JELLY_METRICS.jellyStretch * prismSaturate(distance), { duration: 105 }),
      withTiming(-PRISM_JELLY_METRICS.jellySquash * 0.45, { duration: 75 }),
      withSpring(0, PRISM_JELLY_SPRING),
    ));
  }, [dragging, jelly, lift, position, reducedMotion, selectedIndex, target]);

  const pan = useMemo(() => {
    const dragSelectionOnly = Boolean(scrollGesture);
    const gesture = Gesture.Pan()
      .enabled(pitch > 0)
      .activeOffsetX([-7, 7])
      .failOffsetY([-12, 12])
      .maxPointers(1)
      .onTouchesDown((event, state) => {
        "worklet";
        if (!dragSelectionOnly) return;
        const x = event.changedTouches[0]?.x ?? -1;
        const active = target.get();
        if (x < active * pitch || x > active * pitch + cellWidth) state.fail();
      })
      .onStart(() => {
        "worklet";
        dragging.set(true);
        lastVelocity.set(0);
        lastDragTime.set(prismMotionTime());
        if (!reducedMotion) lift.set(withTiming(1, { duration: 90 }));
      })
      .onUpdate((event) => {
        "worklet";
        position.set(Math.max(0, Math.min(lastIndex, (event.x - cellWidth / 2) / pitch)));
        if (!reducedMotion) {
          const now = prismMotionTime();
          const velocity = event.velocityX / pitch;
          const stretch = prismJellyStretch(velocity, lastVelocity.get(), (now - lastDragTime.get()) / 1000);
          jelly.set(withSpring(stretch, PRISM_JELLY_SPRING));
          lastVelocity.set(velocity);
          lastDragTime.set(now);
        }
      })
      .onEnd((event, success) => {
        "worklet";
        if (!success) return;
        const index = Math.max(0, Math.min(lastIndex, Math.round((event.x - cellWidth / 2) / pitch)));
        if (index === target.get()) return;
        target.set(index);
        scheduleOnRN(onSelect, index);
      })
      .onFinalize(() => {
        "worklet";
        if (!dragging.get()) return;
        dragging.set(false);
        position.set(reducedMotion ? target.get() : withTiming(target.get(), slide));
        lift.set(reducedMotion ? 0 : withTiming(0, settle));
        jelly.set(reducedMotion ? 0 : withSpring(0, PRISM_JELLY_SPRING));
      });

    return scrollGesture ? gesture.blocksExternalGesture(scrollGesture) : gesture;
  }, [cellWidth, dragging, jelly, lastDragTime, lastIndex, lastVelocity, lift, onSelect, pitch, position, reducedMotion, scrollGesture, target]);

  const indicatorStyle = useAnimatedStyle(() => {
    const growth = lift.get() * Math.min(insetX, insetY, 3);
    const stretch = jelly.get();
    const lensWidth = Math.max(0, (cellWidth - 2 * insetX + 2 * growth) * (1 + stretch));
    const lensHeight = Math.max(0, (height - 2 * insetY + 2 * growth) * (1 - stretch * PRISM_JELLY_METRICS.jellyAspect));
    return {
      opacity: position.get() < 0 ? 0 : 1,
      left: position.get() * pitch + (cellWidth - lensWidth) / 2,
      top: (height - lensHeight) / 2,
      width: lensWidth,
      height: lensHeight,
    };
  });
  const washStyle = useAnimatedStyle(() => ({
    opacity: useGlassLens ? 1 - lift.get() * 0.42 : 1,
  }));
  const liftRimStyle = useAnimatedStyle(() => ({
    opacity: filledIndicator ? lift.get() * 0.24 : lift.get() * 0.65,
  }));
  const track = (
    <View
      collapsable={false}
      onLayout={({ nativeEvent: { layout } }) => {
        if (itemWidth == null) setWidth(layout.width);
        setHeight(layout.height);
      }}
      style={[styles.row, { gap }, style]}
    >
      {cellWidth > 0 && height > 0 && (
        <Animated.View pointerEvents="none" style={[styles.indicator, indicatorStyle]}>
          {!reducedMotion && useGlassLens ? (
            <PrismLiquidGlass
              preset="lens"
              clearLens
              lensLift={lift}
              radius={radius}
              style={StyleSheet.absoluteFill}
            />
          ) : null}
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              styles.shape,
              {
                borderRadius: radius,
                backgroundColor: filledIndicator
                  ? colorScheme.primary
                  : rgba(colorScheme.primary, isDark ? 0.28 : 0.17),
              },
              washStyle,
            ]}
          />
          <Animated.View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              {
                borderRadius: radius,
                borderCurve: "continuous",
                borderWidth: 1,
                borderColor: filledIndicator
                  ? "#FFFFFF"
                  : rgba(colorScheme.primary, isDark ? 0.5 : 0.36),
              },
              liftRimStyle,
            ]}
          />
        </Animated.View>
      )}
      {options.map((option, index) => (
        <Pressable
          key={option.label}
          accessibilityRole={accessibilityRole}
          accessibilityLabel={option.label}
          accessibilityState={accessibilityRole === "radio"
            ? { checked: selectedIndex === index }
            : { selected: selectedIndex === index }}
          onPress={() => onSelect(index)}
          onLongPress={option.onLongPress}
          delayLongPress={option.delayLongPress}
          style={[
            styles.cell,
            itemWidth == null ? styles.flexCell : { width: itemWidth },
            itemStyle,
          ]}
        >
          {markedIndex === index && (
            <View
              collapsable={false}
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                {
                  left: insetX,
                  right: insetX,
                  top: insetY,
                  bottom: insetY,
                  borderRadius: radius,
                  borderCurve: "continuous",
                  borderWidth: 1,
                  borderColor: rgba(colorScheme.primary, isDark ? 0.58 : 0.46),
                },
              ]}
            />
          )}
          {option.content}
        </Pressable>
      ))}
    </View>
  );

  return draggable && lastIndex > 0 ? (
    <GestureDetector gesture={pan}>{track}</GestureDetector>
  ) : track;
}

const styles = StyleSheet.create({
  row: { flexDirection: "row" },
  cell: { alignItems: "center", justifyContent: "center" },
  flexCell: { flex: 1 },
  indicator: { position: "absolute" },
  shape: { borderCurve: "continuous", overflow: "hidden" },
});
