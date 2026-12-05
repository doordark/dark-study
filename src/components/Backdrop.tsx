import { BlurTargetView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { useIsFocused } from "expo-router";
import React, { type ComponentRef, useEffect } from "react";
import { findNodeHandle, ImageBackground, type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";

import { resolveBackgroundLayers } from "@/constants/backgrounds";
import { GlassTargetProvider } from "@/components/GlassContainer";
import { GlassSamplingScope } from "@/components/prism/GlassTargetContext";
import { NativeLiquidGlassTargetView } from "@/components/LiquidGlassNative";
import { useReducedTransparency } from "@/hooks/useReducedTransparency";
import { useSettings } from "@/store/useSettings";
import { usePrismTheme } from "@/theme/PrismThemeProvider";
import { resolveSurfaceColor } from "@/theme/prismTokens";
import { appRenderQuality } from "@/utils/renderQuality";

const GLASS_LIGHT_ORBS = [
  { cx: 345, cy: 110, rx: 280, ry: 310, alpha: 0.42 },
  { cx: 35, cy: 410, rx: 270, ry: 320, alpha: 0.34 },
  { cx: 350, cy: 690, rx: 290, ry: 330, alpha: 0.38 },
  { cx: 110, cy: 840, rx: 250, ry: 250, alpha: 0.30 },
] as const;

const GLASS_DARK_ORBS = [
  { cx: 340, cy: 120, rx: 290, ry: 330, alpha: 0.48 },
  { cx: 30, cy: 430, rx: 280, ry: 340, alpha: 0.42 },
  { cx: 350, cy: 710, rx: 300, ry: 340, alpha: 0.44 },
  { cx: 95, cy: 830, rx: 260, ry: 270, alpha: 0.34 },
] as const;

/**
 * 沉浸式底色与连续衰减的径向光场，为全站液态玻璃与课程卡片提供统一的背景采样源。
 * 支持极光柔光 / 纯净渐变切换及自定义壁纸，完全解耦自课程卡片四材质设置。
 */
export function Backdrop({
  children,
  overlay,
  style,
}: {
  children?: React.ReactNode;
  overlay?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { backgroundMode, colorScheme, isDark, liquidGlassMode, minimalMode } = usePrismTheme();
  const backgroundImage = useSettings((s) => s.backgroundImage);
  const backgroundDim = useSettings((s) => s.backgroundDim);
  const tint = useSettings((s) => s.backgroundTint);
  const effect = useSettings((s) => s.backgroundEffect);
  const courseCardMaterial = useSettings((s) => s.material);
  const reduceTransparency = useReducedTransparency();
  const qualitySpec = appRenderQuality(liquidGlassMode);
  const blurEnabled =
    (liquidGlassMode !== "none" ||
      courseCardMaterial === "glass" ||
      courseCardMaterial === "frosted") &&
    !reduceTransparency &&
    qualitySpec.blur;
  const insets = useSafeAreaInsets();
  const routeFocused = useIsFocused();
  // 背景层作为页面内玻璃组件与课程卡片的统一模糊/折射目标
  const glassTarget = React.useRef<ComponentRef<typeof View> | null>(null);
  const [glassTargetId, setGlassTargetId] = React.useState<number | undefined>(
    undefined,
  );
  const bindGlassTarget = React.useCallback(
    (node: ComponentRef<typeof View> | null) => {
      glassTarget.current = node;
      const nextId = node ? (findNodeHandle(node) ?? undefined) : undefined;
      React.startTransition(() => {
        setGlassTargetId((prev) => (prev === nextId ? prev : nextId));
      });
    },
    [],
  );

  const TargetContainer = NativeLiquidGlassTargetView ?? BlurTargetView;
  const body = (
    <BackdropSurface
      mode={backgroundMode}
      image={backgroundImage}
      dim={backgroundDim}
      tint={tint}
      effect={effect}
      isDark={isDark}
      richGlassBackdrop={(liquidGlassMode !== "none" || minimalMode) && !reduceTransparency}
      solidPageColor={resolveSurfaceColor(colorScheme, "page")}
    />
  );

  // 页面级模糊源：统一使用极光/渐变/壁纸背景作为本页液态玻璃与课程卡片的采样目标，
  // 仅包裹纯静态背景层，内容层与悬浮层作为兄弟节点，避免嵌套采样与转场异常。
  return (
    <GlassTargetProvider
      target={blurEnabled ? glassTarget : undefined}
      targetId={blurEnabled ? glassTargetId : undefined}
    >
      <View style={[styles.root, style]}>
        {blurEnabled ? (
          <TargetContainer
            ref={bindGlassTarget}
            pointerEvents="none"
            style={StyleSheet.absoluteFill}
          >
            {body}
          </TargetContainer>
        ) : (
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            {body}
          </View>
        )}

        {/* 内容层：避开状态栏（顶部安全区），渐变仍铺满全屏 */}
        <GlassSamplingScope paused={!routeFocused}>
          <View style={{ flex: 1, paddingTop: insets.top }}>{children}</View>
          {overlay ? (
            <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
              {overlay}
            </View>
          ) : null}
        </GlassSamplingScope>
      </View>
    </GlassTargetProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, overflow: "hidden" },
});

const BackdropSurface = React.memo(function BackdropSurface({
  mode, image, dim, tint, effect, isDark, richGlassBackdrop, solidPageColor,
}: Pick<Parameters<typeof resolveBackgroundLayers>[0], "mode" | "image" | "dim" | "tint" | "effect" | "isDark"> & {
  richGlassBackdrop: boolean;
  solidPageColor: string;
}) {
  const glowId = React.useId().replace(/:/g, "");
  const { wallpaper, preset, gradientColors, showAurora, wallpaperDimColor } =
    resolveBackgroundLayers({ mode, tint, effect, image, dim, isDark, richGlass: richGlassBackdrop });
  const isSolid = mode === "solid";
  const reducedMotion = useReducedMotion();
  const auroraOpacity = useSharedValue(showAurora ? 1 : 0);
  useEffect(() => {
    const opacity = showAurora ? 1 : 0;
    auroraOpacity.set(reducedMotion ? opacity : withTiming(opacity, {
      duration: 200,
      easing: Easing.out(Easing.cubic),
    }));
  }, [auroraOpacity, reducedMotion, showAurora]);
  const auroraStyle = useAnimatedStyle(() => ({ opacity: auroraOpacity.get() }));
  const flatGlowAlpha = isDark ? [0.18, 0.15, 0.08] : [0.24, 0.20, 0.12];

  return isSolid ? (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: solidPageColor }]} />
  ) : wallpaper ? (
    <>
      <ImageBackground
        source={{ uri: wallpaper }}
        style={[StyleSheet.absoluteFill, { backgroundColor: gradientColors[0] }]}
        resizeMode="cover"
        resizeMethod="resize"
        fadeDuration={0}
      />
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: wallpaperDimColor }]} />
    </>
  ) : (
    <>
      <LinearGradient
        style={StyleSheet.absoluteFill}
        colors={gradientColors}
        start={{ x: 0.12, y: 0 }}
        end={{ x: 0.88, y: 1 }}
      />

      {/* 单个静态 SVG 光场，没有硬边圆，也不逐帧重算模糊。 */}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, auroraStyle]}>
        {richGlassBackdrop ? (
          <Svg
            pointerEvents="none"
            style={StyleSheet.absoluteFill}
            width="100%"
            height="100%"
            viewBox="0 0 400 900"
            preserveAspectRatio="none"
          >
            <Defs>
              {(isDark ? preset.glassDarkGlowRgb : preset.glassLightGlowRgb).map(
                (rgb, i) => {
                  const orb = isDark ? GLASS_DARK_ORBS[i] : GLASS_LIGHT_ORBS[i];
                  return (
                    <RadialGradient
                      key={i}
                      id={`${glowId}-glass-${i}`}
                      gradientUnits="userSpaceOnUse"
                      cx={orb.cx}
                      cy={orb.cy}
                      rx={orb.rx}
                      ry={orb.ry}
                    >
                      <Stop offset="0" stopColor={`rgb(${rgb})`} stopOpacity={orb.alpha} />
                      <Stop
                        offset="0.46"
                        stopColor={`rgb(${rgb})`}
                        stopOpacity={orb.alpha * 0.44}
                      />
                      <Stop offset="1" stopColor={`rgb(${rgb})`} stopOpacity={0} />
                    </RadialGradient>
                  );
                },
              )}
            </Defs>
            {(isDark ? preset.glassDarkGlowRgb : preset.glassLightGlowRgb).map(
              (_, i) => (
                <Rect
                  key={i}
                  width="400"
                  height="900"
                  fill={`url(#${glowId}-glass-${i})`}
                />
              ),
            )}
          </Svg>
        ) : (
          <Svg
            pointerEvents="none"
            style={StyleSheet.absoluteFill}
            width="100%"
            height="100%"
            viewBox="0 0 400 900"
            preserveAspectRatio="none"
          >
            <Defs>
              {preset.glowRgb.map((rgb, i) => (
                <RadialGradient
                  key={i}
                  id={`${glowId}-ambient-${i}`}
                  gradientUnits="userSpaceOnUse"
                  cx={[360, 0, 240][i]}
                  cy={[100, 760, 460][i]}
                  rx={[330, 360, 280][i]}
                  ry={[390, 440, 360][i]}
                >
                  <Stop offset="0" stopColor={`rgb(${rgb})`} stopOpacity={flatGlowAlpha[i]} />
                  <Stop
                    offset="0.42"
                    stopColor={`rgb(${rgb})`}
                    stopOpacity={flatGlowAlpha[i] * 0.42}
                  />
                  <Stop offset="1" stopColor={`rgb(${rgb})`} stopOpacity={0} />
                </RadialGradient>
              ))}
            </Defs>
            {preset.glowRgb.map((_, i) => (
              <Rect
                key={i}
                width="400"
                height="900"
                fill={`url(#${glowId}-ambient-${i})`}
              />
            ))}
          </Svg>
        )}
      </Animated.View>
    </>
  );

});
