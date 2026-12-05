import type { ReactNode } from "react";
import { StyleSheet, Text, View, useWindowDimensions } from "react-native";

import { PrismButton } from "@/components/prism/PrismButton";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { getListInsets } from "@/theme/prismTokens";

export const PAGE_HEADER_TOP = 8;

export function usePageHeaderHeight() {
  const { fontScale } = useWindowDimensions();
  const titleLine = useScaledFont(37);
  return Math.max(44, Math.ceil(titleLine * fontScale));
}

export function PageHeader({
  title,
  large = false,
  onBack,
  subtitle,
  leading,
  trailing,
  margin,
  bottomGap = 10,
}: {
  title: string;
  large?: boolean;
  onBack?: () => void;
  subtitle?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  margin?: number;
  bottomGap?: number;
}) {
  const { width } = useWindowDimensions();
  const { colorScheme } = usePrismTheme();
  const fontSize = useScaledFont(large ? 30 : 22);
  const subtitleSize = useScaledFont(12);
  const minHeight = usePageHeaderHeight();

  return (
    <View style={[styles.header, { paddingHorizontal: margin ?? getListInsets(width).margin, paddingBottom: bottomGap }]}>
      <View style={styles.row}>
        {leading || onBack ? (
          <View style={[styles.controls, { minHeight }]}>
            {leading ?? <PrismButton icon="chevron-back" variant="glass" size="bar" accessibilityLabel="返回" onPress={onBack} />}
          </View>
        ) : null}
        <View style={styles.heading}>
          <View style={{ minHeight, justifyContent: "center" }}>
            <Text
              accessibilityRole="header"
              numberOfLines={1}
              style={[styles.title, { fontSize, fontWeight: large ? "800" : "700", color: colorScheme.onSurface }]}
            >
              {title}
            </Text>
          </View>
          {subtitle ? (
            <Text numberOfLines={1} style={{ fontSize: subtitleSize, color: colorScheme.onSurfaceVariant }}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {trailing ? <View style={[styles.controls, { minHeight }]}>{trailing}</View> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingTop: PAGE_HEADER_TOP },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  controls: { flexDirection: "row", alignItems: "center", gap: 8 },
  heading: { flex: 1, minWidth: 0 },
  title: { includeFontPadding: false },
});
