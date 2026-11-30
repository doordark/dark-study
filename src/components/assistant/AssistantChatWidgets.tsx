import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import React, { memo, useEffect, useState } from "react";
import {
  Image,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, {
  Easing,
  FadeInDown,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import { ChatImage } from "@/components/ChatImage";
import { GlassContainer } from "@/components/GlassContainer";
import { WhaleAvatar } from "@/components/WhaleAvatar";
import { getWhaleSticker, type WhaleStickerId } from "@/constants/whaleStickers";
import { useAnimationActive } from "@/hooks/useAnimationActive";
import { rgba, shiftColorTone } from "@/theme/hct";
import {
  SurfaceScope,
  usePrismTheme,
  useScaledFont,
} from "@/theme/PrismThemeProvider";
import { AppCorner, resolveSurfaceColor } from "@/theme/prismTokens";
import type { ChatMessage, ScheduleAction } from "@/types";
import type { WhalePersona } from "@/utils/whalePersona";
import { renderPersonaText } from "@/utils/whalePersona";

import {
  PRESS_SPRING,
  WHALE_STARTER_CARDS,
  assistantStyles as styles,
  formatMessageTime,
  getNoticePalette,
  type WhaleQuickItem,
} from "./assistantStyles";

export interface TactilePressableProps
  extends Omit<PressableProps, "style" | "children"> {
  style?: StyleProp<ViewStyle>;
  pressedOpacity?: number;
  pressedScale?: number;
  children?: React.ReactNode;
}

/**
 * 兼容 NativeWind v4 + RN 0.88 的按压容器：
 * 始终向 Pressable 传递静态数组 style（避免函数式 style 被 css-interop 整段丢弃），
 * 同时保留顺滑的按压透明度与微缩放反馈。
 */
export function TactilePressable({
  style,
  pressedOpacity = 0.78,
  pressedScale = 1,
  disabled,
  onPressIn,
  onPressOut,
  children,
  ...rest
}: TactilePressableProps) {
  const [pressed, setPressed] = useState(false);

  return (
    <Pressable
      {...rest}
      disabled={disabled}
      onPressIn={(event) => {
        if (!disabled) setPressed(true);
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        setPressed(false);
        onPressOut?.(event);
      }}
      style={[
        style,
        pressed && !disabled
          ? {
              opacity: pressedOpacity,
              ...(pressedScale !== 1
                ? { transform: [{ scale: pressedScale }] }
                : {}),
            }
          : null,
      ]}
    >
      {children}
    </Pressable>
  );
}

/** 大肥鱼聊天界面专属液态玻璃消息气泡 */
export const WhaleChatBubble = memo(function WhaleChatBubble({
  message: m,
  isDark,
  selectMode,
  checked,
  onSelect,
  onPreview,
  onApply,
}: {
  message: ChatMessage;
  isDark: boolean;
  selectMode: boolean;
  checked: boolean;
  onSelect: (id: string, long: boolean) => void;
  onPreview: (uri: string) => void;
  onApply: (actions: ScheduleAction[]) => void;
}) {
  const { colorScheme, useLegacyBackdrop } = usePrismTheme();
  const bodyFontSize = useScaledFont(13.5);
  const actionFontSize = useScaledFont(11.5);
  const sourceFontSize = useScaledFont(10);
  const timeFontSize = useScaledFont(9);

  const isUser = m.role === "user";
  const timeLabel = formatMessageTime(m.timestamp);
  const cardSurface = resolveSurfaceColor(colorScheme, "card");
  const blockSurface = resolveSurfaceColor(colorScheme, "block");
  const userGradEnd = shiftColorTone(colorScheme.primary, isDark ? -6 : 6);

  const rowGesture = {
    delayLongPress: 280,
    onLongPress: () => onSelect(m.id, true),
    onPress: () => onSelect(m.id, false),
  };

  const checkDot = selectMode ? (
    <View style={{ marginRight: isUser ? 0 : 8, marginLeft: isUser ? 8 : 0, alignSelf: "center" }}>
      <Ionicons
        name={checked ? "checkmark-circle" : "ellipse-outline"}
        size={20}
        color={checked ? colorScheme.primary : rgba(colorScheme.onSurfaceVariant, 0.65)}
      />
    </View>
  ) : null;

  const avatarBadge = (
    <View
      style={{
        marginRight: 9,
        alignSelf: "flex-end",
        width: 40,
        height: 40,
        borderRadius: AppCorner.md,
        borderCurve: "continuous",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        backgroundColor: cardSurface,
        borderWidth: useLegacyBackdrop ? 1 : 0,
        borderColor: rgba(colorScheme.primary, 0.28),
        boxShadow: [
          {
            offsetX: 0,
            offsetY: 3,
            blurRadius: 10,
            color: isDark ? "rgba(2,10,24,0.32)" : "rgba(56,130,196,0.12)",
          },
        ],
      }}
    >
      <WhaleAvatar size={36} active={false} />
    </View>
  );

  // 表情包消息：清爽无框悬浮呈现，带柔和落影
  if (m.sticker) {
    return (
      <Pressable {...rowGesture}>
        <View
          style={{
            flexDirection: "row",
            justifyContent: "flex-start",
            alignItems: "flex-end",
            opacity: selectMode && !checked ? 0.72 : 1,
          }}
        >
          {checkDot}
          {avatarBadge}
          <View
            style={{
              borderRadius: AppCorner.xl,
              padding: 4,
              backgroundColor: cardSurface,
              borderWidth: useLegacyBackdrop ? 1 : 0,
              borderColor: rgba(colorScheme.outlineVariant, 0.25),
            }}
          >
            <Image
              source={getWhaleSticker(m.sticker as WhaleStickerId)}
              resizeMode="contain"
              style={{ width: 124, height: 124 }}
            />
          </View>
        </View>
      </Pressable>
    );
  }

  return (
    <Pressable {...rowGesture}>
      <View
        style={{
          flexDirection: "row",
          justifyContent: isUser ? "flex-end" : "flex-start",
          alignItems: "flex-end",
          opacity: selectMode && !checked ? 0.72 : 1,
        }}
      >
        {!isUser ? checkDot : null}
        {!isUser ? avatarBadge : null}

        <View
          style={{
            maxWidth: "79%",
            overflow: "hidden",
            borderRadius: 22,
            borderCurve: "continuous",
            borderBottomRightRadius: isUser ? 6 : 22,
            borderBottomLeftRadius: isUser ? 22 : 6,
            paddingHorizontal: 14,
            paddingTop: 11,
            paddingBottom: timeLabel ? 8 : 11,
            backgroundColor: isUser
              ? colorScheme.primary
              : useLegacyBackdrop
                ? isDark
                  ? rgba(colorScheme.surfaceContainerHigh, 0.78)
                  : rgba(colorScheme.surfaceBright, 0.88)
                : cardSurface,
            borderWidth: checked ? 1.5 : useLegacyBackdrop ? 1 : 0,
            borderColor: checked
              ? colorScheme.primary
              : isUser
                ? rgba(colorScheme.onPrimary, 0.24)
                : rgba(colorScheme.outlineVariant, 0.45),
            boxShadow: [
              {
                offsetX: 0,
                offsetY: 4,
                blurRadius: 14,
                color: isUser
                  ? rgba(colorScheme.primary, 0.24)
                  : isDark
                    ? "rgba(2,8,22,0.34)"
                    : "rgba(30,82,138,0.08)",
              },
            ],
          }}
        >
          {/* 顶部液态玻璃高光折射膜 */}
          {isUser ? (
            <LinearGradient
              pointerEvents="none"
              colors={[colorScheme.primary, userGradEnd]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
          ) : useLegacyBackdrop ? (
            <LinearGradient
              pointerEvents="none"
              colors={
                isDark
                  ? [
                      "rgba(204,238,255,0.12)",
                      "rgba(96,165,250,0.04)",
                      "rgba(15,23,42,0.06)",
                    ]
                  : [
                      "rgba(255,255,255,0.72)",
                      "rgba(232,246,255,0.20)",
                      "rgba(240,249,255,0.06)",
                    ]
              }
              start={{ x: 0, y: 0 }}
              end={{ x: 0.9, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
          ) : null}

          {/* 极克制的水泡角标水印，保持文字绝对清晰 */}
          <Image
            pointerEvents="none"
            source={require("../../../assets/stickers/bubble.png")}
            resizeMode="contain"
            style={{
              position: "absolute",
              width: 32,
              height: 32,
              right: -4,
              top: -6,
              opacity: isUser ? 0.11 : isDark ? 0.1 : 0.12,
            }}
          />

          <Text
            style={{
              fontSize: bodyFontSize,
              lineHeight: Math.round(bodyFontSize * 1.56),
              letterSpacing: 0.12,
              color: isUser ? colorScheme.onPrimary : colorScheme.onSurface,
            }}
          >
            {m.content}
          </Text>

          {m.imageUri ? (
            <TactilePressable
              onPress={() => onPreview(m.imageUri!)}
              pressedOpacity={0.9}
              style={{
                marginTop: 9,
                borderRadius: AppCorner.md,
                overflow: "hidden",
                borderWidth: 1,
                borderColor: rgba(colorScheme.primary, 0.28),
              }}
            >
              <ChatImage uri={m.imageUri} aspectRatio={m.imageAspect ?? 1} />
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  right: 7,
                  bottom: 7,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 3,
                  borderRadius: AppCorner.full,
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  backgroundColor: colorScheme.alertScrim,
                  borderWidth: 0.75,
                  borderColor: "rgba(255,255,255,0.22)",
                }}
              >
                <Ionicons name="expand-outline" size={10} color="#FFFFFF" />
                <Text style={{ fontSize: 9.5, fontWeight: "600", color: "#FFFFFF" }}>
                  查看大图
                </Text>
              </View>
            </TactilePressable>
          ) : null}

          {m.sources?.length ? (
            <View style={{ marginTop: 9, gap: 5 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <Ionicons
                  name="globe-outline"
                  size={11}
                  color={isUser ? colorScheme.onPrimary : colorScheme.primary}
                />
                <Text
                  style={{
                    fontSize: 9.5,
                    fontWeight: "700",
                    letterSpacing: 0.3,
                    color: isUser ? colorScheme.onPrimary : colorScheme.primary,
                  }}
                >
                  参考来源
                </Text>
              </View>
              {m.sources.map((s) => (
                <TactilePressable
                  key={s.url}
                  onPress={() => Linking.openURL(s.url).catch(() => {})}
                  pressedOpacity={0.75}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 5,
                    borderRadius: AppCorner.sm,
                    paddingHorizontal: 8,
                    paddingVertical: 5,
                    backgroundColor: isUser ? rgba(colorScheme.onPrimary, 0.14) : blockSurface,
                  }}
                >
                  <Ionicons
                    name="link-outline"
                    size={11}
                    color={isUser ? colorScheme.onPrimary : colorScheme.primary}
                  />
                  <Text
                    numberOfLines={1}
                    style={{
                      flex: 1,
                      fontSize: sourceFontSize,
                      color: isUser ? colorScheme.onPrimary : colorScheme.onSurface,
                    }}
                  >
                    {s.title}
                  </Text>
                </TactilePressable>
              ))}
            </View>
          ) : null}

          {m.actions?.length ? (
            <TactilePressable
              onPress={() => onApply(m.actions!)}
              pressedOpacity={0.8}
              pressedScale={0.97}
              style={{
                marginTop: 10,
                alignSelf: "flex-start",
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                borderRadius: AppCorner.full,
                paddingHorizontal: 13,
                paddingVertical: 6.5,
                backgroundColor: colorScheme.successContainer,
                borderWidth: useLegacyBackdrop ? 1 : 0,
                borderColor: rgba(colorScheme.success, 0.42),
              }}
            >
              <Ionicons
                name="checkmark-circle"
                size={14}
                color={colorScheme.success}
              />
              <Text
                style={{
                  fontSize: actionFontSize,
                  fontWeight: "700",
                  color: colorScheme.onSuccessContainer,
                }}
              >
                {m.actions.length > 1
                  ? `预览 ${m.actions.length} 项操作`
                  : m.actions[0].type === "add"
                    ? "预览添加课程"
                    : m.actions[0].type === "remove"
                      ? "预览删除课程"
                      : m.actions[0].type === "update"
                        ? "预览课程修改"
                        : m.actions[0].type === "create_schedule"
                          ? "预览新建课表"
                          : m.actions[0].type === "merge_schedule"
                            ? "预览合并课表"
                            : "预览新增待办"}
              </Text>
            </TactilePressable>
          ) : null}

          {timeLabel ? (
            <Text
              style={{
                marginTop: 4,
                alignSelf: isUser ? "flex-end" : "flex-start",
                fontSize: timeFontSize,
                color: isUser
                  ? rgba(colorScheme.onPrimary, 0.74)
                  : colorScheme.onSurfaceVariant,
              }}
            >
              {timeLabel}
            </Text>
          ) : null}
        </View>

        {isUser ? checkDot : null}
      </View>
    </Pressable>
  );
});

/** 有机三点波浪输入指示器 */
export function WhaleTypingBubble({
  whale,
  personaName,
  isDark: _isDark,
  statusText,
}: {
  whale: boolean;
  personaName: string;
  isDark: boolean;
  statusText?: string | null;
}) {
  const { colorScheme, useLegacyBackdrop } = usePrismTheme();
  const labelSize = useScaledFont(11.5);
  const reducedMotion = useReducedMotion();
  const active = useAnimationActive(!reducedMotion);
  const pulse = useSharedValue(0);

  useEffect(() => {
    if (!active) {
      cancelAnimation(pulse);
      pulse.set(0.5);
      return;
    }
    pulse.set(
      withRepeat(
        withTiming(1, { duration: 1050, easing: Easing.inOut(Easing.sin) }),
        -1,
        true,
      ),
    );
    return () => cancelAnimation(pulse);
  }, [active, pulse]);

  const dot0 = useAnimatedStyle(() => {
    const v = Math.sin(pulse.value * Math.PI);
    return { opacity: 0.4 + v * 0.6, transform: [{ translateY: -v * 3 }] };
  });
  const dot1 = useAnimatedStyle(() => {
    const v = Math.sin((pulse.value + 0.33) * Math.PI);
    return { opacity: 0.4 + Math.abs(v) * 0.6, transform: [{ translateY: -Math.abs(v) * 3 }] };
  });
  const dot2 = useAnimatedStyle(() => {
    const v = Math.sin((pulse.value + 0.66) * Math.PI);
    return { opacity: 0.4 + Math.abs(v) * 0.6, transform: [{ translateY: -Math.abs(v) * 3 }] };
  });

  const cardSurface = resolveSurfaceColor(colorScheme, "card");
  const dotColor = whale ? colorScheme.primary : colorScheme.onSurfaceVariant;

  return (
    <Animated.View
      entering={FadeInDown.duration(180)}
      style={{ flexDirection: "row", alignItems: "flex-end", marginBottom: 4 }}
    >
      {whale ? (
        <View
          style={{
            marginRight: 9,
            width: 34,
            height: 34,
            borderRadius: 13,
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
            backgroundColor: cardSurface,
            borderWidth: useLegacyBackdrop ? 1 : 0,
            borderColor: rgba(colorScheme.primary, 0.28),
          }}
        >
          <WhaleAvatar size={30} />
        </View>
      ) : null}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 7,
          borderRadius: AppCorner.lg,
          borderBottomLeftRadius: 6,
          borderCurve: "continuous",
          paddingHorizontal: 14,
          paddingVertical: 10,
          backgroundColor: cardSurface,
          borderWidth: useLegacyBackdrop ? 1 : 0,
          borderColor: rgba(colorScheme.outlineVariant, 0.36),
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          {[dot0, dot1, dot2].map((dotStyle, idx) => (
            <Animated.View
              key={idx}
              style={[
                {
                  width: 5.5,
                  height: 5.5,
                  borderRadius: 3,
                  backgroundColor: dotColor,
                },
                dotStyle,
              ]}
            />
          ))}
        </View>
        <Text
          style={{
            fontSize: labelSize,
            fontWeight: "600",
            color: whale ? colorScheme.primary : colorScheme.onSurfaceVariant,
          }}
        >
          {statusText || (whale ? `${personaName}正在嚼白饭想回复…` : "正在思考…")}
        </Text>
      </View>
    </Animated.View>
  );
}

/** 快捷玻璃态功能胶囊（带图标与 Q 弹回弹） */
export function WhaleQuickPill({
  item,
  isDark,
  disabled,
  onPress,
}: {
  item: WhaleQuickItem;
  isDark: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const { colorScheme, useLegacyBackdrop } = usePrismTheme();
  const labelSize = useScaledFont(11);
  const scale = useSharedValue(1);
  const reducedMotion = useReducedMotion();

  useEffect(() => () => cancelAnimation(scale), [scale]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: disabled ? 0.45 : 1,
  }));

  return (
    <Animated.View style={animStyle}>
      <Pressable
        onPress={onPress}
        onPressIn={() => {
          if (!disabled && !reducedMotion) scale.set(withSpring(0.94, PRESS_SPRING));
        }}
        onPressOut={() => {
          if (!reducedMotion) scale.set(withSpring(1, PRESS_SPRING));
        }}
        disabled={disabled}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 5,
          borderRadius: AppCorner.full,
          paddingHorizontal: 11,
          paddingVertical: 6.5,
          backgroundColor: resolveSurfaceColor(colorScheme, "card"),
          borderWidth: useLegacyBackdrop ? 1 : 0,
          borderColor: rgba(colorScheme.outlineVariant, 0.38),
          boxShadow: [
            {
              offsetX: 0,
              offsetY: 2,
              blurRadius: 8,
              color: isDark ? "rgba(2,8,20,0.26)" : "rgba(30,82,138,0.08)",
            },
          ],
        }}
      >
        <Ionicons name={item.icon} size={12.5} color={item.tint} />
        <Text
          style={{
            fontSize: labelSize,
            fontWeight: "600",
            color: colorScheme.onSurface,
          }}
        >
          {item.label}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

/** 通用错误/成功提示条 */
export function NoticeBanner({
  notice,
  isDark,
  style,
}: {
  notice: { type: "error" | "success"; text: string };
  isDark: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colorScheme } = usePrismTheme();
  const palette = getNoticePalette(notice.type, isDark, colorScheme);
  return (
    <Animated.View entering={FadeInDown.duration(180)} style={style}>
      <View
        style={[
          styles.noticeBox,
          {
            borderColor: palette.borderColor,
            backgroundColor: palette.backgroundColor,
          },
        ]}
      >
        <Ionicons name={palette.iconName} size={16} color={palette.iconColor} />
        <Text style={[styles.noticeText, { color: palette.textColor }]}>
          {notice.text}
        </Text>
      </View>
    </Animated.View>
  );
}

/** 多选删除顶部悬浮操作条 */
export function SelectModeBar({
  selectedCount,
  isDark: _isDark,
  onDelete,
  onCancel,
}: {
  selectedCount: number;
  isDark: boolean;
  onDelete: () => void;
  onCancel: () => void;
}) {
  const { colorScheme, useLegacyBackdrop } = usePrismTheme();
  return (
    <Animated.View entering={FadeInDown.duration(180)} style={styles.selectBarWrap}>
      <GlassContainer
        radius={AppCorner.md}
        variant="floating"
        borderOpacity={useLegacyBackdrop ? 0.22 : 0}
        style={styles.selectBarGlass}
      >
        <View style={styles.selectBarLeft}>
          <Ionicons
            name="checkmark-done-circle"
            size={16}
            color={colorScheme.primary}
          />
          <Text
            style={[
              styles.selectBarCount,
              { color: colorScheme.onSurface },
            ]}
          >
            已选 {selectedCount} 条消息
          </Text>
        </View>
        <View style={styles.selectBarRight}>
          <Pressable
            onPress={onDelete}
            hitSlop={8}
            style={[
              styles.selectDeleteBtn,
              { backgroundColor: rgba(colorScheme.destructive, 0.14) },
            ]}
          >
            <Text
              style={[
                styles.selectDeleteText,
                { color: colorScheme.destructive },
              ]}
            >
              删除
            </Text>
          </Pressable>
          <Pressable onPress={onCancel} hitSlop={8}>
            <Text
              style={[
                styles.selectCancelText,
                { color: colorScheme.onSurfaceVariant },
              ]}
            >
              取消
            </Text>
          </Pressable>
        </View>
      </GlassContainer>
    </Animated.View>
  );
}

/** 鲸鱼模式空态欢迎卡 + 2x2 玻璃态开场快捷卡片 */
export function WhaleEmptyCard({
  isDark,
  reducedMotion,
  persona,
  emotionLabel,
  emotionColor,
  bondLevel,
  bondTitle,
  onPickPrompt,
}: {
  isDark: boolean;
  reducedMotion: boolean;
  persona: WhalePersona;
  emotionLabel: string;
  emotionColor: string;
  bondLevel: number;
  bondTitle: string;
  onPickPrompt: (prompt: string) => void;
}) {
  const { colorScheme, useLegacyBackdrop } = usePrismTheme();
  const titleSize = useScaledFont(16.5);
  const subtitleSize = useScaledFont(11.5);
  const cardTitleSize = useScaledFont(12);
  const cardSubSize = useScaledFont(10);
  const blockSurface = resolveSurfaceColor(colorScheme, "block");

  return (
    <Animated.View
      entering={reducedMotion ? undefined : FadeInDown.springify().damping(20)}
    >
      <GlassContainer
        radius={AppCorner.listGroup}
        variant="surface"
        borderOpacity={useLegacyBackdrop ? 0.24 : 0}
        highlight
      >
        <SurfaceScope level="card">
          <View style={{ alignItems: "center", paddingHorizontal: 18, paddingTop: 22, paddingBottom: 20 }}>
            <View
              style={{
                width: 92,
                height: 92,
                borderRadius: 30,
                borderCurve: "continuous",
                alignItems: "center",
                justifyContent: "center",
                overflow: "hidden",
                backgroundColor: rgba(colorScheme.primary, isDark ? 0.18 : 0.12),
                borderWidth: 1.5,
                borderColor: rgba(colorScheme.primary, 0.36),
                boxShadow: [
                  {
                    offsetX: 0,
                    offsetY: 6,
                    blurRadius: 18,
                    color: rgba(colorScheme.primary, 0.2),
                  },
                ],
              }}
            >
              <WhaleAvatar size={84} />
            </View>

            <Text
              style={{
                marginTop: 12,
                fontSize: titleSize,
                fontWeight: "800",
                color: colorScheme.onSurface,
              }}
            >
              {persona.name}上线啦
            </Text>

            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                marginTop: 6,
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  borderRadius: AppCorner.full,
                  paddingHorizontal: 9,
                  paddingVertical: 3,
                  backgroundColor: rgba(colorScheme.primary, isDark ? 0.16 : 0.11),
                }}
              >
                <View
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: emotionColor,
                  }}
                />
                <Text
                  style={{
                    fontSize: 10,
                    fontWeight: "700",
                    color: colorScheme.primary,
                  }}
                >
                  此刻 · {emotionLabel}
                </Text>
              </View>
              <View
                style={{
                  borderRadius: AppCorner.full,
                  paddingHorizontal: 9,
                  paddingVertical: 3,
                  backgroundColor: colorScheme.secondaryContainer,
                }}
              >
                <Text
                  style={{
                    fontSize: 10,
                    fontWeight: "700",
                    color: colorScheme.onSecondaryContainer,
                  }}
                >
                  Lv.{bondLevel} {bondTitle}
                </Text>
              </View>
            </View>

            <Text
              style={{
                marginTop: 8,
                textAlign: "center",
                fontSize: subtitleSize,
                lineHeight: Math.round(subtitleSize * 1.48),
                color: colorScheme.onSurfaceVariant,
              }}
            >
              {renderPersonaText(
                "{{user}}，今天想让我做点什么？点右上角头像还能随时唤我当桌宠哦。",
                persona,
              )}
            </Text>

            {/* 2x2 玻璃态开场快捷卡片 */}
            <View
              style={{
                marginTop: 14,
                width: "100%",
                flexDirection: "row",
                flexWrap: "wrap",
                gap: 8,
              }}
            >
              {WHALE_STARTER_CARDS.map((card) => (
                <TactilePressable
                  key={card.title}
                  onPress={() => onPickPrompt(card.prompt)}
                  pressedOpacity={0.78}
                  pressedScale={0.97}
                  style={{
                    flexGrow: 1,
                    flexBasis: "46%",
                    minWidth: 0,
                    borderRadius: AppCorner.md,
                    borderCurve: "continuous",
                    paddingHorizontal: 11,
                    paddingVertical: 10,
                    backgroundColor: blockSurface,
                    borderWidth: useLegacyBackdrop ? 1 : 0,
                    borderColor: rgba(colorScheme.outlineVariant, 0.35),
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <View
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: 9,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: rgba(card.color, isDark ? 0.2 : 0.14),
                      }}
                    >
                      <Ionicons name={card.icon} size={13} color={card.color} />
                    </View>
                    <Text
                      numberOfLines={1}
                      style={{
                        flex: 1,
                        fontSize: cardTitleSize,
                        fontWeight: "700",
                        color: colorScheme.onSurface,
                      }}
                    >
                      {card.title}
                    </Text>
                  </View>
                  <Text
                    numberOfLines={1}
                    style={{
                      marginTop: 4,
                      fontSize: cardSubSize,
                      color: colorScheme.onSurfaceVariant,
                    }}
                  >
                    {card.subtitle}
                  </Text>
                </TactilePressable>
              ))}
            </View>
          </View>
        </SurfaceScope>
      </GlassContainer>
    </Animated.View>
  );
}
