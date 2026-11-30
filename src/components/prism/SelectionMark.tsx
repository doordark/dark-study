import Ionicons from "@expo/vector-icons/Ionicons";
import React from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";

import { rgba } from "@/theme/hct";
import { usePrismTheme } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";

export function SelectionCheck({ size = 24 }: { size?: number }) {
  const { colorScheme } = usePrismTheme();
  return (
    <Ionicons name="checkmark" size={size} color={colorScheme.primary} />
  );
}

export interface SelectionBadgeProps {
  size?: number;
  icon?: keyof typeof Ionicons.glyphMap;
  tonal?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * 独立卡片或图标磁贴右上角/尾部的实心圆形选中角标（FlClash `SelectionBadge`）。
 */
export function SelectionBadge({
  size = 22,
  icon = "checkmark",
  tonal = false,
  style,
}: SelectionBadgeProps) {
  const { colorScheme } = usePrismTheme();
  const backgroundColor = tonal
    ? rgba(colorScheme.primary, 0.14)
    : colorScheme.primary;
  const iconColor = tonal ? colorScheme.primary : colorScheme.onPrimary;

  return (
    <View
      style={[
        {
          width: size,
          height: size,
          borderRadius: AppCorner.full,
          backgroundColor,
          alignItems: "center",
          justifyContent: "center",
        },
        style,
      ]}
    >
      <Ionicons
        name={icon}
        size={Math.max(12, size - 6)}
        color={iconColor}
      />
    </View>
  );
}
