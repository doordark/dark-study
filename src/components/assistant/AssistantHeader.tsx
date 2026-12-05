import { PAGE_HEADER_TOP, usePageHeaderHeight } from "@/components/PageHeader";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import React, { useEffect } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";

import { PrismButton } from "@/components/prism";
import { WhaleAvatar } from "@/components/WhaleAvatar";
import { rgba } from "@/theme/hct";
import {
  SurfaceScope,
  usePrismTheme,
  useScaledFont,
} from "@/theme/PrismThemeProvider";
import { resolveSurfaceColor } from "@/theme/prismTokens";

import { PRESS_SPRING, assistantStyles as styles } from "./assistantStyles";

export interface AssistantHeaderProps {
  isDark: boolean;
  whale: boolean;
  personaName: string;
  userName: string;
  emotionLabel: string;
  emotionColor: string;
  bondLevel: number;
  bondTitle: string;
  voiceOn: boolean;
  petVisible: boolean;
  popoverOpen: boolean;
  voiceScreenFocused: boolean;
  animationActive: boolean;
  mountSettled: boolean;
  reducedMotion: boolean;
  onToggleVoice: () => void;
  onOpenSettings: () => void;
  onAvatarPress: () => void;
  onBack?: () => void;
}

/** 融合页面背景的透明顶栏：主题联动按钮、标题/情绪/羁绊状态与极简圆形互动头像 */
export function AssistantHeader({
  isDark,
  whale,
  personaName,
  emotionLabel,
  emotionColor,
  bondLevel,
  bondTitle,
  voiceOn,
  petVisible,
  popoverOpen,
  reducedMotion,
  onToggleVoice,
  onOpenSettings,
  onAvatarPress,
  onBack,
}: AssistantHeaderProps) {
  const { colorScheme } = usePrismTheme();
  const pageHeaderHeight = usePageHeaderHeight();
  const titleFontSize = useScaledFont(18.5);
  const subtitleFontSize = useScaledFont(11);
  const moodFontSize = useScaledFont(9.5);

  const avatarBtnScale = useSharedValue(1);

  useEffect(
    () => () => {
      cancelAnimation(avatarBtnScale);
    },
    [avatarBtnScale],
  );

  const avatarPressStyle = useAnimatedStyle(() => ({
    transform: [{ scale: avatarBtnScale.value }],
  }));

  const pageSurface = resolveSurfaceColor(colorScheme, "page");
  const pillBg = rgba(colorScheme.primary, isDark ? 0.16 : 0.11);

  return (
    <View style={[styles.headerWrap, { paddingTop: PAGE_HEADER_TOP }]}>
      <SurfaceScope level="page">
        <View style={[styles.headerRow, { paddingHorizontal: 4, alignItems: "flex-start" }]}>
          <PrismButton
            icon="chevron-back"
            variant="glass"
            size="bar"
            accessibilityLabel="返回"
            onPress={() => {
              if (onBack) onBack();
              else if (router.canGoBack()) router.back();
              else router.replace("/");
            }}
            style={{ marginRight: 8, marginTop: (pageHeaderHeight - 44) / 2 }}
          />

          <View style={styles.headerTitleCol}>
            <View style={[styles.headerTitleRow, { minHeight: pageHeaderHeight }]}>
              <Text
                numberOfLines={1}
                style={[
                  styles.headerTitle,
                  { fontSize: titleFontSize, color: colorScheme.onSurface, includeFontPadding: false },
                ]}
              >
                {whale ? personaName : "课程表助手"}
              </Text>
              {whale ? (
                <View
                  style={[
                    styles.moodPill,
                    {
                      backgroundColor: pillBg,
                    },
                  ]}
                >
                  <View style={[styles.moodDot, { backgroundColor: emotionColor }]} />
                  <Text
                    style={[
                      styles.moodText,
                      { fontSize: moodFontSize, color: colorScheme.primary },
                    ]}
                  >
                    {emotionLabel}
                  </Text>
                </View>
              ) : null}
            </View>
            <Text
              numberOfLines={1}
              style={[
                styles.headerSubtitle,
                {
                  fontSize: subtitleFontSize,
                  color: colorScheme.onSurfaceVariant,
                },
              ]}
            >
              {whale
                ? `Lv.${bondLevel} ${bondTitle}`
                : "自然语言调课 · 智能查询与课表管理"}
            </Text>
          </View>

          {/* 右侧控制组：随主题变化的语音与设置按钮 + 极简圆形大肥鱼头像 */}
          <View style={[styles.headerActions, { minHeight: pageHeaderHeight }]}>
            {whale ? (
              <>
                <PrismButton
                  variant="glass"
                  size="section"
                  accessibilityLabel={voiceOn ? "关闭鱼语" : "开启鱼语"}
                  onPress={onToggleVoice}
                  icon={
                    <Ionicons
                      name={voiceOn ? "volume-high" : "volume-mute"}
                      size={17}
                      color={voiceOn ? colorScheme.primary : colorScheme.onSurfaceVariant}
                    />
                  }
                />

                <PrismButton
                  variant="glass"
                  size="section"
                  accessibilityLabel="人设与记忆"
                  onPress={onOpenSettings}
                  icon={
                    <Ionicons
                      name="options-outline"
                      size={17}
                      color={colorScheme.onSurface}
                    />
                  }
                />
              </>
            ) : null}

            <Animated.View style={[styles.avatarBtnWrap, avatarPressStyle]}>
              <Pressable
                onPress={whale ? onAvatarPress : undefined}
                onPressIn={() => {
                  if (whale && !reducedMotion) {
                    avatarBtnScale.set(withSpring(0.92, PRESS_SPRING));
                  }
                }}
                onPressOut={() => {
                  if (!reducedMotion) {
                    avatarBtnScale.set(withSpring(1, PRESS_SPRING));
                  }
                }}
                hitSlop={8}
                accessibilityRole={whale ? "button" : "image"}
                accessibilityLabel={
                  whale
                    ? popoverOpen
                      ? "收起大肥鱼互动卡片"
                      : "展开大肥鱼互动与桌宠召唤卡片"
                    : "课程表助手"
                }
                style={[
                  styles.avatarCircleBtn,
                  !whale ? { backgroundColor: pillBg } : null,
                ]}
              >
                {whale ? (
                  <WhaleAvatar size={40} />
                ) : (
                  <Ionicons
                    name="sparkles"
                    size={18}
                    color={colorScheme.primary}
                  />
                )}
              </Pressable>

              {whale && petVisible ? (
                <View
                  pointerEvents="none"
                  style={[
                    styles.avatarPetDot,
                    {
                      backgroundColor: colorScheme.success,
                      borderColor: pageSurface,
                    },
                  ]}
                />
              ) : null}
            </Animated.View>
          </View>
        </View>
      </SurfaceScope>
    </View>
  );
}
