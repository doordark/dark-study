import type { ReactNode } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";

import { usePrismNestedFill } from "@/components/prism/PrismLiquidGlass";
import { rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import { selectHaptic } from "@/utils/haptics";

const CHIP_PRESS_SPRING = { damping: 22, stiffness: 280, mass: 0.7 };

export interface PrismChipProps {
  label: string;
  selected?: boolean;
  disabled?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  leading?: ReactNode;
  size?: "sm" | "md";
  tone?: "primary" | "neutral" | "destructive";
  variant?: "filled" | "tonal";
  onPress?: () => void;
  onLongPress?: () => void;
  delayLongPress?: number;
  accessibilityLabel?: string;
  accessibilityRole?: "radio" | "checkbox" | "button";
  style?: StyleProp<ViewStyle>;
}

export function PrismChip({
  label,
  selected = false,
  disabled = false,
  icon,
  leading,
  size = "md",
  tone = "primary",
  variant = "filled",
  onPress,
  onLongPress,
  delayLongPress,
  accessibilityRole = "button",
  accessibilityLabel,
  style,
}: PrismChipProps) {
  const { colorScheme, isDark } = usePrismTheme();
  const fill = usePrismNestedFill("block");
  const fontSize = useScaledFont(size === "sm" ? 12 : 13.5);
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const pressAnim = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }],
  }));

  const accent =
    tone === "destructive"
      ? colorScheme.destructive
      : tone === "neutral"
        ? colorScheme.onSurface
        : colorScheme.primary;
  const filled = selected && variant === "filled" && tone !== "neutral";
  const foreground = filled
    ? tone === "destructive"
      ? "#FFFFFF"
      : colorScheme.onPrimary
    : selected
      ? accent
      : colorScheme.onSurfaceVariant;

  const chipStyle = [
    styles.chip,
    {
      minHeight: size === "sm" ? 30 : 35,
      borderColor: selected
        ? accent
        : rgba(colorScheme.onSurface, isDark ? 0.12 : 0.08),
      backgroundColor: filled
        ? accent
        : selected
          ? rgba(accent, isDark ? 0.24 : 0.14)
          : fill,
      opacity: disabled ? 0.55 : 1,
    },
    style,
  ];

  const content = (
    <>
      {leading}
      {icon ? <Ionicons name={icon} size={fontSize + 2} color={foreground} /> : null}
      <Text
        numberOfLines={1}
        style={{
          flexShrink: 1,
          color: foreground,
          fontSize,
          fontWeight: selected ? "700" : "600",
        }}
      >
        {label}
      </Text>
    </>
  );

  if (!onPress && !onLongPress) {
    return <View style={chipStyle}>{content}</View>;
  }

  return (
    <Animated.View style={pressAnim}>
      <Pressable
        accessibilityRole={accessibilityRole}
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={
          accessibilityRole === "button"
            ? { selected, disabled }
            : { checked: selected, disabled }
        }
        disabled={disabled}
        onPressIn={() => {
          if (!reducedMotion && !disabled) {
            scale.set(withSpring(0.95, CHIP_PRESS_SPRING));
          }
        }}
        onPressOut={() => {
          if (!reducedMotion) {
            scale.set(withSpring(1, CHIP_PRESS_SPRING));
          }
        }}
        onPress={
          onPress
            ? () => {
                selectHaptic();
                onPress();
              }
            : undefined
        }
        onLongPress={onLongPress}
        delayLongPress={delayLongPress}
        style={chipStyle}
      >
        {content}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  chip: {
    borderRadius: AppCorner.full,
    borderCurve: "continuous",
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
    paddingVertical: 5,
    gap: 5,
  },
});
