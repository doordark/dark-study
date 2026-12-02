import Ionicons from "@expo/vector-icons/Ionicons";
import React from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

import { PrismPill } from "@/components/prism/PrismPill";
import { PrismSelectionTrack } from "@/components/prism/PrismSelectionTrack";
import { rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import { tapHaptic } from "@/utils/haptics";

export interface SegmentOption<Value> {
  key: Value;
  label: string;
  subtitle?: string;
  accessibilityLabel?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  content?: React.ReactNode;
}

interface PrismSegmentedControlProps<Value> {
  options: readonly SegmentOption<Value>[];
  value: Value;
  onChange: (value: Value) => void;
  style?: StyleProp<ViewStyle>;
  itemStyle?: StyleProp<ViewStyle>;
  radius?: number;
  surfaceRadius?: number;
  shadow?: "none" | "dock";
  role?: "radio" | "tab";
  indicatorVariant?: "filled" | "glass";
  /** 控件内边距和最小高度：紧凑/标准 */
  size?: "sm" | "md";
}

export function PrismSegmentedControl<Value extends string | number>({
  options,
  value,
  onChange,
  style,
  itemStyle,
  radius = AppCorner.full,
  surfaceRadius = AppCorner.full,
  shadow,
  role = "radio",
  indicatorVariant = "filled",
  size = "md",
}: PrismSegmentedControlProps<Value>) {
  const { colorScheme } = usePrismTheme();
  const labelSize = useScaledFont(size === "sm" ? 12 : 13);
  const subSize = useScaledFont(10.5);
  const hasSubtitle = options.some((opt) => Boolean(opt.subtitle));
  const minHeight = hasSubtitle ? 48 : size === "sm" ? 34 : 38;
  const resolvedRadius = hasSubtitle ? AppCorner.md : radius;
  const resolvedSurfaceRadius = hasSubtitle ? AppCorner.md + 3 : surfaceRadius;

  return (
    <PrismPill radius={resolvedSurfaceRadius} shadow={shadow} style={style}>
      <PrismSelectionTrack
        selectedIndex={options.findIndex((option) => option.key === value)}
        draggable
        indicatorVariant={indicatorVariant}
        accessibilityRole={role}
        insetX={2}
        insetY={3}
        radius={resolvedRadius}
        style={[styles.track, { minHeight }]}
        itemStyle={itemStyle}
        onSelect={(index) => {
          const next = options[index]?.key;
          if (next === undefined || next === value) return;
          tapHaptic();
          onChange(next);
        }}
        options={options.map((option) => {
          const selected = option.key === value;
          const color = selected
            ? indicatorVariant === "filled"
              ? colorScheme.onPrimary
              : colorScheme.primary
            : colorScheme.onSurfaceVariant;
          const subColor = selected
            ? indicatorVariant === "filled"
              ? rgba(colorScheme.onPrimary, 0.84)
              : rgba(colorScheme.primary, 0.8)
            : colorScheme.onSurfaceVariant;
          return {
            label: option.accessibilityLabel ?? option.label,
            content: option.content ?? (
              <View style={hasSubtitle ? styles.labelCol : styles.label}>
                <View style={styles.labelRow}>
                  {option.icon ? (
                    <Ionicons
                      name={option.icon}
                      size={hasSubtitle ? 15 : 13}
                      color={color}
                    />
                  ) : null}
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.78}
                    style={[
                      styles.text,
                      {
                        color,
                        fontSize: labelSize,
                        fontWeight: selected ? "700" : "600",
                      },
                    ]}
                  >
                    {option.label}
                  </Text>
                </View>
                {option.subtitle ? (
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.78}
                    style={{
                      color: subColor,
                      fontSize: subSize,
                      fontWeight: "500",
                    }}
                  >
                    {option.subtitle}
                  </Text>
                ) : null}
              </View>
            ),
          };
        })}
      />
    </PrismPill>
  );
}

const styles = StyleSheet.create({
  track: { marginHorizontal: 2 },
  label: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  labelCol: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
    paddingVertical: 4,
    gap: 2,
  },
  labelRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  text: { flexShrink: 1 },
});
