import React from "react";
import {
  Pressable,
  type StyleProp,
  StyleSheet,
  View,
  type ViewProps,
  type ViewStyle,
} from "react-native";

import {
  PrismLiquidGlass,
  usePrismCardSurface,
} from "@/components/prism/PrismLiquidGlass";
import { rgba } from "@/theme/hct";
import {
  SurfaceScope,
  usePrismTheme,
} from "@/theme/PrismThemeProvider";
import {
  AppCorner,
  PrismShadows,
} from "@/theme/prismTokens";
import { tapHaptic } from "@/utils/haptics";

export interface PrismCardProps extends ViewProps {
  radius?: number;
  padding?: number;
  onPress?: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  /** 语义选中态（用于无障碍播报；除非 fillsSelection=true，否则保持当前表面明度） */
  isSelected?: boolean;
  /** 分段选择器等场景：选中态以主色实心填充 */
  fillsSelection?: boolean;
  /** 错误态填充为 errorContainer */
  isError?: boolean;
  /** 列表卡片默认无阴影；仅悬浮或仪表盘重点卡开启 */
  shadow?: boolean;
  /** 显式底色覆写 */
  fill?: string;
  /** 组件管理自己的材质时，可禁用主题玻璃。 */
  glass?: boolean;
  haptic?: boolean;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}

/**
 * FlClash 无边框 4 层明度表面卡片：
 * 自动读取父级 `SurfaceScope` 并抬升一层，向子树继续传递下一层作用域。
 */
export function PrismCard({
  radius = AppCorner.md,
  padding,
  onPress,
  onLongPress,
  disabled = false,
  isSelected = false,
  fillsSelection = false,
  isError = false,
  shadow = false,
  fill,
  glass = true,
  haptic = false,
  style,
  contentStyle,
  children,
  ...rest
}: PrismCardProps) {
  const { brightness, colorScheme } = usePrismTheme();
  const filledSelection = isSelected && fillsSelection;
  const { useGlass, minimal, level: raisedLevel, fallbackStyle } = usePrismCardSurface(
    glass && !isError && !filledSelection && fill == null,
  );
  const backgroundColor = useGlass
    ? "transparent"
    : isError
      ? colorScheme.errorContainer
      : filledSelection
        ? colorScheme.primary
        : fill ?? fallbackStyle.backgroundColor;

  const pressOverlayColor = filledSelection
    ? rgba(colorScheme.onPrimary, 0.14)
    : rgba(colorScheme.onSurface, 0.1);

  const shadowStyle = shadow && !useGlass && !minimal && !filledSelection ? PrismShadows.card(brightness) : undefined;
  const interactive = Boolean(onPress || onLongPress) && !disabled;
  const surfaceStyle: ViewStyle = {
    ...(useGlass ? undefined : fallbackStyle),
    borderRadius: radius,
    borderCurve: "continuous",
    backgroundColor,
  };
  const backdrop = useGlass ? (
    <PrismLiquidGlass
      pointerEvents="none"
      preset="card"
      radius={radius}
      style={StyleSheet.absoluteFill}
    />
  ) : null;

  const inner = (
    <SurfaceScope level={raisedLevel}>
      <View
        style={[
          padding != null ? { padding } : undefined,
          contentStyle,
        ]}
      >
        {children}
      </View>
    </SurfaceScope>
  );

  if (!onPress && !onLongPress) {
    return (
      <View
        accessibilityState={{ selected: isSelected, disabled }}
        {...rest}
        style={[
          styles.card,
          surfaceStyle,
          shadowStyle,
          style,
        ]}
      >
        {backdrop}
        {inner}
      </View>
    );
  }

  return (
    <View
      style={[
        styles.card,
        surfaceStyle,
        shadowStyle,
        style,
      ]}
    >
      {backdrop}
      <Pressable
        disabled={!interactive}
        accessibilityState={{ selected: isSelected, disabled }}
        onPress={
          onPress
            ? () => {
                if (haptic) tapHaptic();
                onPress();
              }
            : undefined
        }
        onLongPress={onLongPress}
        {...rest}
        style={styles.pressable}
      >
        {({ pressed }) => (
          <>
            {inner}
            {pressed && interactive ? (
              <View
                pointerEvents="none"
                style={[
                  StyleSheet.absoluteFill,
                  { backgroundColor: pressOverlayColor },
                ]}
              />
            ) : null}
          </>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    overflow: "hidden",
  },
  pressable: {
    width: "100%",
  },
});
