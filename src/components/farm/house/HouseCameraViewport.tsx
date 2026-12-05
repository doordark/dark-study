import Ionicons from '@expo/vector-icons/Ionicons';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  View,
  type GestureResponderEvent,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { selectHaptic } from '@/utils/haptics';
import { FarmText as Text } from '../FarmSkin';

export type HouseCameraMode = 'follow' | 'overview' | 'free';

export interface HouseCameraViewportProps {
  worldWidth?: number;
  worldHeight?: number;
  followTarget: { x: number; y: number };
  night?: boolean;
  disabled?: boolean;
  onTapFloor?: (point: { x: number; y: number }) => void;
  children: ReactNode;
}

function clampWorklet(value: number, min: number, max: number): number {
  'worklet';
  return Math.min(max, Math.max(min, value));
}

function clampTranslationWorklet(
  tx: number,
  ty: number,
  scale: number,
  viewportW: number,
  viewportH: number,
  worldW: number,
  worldH: number,
): { x: number; y: number } {
  'worklet';
  const scaledW = worldW * scale;
  const scaledH = worldH * scale;
  let clampedX: number;
  if (scaledW <= viewportW) {
    clampedX = (viewportW - worldW) / 2;
  } else {
    const minTx = viewportW - (scaledW + worldW) / 2;
    const maxTx = (scaledW - worldW) / 2;
    clampedX = clampWorklet(tx, minTx, maxTx);
  }
  let clampedY: number;
  if (scaledH <= viewportH) {
    clampedY = (viewportH - worldH) / 2;
  } else {
    const minTy = viewportH - (scaledH + worldH) / 2;
    const maxTy = (scaledH - worldH) / 2;
    clampedY = clampWorklet(ty, minTy, maxTy);
  }
  return { x: clampedX, y: clampedY };
}

function computeTargetForPoint(
  target: { x: number; y: number },
  scale: number,
  viewportW: number,
  viewportH: number,
  worldW: number,
  worldH: number,
): { x: number; y: number } {
  const rawTx = viewportW / 2 - worldW / 2 - (target.x - worldW / 2) * scale;
  const rawTy = viewportH / 2 - worldH / 2 - (target.y - worldH / 2) * scale;
  return clampTranslationWorklet(rawTx, rawTy, scale, viewportW, viewportH, worldW, worldH);
}

/**
 * Stardew-style multi-room camera viewport with pan, pinch-to-zoom,
 * smooth hero follow, overview toggle, and accurate native + web tap mapping.
 */
export function HouseCameraViewport({
  worldWidth = 480,
  worldHeight = 320,
  followTarget,
  night = false,
  disabled = false,
  onTapFloor,
  children,
}: HouseCameraViewportProps) {
  const reducedMotion = useReducedMotion();
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [mode, setMode] = useState<HouseCameraMode>('follow');
  const initializedRef = useRef(false);

  const vwSV = useSharedValue(0);
  const vhSV = useSharedValue(0);
  const camX = useSharedValue(0);
  const camY = useSharedValue(0);
  const camScale = useSharedValue(1);
  const minScaleSV = useSharedValue(0.6);
  const maxScaleSV = useSharedValue(3.2);
  const prevPanX = useSharedValue(0);
  const prevPanY = useSharedValue(0);
  const prevPinchScale = useSharedValue(1);

  const scales = useMemo(() => {
    if (viewport.width <= 0 || viewport.height <= 0) {
      return { fit: 1, min: 0.7, max: 3.2, follow: 1.6 };
    }
    const fit = Math.max(
      0.35,
      Math.min(viewport.width / worldWidth, viewport.height / worldHeight),
    );
    const min = fit * 0.92;
    const max = Math.max(fit * 3.2, 3.6);
    const follow = Math.min(
      max * 0.75,
      Math.max(fit * 1.48, Math.min(2.6, viewport.width / 235)),
    );
    return { fit, min, max, follow };
  }, [viewport.width, viewport.height, worldWidth, worldHeight]);

  useEffect(() => {
    vwSV.set(viewport.width);
    vhSV.set(viewport.height);
    minScaleSV.set(scales.min);
    maxScaleSV.set(scales.max);
  }, [viewport.width, viewport.height, scales.min, scales.max, vwSV, vhSV, minScaleSV, maxScaleSV]);

  useEffect(() => {
    if (viewport.width <= 0 || viewport.height <= 0) return;
    if (mode === 'free') return;

    const targetScale = mode === 'overview' ? scales.fit : scales.follow;
    const pos =
      mode === 'overview'
        ? clampTranslationWorklet(
            (viewport.width - worldWidth) / 2,
            (viewport.height - worldHeight) / 2,
            targetScale,
            viewport.width,
            viewport.height,
            worldWidth,
            worldHeight,
          )
        : computeTargetForPoint(
            followTarget,
            targetScale,
            viewport.width,
            viewport.height,
            worldWidth,
            worldHeight,
          );

    const instant = !initializedRef.current || Boolean(reducedMotion);
    initializedRef.current = true;
    if (instant) {
      camScale.set(targetScale);
      camX.set(pos.x);
      camY.set(pos.y);
    } else {
      const cfg = { duration: 280, easing: Easing.out(Easing.cubic) };
      camScale.set(withTiming(targetScale, cfg));
      camX.set(withTiming(pos.x, cfg));
      camY.set(withTiming(pos.y, cfg));
    }
  }, [
    mode,
    followTarget,
    viewport.width,
    viewport.height,
    scales.fit,
    scales.follow,
    worldWidth,
    worldHeight,
    reducedMotion,
    camScale,
    camX,
    camY,
  ]);

  useEffect(() => {
    return () => {
      cancelAnimation(camX);
      cancelAnimation(camY);
      cancelAnimation(camScale);
    };
  }, [camX, camY, camScale]);

  const enterFreeMode = useCallback(() => {
    setMode((prev) => (prev === 'free' ? prev : 'free'));
  }, []);

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!disabled)
        .minDistance(6)
        .onStart(() => {
          prevPanX.set(0);
          prevPanY.set(0);
          cancelAnimation(camX);
          cancelAnimation(camY);
          runOnJS(enterFreeMode)();
        })
        .onUpdate((e) => {
          const dx = e.translationX - prevPanX.get();
          const dy = e.translationY - prevPanY.get();
          prevPanX.set(e.translationX);
          prevPanY.set(e.translationY);
          const next = clampTranslationWorklet(
            camX.get() + dx,
            camY.get() + dy,
            camScale.get(),
            vwSV.get(),
            vhSV.get(),
            worldWidth,
            worldHeight,
          );
          camX.set(next.x);
          camY.set(next.y);
        }),
    [
      disabled,
      prevPanX,
      prevPanY,
      camX,
      camY,
      camScale,
      vwSV,
      vhSV,
      worldWidth,
      worldHeight,
      enterFreeMode,
    ],
  );

  const pinchGesture = useMemo(
    () =>
      Gesture.Pinch()
        .enabled(!disabled)
        .onStart(() => {
          prevPinchScale.set(1);
          cancelAnimation(camX);
          cancelAnimation(camY);
          cancelAnimation(camScale);
          runOnJS(enterFreeMode)();
        })
        .onUpdate((e) => {
          const prevPinch = prevPinchScale.get();
          const factor = prevPinch > 0 ? e.scale / prevPinch : 1;
          prevPinchScale.set(e.scale);
          const curScale = camScale.get();
          const nextScale = clampWorklet(curScale * factor, minScaleSV.get(), maxScaleSV.get());
          if (Math.abs(nextScale - curScale) < 0.0001) return;

          const curX = camX.get();
          const curY = camY.get();
          const wx = (e.focalX - worldWidth / 2 - curX) / curScale + worldWidth / 2;
          const wy = (e.focalY - worldHeight / 2 - curY) / curScale + worldHeight / 2;
          const rawX = e.focalX - worldWidth / 2 - (wx - worldWidth / 2) * nextScale;
          const rawY = e.focalY - worldHeight / 2 - (wy - worldHeight / 2) * nextScale;
          const clamped = clampTranslationWorklet(
            rawX,
            rawY,
            nextScale,
            vwSV.get(),
            vhSV.get(),
            worldWidth,
            worldHeight,
          );
          camScale.set(nextScale);
          camX.set(clamped.x);
          camY.set(clamped.y);
        }),
    [
      disabled,
      prevPinchScale,
      camX,
      camY,
      camScale,
      minScaleSV,
      maxScaleSV,
      vwSV,
      vhSV,
      worldWidth,
      worldHeight,
      enterFreeMode,
    ],
  );

  const composedGesture = useMemo(
    () => Gesture.Simultaneous(panGesture, pinchGesture),
    [panGesture, pinchGesture],
  );

  const worldAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: camX.get() },
      { translateY: camY.get() },
      { scale: camScale.get() },
    ],
  }));

  const handleFloorPress = useCallback(
    (event: GestureResponderEvent) => {
      if (disabled || !onTapFloor) return;
      const input = event.nativeEvent as {
        locationX?: number;
        locationY?: number;
        clientX?: number;
        clientY?: number;
      };
      let wx: number | undefined;
      let wy: number | undefined;

      if (Platform.OS === 'web') {
        const target = event.currentTarget as unknown as {
          getBoundingClientRect?: () => {
            left: number;
            top: number;
            width: number;
            height: number;
          };
        } | null;
        if (
          target &&
          typeof target.getBoundingClientRect === 'function' &&
          Number.isFinite(input.clientX) &&
          Number.isFinite(input.clientY)
        ) {
          const rect = target.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            wx = ((input.clientX! - rect.left) / rect.width) * worldWidth;
            wy = ((input.clientY! - rect.top) / rect.height) * worldHeight;
          }
        }
      }

      if (wx === undefined || wy === undefined) {
        if (Number.isFinite(input.locationX) && Number.isFinite(input.locationY)) {
          wx = input.locationX!;
          wy = input.locationY!;
        }
      }

      if (wx !== undefined && wy !== undefined && Number.isFinite(wx) && Number.isFinite(wy)) {
        onTapFloor({
          x: Math.min(worldWidth, Math.max(0, wx)),
          y: Math.min(worldHeight, Math.max(0, wy)),
        });
      }
    },
    [disabled, onTapFloor, worldWidth, worldHeight],
  );

  const adjustZoomBy = useCallback(
    (factor: number) => {
      if (disabled || viewport.width <= 0 || viewport.height <= 0) return;
      selectHaptic();
      setMode('free');
      const curScale = camScale.get();
      const nextScale = Math.min(scales.max, Math.max(scales.min, curScale * factor));
      const cx = viewport.width / 2;
      const cy = viewport.height / 2;
      const curX = camX.get();
      const curY = camY.get();
      const wx = (cx - worldWidth / 2 - curX) / curScale + worldWidth / 2;
      const wy = (cy - worldHeight / 2 - curY) / curScale + worldHeight / 2;
      const rawX = cx - worldWidth / 2 - (wx - worldWidth / 2) * nextScale;
      const rawY = cy - worldHeight / 2 - (wy - worldHeight / 2) * nextScale;
      const clamped = clampTranslationWorklet(
        rawX,
        rawY,
        nextScale,
        viewport.width,
        viewport.height,
        worldWidth,
        worldHeight,
      );
      if (reducedMotion) {
        camScale.set(nextScale);
        camX.set(clamped.x);
        camY.set(clamped.y);
      } else {
        const cfg = { duration: 180, easing: Easing.out(Easing.quad) };
        camScale.set(withTiming(nextScale, cfg));
        camX.set(withTiming(clamped.x, cfg));
        camY.set(withTiming(clamped.y, cfg));
      }
    },
    [
      disabled,
      viewport.width,
      viewport.height,
      scales.max,
      scales.min,
      worldWidth,
      worldHeight,
      reducedMotion,
      camScale,
      camX,
      camY,
    ],
  );

  const webWheelProps =
    Platform.OS === 'web'
      ? ({
          onWheel: (e: { deltaY?: number; preventDefault?: () => void }) => {
            if (typeof e.deltaY === 'number' && Math.abs(e.deltaY) > 0) {
              e.preventDefault?.();
              adjustZoomBy(e.deltaY < 0 ? 1.14 : 0.88);
            }
          },
        } as Record<string, unknown>)
      : undefined;

  const pillBg = night ? 'rgba(20, 26, 38, 0.84)' : 'rgba(255, 249, 236, 0.92)';
  const pillBorder = night ? 'rgba(229, 196, 132, 0.32)' : '#D5BD94';
  const pillInk = night ? '#F4E8CD' : '#5D462F';

  return (
    <View
      style={styles.viewport}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width > 0 && height > 0) {
          setViewport((prev) =>
            Math.abs(prev.width - width) < 0.5 && Math.abs(prev.height - height) < 0.5
              ? prev
              : { width, height },
          );
        }
      }}
      {...webWheelProps}
    >
      <GestureDetector gesture={composedGesture}>
        <View collapsable={false} style={styles.gestureStage}>
          <Animated.View
            style={[
              {
                position: 'absolute',
                left: 0,
                top: 0,
                width: worldWidth,
                height: worldHeight,
              },
              worldAnimatedStyle,
            ]}
          >
            <Pressable
              accessibilityLabel="屋内地板，点击走动"
              onPress={handleFloorPress}
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width: worldWidth,
                height: worldHeight,
                zIndex: 0,
              }}
            />
            {children}
          </Animated.View>
        </View>
      </GestureDetector>

      {/* Camera controls: Follow hero / Full-house overview + compact zoom buttons */}
      <View pointerEvents="box-none" style={styles.controlsBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={mode === 'overview' ? '切回跟随视角' : '切换全屋总览'}
          disabled={disabled}
          onPress={() => {
            selectHaptic();
            setMode((prev) => (prev === 'overview' ? 'follow' : 'overview'));
          }}
          style={[styles.pillButton, { backgroundColor: pillBg, borderColor: pillBorder }]}
        >
          <Ionicons
            name={mode === 'overview' ? 'locate-outline' : 'scan-outline'}
            size={14}
            color={pillInk}
          />
          <Text style={[styles.pillLabel, { color: pillInk }]}>
            {mode === 'overview' ? '跟随主角' : '全屋总览'}
          </Text>
        </Pressable>

        {mode === 'free' ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="视角回到主角"
            disabled={disabled}
            onPress={() => {
              selectHaptic();
              setMode('follow');
            }}
            style={[
              styles.pillButton,
              {
                backgroundColor: night ? '#D9B675' : '#6D8655',
                borderColor: night ? '#F1D499' : '#546B3F',
              },
            ]}
          >
            <Ionicons name="navigate-circle-outline" size={14} color={night ? '#35230E' : '#FFFDF6'} />
            <Text style={[styles.pillLabel, { color: night ? '#35230E' : '#FFFDF6' }]}>
              居中跟随
            </Text>
          </Pressable>
        ) : null}

        <View style={[styles.zoomGroup, { backgroundColor: pillBg, borderColor: pillBorder }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="放大屋内画面"
            disabled={disabled}
            onPress={() => adjustZoomBy(1.22)}
            style={styles.zoomBtn}
          >
            <Ionicons name="add" size={15} color={pillInk} />
          </Pressable>
          <View style={[styles.zoomDivider, { backgroundColor: pillBorder }]} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="缩小屋内画面"
            disabled={disabled}
            onPress={() => adjustZoomBy(0.82)}
            style={styles.zoomBtn}
          >
            <Ionicons name="remove" size={15} color={pillInk} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  viewport: {
    flex: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  gestureStage: {
    flex: 1,
    overflow: 'hidden',
  },
  controlsBar: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    zIndex: 40,
  },
  pillButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 99,
    borderWidth: 1.2,
    shadowColor: '#2B1B0E',
    shadowOpacity: 0.18,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  pillLabel: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  zoomGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 99,
    borderWidth: 1.2,
    overflow: 'hidden',
    shadowColor: '#2B1B0E',
    shadowOpacity: 0.18,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  zoomBtn: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomDivider: {
    width: 1,
    height: 16,
  },
});
