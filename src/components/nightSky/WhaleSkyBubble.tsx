import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { memo, useEffect, useRef } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";

import type { WhaleSkyBubbleState } from "@/components/nightSky/useNightSkyState";

const SPRITE_HALF_H = 52;
const THOUGHT_GAP = 18;
const EDGE_PAD = 16;

export interface WhaleSkyBubbleProps {
  bubble: WhaleSkyBubbleState | null;
  visible: boolean;
  w: number;
  insetTop: number;
  moonRight: number;
  moonSize: number;
  reduceMotion: boolean;
  trackX: SharedValue<number>;
  trackY: SharedValue<number>;
  onDismiss: () => void;
  onExitComplete: (key: number) => void;
}

export const WhaleSkyBubble = memo(function WhaleSkyBubble({
  bubble,
  visible,
  w,
  insetTop,
  moonRight,
  moonSize,
  reduceMotion,
  trackX,
  trackY,
  onDismiss,
  onExitComplete,
}: WhaleSkyBubbleProps) {
  const appear = useSharedValue(0);
  const textFade = useSharedValue(1);
  const bubbleW = useSharedValue(228);
  const bubbleH = useSharedValue(88);
  const prevKeyRef = useRef<number | null>(null);

  const bubbleKey = bubble?.key ?? null;

  useEffect(() => {
    if (!bubble || bubbleKey === null) {
      prevKeyRef.current = null;
      cancelAnimation(appear);
      cancelAnimation(textFade);
      appear.value = 0;
      textFade.value = 1;
      return;
    }

    if (visible) {
      const keyChanged = prevKeyRef.current !== null && prevKeyRef.current !== bubbleKey;
      prevKeyRef.current = bubbleKey;

      if (reduceMotion) {
        appear.value = 1;
        textFade.value = 1;
        return;
      }

      cancelAnimation(appear);
      appear.value = withSpring(1, { damping: 16, stiffness: 190 });
      if (keyChanged) {
        cancelAnimation(textFade);
        textFade.value = 0.25;
        textFade.value = withTiming(1, { duration: 190, easing: Easing.out(Easing.cubic) });
      } else {
        textFade.value = 1;
      }
      return;
    }

    if (reduceMotion) {
      appear.value = 0;
      onExitComplete(bubbleKey);
      return;
    }

    const exitingKey = bubbleKey;
    cancelAnimation(appear);
    appear.value = withTiming(
      0,
      { duration: 240, easing: Easing.in(Easing.cubic) },
      (finished) => {
        if (finished) {
          runOnJS(onExitComplete)(exitingKey);
        }
      },
    );
  }, [appear, bubble, bubbleKey, onExitComplete, reduceMotion, textFade, visible]);

  useEffect(
    () => () => {
      cancelAnimation(appear);
      cancelAnimation(textFade);
    },
    [appear, textFade],
  );

  const safeTop = insetTop + 68;
  const moonBandBottom = insetTop + 34 + moonSize + 14;
  const moonAvoidLeft = w - moonRight - moonSize - 14;

  const wrapStyle = useAnimatedStyle(() => {
    const bw = bubbleW.value;
    const bh = bubbleH.value;
    const spaceAbove = trackY.value - SPRITE_HALF_H - THOUGHT_GAP - bh;
    const placeAbove = spaceAbove >= safeTop;
    const cardTop = placeAbove
      ? trackY.value - SPRITE_HALF_H - THOUGHT_GAP - bh
      : trackY.value + SPRITE_HALF_H + THOUGHT_GAP;

    const inMoonBand = cardTop < moonBandBottom;
    const defaultMaxX = Math.max(EDGE_PAD, w - bw - EDGE_PAD);
    const maxLeft =
      inMoonBand && moonAvoidLeft - bw >= EDGE_PAD
        ? Math.min(defaultMaxX, moonAvoidLeft - bw)
        : defaultMaxX;
    const left = Math.max(EDGE_PAD, Math.min(maxLeft, trackX.value - bw / 2));
    const slideSign = placeAbove ? 1 : -1;

    return {
      opacity: appear.value,
      transform: [
        { translateX: left },
        { translateY: cardTop + (1 - appear.value) * 7 * slideSign },
        { scale: 0.92 + appear.value * 0.08 },
      ],
    };
  });

  const bigDotStyle = useAnimatedStyle(() => {
    const bw = bubbleW.value;
    const bh = bubbleH.value;
    const spaceAbove = trackY.value - SPRITE_HALF_H - THOUGHT_GAP - bh;
    const placeAbove = spaceAbove >= safeTop;
    const cardTop = placeAbove
      ? trackY.value - SPRITE_HALF_H - THOUGHT_GAP - bh
      : trackY.value + SPRITE_HALF_H + THOUGHT_GAP;
    const inMoonBand = cardTop < moonBandBottom;
    const defaultMaxX = Math.max(EDGE_PAD, w - bw - EDGE_PAD);
    const maxLeft =
      inMoonBand && moonAvoidLeft - bw >= EDGE_PAD
        ? Math.min(defaultMaxX, moonAvoidLeft - bw)
        : defaultMaxX;
    const left = Math.max(EDGE_PAD, Math.min(maxLeft, trackX.value - bw / 2));
    const dotX = Math.max(24, Math.min(bw - 24, trackX.value - left)) - 3.25;
    const dotY = placeAbove ? bh + 5 : -10;
    return {
      opacity: appear.value * 0.92,
      transform: [{ translateX: dotX }, { translateY: dotY }, { scale: appear.value }],
    };
  });

  const smallDotStyle = useAnimatedStyle(() => {
    const bw = bubbleW.value;
    const bh = bubbleH.value;
    const spaceAbove = trackY.value - SPRITE_HALF_H - THOUGHT_GAP - bh;
    const placeAbove = spaceAbove >= safeTop;
    const cardTop = placeAbove
      ? trackY.value - SPRITE_HALF_H - THOUGHT_GAP - bh
      : trackY.value + SPRITE_HALF_H + THOUGHT_GAP;
    const inMoonBand = cardTop < moonBandBottom;
    const defaultMaxX = Math.max(EDGE_PAD, w - bw - EDGE_PAD);
    const maxLeft =
      inMoonBand && moonAvoidLeft - bw >= EDGE_PAD
        ? Math.min(defaultMaxX, moonAvoidLeft - bw)
        : defaultMaxX;
    const left = Math.max(EDGE_PAD, Math.min(maxLeft, trackX.value - bw / 2));
    const dotX = Math.max(24, Math.min(bw - 24, trackX.value - left)) - 1.75 + 2;
    const dotY = placeAbove ? bh + 14 : -17;
    return {
      opacity: appear.value * 0.72,
      transform: [{ translateX: dotX }, { translateY: dotY }, { scale: appear.value }],
    };
  });

  const textAnimStyle = useAnimatedStyle(() => ({
    opacity: textFade.value,
  }));

  if (!bubble) return null;

  const isTsun = bubble.mood === "tsun";
  const isTriple = bubble.tapCount > 0 && bubble.tapCount % 3 === 0;
  const moodLabel = isTriple
    ? "星辉转圈中"
    : isTsun
      ? "嘴硬巡逻中"
      : "星海轻语";
  const accentStarColor = isTriple ? "#FDE68A" : isTsun ? "#DDD6FE" : "#BAE6FD";
  const outerBorderColor = isTriple
    ? "rgba(253, 230, 138, 0.42)"
    : isTsun
      ? "rgba(196, 181, 253, 0.36)"
      : "rgba(186, 230, 253, 0.38)";
  const dotFill = isTsun ? "#DDD6FE" : "#BAE6FD";

  return (
    <Animated.View
      pointerEvents={visible ? "box-none" : "none"}
      style={[styles.wrap, wrapStyle]}
    >
      <Animated.View
        pointerEvents="none"
        style={[styles.thoughtDotLarge, { backgroundColor: dotFill }, bigDotStyle]}
      />
      <Animated.View
        pointerEvents="none"
        style={[styles.thoughtDotSmall, { backgroundColor: dotFill }, smallDotStyle]}
      />

      <Pressable
        onPress={onDismiss}
        disabled={!visible}
        accessibilityRole="button"
        accessibilityLabel={`${bubble.speakerName}说：${bubble.text}。轻点可收起`}
        style={({ pressed }) => [
          styles.cardOuter,
          {
            maxWidth: Math.min(264, w - 32),
            borderColor: outerBorderColor,
            shadowColor: isTsun ? "#A78BFA" : "#7DD3FC",
          },
          pressed ? styles.cardPressed : null,
        ]}
        onLayout={(e) => {
          bubbleW.value = e.nativeEvent.layout.width;
          bubbleH.value = e.nativeEvent.layout.height;
        }}
      >
        <BlurView intensity={22} tint="dark" style={StyleSheet.absoluteFill} />
        <LinearGradient
          colors={[
            "rgba(16, 31, 68, 0.78)",
            "rgba(10, 20, 46, 0.86)",
            "rgba(8, 15, 36, 0.90)",
          ]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.cardGradient}
        >
          <View pointerEvents="none" style={styles.innerRim} />
          <LinearGradient
            pointerEvents="none"
            colors={[
              "rgba(255, 255, 255, 0)",
              "rgba(255, 255, 255, 0.34)",
              "rgba(255, 255, 255, 0)",
            ]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.topSpecHighlight}
          />

          <View style={styles.eyebrowRow}>
            <View style={styles.eyebrowLeft}>
              <Svg width={10} height={10} viewBox="0 0 12 12">
                <Path
                  d="M6 0.5 L7.4 4.6 L11.5 6 L7.4 7.4 L6 11.5 L4.6 7.4 L0.5 6 L4.6 4.6 Z"
                  fill={accentStarColor}
                />
              </Svg>
              <Text numberOfLines={1} style={styles.eyebrowName}>
                {bubble.speakerName}
              </Text>
              <Text style={styles.eyebrowDot}>·</Text>
              <Text style={[styles.eyebrowMood, { color: accentStarColor }]}>
                {moodLabel}
              </Text>
            </View>
            <Text style={styles.dismissHint}>轻点收起</Text>
          </View>

          <Animated.Text style={[styles.bodyText, textAnimStyle]}>
            {bubble.text}
          </Animated.Text>
        </LinearGradient>
      </Pressable>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    left: 0,
    top: 0,
    zIndex: 9,
  },
  thoughtDotLarge: {
    position: "absolute",
    left: 0,
    top: 0,
    width: 6.5,
    height: 6.5,
    borderRadius: 3.25,
    shadowColor: "#BAE6FD",
    shadowOpacity: 0.8,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 0 },
  },
  thoughtDotSmall: {
    position: "absolute",
    left: 0,
    top: 0,
    width: 3.5,
    height: 3.5,
    borderRadius: 1.75,
    shadowColor: "#BAE6FD",
    shadowOpacity: 0.7,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 0 },
  },
  cardOuter: {
    borderRadius: 20,
    borderWidth: 1,
    overflow: "hidden",
    shadowOpacity: 0.26,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 7,
  },
  cardPressed: {
    opacity: 0.92,
  },
  cardGradient: {
    paddingHorizontal: 15,
    paddingTop: 10,
    paddingBottom: 12,
  },
  innerRim: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    borderRadius: 19,
    borderWidth: 0.75,
    borderColor: "rgba(255, 255, 255, 0.1)",
  },
  topSpecHighlight: {
    position: "absolute",
    left: 22,
    right: 22,
    top: 0,
    height: 1,
  },
  eyebrowRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 6,
  },
  eyebrowLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    flexShrink: 1,
  },
  eyebrowName: {
    color: "rgba(240, 247, 255, 0.9)",
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 0.3,
    flexShrink: 1,
  },
  eyebrowDot: {
    color: "rgba(226, 232, 240, 0.45)",
    fontSize: 10,
  },
  eyebrowMood: {
    fontSize: 10.5,
    fontWeight: "500",
    letterSpacing: 0.2,
  },
  dismissHint: {
    color: "rgba(226, 232, 240, 0.42)",
    fontSize: 10,
    letterSpacing: 0.2,
  },
  bodyText: {
    color: "#F0F7FF",
    fontSize: 12.5,
    lineHeight: 20,
    letterSpacing: 0.2,
  },
});
