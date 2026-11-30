import Ionicons from "@expo/vector-icons/Ionicons";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import { PrismCard } from "@/components/prism/PrismCard";
import { rgba } from "@/theme/hct";
import { usePrismTheme } from "@/theme/PrismThemeProvider";
import { AppCorner, resolveSurfaceColor } from "@/theme/prismTokens";
import { tapHaptic } from "@/utils/haptics";

const MINI_TABS = [
  { key: "schedule", label: "课表", icon: "calendar" },
  { key: "grades", label: "成绩", icon: "school" },
  { key: "assistant", label: "助手", icon: "chatbubble-ellipses" },
  { key: "settings", label: "设置", icon: "options" },
] as const;

const PHONE_WIDTH = 168;
const PHONE_HEIGHT = Math.round((PHONE_WIDTH * 17) / 9);

/**
 * 复刻 FlClash `ThemeLivePreview`：
 * 顶置迷你手机交互预览，实时反映明暗模式、纯黑 OLED、主色、4 套 HCT 风格、
 * 悬浮/贴底导航栏、液态玻璃与 Tab 切换动效。
 */
export function ThemeLivePreview() {
  const {
    colorScheme,
    isDark,
    floatingNavBar,
    tabAnimation,
    liquidGlassMode,
  } = usePrismTheme();
  const reducedMotion = useReducedMotion();
  const [selected, setSelected] = useState(0);
  const prevTabAnimRef = useRef(tabAnimation);

  const pageColor = resolveSurfaceColor(colorScheme, "page");
  const cardColor = resolveSurfaceColor(colorScheme, "card");
  const blockColor = resolveSurfaceColor(colorScheme, "block");
  const insetColor = resolveSurfaceColor(colorScheme, "inset");
  const hasGlass = liquidGlassMode !== "none";

  const contentOpacity = useSharedValue(1);
  const contentTranslateX = useSharedValue(0);

  const playTabTransition = useCallback(
    (direction: number) => {
      if (reducedMotion || tabAnimation === "none") {
        contentOpacity.set(1);
        contentTranslateX.set(0);
        return;
      }
      if (tabAnimation === "fade") {
        contentTranslateX.set(0);
        contentOpacity.set(0.35);
        contentOpacity.set(
          withTiming(1, {
            duration: 210,
            easing: Easing.out(Easing.cubic),
          }),
        );
        return;
      }
      contentTranslateX.set(direction * 18);
      contentOpacity.set(0.75);
      contentTranslateX.set(
        withTiming(0, {
          duration: 220,
          easing: Easing.out(Easing.cubic),
        }),
      );
      contentOpacity.set(
        withTiming(1, {
          duration: 220,
          easing: Easing.out(Easing.cubic),
        }),
      );
    },
    [reducedMotion, tabAnimation, contentOpacity, contentTranslateX],
  );

  // 当用户在下方切换「页面切换动画」选项时，立即播放一次预览动效
  useEffect(() => {
    if (prevTabAnimRef.current === tabAnimation) return;
    prevTabAnimRef.current = tabAnimation;
    playTabTransition(1);
  }, [tabAnimation, playTabTransition]);

  useEffect(
    () => () => {
      cancelAnimation(contentOpacity);
      cancelAnimation(contentTranslateX);
    },
    [contentOpacity, contentTranslateX],
  );

  const handleSelectTab = (index: number) => {
    if (index === selected) return;
    tapHaptic();
    const dir = index > selected ? 1 : -1;
    setSelected(index);
    playTabTransition(dir);
  };

  const contentAnimStyle = useAnimatedStyle(() => ({
    opacity: contentOpacity.get(),
    transform: [{ translateX: contentTranslateX.get() }],
  }));

  const activeTab = MINI_TABS[selected];
  const barFill = hasGlass
    ? isDark
      ? rgba(colorScheme.darkGlassTint, 0.72)
      : rgba("#F4F4F4", 0.82)
    : isDark
      ? blockColor
      : cardColor;
  const barBorderColor = hasGlass
    ? isDark
      ? "rgba(255,255,255,0.16)"
      : "rgba(255,255,255,0.78)"
    : rgba(colorScheme.onSurface, 0.08);
  const lensFill = hasGlass
    ? isDark
      ? rgba(colorScheme.primary, 0.24)
      : rgba(colorScheme.primary, 0.14)
    : rgba(colorScheme.primary, isDark ? 0.2 : 0.12);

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
            backgroundColor: pageColor,
            borderColor: rgba(colorScheme.onSurface, isDark ? 0.14 : 0.1),
          },
        ]}
      >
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

        {/* 迷你顶栏标题 + 悬浮玻璃小按钮 */}
        <View style={styles.miniHeader}>
          <Text
            style={[styles.miniTitle, { color: colorScheme.onSurface }]}
            numberOfLines={1}
          >
            {activeTab.label}
          </Text>
          <View style={styles.miniHeaderActions}>
            <View
              style={[
                styles.miniGlassCircle,
                {
                  backgroundColor: barFill,
                  borderColor: barBorderColor,
                },
              ]}
            />
            <View
              style={[
                styles.miniGlassCircle,
                {
                  backgroundColor: colorScheme.primary,
                  borderColor: "transparent",
                },
              ]}
            />
          </View>
        </View>

        {/* 迷你分层内容区（体现 4 层明度：page -> card -> block -> inset） */}
        <Animated.View style={[styles.miniBody, contentAnimStyle]}>
          {selected === 0 ? (
            <>
              <View style={[styles.miniCard, { backgroundColor: cardColor }]}>
                <View style={styles.miniRowHeader}>
                  <View
                    style={[
                      styles.miniAccentBar,
                      { backgroundColor: colorScheme.primary },
                    ]}
                  />
                  <View
                    style={[
                      styles.miniLineLong,
                      { backgroundColor: rgba(colorScheme.onSurface, 0.72) },
                    ]}
                  />
                </View>
                <View
                  style={[styles.miniSubBlock, { backgroundColor: blockColor }]}
                >
                  <View
                    style={[styles.miniInsetChip, { backgroundColor: insetColor }]}
                  />
                  <View
                    style={[
                      styles.miniLineShort,
                      { backgroundColor: rgba(colorScheme.onSurfaceVariant, 0.5) },
                    ]}
                  />
                </View>
              </View>
              <View style={[styles.miniCard, { backgroundColor: cardColor }]}>
                <View
                  style={[
                    styles.miniLineMed,
                    { backgroundColor: rgba(colorScheme.onSurface, 0.65) },
                  ]}
                />
                <View
                  style={[
                    styles.miniLineLong,
                    {
                      marginTop: 5,
                      backgroundColor: rgba(colorScheme.onSurfaceVariant, 0.36),
                    },
                  ]}
                />
              </View>
            </>
          ) : (
            <View style={[styles.miniCard, { backgroundColor: cardColor }]}>
              <View style={styles.miniRowHeader}>
                <View
                  style={[
                    styles.miniInsetChip,
                    { backgroundColor: rgba(colorScheme.primary, 0.2) },
                  ]}
                />
                <View
                  style={[
                    styles.miniLineMed,
                    { backgroundColor: rgba(colorScheme.onSurface, 0.7) },
                  ]}
                />
              </View>
              <View
                style={[styles.miniSubBlock, { backgroundColor: blockColor }]}
              >
                <View
                  style={[
                    styles.miniLineLong,
                    { backgroundColor: rgba(colorScheme.onSurfaceVariant, 0.45) },
                  ]}
                />
              </View>
              <View
                style={[
                  styles.miniSubBlock,
                  { backgroundColor: blockColor, marginTop: 5 },
                ]}
              >
                <View
                  style={[
                    styles.miniLineShort,
                    { backgroundColor: rgba(colorScheme.primary, 0.65) },
                  ]}
                />
              </View>
            </View>
          )}

          {/* 第三张半透入底栏下方的列表卡，体现悬浮玻璃底栏透视效果 */}
          <View
            style={[
              styles.miniCard,
              styles.miniBottomCard,
              { backgroundColor: cardColor },
            ]}
          >
            <View
              style={[
                styles.miniLineMed,
                { backgroundColor: rgba(colorScheme.onSurface, 0.55) },
              ]}
            />
            <View
              style={[
                styles.miniLineShort,
                {
                  marginTop: 5,
                  backgroundColor: rgba(colorScheme.primary, 0.5),
                },
              ]}
            />
          </View>
        </Animated.View>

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
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`预览${tab.label}标签`}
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
                  size={12}
                  color={active ? colorScheme.primary : colorScheme.onSurfaceVariant}
                />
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
        点击下方迷你导航图标，实时预览配色与切换动画
      </Text>
    </PrismCard>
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
  miniHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    marginBottom: 8,
  },
  miniTitle: {
    fontSize: 13,
    fontWeight: "700",
  },
  miniHeaderActions: {
    flexDirection: "row",
    gap: 5,
  },
  miniGlassCircle: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: StyleSheet.hairlineWidth,
  },
  miniBody: {
    flex: 1,
    paddingHorizontal: 10,
    gap: 8,
  },
  miniCard: {
    borderRadius: 12,
    borderCurve: "continuous",
    padding: 9,
  },
  miniBottomCard: {
    opacity: 0.92,
  },
  miniRowHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 6,
  },
  miniAccentBar: {
    width: 4,
    height: 12,
    borderRadius: 2,
  },
  miniSubBlock: {
    borderRadius: 7,
    padding: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  miniInsetChip: {
    width: 12,
    height: 12,
    borderRadius: 4,
  },
  miniLineLong: {
    height: 5,
    borderRadius: 3,
    width: "72%",
  },
  miniLineMed: {
    height: 5,
    borderRadius: 3,
    width: "54%",
  },
  miniLineShort: {
    height: 5,
    borderRadius: 3,
    width: "38%",
  },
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
