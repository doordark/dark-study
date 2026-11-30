import { router } from "expo-router";
import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { BackHandler, StyleSheet, View, useWindowDimensions } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import { readFreshLaunchOrigin, useAssistantUi } from "@/store/useAssistantUi";

const EXPAND_SPRING = { damping: 26, stiffness: 255, mass: 0.85 } as const;

const AssistantExitContext = createContext<(() => void) | undefined>(undefined);

/** 获取当前原点过渡容器提供的平滑收起返回函数 */
export function useAssistantOriginExit(): (() => void) | undefined {
  return useContext(AssistantExitContext);
}

export interface AssistantOriginTransitionProps {
  children: React.ReactNode;
}

/**
 * 助手二级页原点放大（Origin-Expand）过渡容器：
 * 读取点击悬浮球/桌宠时记录的窗口坐标与直径，进场时从球体中心平滑放大铺满全屏，
 * 点击返回按钮或系统返回键时反向收缩/柔淡回落。
 */
export function AssistantOriginTransition({
  children,
}: AssistantOriginTransitionProps) {
  const { width, height } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const clearLaunchOrigin = useAssistantUi((s) => s.clearLaunchOrigin);

  const [validOrigin] = useState(() => readFreshLaunchOrigin());

  const minDim = Math.max(1, Math.min(width, height));
  const initialDx = validOrigin ? validOrigin.x - width / 2 : 0;
  const initialDy = validOrigin ? validOrigin.y - height / 2 : 28;
  const initialScale = validOrigin
    ? Math.max(0.14, Math.min(0.32, validOrigin.size / minDim))
    : 0.94;

  const dxSV = useSharedValue(initialDx);
  const dySV = useSharedValue(initialDy);
  const startScaleSV = useSharedValue(initialScale);
  const hasOriginSV = useSharedValue(validOrigin ? 1 : 0);
  const isExitingSV = useSharedValue(0);
  const progress = useSharedValue(reducedMotion ? 1 : 0);

  useEffect(() => {
    dxSV.set(initialDx);
    dySV.set(initialDy);
    startScaleSV.set(initialScale);
    hasOriginSV.set(validOrigin ? 1 : 0);
  }, [
    initialDx,
    initialDy,
    initialScale,
    validOrigin,
    dxSV,
    dySV,
    startScaleSV,
    hasOriginSV,
  ]);

  useEffect(() => {
    if (reducedMotion) {
      progress.set(1);
      return;
    }
    progress.set(0);
    progress.set(withSpring(1, EXPAND_SPRING));
    return () => {
      cancelAnimation(progress);
    };
  }, [reducedMotion, progress]);

  const finishBack = useCallback(() => {
    clearLaunchOrigin();
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/");
    }
  }, [clearLaunchOrigin]);

  const requestExit = useCallback(() => {
    if (isExitingSV.get() === 1) return;
    isExitingSV.set(1);
    if (reducedMotion) {
      finishBack();
      return;
    }
    progress.set(
      withTiming(
        0,
        { duration: 220, easing: Easing.in(Easing.cubic) },
        (finished) => {
          if (finished) runOnJS(finishBack)();
        },
      ),
    );
  }, [isExitingSV, reducedMotion, progress, finishBack]);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      requestExit();
      return true;
    });
    return () => sub.remove();
  }, [requestExit]);

  const containerStyle = useAnimatedStyle(() => {
    const p = progress.get();
    const inv = 1 - p;
    const s = startScaleSV.get() + (1 - startScaleSV.get()) * p;
    const radius = hasOriginSV.get() === 1 && p < 0.985 ? Math.round(inv * 140) : 0;
    return {
      opacity: Math.max(0, Math.min(1, 0.22 + p * 1.1)),
      borderRadius: radius,
      transform: [
        { translateX: dxSV.get() * inv },
        { translateY: dySV.get() * inv },
        { scale: s },
      ],
    };
  });

  return (
    <AssistantExitContext.Provider value={requestExit}>
      <View style={styles.root}>
        <Animated.View style={[styles.surface, containerStyle]}>
          {children}
        </Animated.View>
      </View>
    </AssistantExitContext.Provider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "transparent",
  },
  surface: {
    flex: 1,
    overflow: "hidden",
  },
});
