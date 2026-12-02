import { useCallback, useEffect, useMemo, useState } from "react";
import { Platform, Pressable, Text, View, type ViewProps } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { rgba } from "@/theme/hct";
import { usePrismTheme } from "@/theme/PrismThemeProvider";

/** 主题色 UI 线程滑条：零跳进度、60/120fps 跟手拖动、44px 触控区域与读屏增减操作。 */
export function PersonaSlider({ label, low, high, hint, value, onChange }: {
  label: string; low: string; high: string; hint: string; value: number; onChange: (value: number) => void;
}) {
  const { colorScheme, isDark } = usePrismTheme();
  const [dragValue, setDragValue] = useState<number | null>(null);
  const displayValue = dragValue ?? value;

  const finishDrag = useCallback((next: number) => {
    setDragValue(null);
    onChange(next);
  }, [onChange]);

  const usableSV = useSharedValue(1);
  const fracSV = useSharedValue((value - 1) / 99);
  const startXSV = useSharedValue(0);
  const draggingSV = useSharedValue(false);
  const lastIntSV = useSharedValue(value);
  const thumbScaleSV = useSharedValue(1);

  useEffect(() => {
    if (draggingSV.get()) return;
    lastIntSV.set(value);
    fracSV.set((value - 1) / 99);
  }, [draggingSV, fracSV, lastIntSV, value]);

  useEffect(() => () => {
    cancelAnimation(fracSV);
    cancelAnimation(thumbScaleSV);
  }, [fracSV, thumbScaleSV]);

  const pan = useMemo(() => Gesture.Pan()
    .activeOffsetX([-4, 4])
    .failOffsetY([-16, 16])
    .maxPointers(1)
    .onBegin((event) => {
      "worklet";
      const usable = usableSV.get();
      startXSV.set(Math.max(0, Math.min(usable, event.x - 12)));
    })
    .onStart(() => {
      "worklet";
      draggingSV.set(true);
      const usable = usableSV.get();
      const pos = startXSV.get();
      const frac = Math.max(0, Math.min(1, pos / usable));
      fracSV.set(frac);
      const nextInt = Math.max(1, Math.min(100, Math.round(1 + frac * 99)));
      if (nextInt !== lastIntSV.get()) {
        lastIntSV.set(nextInt);
        scheduleOnRN(setDragValue, nextInt);
      }
      thumbScaleSV.set(withSpring(1.14, { damping: 18, stiffness: 320 }));
    })
    .onUpdate((event) => {
      "worklet";
      const usable = usableSV.get();
      const pos = Math.max(0, Math.min(usable, startXSV.get() + event.translationX));
      const frac = Math.max(0, Math.min(1, pos / usable));
      fracSV.set(frac);
      const nextInt = Math.max(1, Math.min(100, Math.round(1 + frac * 99)));
      if (nextInt !== lastIntSV.get()) {
        lastIntSV.set(nextInt);
        scheduleOnRN(setDragValue, nextInt);
      }
    })
    .onFinalize(() => {
      "worklet";
      if (!draggingSV.get()) return;
      draggingSV.set(false);
      thumbScaleSV.set(withSpring(1, { damping: 18, stiffness: 320 }));
      const committed = lastIntSV.get();
      fracSV.set((committed - 1) / 99);
      scheduleOnRN(finishDrag, committed);
    }), [draggingSV, finishDrag, fracSV, lastIntSV, startXSV, thumbScaleSV, usableSV]);

  const tap = useMemo(() => Gesture.Tap()
    .maxDuration(240)
    .onEnd((event, success) => {
      "worklet";
      if (!success) return;
      const usable = usableSV.get();
      const pos = Math.max(0, Math.min(usable, event.x - 12));
      const frac = Math.max(0, Math.min(1, pos / usable));
      const nextInt = Math.max(1, Math.min(100, Math.round(1 + frac * 99)));
      lastIntSV.set(nextInt);
      fracSV.set((nextInt - 1) / 99);
      scheduleOnRN(onChange, nextInt);
    }), [fracSV, lastIntSV, onChange, usableSV]);

  const gesture = useMemo(() => Gesture.Race(pan, tap), [pan, tap]);

  const fillStyle = useAnimatedStyle(() => ({
    width: `${fracSV.get() * 100}%`,
  }));

  const thumbStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: fracSV.get() * usableSV.get() },
      { scale: thumbScaleSV.get() },
    ],
  }));

  const webKeyboard: Pick<ViewProps, "onKeyDown"> = Platform.OS === "web" ? {
    onKeyDown: (event) => {
      const key = event.nativeEvent.key;
      const delta = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[key];
      if (delta === undefined && key !== "Home" && key !== "End") return;
      event.preventDefault();
      onChange(key === "Home" ? 1 : key === "End" ? 100 : Math.max(1, Math.min(100, value + (delta ?? 0))));
    },
  } : {};

  return (
    <View className="mt-5">
      <View className="flex-row items-center justify-between">
        <Text className="text-[14px] font-bold" style={{ color: colorScheme.onSurface }}>{label}</Text>
        <Text className="text-[13px] font-bold" style={{ color: colorScheme.primary }}>
          {displayValue} <Text className="text-[10px]" style={{ color: colorScheme.onSurfaceVariant }}>/ 100</Text>
        </Text>
      </View>
      <View className="flex-row items-center gap-2">
        <Pressable accessibilityLabel={`降低${label}`} accessibilityRole="button" disabled={displayValue === 1} onPress={() => onChange(Math.max(1, displayValue - 1))} className="h-11 w-8 items-center justify-center">
          <Text className="text-xl" style={{ color: colorScheme.onSurfaceVariant }}>−</Text>
        </Pressable>
        <GestureDetector gesture={gesture}>
          <View
            className="h-11 flex-1 justify-center"
            style={{ touchAction: "none" }}
            onLayout={(e) => {
              usableSV.set(Math.max(1, e.nativeEvent.layout.width - 24));
            }}
            accessible focusable tabIndex={0} accessibilityRole="adjustable" accessibilityLabel={label}
            aria-valuemin={1} aria-valuemax={100} aria-valuenow={displayValue} aria-valuetext={`${displayValue} / 100`}
            {...webKeyboard}
            accessibilityHint={hint}
            accessibilityValue={{ min: 1, max: 100, now: displayValue }}
            accessibilityActions={[{ name: "increment", label: "增加" }, { name: "decrement", label: "减少" }]}
            onAccessibilityAction={(e) => onChange(Math.max(1, Math.min(100, displayValue + (e.nativeEvent.actionName === "increment" ? 1 : -1))))}
          >
            <View pointerEvents="none" className="mx-3 h-1.5 rounded-full" style={{ backgroundColor: rgba(colorScheme.onSurface, isDark ? 0.16 : 0.12) }}>
              <Animated.View className="h-1.5 rounded-full" style={[{ backgroundColor: colorScheme.primary }, fillStyle]} />
            </View>
            <Animated.View
              pointerEvents="none"
              style={[
                {
                  position: "absolute",
                  left: 0,
                  width: 24,
                  height: 24,
                  borderRadius: 12,
                  backgroundColor: isDark ? colorScheme.surfaceContainerHighest : "#FFFFFF",
                  borderWidth: 3,
                  borderColor: colorScheme.primary,
                  shadowColor: colorScheme.primary,
                  shadowOpacity: 0.22,
                  shadowRadius: 4,
                  shadowOffset: { width: 0, height: 1 },
                  elevation: 3,
                },
                thumbStyle,
              ]}
            />
          </View>
        </GestureDetector>
        <Pressable accessibilityLabel={`提高${label}`} accessibilityRole="button" disabled={displayValue === 100} onPress={() => onChange(Math.min(100, displayValue + 1))} className="h-11 w-8 items-center justify-center">
          <Text className="text-xl" style={{ color: colorScheme.onSurfaceVariant }}>+</Text>
        </Pressable>
      </View>
      <View className="flex-row justify-between px-10">
        <Text className="text-[10px]" style={{ color: colorScheme.onSurfaceVariant }}>{low}</Text>
        <Text className="text-[10px]" style={{ color: colorScheme.onSurfaceVariant }}>{high}</Text>
      </View>
    </View>
  );
}
