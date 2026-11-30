import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type PropsWithChildren,
} from "react";
import { StyleSheet } from "react-native";
import { useColorScheme } from "nativewind";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import { useSettings } from "@/store/useSettings";
import {
  createElevatedColorScheme,
  generatePrismColorScheme,
  type ColorStyle,
  type PrismColorScheme,
  type ThemeBrightness,
} from "@/theme/hct";
import {
  DEFAULT_PRIMARY_COLOR,
  DEFAULT_TEXT_SCALE,
  nextSurfaceLevel,
  resolveSurfaceColor,
  type LiquidGlassMode,
  type SurfaceLevel,
  type TabAnimationMode,
} from "@/theme/prismTokens";
import { renderQuality } from "@/utils/renderQuality";

export interface PrismThemeValue {
  brightness: ThemeBrightness;
  isDark: boolean;
  primaryColor: string;
  colorStyle: ColorStyle;
  pureBlack: boolean;
  floatingNavBar: boolean;
  tabAnimation: TabAnimationMode;
  liquidGlassMode: LiquidGlassMode;
  textScale: number;
  useLegacyBackdrop: boolean;
  colorScheme: PrismColorScheme;
  elevatedColorScheme: PrismColorScheme;
}

const DEFAULT_LIGHT_SCHEME = generatePrismColorScheme({
  seedColor: DEFAULT_PRIMARY_COLOR,
  brightness: "light",
  style: "vivid",
  pureBlack: false,
});

const PrismThemeContext = createContext<PrismThemeValue>({
  brightness: "light",
  isDark: false,
  primaryColor: DEFAULT_PRIMARY_COLOR,
  colorStyle: "vivid",
  pureBlack: false,
  floatingNavBar: true,
  tabAnimation: "slide",
  liquidGlassMode: "ultra",
  textScale: DEFAULT_TEXT_SCALE,
  useLegacyBackdrop: false,
  colorScheme: DEFAULT_LIGHT_SCHEME,
  elevatedColorScheme: DEFAULT_LIGHT_SCHEME,
});

const SurfaceLevelContext = createContext<SurfaceLevel>("page");

export function SurfaceScope({
  level,
  children,
}: PropsWithChildren<{ level: SurfaceLevel }>) {
  return (
    <SurfaceLevelContext.Provider value={level}>
      {children}
    </SurfaceLevelContext.Provider>
  );
}

/**
 * 深色模式下 Bottom Sheet / 模态浮层内容整体抬升一个明度阶梯，
 * 确保在默认深色及 Pure Black 背景上仍保持清晰的层次感。
 */
export function ElevatedSurfaceTheme({ children }: PropsWithChildren) {
  const parent = useContext(PrismThemeContext);
  const elevatedValue = useMemo<PrismThemeValue>(
    () => ({
      ...parent,
      colorScheme: parent.elevatedColorScheme,
    }),
    [parent],
  );
  return (
    <PrismThemeContext.Provider value={elevatedValue}>
      <SurfaceScope level="page">{children}</SurfaceScope>
    </PrismThemeContext.Provider>
  );
}

export function PrismThemeProvider({ children }: PropsWithChildren) {
  const { colorScheme: nativewindScheme } = useColorScheme();
  const brightness: ThemeBrightness =
    nativewindScheme === "light" ? "light" : "dark";
  const primaryColor = useSettings((s) => s.primaryColor);
  const colorStyle = useSettings((s) => s.colorStyle);
  const pureBlack = useSettings((s) => s.pureBlack);
  const floatingNavBar = useSettings((s) => s.floatingNavBar);
  const tabAnimation = useSettings((s) => s.tabAnimation);
  const liquidGlassMode = useSettings((s) => s.liquidGlassMode);
  const textScale = useSettings((s) => s.textScale);
  const useLegacyBackdrop = useSettings((s) => s.useLegacyBackdrop);

  const colorScheme = useMemo(
    () =>
      generatePrismColorScheme({
        seedColor: primaryColor,
        brightness,
        style: colorStyle,
        pureBlack,
      }),
    [primaryColor, brightness, colorStyle, pureBlack],
  );

  const elevatedColorScheme = useMemo(
    () => createElevatedColorScheme(colorScheme),
    [colorScheme],
  );

  const value = useMemo<PrismThemeValue>(
    () => ({
      brightness,
      isDark: brightness === "dark",
      primaryColor,
      colorStyle,
      pureBlack,
      floatingNavBar,
      tabAnimation,
      liquidGlassMode,
      textScale,
      useLegacyBackdrop,
      colorScheme,
      elevatedColorScheme,
    }),
    [
      brightness,
      primaryColor,
      colorStyle,
      pureBlack,
      floatingNavBar,
      tabAnimation,
      liquidGlassMode,
      textScale,
      useLegacyBackdrop,
      colorScheme,
      elevatedColorScheme,
    ],
  );

  return (
    <PrismThemeContext.Provider value={value}>
      <SurfaceScope level="page">{children}</SurfaceScope>
    </PrismThemeContext.Provider>
  );
}

export function usePrismTheme(): PrismThemeValue {
  return useContext(PrismThemeContext);
}

export function useSurfaceLevel(): SurfaceLevel {
  return useContext(SurfaceLevelContext);
}

export function useRaisedSurfaceLevel(): SurfaceLevel {
  return nextSurfaceLevel(useContext(SurfaceLevelContext));
}

export function useSurfaceColor(level?: SurfaceLevel): string {
  const { colorScheme } = useContext(PrismThemeContext);
  const currentLevel = useContext(SurfaceLevelContext);
  return resolveSurfaceColor(colorScheme, level ?? currentLevel);
}

export function useScaledFont(baseSize: number): number {
  const { textScale } = useContext(PrismThemeContext);
  return Math.round(baseSize * textScale * 10) / 10;
}

/**
 * 主题/纯黑/主色切换时的轻量 UI 线程淡出遮罩，避免色调突变生硬。
 */
export function ThemeCrossFade() {
  const { brightness, pureBlack, primaryColor, colorStyle, colorScheme } =
    usePrismTheme();
  const quality = useSettings((s) => s.renderQuality);
  const reducedMotion = useReducedMotion();
  const canAnimate = !reducedMotion && renderQuality(quality).idleAnimation;

  const signature = `${brightness}:${pureBlack ? 1 : 0}:${primaryColor}:${colorStyle}`;
  const pageSurface = resolveSurfaceColor(colorScheme, "page");

  const prevThemeRef = useRef<{
    signature: string;
    surface: string;
  } | null>(null);

  const veilOpacity = useSharedValue(0);
  const veilColor = useSharedValue("transparent");

  useEffect(() => {
    if (!prevThemeRef.current) {
      prevThemeRef.current = { signature, surface: pageSurface };
      return;
    }
    if (prevThemeRef.current.signature === signature) return;
    const fromSurface = prevThemeRef.current.surface;
    prevThemeRef.current = { signature, surface: pageSurface };
    if (!canAnimate) return;
    veilColor.set(fromSurface);
    veilOpacity.set(0.45);
    veilOpacity.set(
      withTiming(0, {
        duration: 240,
        easing: Easing.out(Easing.cubic),
      }),
    );
  }, [signature, pageSurface, canAnimate, veilColor, veilOpacity]);

  useEffect(
    () => () => {
      cancelAnimation(veilOpacity);
    },
    [veilOpacity],
  );

  const veilStyle = useAnimatedStyle(() => ({
    opacity: veilOpacity.get(),
    backgroundColor: veilColor.get(),
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, veilStyle]}
    />
  );
}
