import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type PropsWithChildren,
} from "react";
import { AccessibilityInfo, StyleSheet } from "react-native";
import { useColorScheme } from "nativewind";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import {
  captureNativeThemeCrossFade,
  revealNativeThemeCrossFade,
  supportsNativeThemeCrossFade,
} from "@/components/LiquidGlassNative";
import type { BackgroundMode } from "@/constants/backgrounds";
import { useSettings } from "@/store/useSettings";
import {
  createElevatedColorScheme,
  generatePrismColorScheme,
  resolveEffectiveColorStyle,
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
import { appRenderQuality } from "@/utils/renderQuality";

export interface PrismThemeValue {
  brightness: ThemeBrightness;
  isDark: boolean;
  primaryColor: string;
  colorStyle: ColorStyle;
  effectiveColorStyle: ColorStyle;
  backgroundMode: BackgroundMode;
  floatingNavBar: boolean;
  tabAnimation: TabAnimationMode;
  liquidGlassMode: LiquidGlassMode;
  minimalMode: boolean;
  textScale: number;
  useLegacyBackdrop: boolean;
  colorScheme: PrismColorScheme;
  elevatedColorScheme: PrismColorScheme;
}

const DEFAULT_LIGHT_SCHEME = generatePrismColorScheme({
  seedColor: DEFAULT_PRIMARY_COLOR,
  brightness: "light",
  style: "vivid",
});

const PrismThemeContext = createContext<PrismThemeValue>({
  brightness: "light",
  isDark: false,
  primaryColor: DEFAULT_PRIMARY_COLOR,
  colorStyle: "vivid",
  effectiveColorStyle: "vivid",
  backgroundMode: "gradient",
  floatingNavBar: true,
  tabAnimation: "slide",
  liquidGlassMode: "ultra",
  minimalMode: false,
  textScale: DEFAULT_TEXT_SCALE,
  useLegacyBackdrop: false,
  colorScheme: DEFAULT_LIGHT_SCHEME,
  elevatedColorScheme: DEFAULT_LIGHT_SCHEME,
});

const SheetScopeContext = createContext(false);

export function SheetScope({ inSheet = true, children }: PropsWithChildren<{ inSheet?: boolean }>) {
  return <SheetScopeContext.Provider value={inSheet}>{children}</SheetScopeContext.Provider>;
}

export function useIsInSheet() {
  return useContext(SheetScopeContext);
}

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
 * 确保在默认深色 背景上仍保持清晰的层次感。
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
  const backgroundMode = useSettings((s) => s.backgroundMode);
  const effectiveColorStyle = resolveEffectiveColorStyle(backgroundMode, colorStyle);
  const floatingNavBar = useSettings((s) => s.floatingNavBar);
  const tabAnimation = useSettings((s) => s.tabAnimation);
  const liquidGlassMode = useSettings((s) => s.liquidGlassMode);
  const minimalMode = useSettings((s) => s.minimalMode);
  const textScale = useSettings((s) => s.textScale);
  const useLegacyBackdrop = false;

  const colorScheme = useMemo(
    () =>
      generatePrismColorScheme({
        seedColor: primaryColor,
        brightness,
        style: effectiveColorStyle,
      }),
    [primaryColor, brightness, effectiveColorStyle],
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
      effectiveColorStyle,
      backgroundMode,
      floatingNavBar,
      tabAnimation,
      liquidGlassMode,
      minimalMode,
      textScale,
      useLegacyBackdrop,
      colorScheme,
      elevatedColorScheme,
    }),
    [
      brightness,
      primaryColor,
      colorStyle,
      effectiveColorStyle,
      backgroundMode,
      floatingNavBar,
      tabAnimation,
      liquidGlassMode,
      minimalMode,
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

let lastNativeCrossFadeAt = 0;
let crossFadeSeq = 0;
let pendingChanges: (() => void)[] = [];
let capturing = false;

export function runThemeCrossFade(apply: () => void, durationMs = 220): void {
  if (!supportsNativeThemeCrossFade()) {
    apply();
    return;
  }
  pendingChanges.push(apply);
  crossFadeSeq += 1;
  if (capturing) return;
  capturing = true;
  void (async () => {
    const reduced = await AccessibilityInfo.isReduceMotionEnabled().catch(() => false);
    const captured = !reduced && await captureNativeThemeCrossFade();
    const changes = pendingChanges;
    const revealSequence = crossFadeSeq;
    pendingChanges = [];
    capturing = false;
    if (captured) lastNativeCrossFadeAt = Date.now();
    try {
      for (const change of changes) change();
    } finally {
      if (captured) {
        // Let the updated React tree reach the native renderer before uncovering it.
        requestAnimationFrame(() => requestAnimationFrame(() => {
          if (revealSequence === crossFadeSeq) void revealNativeThemeCrossFade(durationMs);
        }));
      } else if (revealSequence === crossFadeSeq) {
        void revealNativeThemeCrossFade(durationMs);
      }
    }
  })();
}

/**
 * 主题/主色切换时的轻量 UI 线程淡出遮罩（原生快照不可用时的兜底）。
 */
export function ThemeCrossFade() {
  const { brightness, primaryColor, effectiveColorStyle, backgroundMode, colorScheme, liquidGlassMode, minimalMode } =
    usePrismTheme();
  const backgroundTint = useSettings((s) => s.backgroundTint);
  const backgroundImage = useSettings((s) => s.backgroundImage);
  const reducedMotion = useReducedMotion();
  const canAnimate = !reducedMotion && appRenderQuality(liquidGlassMode).idleAnimation;

  const backgroundKey = backgroundMode === "gradient" ? backgroundTint : backgroundMode === "image" ? backgroundImage : "";
  const signature = `${brightness}:${primaryColor}:${effectiveColorStyle}:${backgroundMode}:${backgroundKey}:${liquidGlassMode}:${minimalMode}`;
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
    if (!canAnimate || Date.now() - lastNativeCrossFadeAt < 400) return;
    veilColor.set(fromSurface);
    veilOpacity.set(0.18);
    veilOpacity.set(
      withTiming(0, {
        duration: 180,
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
