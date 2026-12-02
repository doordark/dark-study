import { rgba } from "@/theme/hct";
import Ionicons from "@expo/vector-icons/Ionicons";
import { usePathname, useRouter } from "expo-router";
import React, { type ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { WhaleAvatar } from "@/components/WhaleAvatar";
import { reportWhaleDockOrigin } from "@/components/WhaleSummonFX";
import { PrismLiquidGlass, getDockBottomClearance } from "@/components/prism";
import { useMainTabChromeVisible } from "@/hooks/useMainTabChrome";
import { useAssistantUi, type OrbEdge } from "@/store/useAssistantUi";
import { useDesktopPet } from "@/store/useDesktopPet";
import { useWhaleMemory } from "@/store/useWhaleMemory";
import { useWhalePet } from "@/store/useWhalePet";
import { usePrismTheme } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import { tapHaptic } from "@/utils/haptics";

const ORB_SIZE = 54;
const EDGE_MARGIN = 14;
const SNAP_SPRING = { damping: 22, stiffness: 280, mass: 0.85 } as const;
const PRESS_SPRING = { damping: 18, stiffness: 320, mass: 0.7 } as const;

function clamp(value: number, min: number, max: number): number {
  "worklet";
  return Math.max(min, Math.min(max, value));
}

/**
 * 全局可拖动助手悬浮球（替代原底栏「助手」入口）：
 * - 仅在主 Tab 页展示，松手后轻柔吸附至左右屏边缘并避开状态栏与底部导航栏；
 * - 当应用内桌宠（WhalePet）可见时自动让位隐藏，由桌宠直接接管助手入口。
 */
export function AssistantFloatingOrb() {
  const router = useRouter();
  const pathname = usePathname();
  const showChrome = useMainTabChromeVisible();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const { colorScheme, floatingNavBar, isDark, liquidGlassMode } = usePrismTheme();

  const whaleActive = useWhaleMemory((s) => s.active);
  const petVisible = useWhalePet((s) => s.visible);
  const desktopPetVisible = useDesktopPet((s) => s.running && s.visible);
  const orbEdge = useAssistantUi((s) => s.orbEdge);
  const orbNormY = useAssistantUi((s) => s.orbNormY);
  const setOrbPosition = useAssistantUi((s) => s.setOrbPosition);
  const setLaunchOrigin = useAssistantUi((s) => s.setLaunchOrigin);

  const [keyboardVisible, setKeyboardVisible] = useState(false);

  useEffect(() => {
    const showEvent =
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent =
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const subShow = Keyboard.addListener(showEvent, () =>
      setKeyboardVisible(true),
    );
    const subHide = Keyboard.addListener(hideEvent, () =>
      setKeyboardVisible(false),
    );
    return () => {
      subShow.remove();
      subHide.remove();
    };
  }, []);

  const dockClearance = getDockBottomClearance(floatingNavBar, insets.bottom);
  const minX = EDGE_MARGIN;
  const maxX = Math.max(EDGE_MARGIN, width - ORB_SIZE - EDGE_MARGIN);
  const minY = insets.top + 56;
  const maxY = Math.max(minY, height - dockClearance - ORB_SIZE - 14);
  const spanY = Math.max(1, maxY - minY);

  const targetX = orbEdge === "left" ? minX : maxX;
  const targetY = clamp(minY + orbNormY * spanY, minY, maxY);

  const orbX = useSharedValue(targetX);
  const orbY = useSharedValue(targetY);
  const orbScale = useSharedValue(1);
  const dragStartX = useSharedValue(targetX);
  const dragStartY = useSharedValue(targetY);
  const isDraggingSV = useSharedValue(0);

  const minXSV = useSharedValue(minX);
  const maxXSV = useSharedValue(maxX);
  const minYSV = useSharedValue(minY);
  const maxYSV = useSharedValue(maxY);
  const widthSV = useSharedValue(width);
  const reducedSV = useSharedValue(Boolean(reducedMotion));

  const orbRef = useRef<ComponentRef<typeof View> | null>(null);

  useEffect(() => {
    minXSV.set(minX);
    maxXSV.set(maxX);
    minYSV.set(minY);
    maxYSV.set(maxY);
    widthSV.set(width);
    reducedSV.set(Boolean(reducedMotion));
  }, [
    minX,
    maxX,
    minY,
    maxY,
    width,
    reducedMotion,
    minXSV,
    maxXSV,
    minYSV,
    maxYSV,
    widthSV,
    reducedSV,
  ]);

  useEffect(() => {
    if (isDraggingSV.get() === 1) return;
    if (reducedMotion) {
      orbX.set(targetX);
      orbY.set(targetY);
    } else {
      orbX.set(withSpring(targetX, SNAP_SPRING));
      orbY.set(withSpring(targetY, SNAP_SPRING));
    }
  }, [targetX, targetY, reducedMotion, orbX, orbY, isDraggingSV]);

  useEffect(
    () => () => {
      cancelAnimation(orbX);
      cancelAnimation(orbY);
      cancelAnimation(orbScale);
    },
    [orbX, orbY, orbScale],
  );

  const persistOrbPosition = useCallback(
    (edge: OrbEdge, finalY: number) => {
      const nextNorm = Math.max(0, Math.min(1, (finalY - minY) / spanY));
      setOrbPosition(edge, nextNorm);
    },
    [minY, spanY, setOrbPosition],
  );

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(6)
        .onBegin(() => {
          "worklet";
          if (!reducedSV.get()) {
            orbScale.set(withSpring(1.06, PRESS_SPRING));
          }
        })
        .onStart(() => {
          "worklet";
          isDraggingSV.set(1);
          dragStartX.set(orbX.get());
          dragStartY.set(orbY.get());
        })
        .onUpdate((e) => {
          "worklet";
          orbX.set(clamp(dragStartX.get() + e.translationX, minXSV.get(), maxXSV.get()));
          orbY.set(clamp(dragStartY.get() + e.translationY, minYSV.get(), maxYSV.get()));
        })
        .onEnd((e) => {
          "worklet";
          isDraggingSV.set(0);
          const projectedCenterX =
            orbX.get() + ORB_SIZE / 2 + e.velocityX * 0.08;
          const edge: OrbEdge =
            projectedCenterX < widthSV.get() / 2 ? "left" : "right";
          const snapX = edge === "left" ? minXSV.get() : maxXSV.get();
          const clampedY = clamp(
            orbY.get() + e.velocityY * 0.03,
            minYSV.get(),
            maxYSV.get(),
          );
          if (reducedSV.get()) {
            orbX.set(snapX);
            orbY.set(clampedY);
          } else {
            orbX.set(withSpring(snapX, SNAP_SPRING));
            orbY.set(withSpring(clampedY, SNAP_SPRING));
          }
          runOnJS(persistOrbPosition)(edge, clampedY);
        })
        .onFinalize(() => {
          "worklet";
          isDraggingSV.set(0);
          if (reducedSV.get()) {
            orbScale.set(1);
          } else {
            orbScale.set(withSpring(1, PRESS_SPRING));
          }
        }),
    [
      reducedSV,
      orbScale,
      isDraggingSV,
      dragStartX,
      dragStartY,
      orbX,
      orbY,
      minXSV,
      maxXSV,
      minYSV,
      maxYSV,
      widthSV,
      persistOrbPosition,
    ],
  );

  const handlePress = useCallback(() => {
    if (isDraggingSV.get() === 1) return;
    tapHaptic();
    const fallbackX = orbX.get() + ORB_SIZE / 2;
    const fallbackY = orbY.get() + ORB_SIZE / 2;
    const node = orbRef.current;
    if (node) {
      node.measureInWindow((x, y, w, h) => {
        const cx = w > 0 ? x + w / 2 : fallbackX;
        const cy = h > 0 ? y + h / 2 : fallbackY;
        const size = w > 0 ? Math.max(w, h) : ORB_SIZE;
        setLaunchOrigin({ x: cx, y: cy, size, seq: Date.now() });
        reportWhaleDockOrigin({ x: cx, y: cy });
        router.push("/assistant");
      });
      return;
    }
    setLaunchOrigin({ x: fallbackX, y: fallbackY, size: ORB_SIZE, seq: Date.now() });
    reportWhaleDockOrigin({ x: fallbackX, y: fallbackY });
    router.push("/assistant");
  }, [isDraggingSV, orbX, orbY, router, setLaunchOrigin]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: orbX.get() },
      { translateY: orbY.get() },
      { scale: orbScale.get() },
    ],
  }));

  // 桌宠可见/激活时严格让位隐藏；非主 Tab 页或键盘弹起时隐藏
  const whalePetTakingOver = petVisible && !desktopPetVisible;
  if (!showChrome || whalePetTakingOver || keyboardVisible) {
    return null;
  }

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <GestureDetector gesture={panGesture}>
        <Animated.View
          style={[styles.orbWrap, animStyle]}
        >
          <PrismLiquidGlass
            pointerEvents="none"
            preset="pill"
            radius={AppCorner.full}
            shadow="dock"
            style={StyleSheet.absoluteFill}
          />
          {whaleActive && liquidGlassMode !== "none" ? (
            <View pointerEvents="none" style={[
              StyleSheet.absoluteFill,
              { borderRadius: AppCorner.full, borderWidth: 1,
                borderColor: rgba("#FFFFFF", isDark ? 0.22 : 0.86),
                boxShadow: [{
                  inset: true, offsetX: 0, offsetY: 0, blurRadius: 4,
                  color: rgba(colorScheme.primary, isDark ? 0.14 : 0.08),
                }],
              },
            ]} />
          ) : null}
          <View ref={orbRef} collapsable={false} style={StyleSheet.absoluteFill}>
            <Pressable
              onPress={handlePress}
              onPressIn={() => {
                if (!reducedMotion) {
                  orbScale.set(withSpring(0.92, PRESS_SPRING));
                }
              }}
              onPressOut={() => {
                if (!reducedMotion) {
                  orbScale.set(withSpring(1, PRESS_SPRING));
                }
              }}
              accessibilityRole="button"
              accessibilityLabel={whaleActive ? "打开大肥鱼助手" : "打开课程表助手"}
              style={styles.orbBtn}
            >
              {whaleActive ? (
                <WhaleAvatar size={48} variant="orb" active={pathname === "/"} />
              ) : (
                <Ionicons
                  name="chatbubble-ellipses-outline"
                  size={23}
                  color={colorScheme.primary}
                />
              )}
            </Pressable>
          </View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  orbWrap: {
    position: "absolute",
    top: 0,
    left: 0,
    width: ORB_SIZE,
    height: ORB_SIZE,
    borderRadius: AppCorner.full,
    zIndex: 35,
  },
  orbBtn: {
    width: ORB_SIZE,
    height: ORB_SIZE,
    borderRadius: AppCorner.full,
    alignItems: "center",
    justifyContent: "center",
  },
});
