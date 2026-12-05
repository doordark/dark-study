import { BlurView } from "expo-blur";
import React, { useMemo } from "react";
import {
  Platform,
  type StyleProp,
  StyleSheet,
  View,
  type ViewProps,
  type ViewStyle,
} from "react-native";
import Animated, {
  type SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
} from "react-native-reanimated";

import {
  NativeLiquidGlassView,
  supportsNativeLiquidGlassPause,
  type NativeLiquidGlassViewProps,
} from "@/components/LiquidGlassNative";
import {
  useGlassSamplingHidden,
  useGlassSamplingPaused,
  useGlassTarget,
  useGlassTargetId,
} from "@/components/prism/GlassTargetContext";
import {
  resolvePrismGlassStyle,
  type PrismGlassPreset,
} from "@/components/prism/prismGlassStyles";
import { useReducedTransparency } from "@/hooks/useReducedTransparency";
import { rgba, type PrismColorScheme } from "@/theme/hct";
import { SurfaceScope, useIsInSheet, usePrismTheme, useSurfaceLevel } from "@/theme/PrismThemeProvider";
import {
  AppCorner,
  floatingSurfaceLevel,
  nextSurfaceLevel,
  PrismShadows,
  resolveSurfaceColor,
  type LiquidGlassMode,
  type SurfaceLevel,
} from "@/theme/prismTokens";

export interface PrismLiquidGlassGlow {
  x: number;
  y: number;
  strength: number;
  reach?: number;
  wash?: number;
}

export interface PrismLiquidGlassProps extends ViewProps {
  preset?: PrismGlassPreset;
  radius?: number;
  mode?: LiquidGlassMode;
  refreshToken?: number;
  tintColor?: string;
  /** Keeps a clear shell highlight while the selection tint fades out. */
  clearLens?: boolean;
  lensLift?: SharedValue<number>;
  shadow?: "none" | "dock" | "menu" | "card";
  pressed?: boolean;
  glow?: PrismLiquidGlassGlow;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}

const isAndroid = Platform.OS === "android";
const androidVersion = isAndroid ? Number(Platform.Version) : 0;
const AnimatedNativeLiquidGlassView = NativeLiquidGlassView
  ? Animated.createAnimatedComponent(NativeLiquidGlassView)
  : null;

function LiftedNativeLens({
  lift,
  ...props
}: NativeLiquidGlassViewProps & { lift: SharedValue<number> }) {
  const animatedProps = useAnimatedProps(() => ({ lensLift: lift.get() }));
  return AnimatedNativeLiquidGlassView ? (
    <AnimatedNativeLiquidGlassView {...props} animatedProps={animatedProps} />
  ) : null;
}

function LiftedFallbackShell({
  lift,
  children,
}: {
  lift: SharedValue<number>;
  children: React.ReactNode;
}) {
  const animatedStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, Math.max(0, lift.get())),
  }));
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, animatedStyle]}>
      {children}
    </Animated.View>
  );
}

export function usePrismGlassMode(mode?: LiquidGlassMode): LiquidGlassMode {
  const { liquidGlassMode } = usePrismTheme();
  const reduceTransparency = useReducedTransparency();
  return reduceTransparency ? "none" : (mode ?? liquidGlassMode);
}

/** Nested content uses a translucent ink layer over the parent glass. */
export function resolvePrismSurfaceFill(
  scheme: PrismColorScheme,
  level: SurfaceLevel,
  mode: LiquidGlassMode,
) {
  if (mode === "none") return resolveSurfaceColor(scheme, level);
  const dark = scheme.brightness === "dark";
  const strength = level === "inset" ? 1.4 : 1;
  const alpha = dark
    ? (mode === "ultra" ? 0.095 : 0.12)
    : (mode === "ultra" ? 0.065 : 0.085);
  return rgba(scheme.onSurface, alpha * strength);
}

export function usePrismSurfaceFill(level: SurfaceLevel) {
  const { colorScheme, minimalMode } = usePrismTheme();
  const mode = usePrismGlassMode();
  return resolvePrismSurfaceFill(
    colorScheme,
    level,
    minimalMode && mode === "none" ? "standard" : mode,
  );
}

export function resolvePrismNestedFill(
  scheme: PrismColorScheme,
  level: SurfaceLevel,
  mode: LiquidGlassMode,
  { inSheet = false }: { inSheet?: boolean } = {},
) {
  if (mode === "none") return resolveSurfaceColor(scheme, level);
  const dark = scheme.brightness === "dark";
  if (inSheet && level === "card") return rgba("#FFFFFF", dark ? 0.095 : 0.50);
  if (inSheet) return dark ? rgba("#FFFFFF", 0.06) : rgba(scheme.onSurface, 0.045);
  if (dark) return rgba("#FFFFFF", level === "inset" ? 0.11 : 0.08);
  return rgba("#FFFFFF", level === "inset" ? 0.52 : 0.38);
}

export function usePrismNestedFill(level: SurfaceLevel) {
  const { colorScheme, minimalMode } = usePrismTheme();
  const mode = usePrismGlassMode();
  const inSheet = useIsInSheet();
  return resolvePrismNestedFill(
    colorScheme,
    level,
    minimalMode && !inSheet && mode === "none" ? "standard" : mode,
    { inSheet },
  );
}

export function resolvePrismCardFallbackStyle(
  scheme: PrismColorScheme,
  mode: LiquidGlassMode,
  { inSheet = false, level = "card" }: { inSheet?: boolean; level?: SurfaceLevel } = {},
): ViewStyle {
  const dark = scheme.brightness === "dark";
  if (mode === "none") {
    return {
      backgroundColor: resolveSurfaceColor(scheme, level),
    };
  }
  if (inSheet) {
    return {
      backgroundColor: resolvePrismNestedFill(scheme, "card", mode, { inSheet }),
      borderWidth: 1,
      borderColor: rgba("#FFFFFF", dark ? 0.15 : 0.84),
      boxShadow: dark ? undefined : [{
        offsetX: 0, offsetY: 0, blurRadius: 0, spreadDistance: 1,
        color: rgba(scheme.onSurface, 0.05),
      }],
    };
  }
  return {
    backgroundColor: dark
      ? rgba(scheme.surfaceContainer, 0.60)
      : rgba(scheme.surfaceBright, 0.58),
    borderWidth: 1,
    borderColor: rgba("#FFFFFF", dark ? 0.14 : 0.78),
  };
}

export function usePrismCardSurface(glass = true) {
  const { colorScheme, minimalMode } = usePrismTheme();
  const inSheet = useIsInSheet();
  const mode = usePrismGlassMode();
  const target = useGlassTarget();
  const surfaceLevel = useSurfaceLevel();
  const topLevel = surfaceLevel === "page";
  const level = nextSurfaceLevel(surfaceLevel);
  const minimal = Boolean(minimalMode) && glass && topLevel && !inSheet;
  const useGlass = !minimal && glass && topLevel && !inSheet && mode === "ultra" &&
    (Platform.OS === "ios" || (androidVersion >= 31 && !!target));
  const fallbackStyle: ViewStyle = minimal
    ? { backgroundColor: "transparent" }
    : !glass || mode === "none"
      ? resolvePrismCardFallbackStyle(colorScheme, "none", { level })
      : topLevel
        ? resolvePrismCardFallbackStyle(colorScheme, mode, { inSheet, level })
        : { backgroundColor: resolvePrismNestedFill(colorScheme, level, mode, { inSheet }) };

  return { useGlass, minimal, level, fallbackStyle };
}

export function resolvePrismSheetFill(scheme: PrismColorScheme) {
  return scheme.brightness === "dark"
    ? rgba(scheme.darkGlassTint, 0.84)
    : rgba(scheme.surfaceBright, 0.86);
}

function resolveShadowStyle(
  shadow: PrismLiquidGlassProps["shadow"],
  brightness: "light" | "dark",
): ViewStyle | undefined {
  switch (shadow) {
    case "dock":
      return PrismShadows.dock(brightness);
    case "menu":
      return PrismShadows.menu(brightness);
    case "card":
      return PrismShadows.card(brightness);
    case "none":
    default:
      return undefined;
  }
}

/**
 * 统一 FlClash `prism_ui` 液态玻璃组件：
 * - Android 13+：原生双通道 BlurView + `PRISM_LIQUID_GLASS_AGSL` 着色器
 * - Android 12：原生 BlurView + ColorMatrix 鲜艳度降级
 * - iOS：`expo-blur` 系统材质 + 语义色调与高光边线
 * - 无 BlurTarget 时保留主题色玻璃薄层；关闭玻璃时使用实色表面
 */
export function PrismLiquidGlass({
  preset = "regular",
  radius = AppCorner.xl,
  mode,
  refreshToken,
  tintColor,
  clearLens = false,
  lensLift,
  shadow = "none",
  pressed = false,
  glow,
  style,
  contentStyle,
  children,
  ...rest
}: PrismLiquidGlassProps) {
  const { brightness, isDark, colorScheme } = usePrismTheme();
  const glassTarget = useGlassTarget();
  const glassTargetId = useGlassTargetId();
  const samplingPaused = useGlassSamplingPaused();
  const samplingHidden = useGlassSamplingHidden();

  const effectiveMode = usePrismGlassMode(mode);

  const resolved = useMemo(
    () => resolvePrismGlassStyle(preset, colorScheme, effectiveMode, tintColor, clearLens),
    [preset, colorScheme, effectiveMode, tintColor, clearLens],
  );

  const isLens = preset === "lens";
  const canUseNativeAndroid =
    resolved.enabled &&
    isAndroid &&
    !!NativeLiquidGlassView &&
    (isLens ? androidVersion >= 33 : androidVersion >= 31 && !!glassTarget);

  const canUseFallbackBlur =
    resolved.enabled && !isLens &&
    (!isAndroid || (androidVersion >= 31 && !!glassTarget));

  const floatingLevel = floatingSurfaceLevel(brightness);
  const fallbackFill = useMemo(() => {
    if (resolved.enabled && preset === "sheet") return resolvePrismSheetFill(colorScheme);
    if (resolved.enabled && preset === "card") {
      return resolvePrismCardFallbackStyle(colorScheme, effectiveMode).backgroundColor;
    }
    if (preset === "lens") {
      if (clearLens) return rgba("#FFFFFF", isDark ? 0.06 : 0.12);
      return rgba(colorScheme.onSurface, isDark ? 0.14 : 0.08);
    }
    if (preset === "tinted") {
      return tintColor ?? colorScheme.primary;
    }
    if (preset === "alert" || preset === "menu") {
      return isDark
        ? rgba(colorScheme.darkGlassTint, 0.94)
        : rgba(colorScheme.surfaceBright, 0.96);
    }
    return resolved.enabled
      ? resolved.tintColor
      : resolveSurfaceColor(colorScheme, floatingLevel);
  }, [
    preset,
    colorScheme,
    isDark,
    tintColor,
    clearLens,
    resolved.enabled,
    resolved.tintColor,
    floatingLevel,
    effectiveMode,
  ]);

  const effectiveGlow = glow ?? (pressed ? { x: 0, y: 0, strength: 0.09, reach: 1, wash: 1 } : undefined);
  const shadowStyle: ViewStyle | undefined =
    isAndroid && shadow !== "none"
      ? {
          boxShadow: [{
            offsetX: 0,
            offsetY: shadow === "card" ? 3 : 5,
            blurRadius: shadow === "menu" ? 18 : 10,
            color: rgba("#000000", isDark ? 0.18 : 0.09),
          }],
        }
      : resolveShadowStyle(shadow, brightness);
  const iosBlurIntensity =
    preset === "pill"
      ? 38
      : preset === "alert"
        ? 52
        : preset === "menu" || preset === "sheet"
          ? 44
          : preset === "lens"
            ? 0
            : 28;

  const backdrop = (() => {
    if (canUseNativeAndroid && NativeLiquidGlassView) {
      const nativeProps: NativeLiquidGlassViewProps = {
        pointerEvents: "none",
        style: StyleSheet.absoluteFill,
        blurTargetId: isLens ? undefined : glassTargetId,
        allowTargetLookup: !isLens && !!glassTarget,
        preset,
        refreshToken,
        qualityTier:
          !supportsNativeLiquidGlassPause && samplingHidden
            ? "none"
            : resolved.qualityTier,
        blurRadius: resolved.blur,
        cornerRadius: radius,
        isDark,
        tintRgba: resolved.tintRgba,
        accentRgb: [0, 0, 0],
        reflectionRgb: [1, 1, 1],
        refractionStrength: 1,
        dispersion: resolved.dispersion,
        saturation: resolved.saturation,
        rimStrength: resolved.rimStrength,
        reflectionStrength: 1,
        luminanceLift: 0,
        haze: resolved.haze,
        hazeBlur: resolved.hazeBlur,
        bevel: resolved.bevel,
        refractionDepth: resolved.refractionDepth,
        brightness: resolved.brightness,
        contrast: resolved.contrast,
        rimWidth: resolved.rimWidth,
        rimTail: resolved.rimTail,
        rimFocus: resolved.rimFocus,
        rimAdded: resolved.rimAdded,
        endShade: resolved.endShade,
        rimBlur: resolved.rimBlur,
        hairline: resolved.hairline,
        hairlineSide: resolved.hairlineSide,
        alertShine: resolved.alertShine,
        glowX: effectiveGlow?.x ?? 0,
        glowY: effectiveGlow?.y ?? 0,
        glowStrength: effectiveGlow?.strength ?? 0,
        glowReach: effectiveGlow?.reach ?? 1,
        glowWash: effectiveGlow?.wash ?? 0,
        lensZoom: resolved.lensZoom,
        ...(supportsNativeLiquidGlassPause ? { paused: samplingPaused } : null),
      };
      return (
        <>
          {preset === "lens" && lensLift ? (
            <LiftedNativeLens {...nativeProps} lift={lensLift} />
          ) : (
            <NativeLiquidGlassView {...nativeProps} lensLift={1} />
          )}
          {androidVersion < 33 && resolved.tintColor !== "transparent" ? (
            <View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, { backgroundColor: preset === "sheet" ? fallbackFill : resolved.tintColor }]}
            />
          ) : null}
        </>
      );
    }

    if (canUseFallbackBlur && !samplingHidden && iosBlurIntensity > 0) {
      return (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <BlurView
            style={StyleSheet.absoluteFill}
            blurMethod="dimezisBlurViewSdk31Plus"
            blurTarget={glassTarget}
            intensity={iosBlurIntensity}
            tint={
              isDark
                ? "systemChromeMaterialDark"
                : "systemChromeMaterialLight"
            }
          />
          {resolved.tintColor !== "transparent" ? (
            <View
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: preset === "sheet" ? fallbackFill : resolved.tintColor },
              ]}
            />
          ) : null}
        </View>
      );
    }

    return (
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: fallbackFill },
        ]}
      />
    );
  })();

  const innerContent =
    preset === "lens" ? (
      children
    ) : (
      <SurfaceScope level={floatingLevel}>{children}</SurfaceScope>
    );

  const useFallbackEdge =
    (!canUseNativeAndroid || androidVersion < 33) && resolved.enabled && preset !== "tinted";
  const edgeColor =
    preset === "lens"
      ? rgba("#FFFFFF", isDark ? 0.24 : 0.55)
      : rgba("#FFFFFF", isDark ? 0.12 : 0.48);
  const fallbackEdge = useFallbackEdge ? (
    <View
      pointerEvents="none"
      style={[styles.edge, { borderRadius: radius, borderColor: edgeColor }]}
    />
  ) : null;
  const animateFallbackShell = preset === "lens" && lensLift && useFallbackEdge;
  const pressedWash = pressed && resolved.enabled && (!canUseNativeAndroid || androidVersion < 33) ? (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.pressedWash]} />
  ) : null;

  return (
    <View
      {...rest}
      style={[
        {
          borderRadius: radius,
          borderCurve: "continuous",
        },
        shadowStyle,
        style,
      ]}
    >
      <View
        style={[
          styles.clipShell,
          {
            borderRadius: radius,
            borderCurve: "continuous",
          },
          contentStyle,
        ]}
      >
        {animateFallbackShell ? (
          <LiftedFallbackShell lift={lensLift}>
            {backdrop}
            {pressedWash}
            {fallbackEdge}
          </LiftedFallbackShell>
        ) : <>{backdrop}{pressedWash}</>}
        {innerContent}
        {animateFallbackShell ? null : fallbackEdge}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  clipShell: {
    flexGrow: 1,
    overflow: "hidden",
  },
  pressedWash: {
    backgroundColor: "rgba(255,255,255,0.10)",
  },
  edge: {
    ...StyleSheet.absoluteFill,
    borderWidth: StyleSheet.hairlineWidth,
    borderCurve: "continuous",
  },
});
