import { LinearGradient } from "expo-linear-gradient";
import { useIsFocused } from "expo-router";
import { useEffect, useId } from "react";
import { Image, StyleSheet, View } from "react-native";
import { useColorScheme } from "nativewind";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, {
  Circle,
  Defs,
  Ellipse,
  LinearGradient as SvgLinearGradient,
  Path,
  RadialGradient,
  Stop,
} from "react-native-svg";

import { BACKGROUND_PRESETS, resolveTint } from "@/constants/backgrounds";
import { useAnimationActive } from "@/hooks/useAnimationActive";
import { useSettings } from "@/store/useSettings";
import { appRenderQuality } from "@/utils/renderQuality";
import { AnimatedAtlas } from "./AnimatedAtlas";

const AVATAR = require("../../assets/whale/avatar-sheet.png");
const FRAMES = [0, 1, 2, 1, 0, 3, 0];
const HOLDS = [2600, 90, 110, 90, 2100, 350, 1800];

/** 静态首帧裁切：历史消息气泡 / 流畅档 / 减弱动效下零 useFrameCallback、零 Reanimated 开销 */
function StaticWhalePortrait({ size }: { size: number }) {
  return (
    <View pointerEvents="none" style={{ width: size, height: size, overflow: "hidden" }}>
      <Image
        source={AVATAR}
        fadeDuration={0}
        resizeMode="stretch"
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: size * 2,
          height: size * 2,
        }}
      />
    </View>
  );
}

/** 静态极简头像：专供聊天历史列表使用（零 SVG、零 Reanimated、零路由/设置订阅） */
function StaticPlainWhaleAvatar({ size }: { size: number }) {
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme !== "light";
  const radius = size / 2;
  const portraitSize = Math.round(size * 1.07);
  const portraitOffsetY = Math.round(size * 0.055);
  const poolTop = isDark ? "rgba(13,43,76,0.9)" : "rgba(230,246,255,0.85)";
  const poolBot = isDark ? "rgba(21,106,138,0.85)" : "rgba(139,214,255,0.72)";
  const mistMid = isDark ? "rgba(15,76,108,0.28)" : "rgba(221,243,255,0.34)";
  const mistBot = isDark ? "rgba(15,76,108,0.62)" : "rgba(221,243,255,0.74)";
  const rimBorder = isDark ? "rgba(125,211,252,0.48)" : "rgba(255,255,255,0.85)";

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        overflow: "hidden",
        alignItems: "center",
        justifyContent: "center",
        borderWidth: 1.25,
        borderColor: rimBorder,
      }}
    >
      <LinearGradient
        pointerEvents="none"
        colors={[poolTop, poolBot]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View
        style={{
          width: portraitSize,
          height: portraitSize,
          transform: [{ translateY: portraitOffsetY }],
        }}
      >
        <StaticWhalePortrait size={portraitSize} />
      </View>
      <LinearGradient
        pointerEvents="none"
        colors={["transparent", mistMid, mistBot]}
        locations={[0.62, 0.84, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

/** 动态普通头像：用于顶栏、空态主头像与浮层（去 SVG 化，按画质/减弱动效自动降级静态首帧） */
function AnimatedPlainWhaleAvatar({ size }: { size: number }) {
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme !== "light";
  const liquidGlassMode = useSettings((s) => s.liquidGlassMode);
  const qualitySpec = appRenderQuality(liquidGlassMode);
  const reduced = useReducedMotion();
  const animationActive = useAnimationActive(!reduced && qualitySpec.idleAnimation);
  const breath = useSharedValue(0);

  useEffect(() => {
    if (!animationActive) {
      cancelAnimation(breath);
      breath.value = 0;
      return;
    }
    breath.value = withRepeat(
      withTiming(1, {
        duration: 2500,
        easing: Easing.inOut(Easing.sin),
      }),
      -1,
      true,
    );
    return () => cancelAnimation(breath);
  }, [breath, animationActive]);

  const bodyStyle = useAnimatedStyle(() => {
    const b = breath.value;
    return {
      transform: [
        { translateY: b * -1 },
        { scale: 1 + b * 0.014 },
      ],
    };
  });

  const radius = size / 2;
  const portraitSize = Math.round(size * 1.07);
  const portraitOffsetY = Math.round(size * 0.055);
  const poolTop = isDark ? "rgba(13,43,76,0.9)" : "rgba(230,246,255,0.85)";
  const poolBot = isDark ? "rgba(21,106,138,0.85)" : "rgba(139,214,255,0.72)";
  const mistMid = isDark ? "rgba(15,76,108,0.28)" : "rgba(221,243,255,0.34)";
  const mistBot = isDark ? "rgba(15,76,108,0.62)" : "rgba(221,243,255,0.74)";
  const rimBorder = isDark ? "rgba(125,211,252,0.48)" : "rgba(255,255,255,0.85)";

  return (
    <Animated.View
      style={[
        {
          width: size,
          height: size,
          borderRadius: radius,
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
          borderWidth: 1.25,
          borderColor: rimBorder,
        },
        bodyStyle,
      ]}
    >
      <LinearGradient
        pointerEvents="none"
        colors={[poolTop, poolBot]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View
        style={{
          width: portraitSize,
          height: portraitSize,
          transform: [{ translateY: portraitOffsetY }],
        }}
      >
        {animationActive ? (
          <AnimatedAtlas
            source={AVATAR}
            columns={2}
            rows={2}
            frames={FRAMES}
            holds={HOLDS}
            width={portraitSize}
            active={animationActive}
          />
        ) : (
          <StaticWhalePortrait size={portraitSize} />
        )}
      </View>
      <LinearGradient
        pointerEvents="none"
        colors={["transparent", mistMid, mistBot]}
        locations={[0.62, 0.84, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
    </Animated.View>
  );
}

function useOptionalRouteFocused(): boolean {
  try {
    return useIsFocused();
  } catch {
    return true;
  }
}

/** 底部悬浮栏中央大肥鱼珍珠徽章 */
function DockWhaleAvatar({ size, active }: { size: number; active: boolean }) {
  const screenFocused = useOptionalRouteFocused();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme !== "light";
  const liquidGlassMode = useSettings((s) => s.liquidGlassMode);
  const bgTint = useSettings((s) => s.backgroundTint);
  const qualitySpec = appRenderQuality(liquidGlassMode);
  const reduced = useReducedMotion();

  // 兼顾前台状态、当前路由焦点、系统减弱动态效果与画质节电档，不订阅全局 pathname 避免切页重绘
  const animationActive = useAnimationActive(
    active && screenFocused && !reduced && qualitySpec.idleAnimation,
  );
  const showMicroDeco = qualitySpec.particles > 0;
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");

  const breath = useSharedValue(0);
  const shimmer = useSharedValue(0);
  const bubbleFloat = useSharedValue(0);

  useEffect(() => {
    if (!animationActive) {
      cancelAnimation(breath);
      cancelAnimation(shimmer);
      cancelAnimation(bubbleFloat);
      breath.value = 0;
      shimmer.value = 0;
      bubbleFloat.value = 0;
      return;
    }
    breath.value = withRepeat(
      withTiming(1, {
        duration: 2350,
        easing: Easing.inOut(Easing.sin),
      }),
      -1,
      true,
    );
    shimmer.value = withDelay(
      260,
      withRepeat(
        withTiming(1, {
          duration: 3100,
          easing: Easing.inOut(Easing.sin),
        }),
        -1,
        true,
      ),
    );
    if (showMicroDeco) {
      bubbleFloat.value = withDelay(
        140,
        withRepeat(
          withTiming(1, {
            duration: 2800,
            easing: Easing.inOut(Easing.sin),
          }),
          -1,
          true,
        ),
      );
    }
    return () => {
      cancelAnimation(breath);
      cancelAnimation(shimmer);
      cancelAnimation(bubbleFloat);
    };
  }, [breath, shimmer, bubbleFloat, animationActive, showMicroDeco]);

  const badgeSize = Math.round((size * 1.18) / 2) * 2;
  const radius = badgeSize / 2;
  // 轻微放大并顺势下沉，让头像下半身自然没入圆形水波托底曲线，彻底隐藏原图底部直切边
  const portraitSize = Math.round(badgeSize * 1.07);
  const portraitOffsetY = Math.round(badgeSize * 0.055);
  const haloSize = badgeSize + 18;

  const preset = BACKGROUND_PRESETS[resolveTint(bgTint)];
  const accentRgb = preset.glowRgb[0];

  const bodyStyle = useAnimatedStyle(() => {
    const b = breath.value;
    return {
      transform: [
        { translateY: 0.9 - b * 2.4 },
        { scaleX: 1.006 - b * 0.012 },
        { scaleY: 0.994 + b * 0.022 },
        { rotate: `${(b - 0.5) * 3.2}deg` },
      ],
    };
  });

  const haloStyle = useAnimatedStyle(() => ({
    opacity: 0.56 + shimmer.value * 0.34,
    transform: [{ scale: 0.94 + shimmer.value * 0.1 }],
  }));

  const sparkleStyle = useAnimatedStyle(() => ({
    opacity: 0.52 + shimmer.value * 0.48,
    transform: [
      { translateY: -bubbleFloat.value * 2.2 },
      { scale: 0.78 + shimmer.value * 0.34 },
      { rotate: `${-10 + shimmer.value * 22}deg` },
    ],
  }));

  const leftBubbleStyle = useAnimatedStyle(() => ({
    opacity: 0.42 + bubbleFloat.value * 0.48,
    transform: [
      { translateY: 1.5 - bubbleFloat.value * 4.2 },
      { translateX: -bubbleFloat.value * 1.2 },
      { scale: 0.86 + bubbleFloat.value * 0.24 },
    ],
  }));

  const rightBubbleStyle = useAnimatedStyle(() => ({
    opacity: 0.36 + (1 - bubbleFloat.value) * 0.46,
    transform: [
      { translateY: -1.5 + bubbleFloat.value * 3.2 },
      { scale: 0.82 + (1 - bubbleFloat.value) * 0.24 },
    ],
  }));

  const poolTop = isDark ? "#0D2B4C" : "#E6F6FF";
  const poolMid = isDark ? "#13466E" : "#C5EAFF";
  const poolBot = isDark ? "#156A8A" : "#8BD6FF";
  const mistColor = isDark ? "#0F4C6C" : "#DDF3FF";
  const waveColor = isDark ? "#7DD3FC" : "#FFFFFF";
  const rimHighlight = isDark ? "#E0F2FE" : "#FFFFFF";
  const rimAccent = isDark ? "#38BDF8" : "#7DD3FC";
  const shadowColor = isDark ? "#22D3EE" : "#38BDF8";

  return (
    <View
      style={{
        width: badgeSize,
        height: badgeSize,
        alignItems: "center",
        justifyContent: "center",
        overflow: "visible",
      }}
    >
      {/* 外层柔和呼吸水波光晕（融合当前主题色调与海洋星光） */}
      <Animated.View
        pointerEvents="none"
        renderToHardwareTextureAndroid
        shouldRasterizeIOS
        style={[
          {
            position: "absolute",
            width: haloSize,
            height: haloSize,
            alignItems: "center",
            justifyContent: "center",
          },
          haloStyle,
        ]}
      >
        <Svg width={haloSize} height={haloSize} viewBox={`0 0 ${haloSize} ${haloSize}`}>
          <Defs>
            <RadialGradient id={`${uid}-halo`} cx="50%" cy="50%" r="50%">
              <Stop
                offset="0.46"
                stopColor={isDark ? "#38BDF8" : "#7DD3FC"}
                stopOpacity={isDark ? 0.48 : 0.42}
              />
              <Stop
                offset="0.76"
                stopColor={`rgb(${accentRgb})`}
                stopOpacity={isDark ? 0.24 : 0.2}
              />
              <Stop offset="1" stopColor={`rgb(${accentRgb})`} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx={haloSize / 2} cy={haloSize / 2} r={haloSize / 2} fill={`url(#${uid}-halo)`} />
        </Svg>
      </Animated.View>

      {/* 圆润浮雕液态玻璃徽章主体 + 柔边水波托底 */}
      <Animated.View
        style={[
          {
            width: badgeSize,
            height: badgeSize,
            borderRadius: radius,
            overflow: "hidden",
            alignItems: "center",
            justifyContent: "center",
            shadowColor,
            shadowOffset: { width: 0, height: 3 },
            shadowOpacity: isDark ? 0.42 : 0.26,
            shadowRadius: 8,
            // 不使用 elevation，避免 Android 缩放动效下阴影光栅化为实心方块
          },
          bodyStyle,
        ]}
      >
        {/* 底层清透水池渐变 */}
        <Svg
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
          width={badgeSize}
          height={badgeSize}
          viewBox={`0 0 ${badgeSize} ${badgeSize}`}
        >
          <Defs>
            <SvgLinearGradient id={`${uid}-pool`} x1="12%" y1="0%" x2="88%" y2="100%">
              <Stop offset="0" stopColor={poolTop} stopOpacity="0.96" />
              <Stop offset="0.58" stopColor={poolMid} stopOpacity="0.94" />
              <Stop offset="1" stopColor={poolBot} stopOpacity="0.96" />
            </SvgLinearGradient>
            <RadialGradient id={`${uid}-inner-glow`} cx="50%" cy="32%" r="56%">
              <Stop
                offset="0"
                stopColor="#FFFFFF"
                stopOpacity={isDark ? 0.16 : 0.56}
              />
              <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx={radius} cy={radius} r={radius} fill={`url(#${uid}-pool)`} />
          <Circle cx={radius} cy={radius} r={radius} fill={`url(#${uid}-inner-glow)`} />
        </Svg>

        {/* 大肥鱼眨眼立绘：顺圆弧内嵌下沉，下缘自然过渡至圆弧外，完全无直切边 */}
        <View
          style={{
            width: portraitSize,
            height: portraitSize,
            transform: [{ translateY: portraitOffsetY }],
          }}
        >
          <AnimatedAtlas
            source={AVATAR}
            columns={2}
            rows={2}
            frames={FRAMES}
            holds={HOLDS}
            width={portraitSize}
            active={animationActive}
          />
        </View>

        {/* 前景柔边水雾托底 + 半月浪花圆弧 + 液态玻璃高光折边 */}
        <Svg
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
          width={badgeSize}
          height={badgeSize}
          viewBox={`0 0 ${badgeSize} ${badgeSize}`}
        >
          <Defs>
            <SvgLinearGradient id={`${uid}-mist`} x1="0%" y1="60%" x2="0%" y2="100%">
              <Stop offset="0" stopColor={mistColor} stopOpacity="0" />
              <Stop offset="0.52" stopColor={mistColor} stopOpacity={isDark ? 0.34 : 0.36} />
              <Stop offset="0.86" stopColor={poolBot} stopOpacity={isDark ? 0.72 : 0.78} />
              <Stop offset="1" stopColor={poolBot} stopOpacity={isDark ? 0.92 : 0.94} />
            </SvgLinearGradient>
            <SvgLinearGradient id={`${uid}-wave`} x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0" stopColor={waveColor} stopOpacity="0.16" />
              <Stop offset="0.5" stopColor={waveColor} stopOpacity={isDark ? 0.55 : 0.76} />
              <Stop offset="1" stopColor={waveColor} stopOpacity="0.16" />
            </SvgLinearGradient>
            <SvgLinearGradient id={`${uid}-rim`} x1="12%" y1="4%" x2="88%" y2="96%">
              <Stop offset="0" stopColor={rimHighlight} stopOpacity={isDark ? 0.76 : 0.98} />
              <Stop offset="0.42" stopColor={rimAccent} stopOpacity={isDark ? 0.5 : 0.62} />
              <Stop offset="0.78" stopColor="#2DD4BF" stopOpacity={isDark ? 0.44 : 0.42} />
              <Stop offset="1" stopColor={rimHighlight} stopOpacity={isDark ? 0.64 : 0.9} />
            </SvgLinearGradient>
          </Defs>

          {/* 柔边水雾渐变承托 */}
          <Circle cx={radius} cy={radius} r={radius} fill={`url(#${uid}-mist)`} />

          {/* 圆润水波浪弧托底，营造从水面探头的可爱感 */}
          <Path
            d={`M ${badgeSize * 0.04} ${badgeSize * 0.85} Q ${badgeSize * 0.30} ${badgeSize * 0.78} ${badgeSize * 0.52} ${badgeSize * 0.85} T ${badgeSize * 0.96} ${badgeSize * 0.83} L ${badgeSize} ${badgeSize} L 0 ${badgeSize} Z`}
            fill={isDark ? "rgba(56,189,248,0.22)" : "rgba(255,255,255,0.44)"}
          />
          <Path
            d={`M ${badgeSize * 0.08} ${badgeSize * 0.85} Q ${badgeSize * 0.30} ${badgeSize * 0.785} ${badgeSize * 0.52} ${badgeSize * 0.85} T ${badgeSize * 0.92} ${badgeSize * 0.835}`}
            fill="none"
            stroke={`url(#${uid}-wave)`}
            strokeWidth={1.35}
            strokeLinecap="round"
          />

          {/* 顶部左上玻璃水滴反光 */}
          <Ellipse
            cx={badgeSize * 0.32}
            cy={badgeSize * 0.16}
            rx={badgeSize * 0.17}
            ry={badgeSize * 0.065}
            transform={`rotate(-22 ${badgeSize * 0.32} ${badgeSize * 0.16})`}
            fill="#FFFFFF"
            fillOpacity={isDark ? 0.22 : 0.48}
          />

          {/* 液态玻璃浮雕亮边 */}
          <Circle
            cx={radius}
            cy={radius}
            r={radius - 0.95}
            fill="none"
            stroke={`url(#${uid}-rim)`}
            strokeWidth={1.8}
          />
        </Svg>
      </Animated.View>

      {/* 轻盈小泡泡 & 迷你星光细节（流畅档自动隐藏，标准/精美档优雅漂浮） */}
      {showMicroDeco ? (
        <>
          {/* 右上小四角星光 */}
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: "absolute",
                top: -3,
                right: -3,
                width: 11,
                height: 11,
              },
              sparkleStyle,
            ]}
          >
            <Svg width={11} height={11} viewBox="0 0 12 12">
              <Path
                d="M6 0.5 L7.4 4.6 L11.5 6 L7.4 7.4 L6 11.5 L4.6 7.4 L0.5 6 L4.6 4.6 Z"
                fill={isDark ? "#BAE6FD" : "#38BDF8"}
              />
              <Circle cx="6" cy="6" r="1.4" fill="#FFFFFF" />
            </Svg>
          </Animated.View>

          {/* 左上悬浮水泡泡 */}
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: "absolute",
                top: 1,
                left: -4,
                width: 7,
                height: 7,
                borderRadius: 3.5,
                borderWidth: 1,
                borderColor: isDark ? "rgba(186,230,253,0.78)" : "rgba(56,189,248,0.68)",
                backgroundColor: isDark ? "rgba(125,211,252,0.18)" : "rgba(255,255,255,0.68)",
              },
              leftBubbleStyle,
            ]}
          >
            <View
              style={{
                position: "absolute",
                top: 1,
                left: 1,
                width: 2,
                height: 2,
                borderRadius: 1,
                backgroundColor: "#FFFFFF",
              }}
            />
          </Animated.View>

          {/* 右下小水珠 */}
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: "absolute",
                bottom: 2,
                right: -3,
                width: 5,
                height: 5,
                borderRadius: 2.5,
                backgroundColor: isDark ? "rgba(125,211,252,0.72)" : "rgba(56,189,248,0.58)",
              },
              rightBubbleStyle,
            ]}
          />
        </>
      ) : null}
    </View>
  );
}

/**
 * 大肥鱼近景头像：
 * - `dock` 变体：用于底部悬浮栏中央，采用圆润液态玻璃珍珠徽章 + 柔边水波托底，
 *   彻底消除原图下半身生硬直线切割，并配自然呼吸浮游、微光光晕与小泡泡星闪细节。
 * - `plain` 变体：用于聊天与设置页，采用原生渐变与静态快速路径，彻底消除列表滚动与进场 SVG/帧回调开销。
 */
export function WhaleAvatar({
  size = 40,
  variant = "plain",
  active = true,
}: {
  size?: number;
  variant?: "plain" | "dock" | "orb";
  /** 可选外部动画门控，默认 true */
  active?: boolean;
}) {
  if (variant === "orb") return <OrbWhalePortrait size={size} active={active} />;
  if (variant === "dock") {
    return <DockWhaleAvatar size={size} active={active} />;
  }
  if (!active) {
    return <StaticPlainWhaleAvatar size={size} />;
  }
  return <AnimatedPlainWhaleAvatar size={size} />;
}

function OrbWhalePortrait({ size, active }: { size: number; active: boolean }) {
  const reducedMotion = useReducedMotion();
  const glassMode = useSettings((settings) => settings.liquidGlassMode);
  const animate = useAnimationActive(active && !reducedMotion && appRenderQuality(glassMode).idleAnimation);
  const breath = useSharedValue(1);
  useEffect(() => {
    breath.set(animate
      ? withRepeat(withTiming(1.025, { duration: 1850, easing: Easing.inOut(Easing.sin) }), -1, true)
      : 1);
    return () => cancelAnimation(breath);
  }, [animate, breath]);
  const motion = useAnimatedStyle(() => ({ transform: [{ scale: breath.get() }] }));
  return (
    <Animated.View pointerEvents="none" style={[
      { width: size, height: size, borderRadius: size / 2, overflow: "hidden" },
      motion,
    ]}>
      {animate
        ? <AnimatedAtlas source={AVATAR} columns={2} rows={2} frames={FRAMES} holds={HOLDS} width={size} />
        : <StaticWhalePortrait size={size} />}
    </Animated.View>
  );
}
