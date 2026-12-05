import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import React from "react";
import { Image, Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  FadeIn,
  useAnimatedStyle,
  useReducedMotion,
  type SharedValue,
} from "react-native-reanimated";

import { GlassContainer } from "@/components/GlassContainer";
import { ScheduleChangeDialog } from "@/components/ScheduleChangeDialog";
import { WhaleAvatar } from "@/components/WhaleAvatar";
import { WhaleLeaveFX, WhaleSummonFX } from "@/components/WhaleSummonFX";
import type { GlassOpticalProfile } from "@/constants/glassThemes";
import { desktopPetAvailable } from "@/services/desktopPet";
import type { WhaleCare } from "@/store/useWhalePet";
import { rgba } from "@/theme/hct";
import {
  ElevatedSurfaceTheme,
  usePrismTheme,
  useScaledFont,
} from "@/theme/PrismThemeProvider";
import { AppCorner, resolveSurfaceColor } from "@/theme/prismTokens";
import { handoffOverlayToRoute } from "@/theme/navigationMotion";
import { tapHaptic } from "@/utils/haptics";
import type { WhaleAgentConfig, WhaleThinkingMode } from "@/utils/whalePersona";

import { TactilePressable } from "./AssistantChatWidgets";
import { assistantStyles as styles, clampPct } from "./assistantStyles";
import type { PendingScheduleChange } from "./useAssistantChat";

/** 浮层内的迷你养护数值条 */
function PopoverCarePill({
  label,
  value,
  color,
  icon,
}: {
  label: string;
  value: number;
  color: string;
  icon: keyof typeof Ionicons.glyphMap;
  isDark: boolean;
}) {
  const { colorScheme, useLegacyBackdrop } = usePrismTheme();
  return (
    <View
      style={{
        flex: 1,
        minWidth: 0,
        borderRadius: AppCorner.md,
        borderCurve: "continuous",
        paddingHorizontal: 9,
        paddingVertical: 7.5,
        backgroundColor: resolveSurfaceColor(colorScheme, "card"),
        borderWidth: useLegacyBackdrop ? 1 : 0,
        borderColor: rgba(colorScheme.outlineVariant, 0.3),
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 5,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
          <Ionicons name={icon} size={10.5} color={color} />
          <Text
            numberOfLines={1}
            style={{
              fontSize: 10,
              fontWeight: "600",
              color: colorScheme.onSurfaceVariant,
            }}
          >
            {label}
          </Text>
        </View>
        <Text
          style={{
            fontSize: 10.5,
            fontWeight: "800",
            color: colorScheme.onSurface,
          }}
        >
          {Math.round(value)}
        </Text>
      </View>
      <View
        style={{
          height: 4.5,
          borderRadius: AppCorner.full,
          overflow: "hidden",
          backgroundColor: rgba(colorScheme.onSurface, 0.12),
        }}
      >
        <View
          style={{
            width: `${clampPct(value)}%`,
            height: "100%",
            borderRadius: AppCorner.full,
            backgroundColor: color,
          }}
        />
      </View>
    </View>
  );
}

/** 浮层底部的等宽均分快捷动作卡片按钮 */
function PopoverQuickAction({
  icon,
  label,
  accent,
  isDark,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  accent: string;
  isDark: boolean;
  onPress: () => void;
}) {
  const { colorScheme, useLegacyBackdrop } = usePrismTheme();
  return (
    <TactilePressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      pressedOpacity={0.8}
      pressedScale={0.97}
      style={{
        flex: 1,
        minWidth: 0,
        height: 42,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 5,
        borderRadius: AppCorner.md,
        borderCurve: "continuous",
        paddingHorizontal: 6,
        backgroundColor: resolveSurfaceColor(colorScheme, "card"),
        borderWidth: useLegacyBackdrop ? 1 : 0,
        borderColor: rgba(colorScheme.outlineVariant, 0.34),
        boxShadow: [
          {
            offsetX: 0,
            offsetY: 2,
            blurRadius: 6,
            color: isDark ? "rgba(2,8,20,0.28)" : "rgba(15,41,66,0.06)",
          },
        ],
      }}
    >
      <Ionicons name={icon} size={14.5} color={accent} />
      <Text
        numberOfLines={1}
        style={{
          fontSize: 11.5,
          fontWeight: "700",
          color: colorScheme.onSurface,
        }}
      >
        {label}
      </Text>
    </TactilePressable>
  );
}

export interface AssistantCompanionPopoverProps {
  isDark: boolean;
  popoverWidth: number;
  popoverProgress: SharedValue<number>;
  popoverAvatarBounce: SharedValue<number>;
  glassProfile: GlassOpticalProfile;
  personaName: string;
  emotionLabel: string;
  emotionColor: string;
  bondLevel: number;
  bondTitle: string;
  daysActive: number;
  popoverLine: string;
  popoverLineKey: string;
  petCare: WhaleCare;
  petVisible: boolean;
  autoFollow: boolean;
  desktopPermission: boolean;
  whaleAgent: WhaleAgentConfig;
  onUpdateWhaleAgent: (patch: Partial<WhaleAgentConfig>) => void;
  onClose: () => void;
  onPoke: () => void;
  onTogglePet: () => void;
  onToggleDesktopFollow: () => void;
  onPat: () => void;
  onFeed: () => void;
}

/**
 * 右上角大肥鱼灵动玻璃态互动浮层与召唤桌宠卡片：
 * 位于 `<Backdrop>` 内以享原生液态玻璃折射，仅在展开期间挂载。
 * 内部包裹 `ElevatedSurfaceTheme` 确保深色模式下明度阶梯清晰。
 */
export function AssistantCompanionPopover(props: AssistantCompanionPopoverProps) {
  return (
    <ElevatedSurfaceTheme>
      <AssistantCompanionPopoverInner {...props} />
    </ElevatedSurfaceTheme>
  );
}

function AssistantCompanionPopoverInner({
  isDark,
  popoverWidth,
  popoverProgress,
  popoverAvatarBounce,
  glassProfile,
  personaName,
  emotionLabel,
  emotionColor,
  bondLevel,
  bondTitle,
  daysActive,
  popoverLine,
  popoverLineKey,
  petCare,
  petVisible,
  autoFollow,
  desktopPermission,
  whaleAgent,
  onUpdateWhaleAgent,
  onClose,
  onPoke,
  onTogglePet,
  onToggleDesktopFollow,
  onPat,
  onFeed,
}: AssistantCompanionPopoverProps) {
  const { colorScheme, useLegacyBackdrop } = usePrismTheme();
  const reducedMotion = useReducedMotion();
  const nameSize = useScaledFont(15.5);
  const lineSize = useScaledFont(11.5);
  const pageSurface = resolveSurfaceColor(colorScheme, "page");
  const cardSurface = resolveSurfaceColor(colorScheme, "card");
  const blockSurface = resolveSurfaceColor(colorScheme, "block");

  const scrimStyle = useAnimatedStyle(() => ({
    opacity: popoverProgress.value,
  }));

  const popoverCardStyle = useAnimatedStyle(() => {
    const p = popoverProgress.value;
    return {
      opacity: Math.max(0, Math.min(1, p)),
      transform: [
        { translateX: (1 - p) * 28 },
        { translateY: (1 - p) * -18 },
        { scale: 0.84 + p * 0.16 },
      ],
    };
  });

  const popoverPortraitStyle = useAnimatedStyle(() => ({
    transform: [{ scale: popoverAvatarBounce.value }],
  }));

  return (
    <View
      pointerEvents="box-none"
      style={[StyleSheet.absoluteFill, styles.popoverRoot]}
    >
      {/* 柔和点击收起遮罩 */}
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundColor: colorScheme.modalScrim,
          },
          scrimStyle,
        ]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="关闭互动浮层"
        />
      </Animated.View>

      {/* 从右上角头像自然绽放的玻璃态互动浮层 */}
      <Animated.View
        style={[
          styles.popoverCardWrap,
          { width: popoverWidth },
          popoverCardStyle,
        ]}
      >
        {/* 与右上角头像衔接的外置裁剪光滴指针（严格位于卡片边沿外侧，零半透明叠加穿帮） */}
        <View pointerEvents="none" style={styles.popoverCaretClip}>
          <View
            style={[
              styles.popoverCaretDiamond,
              {
                backgroundColor: pageSurface,
                borderColor: useLegacyBackdrop
                  ? rgba(colorScheme.primary, 0.32)
                  : "transparent",
              },
            ]}
          />
        </View>

        <GlassContainer
          radius={AppCorner.listGroup}
          variant="sheet"
          borderOpacity={useLegacyBackdrop ? 0.3 : 0}
          highlight
          style={{
            padding: 14,
            backgroundColor: useLegacyBackdrop ? undefined : pageSurface,
            boxShadow: [
              {
                offsetX: 0,
                offsetY: 16,
                blurRadius: 36,
                color: glassProfile.shadowColor,
              },
            ],
          }}
        >
          {/* 柔光可读性底衬，确保任意壁纸与主题下文字清晰通透 */}
          {useLegacyBackdrop ? (
            <LinearGradient
              pointerEvents="none"
              colors={[
                rgba(colorScheme.surfaceContainer, 0.88),
                rgba(colorScheme.surface, 0.94),
              ]}
              start={{ x: 0, y: 0 }}
              end={{ x: 0.9, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
          ) : null}

          {/* 1. 头部：可点戳的头像 + 名字/羁绊/情绪 + 关闭按钮 */}
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Animated.View style={popoverPortraitStyle}>
              <Pressable
                onPress={onPoke}
                accessibilityRole="button"
                accessibilityLabel="戳一戳大肥鱼"
                style={{
                  width: 50,
                  height: 50,
                  borderRadius: 18,
                  borderCurve: "continuous",
                  alignItems: "center",
                  justifyContent: "center",
                  overflow: "hidden",
                  marginRight: 11,
                  backgroundColor: rgba(colorScheme.primary, isDark ? 0.2 : 0.12),
                  borderWidth: 1.25,
                  borderColor: emotionColor,
                }}
              >
                <WhaleAvatar size={45} />
              </Pressable>
            </Animated.View>

            <View style={{ flex: 1, minWidth: 0, marginRight: 8 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Text
                  numberOfLines={1}
                  style={{
                    flexShrink: 1,
                    fontSize: nameSize,
                    fontWeight: "800",
                    color: colorScheme.onSurface,
                  }}
                >
                  {personaName}
                </Text>
                <View
                  style={{
                    flexShrink: 0,
                    borderRadius: AppCorner.full,
                    paddingHorizontal: 7.5,
                    paddingVertical: 2.5,
                    backgroundColor: colorScheme.secondaryContainer,
                  }}
                >
                  <Text
                    numberOfLines={1}
                    style={{
                      fontSize: 9.5,
                      fontWeight: "700",
                      color: colorScheme.onSecondaryContainer,
                    }}
                  >
                    Lv.{bondLevel} {bondTitle}
                  </Text>
                </View>
              </View>

              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  marginTop: 4,
                }}
              >
                <View
                  style={{
                    width: 6.5,
                    height: 6.5,
                    borderRadius: 3.5,
                    backgroundColor: emotionColor,
                  }}
                />
                <Text
                  numberOfLines={1}
                  style={{
                    fontSize: 11,
                    fontWeight: "600",
                    color: colorScheme.primary,
                  }}
                >
                  {emotionLabel}
                </Text>
                <Text
                  numberOfLines={1}
                  style={{
                    fontSize: 10,
                    color: colorScheme.onSurfaceVariant,
                  }}
                >
                  · 相伴 {daysActive} 天
                </Text>
              </View>
            </View>

            <TactilePressable
              onPress={onClose}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="关闭"
              pressedOpacity={0.7}
              style={{
                flexShrink: 0,
                width: 30,
                height: 30,
                borderRadius: AppCorner.full,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: cardSurface,
              }}
            >
              <Ionicons
                name="close"
                size={15}
                color={colorScheme.onSurfaceVariant}
              />
            </TactilePressable>
          </View>

          {/* 2. 柔光角色台词反馈条（点头像/摸头/喂饭实时互动，告别生硬黑框） */}
          <Animated.View
            key={popoverLineKey}
            entering={reducedMotion ? undefined : FadeIn.duration(180)}
            style={{
              marginTop: 11,
              borderRadius: AppCorner.md,
              borderCurve: "continuous",
              paddingHorizontal: 12,
              paddingVertical: 9,
              backgroundColor: rgba(colorScheme.primary, isDark ? 0.14 : 0.1),
              borderWidth: useLegacyBackdrop ? 0.75 : 0,
              borderColor: rgba(colorScheme.primary, 0.25),
            }}
          >
            <Text
              style={{
                fontSize: lineSize,
                lineHeight: Math.round(lineSize * 1.52),
                color: colorScheme.onSurface,
              }}
            >
              {popoverLine}
            </Text>
          </Animated.View>

          {/* 3. 养护状态三联条 */}
          <View style={{ flexDirection: "row", gap: 7, marginTop: 10 }}>
            <PopoverCarePill
              label="饱食"
              value={petCare.fullness}
              color={colorScheme.warning}
              icon="restaurant"
              isDark={isDark}
            />
            <PopoverCarePill
              label="心情"
              value={petCare.mood}
              color={colorScheme.primary}
              icon="happy"
              isDark={isDark}
            />
            <PopoverCarePill
              label="好感"
              value={petCare.bond}
              color={colorScheme.tertiary}
              icon="heart"
              isDark={isDark}
            />
          </View>

          {/* 4. 核心召唤 / 收回桌宠状态卡片 */}
          <View
            style={{
              marginTop: 11,
              borderRadius: 18,
              borderCurve: "continuous",
              overflow: "hidden",
              backgroundColor: petVisible
                ? rgba(colorScheme.success, isDark ? 0.14 : 0.1)
                : rgba(colorScheme.primary, isDark ? 0.14 : 0.1),
              borderWidth: useLegacyBackdrop ? 1 : 0,
              borderColor: petVisible
                ? rgba(colorScheme.success, 0.34)
                : rgba(colorScheme.primary, 0.3),
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                paddingHorizontal: 12,
                paddingVertical: 11,
                gap: 10,
              }}
            >
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 13,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: petVisible
                    ? rgba(colorScheme.success, isDark ? 0.24 : 0.16)
                    : rgba(colorScheme.primary, isDark ? 0.24 : 0.16),
                }}
              >
                <Ionicons
                  name={petVisible ? "checkmark-circle" : "sparkles"}
                  size={18}
                  color={petVisible ? colorScheme.success : colorScheme.primary}
                />
              </View>

              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                  <Text
                    style={{
                      fontSize: 12.5,
                      fontWeight: "800",
                      color: colorScheme.onSurface,
                    }}
                  >
                    {petVisible ? "桌宠陪伴中" : "召唤大肥鱼桌宠"}
                  </Text>
                  {petVisible ? (
                    <View
                      style={{
                        width: 6,
                        height: 6,
                        borderRadius: 3,
                        backgroundColor: colorScheme.success,
                      }}
                    />
                  ) : null}
                </View>
                <Text
                  numberOfLines={2}
                  style={{
                    marginTop: 2,
                    fontSize: 10,
                    lineHeight: 14,
                    color: colorScheme.onSurfaceVariant,
                  }}
                >
                  {petVisible
                    ? "拖拽抛起或点三下即可打开互动面板"
                    : "挂在屏幕边陪你学习、抛团子与课前提醒"}
                </Text>
              </View>

              <TactilePressable
                onPress={onTogglePet}
                accessibilityRole="button"
                accessibilityLabel={petVisible ? "收回桌宠" : "召唤桌宠"}
                pressedOpacity={0.82}
                pressedScale={0.96}
                style={{
                  flexShrink: 0,
                  height: 34,
                  borderRadius: AppCorner.full,
                  overflow: "hidden",
                  paddingHorizontal: 14,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: petVisible ? cardSurface : colorScheme.primary,
                }}
              >
                <Text
                  numberOfLines={1}
                  style={{
                    fontSize: 11.5,
                    fontWeight: "800",
                    color: petVisible ? colorScheme.onSurface : colorScheme.onPrimary,
                  }}
                >
                  {petVisible ? "收回" : "召唤出来"}
                </Text>
              </TactilePressable>
            </View>

            {/* Android 原生桌面悬浮随行快捷切换条 */}
            {Platform.OS === "android" && desktopPetAvailable ? (
              <TactilePressable
                onPress={onToggleDesktopFollow}
                accessibilityRole="button"
                accessibilityLabel="切后台自动驻留手机桌面"
                pressedOpacity={0.78}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  minHeight: 37,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  borderTopWidth: StyleSheet.hairlineWidth,
                  borderTopColor: colorScheme.divider,
                  backgroundColor: rgba(colorScheme.surface, isDark ? 0.35 : 0.45),
                }}
              >
                <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Ionicons
                    name="phone-portrait-outline"
                    size={13}
                    color={
                      autoFollow && desktopPermission
                        ? colorScheme.primary
                        : colorScheme.onSurfaceVariant
                    }
                  />
                  <Text
                    numberOfLines={1}
                    style={{
                      flex: 1,
                      fontSize: 11,
                      fontWeight: "600",
                      color: colorScheme.onSurface,
                    }}
                  >
                    切后台自动驻留手机桌面
                  </Text>
                </View>
                <View
                  style={{
                    flexShrink: 0,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 4,
                    borderRadius: AppCorner.full,
                    paddingHorizontal: 8.5,
                    paddingVertical: 3,
                    backgroundColor:
                      autoFollow && desktopPermission
                        ? rgba(colorScheme.primary, isDark ? 0.2 : 0.14)
                        : blockSurface,
                  }}
                >
                  <View
                    style={{
                      width: 5,
                      height: 5,
                      borderRadius: 2.5,
                      backgroundColor:
                        autoFollow && desktopPermission
                          ? colorScheme.success
                          : colorScheme.onSurfaceVariant,
                    }}
                  />
                  <Text
                    numberOfLines={1}
                    style={{
                      fontSize: 10,
                      fontWeight: "700",
                      color:
                        autoFollow && desktopPermission
                          ? colorScheme.primary
                          : colorScheme.onSurfaceVariant,
                    }}
                  >
                    {autoFollow && desktopPermission ? "已开启" : "去开启"}
                  </Text>
                </View>
              </TactilePressable>
            ) : null}
          </View>

          {/* 4.5 Agent 能力快捷微调：联网搜索 / 深度思考 / 临时指令状态 */}
          <View
            style={{
              marginTop: 10,
              borderRadius: AppCorner.md,
              padding: 10,
              backgroundColor: cardSurface,
              gap: 8,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <TactilePressable
                accessibilityRole="switch"
                accessibilityState={{ checked: whaleAgent.webSearchEnabled }}
                accessibilityLabel="联网搜索"
                onPress={() => {
                  tapHaptic();
                  onUpdateWhaleAgent({
                    webSearchEnabled: !whaleAgent.webSearchEnabled,
                  });
                }}
                style={{
                  flex: 1,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 5,
                  minHeight: 34,
                  borderRadius: 12,
                  paddingHorizontal: 8,
                  backgroundColor: whaleAgent.webSearchEnabled
                    ? rgba(colorScheme.primary, isDark ? 0.22 : 0.14)
                    : blockSurface,
                }}
              >
                <Ionicons
                  name="globe-outline"
                  size={13}
                  color={
                    whaleAgent.webSearchEnabled
                      ? colorScheme.primary
                      : colorScheme.onSurfaceVariant
                  }
                />
                <Text
                  numberOfLines={1}
                  style={{
                    fontSize: 11,
                    fontWeight: "700",
                    color: whaleAgent.webSearchEnabled
                      ? colorScheme.primary
                      : colorScheme.onSurfaceVariant,
                  }}
                >
                  联网搜索 {whaleAgent.webSearchEnabled ? "开" : "关"}
                </Text>
              </TactilePressable>

              <TactilePressable
                accessibilityRole="button"
                accessibilityLabel="切换思考模式"
                onPress={() => {
                  tapHaptic();
                  const order: WhaleThinkingMode[] = ["auto", "enabled", "disabled"];
                  const next =
                    order[(order.indexOf(whaleAgent.thinkingMode) + 1) % order.length];
                  onUpdateWhaleAgent({ thinkingMode: next });
                }}
                style={{
                  flex: 1,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 5,
                  minHeight: 34,
                  borderRadius: 12,
                  paddingHorizontal: 8,
                  backgroundColor:
                    whaleAgent.thinkingMode !== "disabled"
                      ? colorScheme.secondaryContainer
                      : blockSurface,
                }}
              >
                <Ionicons
                  name="bulb-outline"
                  size={13}
                  color={
                    whaleAgent.thinkingMode !== "disabled"
                      ? colorScheme.onSecondaryContainer
                      : colorScheme.onSurfaceVariant
                  }
                />
                <Text
                  numberOfLines={1}
                  style={{
                    fontSize: 11,
                    fontWeight: "700",
                    color:
                      whaleAgent.thinkingMode !== "disabled"
                        ? colorScheme.onSecondaryContainer
                        : colorScheme.onSurfaceVariant,
                  }}
                >
                  思考：
                  {whaleAgent.thinkingMode === "auto"
                    ? "智能"
                    : whaleAgent.thinkingMode === "enabled"
                      ? "深思"
                      : "极速"}
                </Text>
              </TactilePressable>
            </View>

            {whaleAgent.quickDirectiveEnabled && whaleAgent.quickDirective ? (
              <Text
                numberOfLines={1}
                style={{
                  fontSize: 10.5,
                  color: colorScheme.primary,
                }}
              >
                ⚡ 临时指令生效中：{whaleAgent.quickDirective}
              </Text>
            ) : null}
          </View>

          {/* 5. 底部快捷互动三键：摸摸头 / 喂白饭 / Agent 设置 */}
          <View style={{ flexDirection: "row", alignItems: "stretch", gap: 8, marginTop: 11 }}>
            <PopoverQuickAction
              icon="hand-left-outline"
              label="摸摸头"
              accent={colorScheme.tertiary}
              isDark={isDark}
              onPress={onPat}
            />
            <PopoverQuickAction
              icon="restaurant-outline"
              label="喂白饭"
              accent={colorScheme.warning}
              isDark={isDark}
              onPress={onFeed}
            />
            <PopoverQuickAction
              icon="options-outline"
              label="Agent 设置"
              accent={colorScheme.primary}
              isDark={isDark}
              onPress={() => {
                handoffOverlayToRoute(onClose, () => router.push("/whale-settings"));
              }}
            />
          </View>
        </GlassContainer>
      </Animated.View>
    </View>
  );
}

export interface AssistantOverlaysProps {
  summonFx: boolean;
  onSummonDone: () => void;
  leaveFx: boolean;
  onLeaveDone: () => void;
  scheduleChange: PendingScheduleChange | null;
  onCloseScheduleChange: () => void;
  onAppliedScheduleChange: () => void;
  preview: string | null;
  onClosePreview: () => void;
}

/**
 * 助手全屏遮罩层宿主（召唤动效 / 退场动效 / 课表变更确认 / 生成图全屏预览）：
 * 全部严格按条件挂载，关闭时零常驻 Modal 与动画节点。
 */
export function AssistantOverlays({
  summonFx,
  onSummonDone,
  leaveFx,
  onLeaveDone,
  scheduleChange,
  onCloseScheduleChange,
  onAppliedScheduleChange,
  preview,
  onClosePreview,
}: AssistantOverlaysProps) {
  const reducedMotion = useReducedMotion();

  return (
    <>
      {/* 召唤动效：闪亮登场 + 施法变身 */}
      {summonFx ? <WhaleSummonFX onDone={onSummonDone} /> : null}

      {/* 退场动效：摆尾钻回水里，结束后收回鲸鱼人格 */}
      {leaveFx ? <WhaleLeaveFX onDone={onLeaveDone} /> : null}

      <ScheduleChangeDialog
        visible={Boolean(scheduleChange)}
        preview={scheduleChange?.preview ?? null}
        onClose={onCloseScheduleChange}
        onApplied={onAppliedScheduleChange}
      />

      {/* 生成图全屏预览（仅在打开预览时挂载 Modal） */}
      {preview ? (
        <Modal
          visible
          transparent
          animationType={reducedMotion ? "none" : "fade"}
          statusBarTranslucent
          onRequestClose={onClosePreview}
        >
          <Pressable style={styles.previewBackdrop} onPress={onClosePreview}>
            <Pressable
              onPress={onClosePreview}
              hitSlop={10}
              style={styles.previewCloseBtn}
            >
              <Ionicons name="close" size={20} color="#F8FAFC" />
            </Pressable>
            <Image
              source={{ uri: preview }}
              style={styles.previewImage}
              resizeMode="contain"
            />
            <Text style={styles.previewHint}>轻点任意空白处关闭预览</Text>
          </Pressable>
        </Modal>
      ) : null}
    </>
  );
}
