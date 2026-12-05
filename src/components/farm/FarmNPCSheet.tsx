import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Dimensions, Keyboard, Modal, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  COLLAPSE_EASING,
  COLLAPSE_OPEN_DURATION,
  CollapseViewport,
  SHEET_CLOSE_DURATION,
  SHEET_EASING,
  SHEET_OPEN_DURATION,
} from '@/components/Collapse';
import { UNIFIED_SHEET_HEIGHT_RATIO } from '@/components/prism/PrismSheet';
import { isOverlayRouteHandoffActive } from '@/theme/navigationMotion';
import { tapHaptic } from '@/utils/haptics';

const SHEET_HEIGHT_RATIO = UNIFIED_SHEET_HEIGHT_RATIO;
const NPC_SHEET_HEIGHT_RATIO = 0.55;
const EXIT_CALLBACK_GRACE_MS = 120;
const MEASURE_FALLBACK_MS = 120;

export function FarmNPCSheet({
  visible,
  onClose,
  onExited,
  children,
  dismissLabel = '关闭农场面板',
  surfaceColor = '#FFF9EF',
  compact = false,
  heightRatio,
}: {
  visible: boolean;
  onClose: () => void;
  onExited?: () => void;
  children: ReactNode;
  dismissLabel?: string;
  surfaceColor?: string;
  compact?: boolean;
  heightRatio?: number;
}) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const host = useRef<ComponentRef<typeof View>>(null);
  const [mounted, setMounted] = useState(visible);
  const [prevVisible, setPrevVisible] = useState(visible);
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setMounted(true);
    } else if (reducedMotion || isOverlayRouteHandoffActive()) {
      if (mounted) setMounted(false);
    }
  }
  const [measuredFrame, setMeasuredFrame] = useState<{ height: number; bottom: number }>();
  const [keyboardTop, setKeyboardTop] = useState<number | null>(() => Keyboard.metrics()?.screenY ?? null);
  const dragY = useSharedValue(0);
  const dismissing = useSharedValue(false);
  const progress = useSharedValue(0);
  const sheetHeight = useSharedValue(0);
  const exitDuration = useSharedValue(SHEET_CLOSE_DURATION);
  const shown = useSharedValue(visible);

  const onExitedRef = useRef(onExited);
  const visibleRef = useRef(visible);
  const wasVisibleRef = useRef(visible);
  const measuredRef = useRef(false);
  const lastHeightRef = useRef(0);
  const fallbackHeightRef = useRef(0);
  const enterRafRef = useRef<number | null>(null);
  const measureFallbackRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useLayoutEffect(() => {
    onExitedRef.current = onExited;
    visibleRef.current = visible;
    shown.set(visible);
  }, [onExited, shown, visible]);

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
    if (reducedMotion) {
      progress.set(1);
      return;
    }
    enterRafRef.current = requestAnimationFrame(() => {
      enterRafRef.current = null;
      if (!visibleRef.current) return;
      progress.set(withTiming(1, { duration: SHEET_OPEN_DURATION, easing: SHEET_EASING }));
    });
  }, [clearEnterSchedule, progress, reducedMotion]);

  const finishExit = useCallback(() => {
    clearEnterSchedule();
    measuredRef.current = false;
    lastHeightRef.current = 0;
    sheetHeight.set(0);
    setMounted(false);
    onExitedRef.current?.();
  }, [clearEnterSchedule, sheetHeight]);

  const measure = useCallback(() => {
    host.current?.measureInWindow((_x, y, _width, height) => {
      if (height <= 0) return;
      const bottom = y + height;
      setMeasuredFrame(previous => previous?.height === height && previous.bottom === bottom ? previous : { height, bottom });
    });
  }, []);

  useEffect(() => {
    if (!visible) return;
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', event => {
      setKeyboardTop(event.endCoordinates.screenY);
      measure();
    });
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => {
      setKeyboardTop(null);
      measure();
    });
    return () => { show.remove(); hide.remove(); };
  }, [measure, visible]);

  const onShow = useCallback(() => {
    setKeyboardTop(Keyboard.metrics()?.screenY ?? null);
    measure();
  }, [measure]);

  const close = useCallback(() => {
    tapHaptic();
    Keyboard.dismiss();
    onClose();
  }, [onClose]);

  const requestDragDismiss = () => {
    close();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!shown.get()) return;
      dismissing.set(false);
      exitDuration.set(SHEET_CLOSE_DURATION);
      dragY.set(reducedMotion ? 0 : withTiming(0, { duration: 260, easing: SHEET_EASING }));
    }));
  };

  // A resized modal already clears the keyboard. Only subtract any remaining overlap.
  const frame = measuredFrame ?? { height: windowHeight, bottom: windowHeight };
  const overlap = keyboardTop === null ? 0 : Math.max(0, frame.bottom - keyboardTop);
  const ratio = heightRatio ?? (compact ? NPC_SHEET_HEIGHT_RATIO : SHEET_HEIGHT_RATIO);
  const referenceHeight = keyboardTop === null ? frame.height : Dimensions.get('screen').height;
  const height = Math.max(0, Math.min(
    Math.round(referenceHeight * ratio),
    frame.height - overlap - insets.top - 8,
  ));

  useLayoutEffect(() => {
    fallbackHeightRef.current = height;
    if (height <= 0) return;
    if (!measuredRef.current) {
      measuredRef.current = true;
      lastHeightRef.current = height;
      sheetHeight.set(height);
      if (visibleRef.current) startEnterMotion();
      return;
    }
    if (Math.abs(height - lastHeightRef.current) <= 0.5) return;
    lastHeightRef.current = height;
    sheetHeight.set(reducedMotion ? height : withTiming(height, {
      duration: COLLAPSE_OPEN_DURATION,
      easing: COLLAPSE_EASING,
    }));
  }, [height, reducedMotion, sheetHeight, startEnterMotion]);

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
      dismissing.set(false);
      exitDuration.set(SHEET_CLOSE_DURATION);
      dragY.set(0);
      if (reducedMotion) {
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
            sheetHeight.set(fallbackH);
            startEnterMotion();
          }
        }, MEASURE_FALLBACK_MS);
      }
    } else if (mounted && !reducedMotion && !isOverlayRouteHandoffActive()) {
      clearEnterSchedule();
      const duration = exitDuration.get();
      exitTimeout = setTimeout(finish, duration + EXIT_CALLBACK_GRACE_MS);
      progress.set(withTiming(0, { duration, easing: SHEET_EASING }, (finished) => {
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
      cancelAnimation(dragY);
    };
  }, [clearEnterSchedule, dismissing, dragY, exitDuration, finishExit, mounted, progress, reducedMotion, sheetHeight, startEnterMotion, visible]);

  const drag = Gesture.Pan()
    .enabled(visible)
    .activeOffsetY([-6, 6])
    .failOffsetX([-18, 18])
    .maxPointers(1)
    .onUpdate(({ translationY }) => {
      if (dismissing.get()) return;
      dragY.set(translationY >= 0
        ? translationY
        : -22 * (1 - 1 / (1 + Math.abs(translationY) / 90)));
    })
    .onEnd(({ translationY, velocityY }, completed) => {
      if (!completed || dismissing.get()) return;
      if (translationY <= Math.min(height * 0.24, 140) && (velocityY <= 750 || translationY <= 18)) return;
      dismissing.set(true);
      const distance = Math.max(0, height - translationY);
      exitDuration.set(Math.round(Math.max(160, Math.min(280, 1000 * distance / Math.max(900, velocityY)))));
      scheduleOnRN(requestDragDismiss);
    })
    .onFinalize(() => {
      if (!dismissing.get()) dragY.set(reducedMotion ? 0 : withTiming(0, { duration: 260, easing: SHEET_EASING }));
    });

  const scrim = useAnimatedStyle(() => ({
    opacity: progress.get() * Math.max(0, 1 - Math.max(0, dragY.get()) / Math.max(1, sheetHeight.get())),
  }));

  if (!mounted) return null;

  return (
    <Modal
      visible={mounted}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="none"
      onShow={onShow}
      onRequestClose={close}
    >
      <GestureHandlerRootView style={styles.root}>
        <View
          ref={host}
          collapsable={false}
          pointerEvents={visible ? 'auto' : 'none'}
          onLayout={measure}
          style={styles.root}
        >
          <Animated.View style={[styles.backdrop, scrim]}>
            <Pressable accessibilityRole="button" accessibilityLabel={dismissLabel} onPress={close} style={StyleSheet.absoluteFill} />
          </Animated.View>
          <CollapseViewport height={sheetHeight} progress={progress} dragY={dragY} style={{ marginBottom: overlap }}>
            <View accessibilityViewIsModal style={[styles.sheet, { height }]}>
              <View
                style={[
                  styles.sheetSurface,
                  { backgroundColor: surfaceColor, paddingBottom: keyboardTop === null ? insets.bottom : 4 },
                ]}
              >
                <GestureDetector gesture={drag}>
                  <View collapsable={false} style={styles.handleArea}>
                    <View style={styles.handle} />
                  </View>
                </GestureDetector>
                <View style={styles.body}>{children}</View>
              </View>
              <View pointerEvents="none" style={[styles.bottomExtension, { backgroundColor: surfaceColor }]} />
            </View>
          </CollapseViewport>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: '#241B1766' },
  sheet: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'visible' },
  sheetSurface: { flex: 1, minHeight: 0, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderCurve: 'continuous', overflow: 'hidden' },
  bottomExtension: { position: 'absolute', left: 0, right: 0, bottom: -24, height: 24 },
  handleArea: { height: 28, alignItems: 'center', justifyContent: 'center' },
  handle: { width: 38, height: 4.5, borderRadius: 9999, backgroundColor: '#D5C3A7' },
  body: { flex: 1, minHeight: 0 },
});
