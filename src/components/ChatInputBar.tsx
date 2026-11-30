import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, TextInput, View } from "react-native";
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GlassContainer } from "@/components/GlassContainer";
import { rgba, shiftColorTone } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner, resolveSurfaceColor } from "@/theme/prismTokens";

export interface ChatInputBarProps {
  value: string;
  onChangeText: (text: string) => void;
  onSend: () => void;
  onStop?: () => void;
  busy?: boolean;
  placeholder?: string;
  /** 覆盖底部安全区（键盘弹出时由页面传入，避免重复留白） */
  bottomInset?: number;
  whaleTheme?: boolean;
  /** 紧凑模式：用于桌宠浮动互动卡片内，避免双层留白与厚重底板 */
  compact?: boolean;
  onFocusChange?: (focused: boolean) => void;
}

const SPRING_PRESS = { damping: 20, stiffness: 320, mass: 0.72 };

/**
 * 液态玻璃浮动输入胶囊：
 * - 悬浮在画布上方，无生硬底板切割；
 * - 随当前主题色自动适配高光与描边，聚焦时柔光提亮；
 * - 发送与停止按钮配备 Q 弹弹簧按压反馈。
 */
export function ChatInputBar({
  value,
  onChangeText,
  onSend,
  onStop,
  busy = false,
  placeholder = "例如：把周四的课和周五的换一下…",
  bottomInset,
  whaleTheme = false,
  compact = false,
  onFocusChange,
}: ChatInputBarProps) {
  const { isDark, colorScheme, useLegacyBackdrop } = usePrismTheme();
  const inputFontSize = useScaledFont(compact ? 12.5 : 14);
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const [focused, setFocused] = useState(false);

  const btnScale = useSharedValue(1);
  const focusProgress = useSharedValue(0);

  useEffect(() => {
    focusProgress.set(
      reducedMotion
        ? focused
          ? 1
          : 0
        : withTiming(focused ? 1 : 0, { duration: 180 }),
    );
  }, [focused, focusProgress, reducedMotion]);

  useEffect(
    () => () => {
      cancelAnimation(btnScale);
      cancelAnimation(focusProgress);
    },
    [btnScale, focusProgress],
  );

  const canSend = value.trim().length > 0 && !busy;
  const isStopping = busy && !!onStop;
  const actionDisabled = !canSend && !isStopping;
  const padBottom = bottomInset ?? Math.max(insets.bottom, 10);

  const cardSurface = resolveSurfaceColor(colorScheme, "card");
  const blockSurface = resolveSurfaceColor(colorScheme, "block");
  const sendGradient: readonly [string, string] = [
    colorScheme.primary,
    shiftColorTone(colorScheme.primary, isDark ? -6 : 6),
  ];

  const btnAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: btnScale.value }],
  }));

  const capsuleAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + focusProgress.value * (compact ? 0.004 : 0.006) }],
  }));

  const handlePressIn = () => {
    if (actionDisabled || reducedMotion) return;
    btnScale.set(withSpring(0.9, SPRING_PRESS));
  };

  const handlePressOut = () => {
    if (reducedMotion) return;
    btnScale.set(withSpring(1, SPRING_PRESS));
  };

  const handleFocus = () => {
    setFocused(true);
    onFocusChange?.(true);
  };

  const handleBlur = () => {
    setFocused(false);
    onFocusChange?.(false);
  };

  const actionButton = (
    <Animated.View style={btnAnimStyle}>
      <Pressable
        onPress={isStopping ? onStop : onSend}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        disabled={actionDisabled}
        accessibilityRole="button"
        accessibilityLabel={isStopping ? "停止生成" : "发送消息"}
        accessibilityState={{ disabled: actionDisabled, busy }}
        hitSlop={8}
        style={{
          width: compact ? 32 : 38,
          height: compact ? 32 : 38,
          borderRadius: AppCorner.full,
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: isStopping
            ? rgba(colorScheme.destructive, 0.16)
            : canSend
              ? colorScheme.primary
              : rgba(colorScheme.onSurface, 0.08),
          borderWidth: isStopping ? 1 : canSend && useLegacyBackdrop ? 0.75 : 0,
          borderColor: isStopping
            ? rgba(colorScheme.destructive, 0.42)
            : rgba(colorScheme.onPrimary, 0.28),
          boxShadow: canSend
            ? [
                {
                  offsetX: 0,
                  offsetY: 3,
                  blurRadius: 10,
                  color: rgba(colorScheme.primary, 0.34),
                },
              ]
            : undefined,
        }}
      >
        {canSend ? (
          <LinearGradient
            colors={sendGradient}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{
              position: "absolute",
              inset: 0,
            }}
          />
        ) : null}
        {isStopping ? (
          <Ionicons
            name="stop"
            size={compact ? 13 : 15}
            color={colorScheme.destructive}
          />
        ) : busy ? (
          <ActivityIndicator size="small" color={colorScheme.primary} />
        ) : (
          <Ionicons
            name="arrow-up"
            size={compact ? 16 : 18}
            color={
              canSend
                ? colorScheme.onPrimary
                : rgba(colorScheme.onSurfaceVariant, 0.6)
            }
          />
        )}
      </Pressable>
    </Animated.View>
  );

  const textInputNode = (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      onFocus={handleFocus}
      onBlur={handleBlur}
      placeholder={placeholder}
      placeholderTextColor={rgba(colorScheme.onSurfaceVariant, 0.62)}
      onSubmitEditing={onSend}
      returnKeyType="send"
      editable={!busy}
      style={{
        flex: 1,
        paddingVertical: compact ? 7 : 10,
        paddingRight: 8,
        fontSize: inputFontSize,
        lineHeight: Math.round(inputFontSize * 1.42),
        color: colorScheme.onSurface,
      }}
    />
  );

  if (compact) {
    return (
      <View
        style={{
          paddingHorizontal: 10,
          paddingTop: 6,
          paddingBottom: padBottom,
        }}
      >
        <Animated.View
          style={[
            {
              flexDirection: "row",
              alignItems: "center",
              minHeight: 42,
              borderRadius: AppCorner.full,
              borderCurve: "continuous",
              paddingLeft: 13,
              paddingRight: 5,
              overflow: "hidden",
              backgroundColor: blockSurface,
              borderWidth: focused ? 1 : useLegacyBackdrop ? 1 : 0,
              borderColor: focused
                ? colorScheme.primary
                : rgba(colorScheme.outlineVariant, 0.36),
            },
            capsuleAnimStyle,
          ]}
        >
          {textInputNode}
          {actionButton}
        </Animated.View>
      </View>
    );
  }

  return (
    <View
      style={{
        paddingHorizontal: 16,
        paddingTop: 6,
        paddingBottom: padBottom,
      }}
    >
      <Animated.View style={capsuleAnimStyle}>
        <GlassContainer
          radius={AppCorner.xxl}
          variant="floating"
          borderOpacity={focused ? 0.34 : useLegacyBackdrop ? 0.22 : 0}
          highlight
          style={{
            flexDirection: "row",
            alignItems: "center",
            minHeight: 50,
            paddingLeft: 16,
            paddingRight: 6,
            borderWidth: focused ? 1.2 : useLegacyBackdrop ? 1 : 0,
            borderColor: focused
              ? colorScheme.primary
              : rgba(colorScheme.outlineVariant, 0.4),
          }}
        >
          {useLegacyBackdrop ? (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                inset: 0,
                backgroundColor: isDark
                  ? rgba(colorScheme.surfaceContainer, 0.36)
                  : rgba(colorScheme.surfaceBright, 0.48),
              }}
            />
          ) : (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                inset: 0,
                backgroundColor: cardSurface,
              }}
            />
          )}
          {whaleTheme ? (
            <View
              style={{
                width: 26,
                height: 26,
                borderRadius: AppCorner.full,
                marginRight: 8,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: rgba(
                  colorScheme.primary,
                  focused ? 0.22 : 0.12,
                ),
              }}
            >
              <Ionicons
                name="sparkles"
                size={13}
                color={colorScheme.primary}
              />
            </View>
          ) : null}
          {textInputNode}
          {actionButton}
        </GlassContainer>
      </Animated.View>
    </View>
  );
}
