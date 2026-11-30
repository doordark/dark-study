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

import { NativeLiquidGlassView } from "@/components/LiquidGlassNative";
import {
  useGlassTarget,
  useGlassTargetId,
} from "@/components/prism/GlassTargetContext";
import {
  resolvePrismGlassStyle,
  type PrismGlassPreset,
} from "@/components/prism/prismGlassStyles";
import { useReducedTransparency } from "@/hooks/useReducedTransparency";
import { useSettings } from "@/store/useSettings";
import { rgba } from "@/theme/hct";
import { SurfaceScope, usePrismTheme } from "@/theme/PrismThemeProvider";
import {
  AppCorner,
  floatingSurfaceLevel,
  PrismShadows,
  resolveSurfaceColor,
  type LiquidGlassMode,
} from "@/theme/prismTokens";
import { renderQuality } from "@/utils/renderQuality";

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
  tintColor?: string;
  shadow?: "none" | "dock" | "menu" | "card";
  pressed?: boolean;
  glow?: PrismLiquidGlassGlow;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}

const isAndroid = Platform.OS === "android";
const androidVersion = isAndroid ? Number(Platform.Version) : 0;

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
 * - `none` / 降透 / 无 BlurTarget（如原生独立 Modal 窗口）：无边框浮动层级实色降级
 */
export function PrismLiquidGlass({
  preset = "regular",
  radius = AppCorner.xl,
  mode,
  tintColor,
  shadow = "none",
  pressed = false,
  glow,
  style,
  contentStyle,
  children,
  ...rest
}: PrismLiquidGlassProps) {
  const { brightness, isDark, colorScheme, liquidGlassMode } = usePrismTheme();
  const quality = useSettings((s) => s.renderQuality);
  const reduceTransparency = useReducedTransparency();
  const glassTarget = useGlassTarget();
  const glassTargetId = useGlassTargetId();

  const effectiveMode: LiquidGlassMode =
    reduceTransparency || !renderQuality(quality).blur
      ? "none"
      : (mode ?? liquidGlassMode);

  const resolved = useMemo(
    () => resolvePrismGlassStyle(preset, colorScheme, effectiveMode, tintColor),
    [preset, colorScheme, effectiveMode, tintColor],
  );

  const canUseNativeAndroid =
    resolved.enabled &&
    isAndroid &&
    androidVersion >= 31 &&
    !!glassTarget &&
    !!NativeLiquidGlassView;

  const canUseFallbackBlur =
    resolved.enabled &&
    (!isAndroid || (androidVersion >= 31 && !!glassTarget));

  const floatingLevel = floatingSurfaceLevel(brightness);
  const fallbackFill = useMemo(() => {
    if (preset === "lens") {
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
    if (resolved.enabled) {
      return resolveSurfaceColor(colorScheme, floatingLevel);
    }
    return resolveSurfaceColor(colorScheme, floatingLevel);
  }, [
    preset,
    colorScheme,
    isDark,
    tintColor,
    resolved.enabled,
    floatingLevel,
  ]);

  const effectiveGlow = glow ?? (pressed ? { x: 0, y: 0, strength: 0.09, reach: 1, wash: 1 } : undefined);
  const shadowStyle = resolveShadowStyle(shadow, brightness);
  const iosBlurIntensity =
    preset === "pill"
      ? 38
      : preset === "alert"
        ? 52
        : preset === "menu"
          ? 44
          : preset === "lens"
            ? 0
            : 28;

  const backdrop = (() => {
    if (canUseNativeAndroid && NativeLiquidGlassView) {
      return (
        <NativeLiquidGlassView
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
          blurTargetId={glassTargetId}
          allowTargetLookup={!!glassTarget}
          preset={preset}
          qualityTier={resolved.qualityTier}
          blurRadius={resolved.blur}
          cornerRadius={radius}
          isDark={isDark}
          tintRgba={resolved.tintRgba}
          accentRgb={[0, 0, 0]}
          reflectionRgb={[1, 1, 1]}
          refractionStrength={1}
          dispersion={resolved.dispersion}
          saturation={resolved.saturation}
          rimStrength={resolved.rimStrength}
          reflectionStrength={1}
          luminanceLift={0}
          haze={resolved.haze}
          hazeBlur={resolved.hazeBlur}
          bevel={resolved.bevel}
          refractionDepth={resolved.refractionDepth}
          brightness={resolved.brightness}
          contrast={resolved.contrast}
          rimWidth={resolved.rimWidth}
          rimTail={resolved.rimTail}
          rimFocus={resolved.rimFocus}
          rimAdded={resolved.rimAdded}
          endShade={resolved.endShade}
          rimBlur={resolved.rimBlur}
          hairline={resolved.hairline}
          hairlineSide={resolved.hairlineSide}
          alertShine={resolved.alertShine}
          glowX={effectiveGlow?.x ?? 0}
          glowY={effectiveGlow?.y ?? 0}
          glowStrength={effectiveGlow?.strength ?? 0}
          glowReach={effectiveGlow?.reach ?? 1}
          glowWash={effectiveGlow?.wash ?? 0}
          lensZoom={resolved.lensZoom}
        />
      );
    }

    if (canUseFallbackBlur && iosBlurIntensity > 0) {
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
                { backgroundColor: resolved.tintColor },
              ]}
            />
          ) : null}
          {pressed ? (
            <View
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: rgba("#FFFFFF", isDark ? 0.08 : 0.14) },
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

  const useFallbackEdge = !canUseNativeAndroid && preset !== "tinted";
  const edgeColor =
    preset === "lens"
      ? rgba("#FFFFFF", isDark ? 0.24 : 0.55)
      : rgba(colorScheme.onSurface, isDark ? 0.1 : 0.08);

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
            borderWidth: useFallbackEdge ? StyleSheet.hairlineWidth : 0,
            borderColor: useFallbackEdge ? edgeColor : "transparent",
          },
          contentStyle,
        ]}
      >
        {backdrop}
        {innerContent}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  clipShell: {
    flexGrow: 1,
    overflow: "hidden",
  },
});
