import React, { Children } from "react";
import {
  type StyleProp,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from "react-native";

import {
  SurfaceScope,
  usePrismTheme,
  useRaisedSurfaceLevel,
  useScaledFont,
} from "@/theme/PrismThemeProvider";
import {
  AppCorner,
  PrismSpacing,
  resolveSurfaceColor,
} from "@/theme/prismTokens";

export interface PrismListGroupProps {
  header?: string;
  caption?: string;
  headerTrailing?: React.ReactNode;
  atTop?: boolean;
  footer?: string;
  /** 分隔线左侧起始缩进，默认 16dp */
  separatorInset?: number;
  style?: StyleProp<ViewStyle>;
  cardStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

/**
 * iOS 27 / FlClash 分组列表区块：
 * - 统一采用 `AppCorner.listGroup (26dp)` 连续圆角、无描边、自动抬升表面明度
 * - 组内相邻行自动插入 `onSurface @ 14%` 缩进细分隔线
 */
export function PrismListGroup({
  header,
  caption,
  headerTrailing,
  atTop = false,
  footer,
  separatorInset = 16,
  style,
  cardStyle,
  children,
}: PrismListGroupProps) {
  const { colorScheme } = usePrismTheme();
  const raisedLevel = useRaisedSurfaceLevel();
  const cardBg = resolveSurfaceColor(colorScheme, raisedLevel);
  const headerFontSize = useScaledFont(13);
  const captionFontSize = useScaledFont(12);
  const footerFontSize = useScaledFont(12);

  const items = Children.toArray(children);

  return (
    <View style={[styles.wrapper, style]}>
      {header || headerTrailing ? (
        <View style={[styles.headerRow, atTop ? styles.headerTop : null]}>
          <View style={styles.headerTextCol}>
            {header ? (
              <Text
                numberOfLines={2}
                style={{
                  fontSize: headerFontSize,
                  lineHeight: Math.round(headerFontSize * 1.35),
                  fontWeight: "600",
                  color: colorScheme.onSurfaceVariant,
                }}
              >
                {header}
              </Text>
            ) : null}
            {caption ? (
              <Text
                style={{
                  marginTop: 2,
                  fontSize: captionFontSize,
                  lineHeight: Math.round(captionFontSize * 1.35),
                  color: colorScheme.onSurfaceVariant,
                }}
              >
                {caption}
              </Text>
            ) : null}
          </View>
          {headerTrailing ? (
            <View style={styles.headerTrailing}>{headerTrailing}</View>
          ) : null}
        </View>
      ) : null}

      <View
        style={[
          styles.groupCard,
          {
            backgroundColor: cardBg,
            borderRadius: AppCorner.listGroup,
            borderCurve: "continuous",
          },
          cardStyle,
        ]}
      >
        <SurfaceScope level={raisedLevel}>
          {items.map((child, index) => (
            <React.Fragment key={(child as React.ReactElement)?.key ?? index}>
              {index > 0 ? (
                <View
                  pointerEvents="none"
                  style={[
                    styles.separator,
                    {
                      marginLeft: separatorInset,
                      backgroundColor: colorScheme.divider,
                    },
                  ]}
                />
              ) : null}
              {child}
            </React.Fragment>
          ))}
        </SurfaceScope>
      </View>

      {footer ? (
        <Text
          style={[
            styles.footer,
            {
              fontSize: footerFontSize,
              lineHeight: Math.round(footerFontSize * 1.4),
              color: colorScheme.onSurfaceVariant,
            },
          ]}
        >
          {footer}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: "100%",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: PrismSpacing.listHeaderGap,
    gap: 12,
  },
  headerTop: {
    paddingTop: 2,
  },
  headerTextCol: {
    flex: 1,
  },
  headerTrailing: {
    flexDirection: "row",
    alignItems: "center",
  },
  groupCard: {
    overflow: "hidden",
  },
  separator: {
    height: StyleSheet.hairlineWidth,
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 6.5,
  },
});
