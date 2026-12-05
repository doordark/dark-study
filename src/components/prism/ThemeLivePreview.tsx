import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import React, { useEffect, useState, type ReactNode } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  withTiming,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  type SharedValue,
} from "react-native-reanimated";

import { PrismCard } from "@/components/prism/PrismCard";
import { resolvePrismCardFallbackStyle, resolvePrismNestedFill } from "@/components/prism/PrismLiquidGlass";
import { resolveBackgroundLayers } from "@/constants/backgrounds";
import { getTabLayerStyle, useTabTransition, type TabTransition } from "@/hooks/useTabEnterMotion";
import {
  CollapseViewport,
  SHEET_CLOSE_DURATION,
  SHEET_EASING,
  SHEET_OPEN_DURATION,
} from "@/components/Collapse";
import { useReducedTransparency } from "@/hooks/useReducedTransparency";
import { useSettings } from "@/store/useSettings";
import { rgba } from "@/theme/hct";
import { usePrismTheme } from "@/theme/PrismThemeProvider";
import { AppCorner, resolveSurfaceColor } from "@/theme/prismTokens";
import { tapHaptic } from "@/utils/haptics";

const MINI_TABS = [
  { key: "schedule", label: "课表", icon: "calendar" },
  { key: "grades", label: "成绩", icon: "school" },
  { key: "edit", label: "编辑", icon: "add-circle" },
  { key: "more", label: "更多", icon: "grid" },
  { key: "settings", label: "设置", icon: "options" },
] as const;

const PHONE_WIDTH = 178;
const PHONE_HEIGHT = Math.round((PHONE_WIDTH * 17) / 9);

function MiniTabLayer({ index, frame, progress, children }: {
  index: number;
  frame: SharedValue<TabTransition>;
  progress: SharedValue<number>;
  children: ReactNode;
}) {
  const motion = useAnimatedStyle(() => getTabLayerStyle(index, frame.get(), progress.get(), PHONE_WIDTH));
  return <Animated.View style={[StyleSheet.absoluteFill, styles.miniBody, motion]}>{children}</Animated.View>;
}

/**
 * 复刻 FlClash `ThemeLivePreview`：
 * 顶置迷你手机交互预览，实时反映明暗模式、主色、4 套 HCT 风格、
 * 悬浮/贴底导航栏、液态玻璃与 Tab 切换动效。
 */
export function ThemeLivePreview() {
  const {
    backgroundMode,
    colorScheme,
    isDark,
    floatingNavBar,
    tabAnimation,
    liquidGlassMode,
    minimalMode,
  } = usePrismTheme();
  const backgroundTint = useSettings((s) => s.backgroundTint);
  const backgroundEffect = useSettings((s) => s.backgroundEffect);
  const backgroundImage = useSettings((s) => s.backgroundImage);
  const backgroundDim = useSettings((s) => s.backgroundDim);
  const reduceTransparency = useReducedTransparency();
  const reducedMotion = useReducedMotion();
  const [selected, setSelected] = useState(0);
  const [editOpen, setEditOpen] = useState(false);
  const editProgress = useSharedValue(0);
  const editHeight = useSharedValue(0);
  useEffect(() => {
    const target = editOpen ? 1 : 0;
    editProgress.set(reducedMotion ? target : withTiming(target, {
      duration: editOpen ? SHEET_OPEN_DURATION : SHEET_CLOSE_DURATION,
      easing: SHEET_EASING,
    }));
  }, [editOpen, editProgress, reducedMotion]);
  const editScrimStyle = useAnimatedStyle(() => ({
    opacity: editProgress.get(),
  }));
  const [previewMode, setPreviewMode] = useState(tabAnimation);
  if (previewMode !== tabAnimation) {
    setPreviewMode(tabAnimation);
    setEditOpen(false);
    setSelected(selected === 0 ? 1 : 0);
  }

  const pageColor = resolveSurfaceColor(colorScheme, "page");
  const hasGlass = (liquidGlassMode !== "none" || minimalMode) && !reduceTransparency;
  const { wallpaper, preset, gradientColors, showAurora, wallpaperDimColor } =
    resolveBackgroundLayers({
      mode: backgroundMode, tint: backgroundTint, effect: backgroundEffect,
      image: backgroundImage, dim: backgroundDim, isDark, richGlass: hasGlass,
    });
  const glowRgb = hasGlass
    ? isDark ? preset.glassDarkGlowRgb : preset.glassLightGlowRgb
    : preset.glowRgb;
  const cardFallback = resolvePrismCardFallbackStyle(
    colorScheme,
    liquidGlassMode,
  );
  const solidCardColor = resolveSurfaceColor(colorScheme, "card");
  const cardColor = minimalMode
    ? "transparent"
    : hasGlass
      ? (cardFallback.backgroundColor as string)
      : solidCardColor;
  const nestedMode = minimalMode && liquidGlassMode === "none" ? "standard" : liquidGlassMode;
  const blockColor = resolvePrismNestedFill(colorScheme, "block", nestedMode);
  const insetColor = resolvePrismNestedFill(colorScheme, "inset", nestedMode);

  const { frame, progress, from, to } = useTabTransition(selected, tabAnimation);

  const handleSelectTab = (index: number) => {
    if (index === 2) {
      tapHaptic();
      setEditOpen((open) => !open);
      return;
    }
    setEditOpen(false);
    if (index === selected) return;
    tapHaptic();
    setSelected(index);
  };

  const sheetFill = isDark
    ? rgba(colorScheme.darkGlassTint, liquidGlassMode === "ultra" ? 0.61 : 0.74)
    : rgba(colorScheme.surfaceBright, 0.86);
  const sheetBorderColor = isDark
    ? "rgba(255,255,255,0.16)"
    : "rgba(255,255,255,0.78)";
  const barFill = minimalMode
    ? "transparent"
    : hasGlass
      ? isDark
        ? rgba(colorScheme.darkGlassTint, liquidGlassMode === "ultra" ? 0.61 : 0.74)
        : rgba(colorScheme.surfaceBright, 0.76)
      : isDark
        ? blockColor
        : cardColor;
  const barBorderColor = minimalMode
    ? rgba(colorScheme.onSurface, isDark ? 0.12 : 0.07)
    : hasGlass
      ? sheetBorderColor
      : rgba(colorScheme.onSurface, 0.08);
  const pillFill = minimalMode ? "transparent" : barFill;
  const surfaceRim = minimalMode ? "transparent" : barBorderColor;
  const lensFill = hasGlass
    ? isDark
      ? rgba(colorScheme.primary, 0.24)
      : rgba(colorScheme.primary, 0.14)
    : rgba(colorScheme.primary, isDark ? 0.2 : 0.12);
  const miniPage = (index: number) => (
    <MiniPage
      page={MINI_TABS[index].key}
      title={MINI_TABS[index].label}
      card={cardColor}
      pill={pillFill}
      block={blockColor}
      inset={insetColor}
      accent={colorScheme.primary}
      selectedFill={lensFill}
      ink={colorScheme.onSurface}
      muted={colorScheme.onSurfaceVariant}
      rim={surfaceRim}
    />
  );

  return (
    <PrismCard
      radius={AppCorner.xxl}
      padding={20}
      style={styles.outerCard}
      contentStyle={styles.outerContent}
    >
      <View
        style={[
          styles.phoneShell,
          {
            width: PHONE_WIDTH,
            height: PHONE_HEIGHT,
            backgroundColor: backgroundMode === "solid" ? pageColor : gradientColors[0],
            borderColor: rgba(colorScheme.onSurface, isDark ? 0.14 : 0.1),
          },
        ]}
      >
        {backgroundMode !== "solid" ? (
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            {wallpaper ? (
              <>
                <Image
                  source={{ uri: wallpaper }}
                  style={StyleSheet.absoluteFill}
                  resizeMode="cover"
                  resizeMethod="resize"
                  fadeDuration={0}
                />
                <View style={[StyleSheet.absoluteFill, { backgroundColor: wallpaperDimColor }]} />
              </>
            ) : (
              <>
                <LinearGradient
                  style={StyleSheet.absoluteFill}
                  colors={gradientColors}
                  start={{ x: 0.12, y: 0 }}
                  end={{ x: 0.88, y: 1 }}
                />
                {showAurora ? (
                  <LinearGradient
                    style={StyleSheet.absoluteFill}
                    colors={[`rgba(${glowRgb[0]},0.28)`, `rgba(${glowRgb[1]},0.05)`, `rgba(${glowRgb[2]},0.23)`]}
                    start={{ x: 1, y: 0 }}
                    end={{ x: 0, y: 1 }}
                  />
                ) : null}
              </>
            )}
          </View>
        ) : null}

        {/* 迷你状态栏 */}
        <View style={styles.miniStatusBar}>
          <View
            style={[
              styles.miniStatusDot,
              { backgroundColor: rgba(colorScheme.onSurface, 0.55) },
            ]}
          />
          <View
            style={[
              styles.miniPillCap,
              { backgroundColor: rgba(colorScheme.onSurface, 0.16) },
            ]}
          />
          <View
            style={[
              styles.miniStatusBattery,
              { backgroundColor: rgba(colorScheme.onSurface, 0.55) },
            ]}
          />
        </View>

        <View style={{ flex: 1, overflow: "hidden" }}>
          {(from === null ? [to] : [from, to]).map(index => (
            <MiniTabLayer key={index} index={index} frame={frame} progress={progress}>
              {miniPage(index)}
            </MiniTabLayer>
          ))}
        </View>

        <Animated.View
          pointerEvents={editOpen ? "auto" : "none"}
          style={[StyleSheet.absoluteFill, { backgroundColor: rgba(colorScheme.scrim, 0.21) }, editScrimStyle]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            accessibilityRole="button"
            accessibilityLabel="关闭编辑预览"
            onPress={() => setEditOpen(false)}
          />
        </Animated.View>
        <CollapseViewport height={editHeight} progress={editProgress} style={styles.editViewport}>
        <View
          pointerEvents="none"
          onLayout={({ nativeEvent }) => editHeight.set(nativeEvent.layout.height)}
          style={[styles.editPanel, { borderColor: sheetBorderColor, backgroundColor: sheetFill }]}
        >
          <View style={[styles.editHandle, { backgroundColor: rgba(colorScheme.onSurfaceVariant, 0.36) }]} />
          <Text style={[styles.miniTitle, { textAlign: "center", color: colorScheme.onSurface }]}>编辑与管理</Text>
          {(["添加课程", "导入课表 / 课程", "节假日调休"] as const).map((label, index) => (
            <View key={label} style={[styles.previewRow, { backgroundColor: minimalMode ? solidCardColor : cardColor }]}>
              <Ionicons name={["add-circle", "sparkles", "swap-horizontal"][index] as MiniIcon} size={8} color={colorScheme.primary} />
              <Text style={{ fontSize: 7, color: colorScheme.onSurface }}>{label}</Text>
            </View>
          ))}
        </View>
        </CollapseViewport>

        {/* 迷你底部导航栏（实时预览悬浮胶囊 vs 贴底栏、液态玻璃、主色高亮） */}
        <View
          style={[
            styles.miniDockWrap,
            floatingNavBar ? styles.miniDockFloating : styles.miniDockDocked,
            {
              backgroundColor: barFill,
              borderColor: barBorderColor,
            },
          ]}
        >
          {MINI_TABS.map((tab, idx) => {
            const active = idx === selected;
            return (
              <Pressable
                key={tab.key}
                onPress={() => handleSelectTab(idx)}
                accessibilityRole={idx === 2 ? "button" : "tab"}
                accessibilityState={idx === 2 ? { expanded: editOpen } : { selected: active }}
                accessibilityLabel={`预览${tab.label}`}
                style={[
                  styles.miniTabBtn,
                  active && {
                    backgroundColor: lensFill,
                    borderColor: hasGlass
                      ? rgba(colorScheme.primary, 0.35)
                      : "transparent",
                    borderWidth: hasGlass ? StyleSheet.hairlineWidth : 0,
                  },
                ]}
              >
                <Ionicons
                  name={tab.icon}
                  size={10}
                  color={active ? colorScheme.primary : colorScheme.onSurfaceVariant}
                />
                <Text allowFontScaling={false} style={{ fontSize: 6, color: active ? colorScheme.primary : colorScheme.onSurfaceVariant }}>
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <Text
        style={[
          styles.caption,
          { color: colorScheme.onSurfaceVariant },
        ]}
      >
        点击迷你底栏，实时预览配色与切换动画
      </Text>
    </PrismCard>
  );
}

type MiniIcon = keyof typeof Ionicons.glyphMap;

function MiniPage({ page, title, card, pill, block, inset, accent, selectedFill, ink, muted, rim }: {
  page: typeof MINI_TABS[number]["key"];
  title: string;
  card: string;
  pill: string;
  block: string;
  inset: string;
  accent: string;
  selectedFill: string;
  ink: string;
  muted: string;
  rim: string;
}) {
  const text = (label: string, size = 8, color = ink, strong = false) => (
    <Text allowFontScaling={false} numberOfLines={1} style={{ fontSize: size, color, fontWeight: strong ? "700" : "500" }}>
      {label}
    </Text>
  );
  const icon = (name: MiniIcon, size = 8, color = muted) => <Ionicons name={name} size={size} color={color} />;
  const row = (options: readonly string[], active: number, compact = false) => (
    <View style={[styles.miniTrack, { backgroundColor: pill, borderColor: rim }]}>
      {options.map((label, index) => (
        <View key={label} style={[styles.miniCell, index === active && { backgroundColor: selectedFill }]}>
          {text(label, compact ? 6 : 7, index === active ? accent : muted, index === active)}
        </View>
      ))}
    </View>
  );
  const list = (items: readonly [string, MiniIcon][]) => items.map(([label, glyph]) => (
    <View key={label} style={[styles.previewRow, { backgroundColor: card }]}>
      <View style={[styles.previewChip, { backgroundColor: selectedFill }]}>{icon(glyph, 10, accent)}</View>
      <View style={{ flex: 1 }}>{text(label, 8, ink, true)}</View>
      {icon("chevron-forward", 7)}
    </View>
  ));

  if (page === "schedule") {
    return (
      <>
        <View style={styles.inline}>{text("大二上", 8, accent, true)}{icon("chevron-down", 7, accent)}</View>
        <View style={styles.spaced}>
          <View style={styles.inline}>{text("第 11 周", 12, ink, true)}{text("12月1日 周二", 6, muted)}</View>
          <View style={styles.inline}>
            <View style={[styles.miniCapsule, { backgroundColor: pill, borderColor: rim }]}>
              <View style={[styles.miniCell, { flex: 0, backgroundColor: selectedFill }]}>{icon("today", 7, accent)}</View>
              {icon("grid", 7)}
            </View>
            <View style={[styles.miniCapsule, { backgroundColor: pill, borderColor: rim }]}>
              {icon("time-outline", 7)}{text("20:12", 7)}
            </View>
          </View>
        </View>
        {row(["8", "9", "10", "11", "12", "13", "14", "15"], 3)}
        {row(["周一", "周二", "周三", "周四", "周五", "周六", "周日"], 1, true)}
        {(["用 JavaScript 开发 Web 应用", "体育"] as const).map((label, index) => (
          <View key={label} style={[styles.miniCourse, { backgroundColor: card, borderColor: rim }]}>
            <View style={[styles.miniAccent, { backgroundColor: accent }]} />
            <View style={{ flex: 1, gap: 4 }}>
              <View style={styles.spaced}>
                <View style={{ flex: 1 }}>{text(label, 8, ink, true)}</View>
                <View style={[styles.previewChip, { backgroundColor: inset }]}>{text("已结束", 5, muted)}</View>
              </View>
              <View style={styles.inline}>
                {text(index === 0 ? "13:30–15:10" : "15:25–17:05", 7, ink, true)}
                <View style={[styles.previewChip, { backgroundColor: block }]}>{text(index === 0 ? "第6–7节" : "第8–9节", 6, muted)}</View>
                {text("1–18周", 6, muted)}
              </View>
              <View style={styles.inline}>
                {icon("ellipse", 4, accent)}
                {text(index === 0 ? "博易 C503" : "屏峰大馆篮球馆", 7)}
              </View>
            </View>
          </View>
        ))}
        <View style={[styles.previewRow, { justifyContent: "center", backgroundColor: card }]}>
          {text("今天没有其他安排", 7, muted)}
        </View>
        <View style={[styles.miniOrb, { backgroundColor: pill, borderColor: rim }]}>
          {icon("chatbubble-ellipses-outline", 10, accent)}
        </View>
      </>
    );
  }

  return (
    <>
      {text(title, 14, ink, true)}
      {page === "grades" ? (
        <>
          {row(["全部学年", "大一", "大二", "+ 学年"], 0)}
          <View style={[styles.summary, { backgroundColor: card, borderColor: rim }]}>
            {text("全部学年总成绩", 8, muted, true)}
            <View style={styles.inline}>
              {text("2.84", 23, ink, true)}
              {text("77.68", 13, muted, true)}
            </View>
          </View>
          {list([["大一上", "school-outline"], ["大一下", "school-outline"]])}
        </>
      ) : page === "more" ? (
        <View style={styles.tiles}>
          {([
            ["待办 / 考试", "checkbox-outline", accent],
            ["专注 / 考勤", "timer-outline", "#4C88BC"],
            ["课表对比", "people-outline", "#9778C3"],
            ["搜索与统计", "search-outline", "#C2854A"],
            ["导出与分享", "share-outline", accent],
          ] as const).map(([label, glyph, tint]) => (
            <View key={label} style={[styles.tile, { backgroundColor: card, borderColor: rim }]}>
              <View style={styles.spaced}>
                <View style={[styles.previewChip, { backgroundColor: rgba(tint, 0.16) }]}>{icon(glyph, 11, tint)}</View>
                {icon("ellipse", 4, tint)}
              </View>
              {text(label, 7, ink, true)}
            </View>
          ))}
        </View>
      ) : (
        <>
          <View style={[styles.summary, { backgroundColor: card, borderColor: rim }]}>
            {text("当前课表", 7, muted)}
            {text("大二上", 11, ink, true)}
          </View>
          {list([["外观与主题", "color-palette-outline"], ["课表与学期", "calendar-outline"], ["提醒与小组件", "notifications-outline"]])}
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  outerCard: {
    marginBottom: 14,
  },
  outerContent: {
    alignItems: "center",
    justifyContent: "center",
  },
  phoneShell: {
    borderRadius: 24,
    borderCurve: "continuous",
    borderWidth: 2,
    overflow: "hidden",
    position: "relative",
    paddingTop: 10,
  },
  miniStatusBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    marginBottom: 8,
  },
  miniStatusDot: {
    width: 14,
    height: 4,
    borderRadius: 2,
  },
  miniPillCap: {
    width: 28,
    height: 7,
    borderRadius: 4,
  },
  miniStatusBattery: {
    width: 12,
    height: 5,
    borderRadius: 2,
  },
  miniTitle: { fontSize: 9, fontWeight: "700" },
  miniBody: { flex: 1, paddingHorizontal: 8, gap: 6 },
  inline: { flexDirection: "row", alignItems: "center", gap: 4 },
  spaced: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 3 },
  miniTrack: { flexDirection: "row", gap: 1, padding: 2, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth },
  miniCell: { flex: 1, minHeight: 13, minWidth: 11, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  miniCapsule: { flexDirection: "row", alignItems: "center", gap: 2, paddingHorizontal: 3, borderRadius: 10, minHeight: 16, borderWidth: StyleSheet.hairlineWidth },
  miniCourse: { flexDirection: "row", gap: 4, padding: 6, borderRadius: 11, borderWidth: StyleSheet.hairlineWidth },
  miniAccent: { width: 2, borderRadius: 2 },
  previewRow: { flexDirection: "row", alignItems: "center", padding: 6, gap: 5, borderRadius: 8 },
  previewChip: { paddingHorizontal: 3, paddingVertical: 2, borderRadius: 4 },
  summary: { padding: 8, gap: 4, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 5 },
  tile: { width: "48%", borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, padding: 6, gap: 8 },
  miniOrb: { width: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center", alignSelf: "flex-end", marginTop: 14, borderWidth: StyleSheet.hairlineWidth },
  editViewport: { position: "absolute", bottom: 0, left: 0, right: 0 },
  editPanel: { position: "absolute", top: 0, left: 0, right: 0, padding: 8, paddingBottom: 46, borderTopLeftRadius: 17, borderTopRightRadius: 17, borderWidth: 1, gap: 5 },
  editHandle: { width: 20, height: 2, borderRadius: 1, alignSelf: "center" },
  miniDockWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
  },
  miniDockFloating: {
    left: 10,
    right: 10,
    bottom: 9,
    height: 30,
    borderRadius: 15,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 4,
  },
  miniDockDocked: {
    height: 34,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 6,
    paddingBottom: 2,
  },
  miniTabBtn: {
    flex: 1,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  caption: {
    marginTop: 12,
    fontSize: 11.5,
    fontWeight: "500",
    textAlign: "center",
  },
});
