import React, { useRef } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { SelectionBadge } from "@/components/prism";
import {
  resolvePrismCardFallbackStyle,
  usePrismGlassMode,
} from "@/components/prism/PrismLiquidGlass";
import { rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import type { GradeRecord, GradeScoreType } from "@/types";
import { formatCourseGpa } from "@/utils/grades";

const SCORE_TYPE_HINT: Record<GradeScoreType, string> = {
  numeric: "百分制",
  letter: "等级制",
  text: "文字等级",
};

export interface GradeRowCardProps {
  grade: GradeRecord;
  /** 按当前规则绑定制式实时计算出的绩点（未传则回退 grade.gpa） */
  displayGpa?: number | null;
  typeLabel: string;
  termLabel: string | null;
  included: boolean;
  isOverridden: boolean;
  selectMode: boolean;
  selected: boolean;
  isFirst?: boolean;
  isLast?: boolean;
  onPressEdit: (grade: GradeRecord) => void;
  onToggleSelect: (id: string) => void;
  onLongPressSelect: (id: string) => void;
}

export const GradeRowCard = React.memo(function GradeRowCard({
  grade,
  displayGpa,
  typeLabel,
  termLabel,
  included,
  isOverridden,
  selectMode,
  selected,
  isFirst = true,
  isLast = true,
  onPressEdit,
  onToggleSelect,
  onLongPressSelect,
}: GradeRowCardProps) {
  const { isDark, colorScheme, minimalMode } = usePrismTheme();
  const glassMode = usePrismGlassMode();
  const nameSize = useScaledFont(14.5);
  const metaSize = useScaledFont(11.5);
  const scoreSize = useScaledFont(16);
  const gpaSize = useScaledFont(10.5);
  const badgeSize = useScaledFont(9.5);
  const longPressedRef = useRef(false);

  const meta = [
    typeLabel,
    grade.credit != null ? `${grade.credit} 学分` : "学分待补",
    SCORE_TYPE_HINT[grade.scoreType],
    termLabel,
  ]
    .filter(Boolean)
    .join(" · ");

  const cardSurfaceStyle = minimalMode
    ? { backgroundColor: "transparent", borderWidth: 0, borderColor: "transparent" }
    : resolvePrismCardFallbackStyle(
        colorScheme,
        glassMode,
      );
  const edgeBorderWidth = cardSurfaceStyle.borderWidth ?? 0;
  const selectedWash = rgba(colorScheme.primary, isDark ? 0.14 : 0.08);
  const pressInk = rgba(colorScheme.onSurface, 0.08);
  const topRadius = isFirst ? AppCorner.listGroup : 0;
  const bottomRadius = isLast ? AppCorner.listGroup : 0;

  return (
    <View
      style={[
        styles.shell,
        {
          backgroundColor: cardSurfaceStyle.backgroundColor,
          borderColor: cardSurfaceStyle.borderColor,
          borderLeftWidth: edgeBorderWidth,
          borderRightWidth: edgeBorderWidth,
          borderTopWidth: isFirst ? edgeBorderWidth : 0,
          borderBottomWidth: isLast ? edgeBorderWidth : 0,
          borderTopLeftRadius: topRadius,
          borderTopRightRadius: topRadius,
          borderBottomLeftRadius: bottomRadius,
          borderBottomRightRadius: bottomRadius,
        },
      ]}
    >
      {!isFirst ? (
        <View
          pointerEvents="none"
          style={[styles.divider, { backgroundColor: colorScheme.divider }]}
        />
      ) : null}

      <Pressable
        onPressIn={() => {
          longPressedRef.current = false;
        }}
        onPress={() => {
          if (longPressedRef.current) return;
          if (selectMode) onToggleSelect(grade.id);
          else onPressEdit(grade);
        }}
        onLongPress={() => {
          longPressedRef.current = true;
          onLongPressSelect(grade.id);
        }}
        delayLongPress={320}
        style={styles.pressable}
      >
        {({ pressed }) => (
          <>
            {selectMode && selected ? (
              <View
                pointerEvents="none"
                style={[
                  StyleSheet.absoluteFill,
                  { backgroundColor: selectedWash },
                ]}
              />
            ) : null}
            {pressed ? (
              <View
                pointerEvents="none"
                style={[
                  StyleSheet.absoluteFill,
                  { backgroundColor: pressInk },
                ]}
              />
            ) : null}

            <View style={styles.rowContent}>
              {selectMode ? (
                <Pressable
                  onPress={() => onToggleSelect(grade.id)}
                  hitSlop={8}
                  style={styles.checkWrap}
                >
                  {selected ? (
                    <SelectionBadge size={20} />
                  ) : (
                    <View
                      style={[
                        styles.uncheckedCircle,
                        { borderColor: colorScheme.outlineVariant },
                      ]}
                    />
                  )}
                </Pressable>
              ) : null}

              <View style={styles.mainCol}>
                <View style={styles.titleRow}>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.nameText,
                      {
                        fontSize: nameSize,
                        color: included
                          ? colorScheme.onSurface
                          : colorScheme.onSurfaceVariant,
                      },
                    ]}
                  >
                    {grade.name}
                  </Text>
                  {isOverridden ? (
                    <View
                      style={[
                        styles.overrideBadge,
                        { backgroundColor: colorScheme.warningContainer },
                      ]}
                    >
                      <Text
                        style={[
                          styles.overrideText,
                          {
                            fontSize: badgeSize,
                            color: colorScheme.onWarningContainer,
                          },
                        ]}
                      >
                        重修已覆盖
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.metaText,
                    { fontSize: metaSize, color: colorScheme.onSurfaceVariant },
                  ]}
                >
                  {meta}
                </Text>
              </View>

              <View
                style={[
                  styles.scoreCol,
                  !included ? styles.excludedOpacity : null,
                ]}
              >
                <Text
                  style={[
                    styles.scoreText,
                    {
                      fontSize: scoreSize,
                      color: grade.score
                        ? colorScheme.onSurface
                        : colorScheme.warning,
                    },
                  ]}
                >
                  {grade.score || "待填"}
                </Text>
                <Text
                  style={[
                    styles.gpaText,
                    { fontSize: gpaSize, color: colorScheme.primary },
                  ]}
                >
                  {formatCourseGpa(displayGpa !== undefined ? displayGpa : grade.gpa)} 绩点
                </Text>
              </View>
            </View>
          </>
        )}
      </Pressable>
    </View>
  );
});

const styles = StyleSheet.create({
  shell: {
    borderCurve: "continuous",
    overflow: "hidden",
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 16,
  },
  pressable: {
    width: "100%",
  },
  rowContent: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  checkWrap: {
    marginRight: 12,
  },
  uncheckedCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
  },
  mainCol: {
    flex: 1,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  nameText: {
    flexShrink: 1,
    fontWeight: "600",
  },
  overrideBadge: {
    borderRadius: AppCorner.full,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  overrideText: {
    fontWeight: "700",
  },
  metaText: {
    marginTop: 2,
  },
  scoreCol: {
    marginLeft: 10,
    alignItems: "flex-end",
  },
  excludedOpacity: {
    opacity: 0.52,
  },
  scoreText: {
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  gpaText: {
    marginTop: 1,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
});
