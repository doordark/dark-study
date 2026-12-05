import Ionicons from "@expo/vector-icons/Ionicons";
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  type StyleProp,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
  useWindowDimensions,
} from "react-native";
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import { scheduleOnRN } from "react-native-worklets";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  COLLAPSE_EASING,
  COLLAPSE_OPEN_DURATION,
  CollapseViewport,
  SHEET_CLOSE_DURATION,
  SHEET_EASING,
  SHEET_OPEN_DURATION,
} from "@/components/Collapse";
import { GlassTargetProvider } from "@/components/prism/GlassTargetContext";
import { PrismAlertHost } from "@/components/prism/PrismAlertHost";
import { PrismLiquidGlass, resolvePrismSheetFill, usePrismGlassMode, usePrismNestedFill } from "@/components/prism/PrismLiquidGlass";
import { rgba } from "@/theme/hct";
import {
  ElevatedSurfaceTheme,
  SheetScope,
  usePrismTheme,
  useScaledFont,
} from "@/theme/PrismThemeProvider";
import { AppCorner, resolveSurfaceColor } from "@/theme/prismTokens";
import { isOverlayRouteHandoffActive } from "@/theme/navigationMotion";
import { tapHaptic } from "@/utils/haptics";

export interface PrismSheetProps {
  visible: boolean;
  onClose: () => void;
  onExited?: () => void;
  title?: string;
  headerLeft?: React.ReactNode;
  headerRight?: React.ReactNode;
  maxHeightRatio?: number;
  /** Give flex-based content or tabbed lists a definite viewport height. */
  fillHeight?: boolean;
  dismissible?: boolean;
  showHandle?: boolean;
  /** Parent renders this sheet in a glass overlay within its own native window. */
  inline?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

export const UNIFIED_SHEET_HEIGHT_RATIO = 0.88;
const EXIT_CALLBACK_GRACE_MS = 120;
const MEASURE_FALLBACK_MS = 120;

export function useSheetPresence(visible: boolean) {
  const [present, setPresent] = useState(visible);
  if (visible && !present) setPresent(true);
  const onExited = useCallback(() => setPresent(false), []);
  return { present: present || visible, onExited };
}

function PrismSheetInner({
  visible,
  onClose,
  onExited,
  title,
  headerLeft,
  headerRight,
  maxHeightRatio = UNIFIED_SHEET_HEIGHT_RATIO,
  fillHeight = false,
  dismissible = true,
  showHandle = true,
  inline = false,
  contentStyle,
  children,
}: PrismSheetProps) {
  // ElevatedSurfaceTheme 内取到的 colorScheme 已在深色模式下自动抬升一阶
  const { colorScheme } = usePrismTheme();
  const useGlass = usePrismGlassMode() !== "none";
  const closeFill = usePrismNestedFill("block");
  const reducedMotion = useReducedMotion();
  const canAnimate = !reducedMotion;
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const titleSize = useScaledFont(17);

  const topClearance = insets.top + 12;
  const maxSheetHeight = Math.max(0, Math.min(
    Math.round(screenHeight * maxHeightRatio),
    screenHeight - topClearance,
  ));
  const [mounted, setMounted] = useState(visible);
  const [prevVisible, setPrevVisible] = useState(visible);
  const [kbHeightState, setKbHeightState] = useState(0);
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setMounted(true);
    } else {
      if (kbHeightState !== 0) {
        setKbHeightState(0);
      }
      if (!canAnimate || isOverlayRouteHandoffActive()) {
        if (mounted) setMounted(false);
      }
    }
  }
  const progress = useSharedValue(0);
  const dragY = useSharedValue(0);
  const height = useSharedValue(0);
  const exitDuration = useSharedValue(SHEET_CLOSE_DURATION);
  const pendingDismiss = useSharedValue(false);
  const keyboardHeight = useSharedValue(0);
  const onExitedRef = useRef(onExited);
  const visibleRef = useRef(visible);
  const wasVisibleRef = useRef(visible);
  const measuredRef = useRef(false);
  const lastHeightRef = useRef(0);
  const fallbackHeightRef = useRef(0);
  const enterRafRef = useRef<number | null>(null);
  const measureFallbackRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const shown = useSharedValue(visible);
  const availableSheetHeight =
    Platform.OS === "android" && kbHeightState > 0
      ? Math.max(220, Math.min(maxSheetHeight, screenHeight - topClearance - kbHeightState))
      : maxSheetHeight;
  useLayoutEffect(() => {
    onExitedRef.current = onExited;
    visibleRef.current = visible;
    fallbackHeightRef.current = availableSheetHeight > 0 ? availableSheetHeight : maxSheetHeight;
    shown.set(visible);
  }, [availableSheetHeight, maxSheetHeight, onExited, shown, visible]);

  const clearEnterSchedule = useCallback(() => {
    if (enterRafRef.current !== null) {
      cancelAnimationFrame(enterRafRef.current);
      enterRafRef.current = null;
    }
    if (measureFallbackRef.current !== undefined) {
      clearTimeout(measureFallbackRef.current);
      measureFallbackRef.current = undefined;
    }
  }, []);

  const startEnterMotion = useCallback(() => {
    clearEnterSchedule();
    if (!canAnimate) {
      progress.set(1);
      return;
    }
    enterRafRef.current = requestAnimationFrame(() => {
      enterRafRef.current = null;
      if (!visibleRef.current) return;
      progress.set(withTiming(1, { duration: SHEET_OPEN_DURATION, easing: SHEET_EASING }));
    });
  }, [canAnimate, clearEnterSchedule, progress]);

  const requestDragDismiss = () => {
    onClose();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      // A sheet may handle close by leaving a nested form.
      if (!shown.get()) return;
      pendingDismiss.set(false);
      exitDuration.set(SHEET_CLOSE_DURATION);
      dragY.set(canAnimate ? withTiming(0, { duration: 260, easing: SHEET_EASING }) : 0);
    }));
  };

  const finishExit = useCallback(() => {
    clearEnterSchedule();
    measuredRef.current = false;
    lastHeightRef.current = 0;
    height.set(0);
    setMounted(false);
    onExitedRef.current?.();
  }, [clearEnterSchedule, height]);

  useLayoutEffect(() => {
    const wasVisible = wasVisibleRef.current;
    wasVisibleRef.current = visible;
    let active = true;
    let exitTimeout: ReturnType<typeof setTimeout> | undefined;
    const finish = () => {
      if (!active) return;
      active = false;
      clearTimeout(exitTimeout);
      finishExit();
    };
    if (visible) {
      pendingDismiss.set(false);
      exitDuration.set(SHEET_CLOSE_DURATION);
      dragY.set(0);
      if (!canAnimate) {
        clearEnterSchedule();
        progress.set(1);
      } else if (measuredRef.current) {
        clearEnterSchedule();
        progress.set(withTiming(1, { duration: SHEET_OPEN_DURATION, easing: SHEET_EASING }));
      } else {
        progress.set(0);
        clearEnterSchedule();
        measureFallbackRef.current = setTimeout(() => {
          measureFallbackRef.current = undefined;
          if (!active || !visibleRef.current || measuredRef.current) return;
          const fallbackH = fallbackHeightRef.current;
          if (fallbackH > 0) {
            measuredRef.current = true;
            lastHeightRef.current = fallbackH;
            height.set(fallbackH);
            startEnterMotion();
          }
        }, MEASURE_FALLBACK_MS);
      }
    } else if (mounted && canAnimate && !isOverlayRouteHandoffActive()) {
      clearEnterSchedule();
      const duration = exitDuration.get();
      // 原生 Modal 会拦截触摸，动画回调中断时也要卸载窗口。
      exitTimeout = setTimeout(finish, duration + EXIT_CALLBACK_GRACE_MS);
      progress.set(withTiming(0, {
        duration,
        easing: SHEET_EASING,
      }, (finished) => {
        if (finished) scheduleOnRN(finish);
      }));
    } else {
      clearEnterSchedule();
      progress.set(0);
      if (mounted || wasVisible) finish();
    }
    return () => {
      active = false;
      clearTimeout(exitTimeout);
      clearEnterSchedule();
      cancelAnimation(progress);
    };
  }, [
    canAnimate,
    clearEnterSchedule,
    dragY,
    exitDuration,
    finishExit,
    height,
    mounted,
    pendingDismiss,
    progress,
    startEnterMotion,
    visible,
  ]);

  const dragToClose = Gesture.Pan()
    .enabled(visible && dismissible)
    .activeOffsetY([-6, 6])
    .failOffsetX([-18, 18])
    .maxPointers(1)
    .onUpdate(({ translationY }) => {
      if (pendingDismiss.get()) return;
      dragY.set(translationY >= 0
        ? translationY
        : -22 * (1 - 1 / (1 + Math.abs(translationY) / 90)));
    })
    .onEnd(({ translationY, velocityY }, completed) => {
      if (!completed) return;
      const sheetHeight = height.get();
      if (translationY > Math.min(sheetHeight * 0.24, 140) ||
          (velocityY > 750 && translationY > 18)) {
        pendingDismiss.set(true);
        const remaining = Math.max(0, sheetHeight - translationY);
        exitDuration.set(Math.round(Math.max(160, Math.min(280, 1000 * remaining / Math.max(900, velocityY)))));
        scheduleOnRN(requestDragDismiss);
      }
    })
    .onFinalize(() => {
      if (!pendingDismiss.get()) {
        dragY.set(canAnimate ? withTiming(0, { duration: 260, easing: SHEET_EASING }) : 0);
      }
    });

  useEffect(() => {
    if (Platform.OS !== "android") return;
    if (!visible) {
      keyboardHeight.set(0);
      return;
    }
    const showSub = Keyboard.addListener("keyboardDidShow", (event) => {
      const next = Math.max(0, Math.round(event.endCoordinates?.height ?? 0));
      setKbHeightState(next);
      keyboardHeight.set(
        canAnimate
          ? withTiming(next, { duration: 280, easing: SHEET_EASING })
          : next,
      );
    });
    const hideSub = Keyboard.addListener("keyboardDidHide", () => {
      setKbHeightState(0);
      keyboardHeight.set(
        canAnimate
          ? withTiming(0, { duration: 240, easing: SHEET_EASING })
          : 0,
      );
    });
    return () => {
      showSub.remove();
      hideSub.remove();
      cancelAnimation(keyboardHeight);
    };
  }, [canAnimate, keyboardHeight, visible]);

  useEffect(() => {
    if (!inline || !visible) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (dismissible) onClose();
      return true;
    });
    return () => subscription.remove();
  }, [dismissible, inline, onClose, visible]);

  const scrimStyle = useAnimatedStyle(() => ({
    opacity: progress.get() * Math.max(0, 1 - Math.max(0, dragY.get()) / Math.max(240, height.get())),
  }));

  const androidKeyboardPadStyle = useAnimatedStyle(() => ({
    paddingBottom: keyboardHeight.get(),
  }));

  const handleSheetLayout = useCallback(
    (next: number) => {
      if (next <= 0) return;
      if (!measuredRef.current) {
        measuredRef.current = true;
        lastHeightRef.current = next;
        height.set(next);
        if (visibleRef.current) startEnterMotion();
        return;
      }
      if (Math.abs(next - lastHeightRef.current) <= 0.5) return;
      lastHeightRef.current = next;
      height.set(
        canAnimate
          ? withTiming(next, { duration: COLLAPSE_OPEN_DURATION, easing: COLLAPSE_EASING })
          : next,
      );
    },
    [canAnimate, height, startEnterMotion],
  );

  if (!mounted) return null;

  const sheetBg = useGlass ? resolvePrismSheetFill(colorScheme) : resolveSurfaceColor(colorScheme, "page");

  const sheet = (
    <View
      accessibilityViewIsModal
      pointerEvents={visible ? "auto" : "none"}
      style={[styles.modalRoot, inline && styles.inlineRoot]}
    >
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: useGlass ? rgba(colorScheme.scrim, 0.22) : colorScheme.modalScrim },
          scrimStyle,
        ]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          disabled={!dismissible}
          onPress={onClose}
        />
      </Animated.View>

      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        pointerEvents="box-none"
        style={[styles.keyboardHost, { marginTop: topClearance }]}
      >
        <Animated.View
          pointerEvents="box-none"
          style={[
            styles.sheetViewport,
            Platform.OS === "android" ? androidKeyboardPadStyle : null,
          ]}
        >
          <CollapseViewport height={height} progress={progress} dragY={dragY}>
          <View
            onLayout={({ nativeEvent }) => handleSheetLayout(nativeEvent.layout.height)}
            style={[
              styles.sheet,
              {
                maxHeight: availableSheetHeight,
                height: fillHeight ? availableSheetHeight : undefined,
                backgroundColor: useGlass ? "transparent" : sheetBg,
                borderTopWidth: 1,
                borderColor: rgba("#FFFFFF", colorScheme.brightness === "dark" ? 0.16 : 0.86),
                paddingBottom:
                  Platform.OS === "android" && kbHeightState > 0
                    ? 12
                    : Math.max(insets.bottom, 16),
              },
              contentStyle,
            ]}
          >
            {useGlass ? (
              <View pointerEvents="none" style={styles.surfaceClip}>
                <PrismLiquidGlass preset="sheet" radius={0} style={StyleSheet.absoluteFill} />
              </View>
            ) : null}
            <GestureDetector gesture={dragToClose}>
              <View collapsable={false}>
                {showHandle ? (
                  <View style={styles.handleWrap}>
                    <View
                      style={[
                        styles.handle,
                        { backgroundColor: rgba(colorScheme.onSurfaceVariant, 0.36) },
                      ]}
                    />
                  </View>
                ) : null}

                {title || headerLeft || headerRight ? (
                  <View style={styles.header}>
                    <View style={styles.headerSide}>{headerLeft}</View>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.headerTitle,
                        { fontSize: titleSize, color: colorScheme.onSurface },
                      ]}
                    >
                      {title ?? ""}
                    </Text>
                    <View style={[styles.headerSide, styles.headerRight]}>
                      {headerRight ??
                        (dismissible ? (
                          <Pressable
                            onPress={() => {
                              tapHaptic();
                              onClose();
                            }}
                            hitSlop={8}
                            accessibilityRole="button"
                            accessibilityLabel="关闭"
                            style={({ pressed }) => [
                              styles.closeBtn,
                              {
                                backgroundColor: closeFill,
                                opacity: pressed ? 0.72 : 1,
                              },
                            ]}
                          >
                            <Ionicons
                              name="close"
                              size={18}
                              color={colorScheme.onSurfaceVariant}
                            />
                          </Pressable>
                        ) : null)}
                    </View>
                  </View>
                ) : null}

              </View>
            </GestureDetector>

            <View style={[styles.body, fillHeight && styles.bodyFill]}>{children}</View>
            <View pointerEvents="none" style={[styles.bottomExtension, { backgroundColor: sheetBg }]} />
          </View>
          </CollapseViewport>
        </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );

  if (inline) return sheet;
  return (
    <Modal
      visible={mounted}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={dismissible ? onClose : undefined}
    >
      <GestureHandlerRootView style={styles.modalRoot}>
        <GlassTargetProvider>
          {sheet}
          <PrismAlertHost inline />
        </GlassTargetProvider>
      </GestureHandlerRootView>
    </Modal>
  );
}

/**
 * FlClash 底部弹出面板：
 * 深色模式下自动通过 `ElevatedSurfaceTheme` 抬升全部 4 层表面明度，
 * 确保弹窗本身及其内部 `PrismListGroup` / `PrismCard` 在黑底上轮廓清晰。
 */
export function PrismSheet(props: PrismSheetProps) {
  return (
    <ElevatedSurfaceTheme>
      <SheetScope inSheet>
        <PrismSheetInner {...props} />
      </SheetScope>
    </ElevatedSurfaceTheme>
  );
}

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
    justifyContent: "flex-end",
  },
  inlineRoot: {
    ...StyleSheet.absoluteFill,
    zIndex: 60,
  },
  keyboardHost: {
    flex: 1,
    width: "100%",
  },
  sheetViewport: {
    flex: 1,
    justifyContent: "flex-end",
  },
  sheet: {
    position: "absolute",
    top: 0,
    left: 0,
    width: "100%",
    flexShrink: 1,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    borderCurve: "continuous",
    overflow: "visible",
  },
  surfaceClip: {
    ...StyleSheet.absoluteFill,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    overflow: "hidden",
  },
  bottomExtension: { position: "absolute", left: 0, right: 0, bottom: -24, height: 24 },
  handleWrap: {
    alignItems: "center",
    height: 28,
    justifyContent: "center",
  },
  handle: {
    width: 38,
    height: 4.5,
    borderRadius: AppCorner.full,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
  },
  headerSide: {
    minWidth: 40,
    flexDirection: "row",
    alignItems: "center",
  },
  headerRight: {
    justifyContent: "flex-end",
  },
  headerTitle: {
    flex: 1,
    textAlign: "center",
    fontWeight: "600",
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: AppCorner.full,
    alignItems: "center",
    justifyContent: "center",
  },
  body: {
    flexShrink: 1,
  },
  bodyFill: {
    flex: 1,
  },
});
