import Ionicons from "@expo/vector-icons/Ionicons";
import React from "react";
import {
  Pressable,
  type StyleProp,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from "react-native";

import { SelectionCheck } from "@/components/prism/SelectionMark";
import { rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { tapHaptic } from "@/utils/haptics";

export interface PrismRowProps {
  leading?: React.ReactNode;
  title: string;
  subtitle?: string;
  value?: string;
  trailing?: React.ReactNode;
  chevron?: boolean;
  /** 选中态仅在右侧显示主色勾选标记，保持行背景色不变；highlight 模式改为整行主题色浅底高亮（不打勾） */
  selected?: boolean;
  selectionVariant?: "check" | "highlight";
  /** 危险操作（iOS systemRed） */
  destructive?: boolean;
  onPress?: () => void;
  onPressIn?: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  minHeight?: number;
  paddingHorizontal?: number;
  haptic?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  accessibilityRole?: "button" | "radio" | "checkbox";
}

/**
 * FlClash 分组列表标准行：无缩放墨水按压反馈 + 自适应字号缩放 + 规范文本配色。
 */
export function PrismRow({
  leading,
  title,
  subtitle,
  value,
  trailing,
  chevron = false,
  selected = false,
  selectionVariant = "check",
  destructive = false,
  onPress,
  onPressIn,
  onLongPress,
  disabled = false,
  minHeight = 52,
  paddingHorizontal = 16,
  haptic = true,
  style,
  accessibilityLabel,
  accessibilityRole = "button",
}: PrismRowProps) {
  const { colorScheme, isDark } = usePrismTheme();
  const titleSize = useScaledFont(16);
  const subtitleSize = useScaledFont(13);
  const valueSize = useScaledFont(15);

  const accessibilityState = accessibilityRole === "button" ? { disabled, selected } : { disabled, checked: selected };
  const interactive = Boolean(onPress || onLongPress) && !disabled;
  const isHighlightSelected = selectionVariant === "highlight" && selected;
  const titleColor = disabled
    ? rgba(colorScheme.onSurface, 0.38)
    : destructive
      ? colorScheme.destructive
      : isHighlightSelected
        ? colorScheme.primary
        : colorScheme.onSurface;
  const secondaryColor = disabled
    ? rgba(colorScheme.onSurface, 0.38)
    : colorScheme.onSurfaceVariant;
  const pressInkColor = rgba(colorScheme.onSurface, 0.1);

  const content = (
    <View
      style={[
        styles.row,
        {
          minHeight,
          paddingHorizontal,
          paddingVertical: subtitle ? 11 : 10,
          backgroundColor: isHighlightSelected
            ? rgba(colorScheme.primary, isDark ? 0.2 : 0.12)
            : undefined,
        },
        style,
      ]}
    >
      {leading ? <View style={styles.leading}>{leading}</View> : null}

      <View style={styles.body}>
        <Text
          numberOfLines={2}
          style={{
            fontSize: titleSize,
            lineHeight: Math.round(titleSize * 1.32),
            fontWeight: isHighlightSelected ? "700" : "500",
            color: titleColor,
          }}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text
            numberOfLines={3}
            style={{
              marginTop: 2,
              fontSize: subtitleSize,
              lineHeight: Math.round(subtitleSize * 1.35),
              color: secondaryColor,
            }}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>

      {value || trailing || (selected && selectionVariant === "check") || chevron ? (
        <View style={styles.trailingWrap}>
          {value ? (
            <Text
              numberOfLines={1}
              style={{
                fontSize: valueSize,
                lineHeight: Math.round(valueSize * 1.3),
                color: secondaryColor,
              }}
            >
              {value}
            </Text>
          ) : null}
          {trailing}
          {selected && selectionVariant === "check" ? <SelectionCheck size={20} /> : null}
          {chevron ? (
            <Ionicons
              name="chevron-forward"
              size={18}
              color={rgba(colorScheme.onSurfaceVariant, 0.72)}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );

  if (!onPress && !onLongPress) {
    return (
      <View
        accessibilityLabel={accessibilityLabel ?? title}
        accessibilityState={accessibilityState}
      >
        {content}
      </View>
    );
  }

  return (
    <Pressable
      disabled={!interactive}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={accessibilityState}
      onPress={
        onPress
          ? () => {
              if (haptic) tapHaptic();
              onPress();
            }
          : undefined
      }
      onPressIn={onPressIn}
      onLongPress={onLongPress}
      style={styles.pressable}
    >
      {({ pressed }) => (
        <>
          {content}
          {pressed && interactive ? (
            <View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: pressInkColor },
              ]}
            />
          ) : null}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressable: {
    width: "100%",
    position: "relative",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  leading: {
    alignItems: "center",
    justifyContent: "center",
  },
  body: {
    flex: 1,
    justifyContent: "center",
  },
  trailingWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    maxWidth: "48%",
  },
});
