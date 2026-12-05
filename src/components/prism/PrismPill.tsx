import React from "react";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { PrismLiquidGlass, usePrismGlassMode, usePrismNestedFill } from "@/components/prism/PrismLiquidGlass";
import { rgba } from "@/theme/hct";
import { useIsInSheet, usePrismTheme, useSurfaceLevel } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";

interface PrismPillProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  onPress?: () => void;
  radius?: number;
  shadow?: "none" | "dock";
}

/** The same pill material used by the navigation dock, sized by its controls. */
export function PrismPill({
  children, style, contentStyle, accessibilityLabel, onPress,
  radius = AppCorner.full, shadow = "none",
}: PrismPillProps) {
  const { colorScheme, minimalMode } = usePrismTheme();
  const isPage = useSurfaceLevel() === "page";
  const inSheet = useIsInSheet();
  const mode = usePrismGlassMode();
  const fill = usePrismNestedFill("block");
  const minimal = Boolean(minimalMode) && isPage && !inSheet;
  const useGlass = !minimal && isPage && !inSheet && mode !== "none";

  return (
    <View
      style={[
        !useGlass && !minimal && {
          backgroundColor: fill,
          borderRadius: radius,
          borderCurve: "continuous",
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: rgba(
            colorScheme.onSurface,
            colorScheme.brightness === "dark" ? 0.1 : 0.07,
          ),
        },
        style,
      ]}
    >
      {useGlass ? <PrismLiquidGlass
        pointerEvents="none"
        preset="pill"
        radius={radius}
        shadow={shadow}
        style={StyleSheet.absoluteFill}
      /> : null}
      {onPress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          onPress={onPress}
          style={[styles.action, { borderRadius: radius }]}
        >
          {({ pressed }) => (
            <>
              <View style={contentStyle}>{children}</View>
              {pressed ? (
                <View
                  pointerEvents="none"
                  style={[StyleSheet.absoluteFill, { backgroundColor: rgba(colorScheme.onSurface, 0.08) }]}
                />
              ) : null}
            </>
          )}
        </Pressable>
      ) : children}
    </View>
  );
}

const styles = StyleSheet.create({
  action: {
    overflow: "hidden",
  },
});
