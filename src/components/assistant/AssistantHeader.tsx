import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import React, { useEffect } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import { WhaleAvatar } from "@/components/WhaleAvatar";
import { rgba } from "@/theme/hct";
import {
  SurfaceScope,
  usePrismTheme,
  useScaledFont,
} from "@/theme/PrismThemeProvider";
import { resolveSurfaceColor } from "@/theme/prismTokens";

import { TactilePressable } from "./AssistantChatWidgets";
import { useAssistantOriginExit } from "./AssistantOriginTransition";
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

/** 融合页面背景的透明顶栏（无外层大方框）：返回按钮、标题/情绪/羁绊状态、语音/设置入口及交互头像徽章 */
export function AssistantHeader({
  isDark,
  whale,
  personaName,
  userName,
  emotionLabel,
  emotionColor,
  bondLevel,
  bondTitle,
  voiceOn,
  petVisible,
  popoverOpen,
  voiceScreenFocused,
  animationActive,
  mountSettled,
  reducedMotion,
  onToggleVoice,
  onOpenSettings,
  onAvatarPress,
  onBack,
}: AssistantHeaderProps) {
  const { colorScheme } = usePrismTheme();
  const titleFontSize = useScaledFont(18.5);
  const subtitleFontSize = useScaledFont(11);
  const moodFontSize = useScaledFont(9.5);
  const originExit = useAssistantOriginExit();
  const handleBack = onBack ?? originExit;
  const canGoBack = Boolean(handleBack) || router.canGoBack();

  const avatarBtnScale = useSharedValue(1);
  const haloPulse = useSharedValue(0);

  // 顶栏头像情绪呼吸光环（遵守节电、前台生命周期与进场转场稳定门控）
  useEffect(() => {
    if (!whale || !voiceScreenFocused || !animationActive || !mountSettled || reducedMotion) {
      cancelAnimation(haloPulse);
      haloPulse.set(0);
      return;
    }
    haloPulse.set(
      withRepeat(
        withTiming(1, { duration: 2400, easing: Easing.inOut(Easing.sin) }),
        -1,
        true,
      ),
    );
    return () => cancelAnimation(haloPulse);
  }, [whale, voiceScreenFocused, animationActive, mountSettled, reducedMotion, haloPulse]);

  useEffect(
    () => () => {
      cancelAnimation(avatarBtnScale);
      cancelAnimation(haloPulse);
    },
    [avatarBtnScale, haloPulse],
  );

  const avatarPressStyle = useAnimatedStyle(() => ({
    transform: [{ scale: avatarBtnScale.value }],
  }));

  const haloStyle = useAnimatedStyle(() => ({
    opacity: 0.34 + haloPulse.value * 0.42,
    transform: [{ scale: 1 + haloPulse.value * 0.08 }],
  }));

  const blockSurface = rgba(
    colorScheme.onSurface,
    isDark ? 0.08 : 0.06,
  );
  const cardSurface = resolveSurfaceColor(colorScheme, "card");
  const pillBg = rgba(colorScheme.primary, isDark ? 0.16 : 0.11);

  return (
    <View style={styles.headerWrap}>
      <SurfaceScope level="page">
        <View style={[styles.headerRow, { paddingHorizontal: 4, paddingVertical: 4 }]}>
          {canGoBack ? (
            <TactilePressable
              onPress={() => {
                if (handleBack) handleBack();
                else router.back();
              }}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="返回"
              pressedOpacity={0.72}
              style={[
                styles.backBtn,
                {
                  width: 44,
                  height: 44,
                  marginRight: 6,
                  backgroundColor: blockSurface,
                },
              ]}
            >
              <Ionicons
                name="chevron-back"
                size={20}
                color={colorScheme.onSurface}
              />
            </TactilePressable>
          ) : null}

          <View style={[styles.headerTitleCol, !canGoBack ? { paddingLeft: 4 } : null]}>
            <View style={styles.headerTitleRow}>
              <Text
                numberOfLines={1}
                style={[
                  styles.headerTitle,
                  { fontSize: titleFontSize, color: colorScheme.onSurface },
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
                ? `Lv.${bondLevel} ${bondTitle} · ${userName}专属陪伴`
                : "自然语言调课 · 智能查询与课表管理"}
            </Text>
          </View>

          {/* 右侧控制组：语音 + 人设设置 + 可展开互动浮层的大肥鱼头像 */}
          <View style={styles.headerActions}>
            {whale ? (
              <>
                <TactilePressable
                  onPress={onToggleVoice}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={voiceOn ? "关闭鱼语" : "开启鱼语"}
                  pressedOpacity={0.72}
                  style={[
                    styles.headerCircleBtn,
                    {
                      backgroundColor: voiceOn ? pillBg : blockSurface,
                      borderWidth: 0,
                    },
                  ]}
                >
                  <Ionicons
                    name={voiceOn ? "volume-high" : "volume-mute"}
                    size={15.5}
                    color={
                      voiceOn ? colorScheme.primary : colorScheme.onSurfaceVariant
                    }
                  />
                </TactilePressable>

                <TactilePressable
                  accessibilityRole="button"
                  accessibilityLabel="人设与记忆"
                  onPress={onOpenSettings}
                  hitSlop={6}
                  pressedOpacity={0.72}
                  style={[
                    styles.headerCircleBtn,
                    {
                      backgroundColor: blockSurface,
                      borderWidth: 0,
                    },
                  ]}
                >
                  <Ionicons
                    name="options-outline"
                    size={16.5}
                    color={colorScheme.primary}
                  />
                </TactilePressable>
              </>
            ) : null}

            {/* 右上角大肥鱼徽章：单点即从角色位置柔和舒展伴侣互动与召唤桌宠卡片 */}
            <Animated.View style={[styles.avatarBtnWrap, avatarPressStyle]}>
              {whale ? (
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.avatarHalo,
                    {
                      borderColor: popoverOpen
                        ? colorScheme.primary
                        : emotionColor,
                    },
                    haloStyle,
                  ]}
                />
              ) : null}

              <Pressable
                onPress={whale ? onAvatarPress : undefined}
                onPressIn={() => {
                  if (whale && !reducedMotion) {
                    avatarBtnScale.set(withSpring(0.91, PRESS_SPRING));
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
                  styles.avatarBtn,
                  {
                    backgroundColor: pillBg,
                    borderColor: popoverOpen
                      ? colorScheme.primary
                      : rgba(colorScheme.primary, isDark ? 0.4 : 0.34),
                  },
                ]}
              >
                {whale ? (
                  <WhaleAvatar size={42} />
                ) : (
                  <Ionicons
                    name="sparkles"
                    size={19}
                    color={colorScheme.primary}
                  />
                )}
              </Pressable>

              {/* 桌宠在场 / 可展开提示角标 */}
              {whale ? (
                <View
                  pointerEvents="none"
                  style={[
                    styles.avatarCornerBadge,
                    {
                      backgroundColor: petVisible
                        ? colorScheme.success
                        : cardSurface,
                      borderColor: cardSurface,
                    },
                  ]}
                >
                  <Ionicons
                    name={
                      petVisible
                        ? "sparkles"
                        : popoverOpen
                          ? "chevron-up"
                          : "chevron-down"
                    }
                    size={9}
                    color={
                      petVisible ? colorScheme.onSuccess : colorScheme.primary
                    }
                  />
                </View>
              ) : null}
            </Animated.View>
          </View>
        </View>
      </SurfaceScope>
    </View>
  );
}
