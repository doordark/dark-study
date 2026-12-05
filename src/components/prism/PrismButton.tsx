import Ionicons from "@expo/vector-icons/Ionicons";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  type StyleProp,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from "react-native";

import { PrismLiquidGlass, usePrismGlassMode, usePrismNestedFill } from "@/components/prism/PrismLiquidGlass";
import { rgba } from "@/theme/hct";
import {
  useIsInSheet,
  usePrismTheme,
  useRaisedSurfaceLevel,
  useScaledFont,
  useSurfaceLevel,
} from "@/theme/PrismThemeProvider";
import { AppCorner, resolveSurfaceColor } from "@/theme/prismTokens";
import { tapHaptic } from "@/utils/haptics";

export type PrismButtonVariant =
  | "filled"
  | "tonal"
  | "glass"
  | "text"
  | "destructive";

export type PrismButtonSize = "bar" | "md" | "section" | "compact";

export interface PrismButtonProps {
  label?: string;
  icon?: keyof typeof Ionicons.glyphMap | React.ReactNode;
  variant?: PrismButtonVariant;
  size?: PrismButtonSize;
  tintColor?: string;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  onPress?: () => void;
  haptic?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

const SIZE_SPECS: Record<
  PrismButtonSize,
  { height: number; icon: number; font: number; padX: number }
> = {
  bar: { height: 44, icon: 22, font: 16, padX: 16 },
  md: { height: 48, icon: 20, font: 17, padX: 20 },
  section: { height: 36, icon: 18, font: 14, padX: 14 },
  compact: { height: 32, icon: 16, font: 13, padX: 12 },
};

/**
 * FlClash 按钮原语：支持实心主色 / 次级表面 / 液态玻璃 / 纯文字 / 危险五种形态，
 * 以及 iOS 27 `bar(44)` / `md(48)` / `section(36)` / `compact(32)` 四档尺寸。
 */
export function PrismButton({
  label,
  icon,
  variant = "filled",
  size = "md",
  tintColor,
  loading = false,
  disabled = false,
  fullWidth = false,
  onPress,
  haptic = true,
  style,
  accessibilityLabel,
}: PrismButtonProps) {
  const { isDark, colorScheme, minimalMode } = usePrismTheme();
  const isPage = useSurfaceLevel() === "page";
  const raisedLevel = useRaisedSurfaceLevel();
  const nestedFill = usePrismNestedFill("block");
  const mode = usePrismGlassMode();
  const inSheet = useIsInSheet();
  const minimalGlass = Boolean(minimalMode) && variant === "glass" && isPage && !inSheet && !tintColor;
  const whiteTonal = inSheet && !isDark && mode !== "none";
  const tonalFill = mode === "none"
    ? resolveSurfaceColor(colorScheme, raisedLevel)
    : whiteTonal ? rgba("#FFFFFF", 0.84) : nestedFill;
  const spec = SIZE_SPECS[size];
  const fontSize = useScaledFont(spec.font);
  const [glassPressed, setGlassPressed] = useState(false);

  const isDisabled = disabled || loading || !onPress;
  const iconOnly = Boolean(icon && !label);
  const minWidth = iconOnly ? spec.height : spec.height + 16;

  const { bgColor, fgColor, pressWash } = (() => {
    if (isDisabled && variant !== "glass") {
      return {
        bgColor:
          variant === "text"
            ? "transparent"
            : tonalFill,
        fgColor: rgba(colorScheme.onSurface, 0.38),
        pressWash: "transparent",
      };
    }

    switch (variant) {
      case "filled":
        return {
          bgColor: tintColor ?? colorScheme.primary,
          fgColor: colorScheme.onPrimary,
          pressWash: rgba(isDark ? "#000000" : "#FFFFFF", 0.16),
        };
      case "tonal":
        return {
          bgColor: tonalFill,
          fgColor: tintColor ?? colorScheme.onSurface,
          pressWash: rgba(colorScheme.onSurface, 0.1),
        };
      case "destructive":
        return {
          bgColor: mode === "none" ? colorScheme.errorContainer : rgba(colorScheme.destructive, 0.14),
          fgColor: colorScheme.destructive,
          pressWash: rgba(colorScheme.destructive, 0.14),
        };
      case "text":
        return {
          bgColor: "transparent",
          fgColor: tintColor ?? colorScheme.primary,
          pressWash: rgba(colorScheme.primary, 0.1),
        };
      case "glass":
        return {
          bgColor: minimalGlass ? "transparent" : (tintColor ?? tonalFill),
          fgColor: tintColor
            ? colorScheme.onPrimary
            : isDisabled
              ? rgba(colorScheme.onSurface, 0.38)
              : colorScheme.onSurface,
          pressWash: rgba(colorScheme.onSurface, 0.08),
        };
    }
  })();

  const renderedIcon =
    loading ? (
      <ActivityIndicator size="small" color={fgColor} />
    ) : typeof icon === "string" ? (
      <Ionicons
        name={icon as keyof typeof Ionicons.glyphMap}
        size={spec.icon}
        color={fgColor}
      />
    ) : (
      icon
    );

  const innerContent = (
    <View
      style={[
        styles.inner,
        {
          height: spec.height,
          minWidth,
          paddingHorizontal: iconOnly ? 0 : spec.padX,
        },
      ]}
    >
      {renderedIcon}
      {label ? (
        <Text
          numberOfLines={1}
          style={{
            fontSize,
            fontWeight: "600",
            color: fgColor,
          }}
        >
          {label}
        </Text>
      ) : null}
    </View>
  );

  const handlePress = () => {
    if (isDisabled || !onPress) return;
    if (haptic) tapHaptic();
    onPress();
  };

  if (variant === "glass" && !minimalGlass && mode !== "none" && !inSheet) {
    return (
      <Pressable
        disabled={isDisabled}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled: isDisabled, busy: loading }}
        onPress={handlePress}
        onPressIn={() => setGlassPressed(true)}
        onPressOut={() => setGlassPressed(false)}
        style={[
          fullWidth ? styles.fullWidth : styles.selfWrap,
          style,
        ]}
      >
        <PrismLiquidGlass
          preset={tintColor ? "tinted" : "regular"}
          tintColor={tintColor}
          radius={AppCorner.full}
          pressed={glassPressed}
          style={{
            height: spec.height,
            minWidth,
          }}
        >
          {innerContent}
        </PrismLiquidGlass>
      </Pressable>
    );
  }

  return (
    <Pressable
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      onPress={handlePress}
      style={[
        styles.solidShell,
        {
          height: spec.height,
          minWidth,
          borderRadius: AppCorner.full,
          borderCurve: "continuous",
          backgroundColor: bgColor,
          ...(whiteTonal && variant === "tonal" ? {
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: rgba(colorScheme.onSurface, 0.08),
          } : {}),
        },
        fullWidth ? styles.fullWidth : styles.selfWrap,
        style,
      ]}
    >
      {({ pressed }) => (
        <>
          {innerContent}
          {pressed && !isDisabled ? (
            <View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: pressWash },
              ]}
            />
          ) : null}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  selfWrap: {
    alignSelf: "flex-start",
  },
  fullWidth: {
    width: "100%",
  },
  solidShell: {
    overflow: "hidden",
    justifyContent: "center",
    alignItems: "center",
  },
  inner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
});
