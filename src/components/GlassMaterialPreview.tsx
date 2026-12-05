import Ionicons from "@expo/vector-icons/Ionicons";
import { BlurTargetView } from "expo-blur";
import { LinearGradient as ExpoLinearGradient } from "expo-linear-gradient";
import { startTransition, useCallback, useEffect, useId, useRef, useState, type ComponentRef } from "react";
import { findNodeHandle, Platform, StyleSheet, Text, View } from "react-native";
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";

import { BACKGROUND_PRESETS, resolveTint } from "@/constants/backgrounds";
import { coursePalette } from "@/constants/palette";
import { GlassContainer, GlassTargetProvider } from "@/components/GlassContainer";
import { NativeLiquidGlassTargetView } from "@/components/LiquidGlassNative";
import { PrismLiquidGlass, resolvePrismCardFallbackStyle, usePrismGlassMode } from "@/components/prism/PrismLiquidGlass";
import { usePrismTheme } from "@/theme/PrismThemeProvider";
import { resolveSurfaceColor } from "@/theme/prismTokens";
import { rgba } from "@/theme/hct";
import { useReducedTransparency } from "@/hooks/useReducedTransparency";
import { useSettings, type CardMaterial } from "@/store/useSettings";
import { appRenderQuality } from "@/utils/renderQuality";

const PREVIEW_CARD_RADIUS = 15;

export function GlassMaterialPreview({ material }: { material: CardMaterial }) {
  const id = useId().replace(/[^\w-]/g, "");
  const target = useRef<ComponentRef<typeof View> | null>(null);
  const [targetId, setTargetId] = useState<number | undefined>(undefined);
  const bindTarget = useCallback((node: ComponentRef<typeof View> | null) => {
    target.current = node;
    const nextId = node ? (findNodeHandle(node) ?? undefined) : undefined;
    startTransition(() => {
      setTargetId((prev) => (prev === nextId ? prev : nextId));
    });
  }, []);
  const [captureReady, setCaptureReady] = useState(Platform.OS !== "android");
  useEffect(() => {
    if (captureReady) return;
    const timer = setTimeout(() => {
      startTransition(() => setCaptureReady(true));
    }, 220);
    return () => clearTimeout(timer);
  }, [captureReady]);
  const { colorScheme, isDark, liquidGlassMode } = usePrismTheme();
  const prismMode = usePrismGlassMode(liquidGlassMode === "ultra" ? "ultra" : "standard");
  const prismGlass = material === "prism" && prismMode !== "none";
  const ultraPrism = prismGlass && prismMode === "ultra";
  // 纯色背景下也保留彩色样品底图，便于比较不同材质的折射。
  const backgroundTint = useSettings((s) => s.backgroundTint);
  const showCourseAccentBar = useSettings((s) => s.showCourseAccentBar);
  const preset = BACKGROUND_PRESETS[resolveTint(backgroundTint)];
  const reduceTransparency = useReducedTransparency();
  const translucent =
    prismGlass ||
    (!reduceTransparency &&
      (material === "frosted" || (material === "glass" && appRenderQuality(liquidGlassMode).blur)));
  const capture =
    captureReady &&
    !reduceTransparency &&
    (ultraPrism || (appRenderQuality(liquidGlassMode).blur && (material === "glass" || material === "frosted"))) &&
    Platform.OS === "android" &&
    Number(Platform.Version) >= 31;
  const Background = capture
    ? (NativeLiquidGlassTargetView ?? BlurTargetView)
    : View;

  const baseColors = isDark ? preset.glassDark : preset.glassLight;
  const glows = isDark ? preset.glassDarkGlowRgb : preset.glassLightGlowRgb;
  const accentColor = coursePalette.sky.solid;
  const blockSurface = resolveSurfaceColor(colorScheme, "block");

  const cardInner = (
    <>
      {translucent ? (
        <ExpoLinearGradient
          pointerEvents="none"
          colors={[
            rgba(accentColor, isDark ? 0.14 : 0.08),
            rgba(accentColor, 0),
          ]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0.85 }}
          style={StyleSheet.absoluteFill}
        />
      ) : null}

      {showCourseAccentBar ? (
        <View
          pointerEvents="none"
          style={[
            styles.accentBar,
            { backgroundColor: accentColor },
          ]}
        />
      ) : null}

      <View
        style={[
          styles.cardBody,
          !showCourseAccentBar ? styles.cardBodyNoBar : undefined,
        ]}
      >
        <Text
          allowFontScaling={false}
          numberOfLines={1}
          style={[styles.courseTitle, { color: colorScheme.onSurface }]}
        >
          高等数学
        </Text>

        <View style={styles.metaRow}>
          <Text
            allowFontScaling={false}
            numberOfLines={1}
            style={[styles.timeText, { color: colorScheme.onSurface }]}
          >
            08:00–09:40
          </Text>
          <View style={[styles.periodChip, { backgroundColor: blockSurface }]}>
            <Text
              allowFontScaling={false}
              numberOfLines={1}
              style={[styles.periodText, { color: colorScheme.onSurfaceVariant }]}
            >
              第1–2节
            </Text>
          </View>
        </View>

        <View style={styles.locationRow}>
          <View style={styles.classroomWrap}>
            <View style={[styles.classroomDot, { backgroundColor: accentColor }]} />
            <Text
              allowFontScaling={false}
              numberOfLines={1}
              style={[styles.classroomText, { color: colorScheme.onSurface }]}
            >
              教A-301
            </Text>
          </View>
          <View style={styles.teacherWrap}>
            <Ionicons
              name="person-outline"
              size={9}
              color={colorScheme.onSurfaceVariant}
            />
            <Text
              allowFontScaling={false}
              numberOfLines={1}
              style={[styles.teacherText, { color: colorScheme.onSurfaceVariant }]}
            >
              张教授
            </Text>
          </View>
        </View>
      </View>
    </>
  );

  return (
    <GlassTargetProvider
      target={capture ? target : undefined}
      targetId={capture ? targetId : undefined}
    >
      <View
        pointerEvents="none"
        style={[styles.tile, { backgroundColor: baseColors[0] }]}
      >
        <Background
          ref={capture ? bindTarget : undefined}
          style={StyleSheet.absoluteFill}
        >
          <Svg
            width="100%"
            height="100%"
            viewBox="0 0 200 130"
            preserveAspectRatio="none"
          >
            <Defs>
              <LinearGradient id={`${id}-bg`} x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0" stopColor={baseColors[0]} />
                <Stop offset="0.52" stopColor={baseColors[1]} />
                <Stop offset="1" stopColor={baseColors[2]} />
              </LinearGradient>
              <LinearGradient id={`${id}-wave`} x1="4%" y1="88%" x2="96%" y2="8%">
                <Stop offset="0" stopColor={`rgb(${glows[0]})`} stopOpacity={0.92} />
                <Stop offset="0.5" stopColor={`rgb(${glows[1]})`} stopOpacity={0.86} />
                <Stop offset="1" stopColor={`rgb(${glows[2]})`} stopOpacity={0.9} />
              </LinearGradient>
              <LinearGradient id={`${id}-arc`} x1="0%" y1="20%" x2="100%" y2="85%">
                <Stop offset="0" stopColor={`rgb(${glows[3]})`} stopOpacity={0.92} />
                <Stop offset="0.55" stopColor={`rgb(${glows[0]})`} stopOpacity={0.78} />
                <Stop offset="1" stopColor={`rgb(${glows[2]})`} stopOpacity={0.85} />
              </LinearGradient>
            </Defs>
            <Rect width="200" height="130" fill={`url(#${id}-bg)`} />
            <Path
              d="M-12 18 C 46 14 78 88 214 102 L 214 140 H -12 Z"
              fill={`url(#${id}-wave)`}
            />
            <Path
              d="M158 -12 C 138 28 124 72 206 106 L 218 -12 Z"
              fill={`url(#${id}-arc)`}
            />
            <Path
              d="M-10 92 C 38 66 76 96 108 136 H -10 Z"
              fill={`rgb(${glows[3]})`}
              fillOpacity={0.72}
            />
          </Svg>
        </Background>
        {material === "prism" ? (
          <View style={[
            styles.sample,
            styles.prismSample,
            !ultraPrism && resolvePrismCardFallbackStyle(colorScheme, "standard"),
          ]}>
            {ultraPrism ? (
              <PrismLiquidGlass
                preset="card"
                mode="ultra"
                radius={PREVIEW_CARD_RADIUS}
                style={StyleSheet.absoluteFill}
              />
            ) : null}
            {cardInner}
          </View>
        ) : material === "flat" ? (
          <View
            style={[
              styles.sample,
              styles.prismSample,
              { backgroundColor: resolveSurfaceColor(colorScheme, "card") },
            ]}
          >
            {cardInner}
          </View>
        ) : (
          <GlassContainer
            material={material}
            accentColor={accentColor}
            tint={isDark ? "dark" : "light"}
            radius={PREVIEW_CARD_RADIUS}
            borderOpacity={material === "frosted" ? 0.24 : 0.2}
            style={styles.sample}
          >
            {cardInner}
          </GlassContainer>
        )}
      </View>
    </GlassTargetProvider>
  );
}

const styles = StyleSheet.create({
  tile: {
    aspectRatio: 1.38,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 15,
    overflow: "hidden",
  },
  sample: {
    width: "88%",
    justifyContent: "center",
  },
  prismSample: {
    borderRadius: PREVIEW_CARD_RADIUS,
    borderCurve: "continuous",
    overflow: "hidden",
  },
  accentBar: {
    position: "absolute",
    left: 5,
    top: 10,
    bottom: 10,
    width: 3,
    borderRadius: 1.5,
    opacity: 0.88,
  },
  cardBody: {
    paddingLeft: 13,
    paddingRight: 9,
    paddingVertical: 8,
  },
  cardBodyNoBar: {
    paddingLeft: 9,
  },
  courseTitle: {
    fontSize: 11.5,
    lineHeight: 15,
    fontWeight: "700",
  },
  metaRow: {
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  timeText: {
    fontSize: 9,
    lineHeight: 12,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  periodChip: {
    borderRadius: 4,
    paddingHorizontal: 4,
    paddingVertical: 1.5,
  },
  periodText: {
    fontSize: 8,
    lineHeight: 10,
    fontWeight: "600",
  },
  locationRow: {
    marginTop: 5,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  classroomWrap: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 1,
  },
  classroomDot: {
    width: 4.5,
    height: 4.5,
    borderRadius: 2.25,
    marginRight: 4,
  },
  classroomText: {
    fontSize: 9,
    lineHeight: 12,
    fontWeight: "500",
    flexShrink: 1,
  },
  teacherWrap: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 0,
  },
  teacherText: {
    marginLeft: 2.5,
    fontSize: 9,
    lineHeight: 12,
  },
});
