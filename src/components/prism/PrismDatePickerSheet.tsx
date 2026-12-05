import Ionicons from "@expo/vector-icons/Ionicons";
import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, useReducedMotion } from "react-native-reanimated";

import { Collapse } from "@/components/Collapse";
import { PrismButton } from "@/components/prism/PrismButton";
import { PrismChip } from "@/components/prism/PrismChip";
import { usePrismNestedFill } from "@/components/prism/PrismLiquidGlass";
import { PrismSheet, useSheetPresence } from "@/components/prism/PrismSheet";
import { rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import { selectHaptic, tapHaptic } from "@/utils/haptics";

export interface PrismDatePickerSheetProps {
  visible: boolean;
  value: Date;
  title?: string;
  minDate?: Date;
  maxDate?: Date;
  onConfirm: (date: Date) => void;
  onClose: () => void;
}

const WEEKDAY_HEADERS = ["一", "二", "三", "四", "五", "六", "日"] as const;
const WEEKDAY_CN = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"] as const;
const MONTH_LABELS = [
  "1月", "2月", "3月", "4月", "5月", "6月",
  "7月", "8月", "9月", "10月", "11月", "12月",
] as const;

function stripTime(d: Date): Date {
  const safe = Number.isFinite(d.getTime()) ? d : new Date();
  return new Date(safe.getFullYear(), safe.getMonth(), safe.getDate(), 12, 0, 0, 0);
}

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function dayKey(d: Date): number {
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

interface CalendarCell {
  date: Date;
  inMonth: boolean;
  disabled: boolean;
}

function buildMonthCells(
  year: number,
  month: number,
  minKey: number | null,
  maxKey: number | null,
): CalendarCell[] {
  const firstOfMonth = new Date(year, month, 1, 12, 0, 0, 0);
  // 0 = Mon ... 6 = Sun
  const mondayBasedOffset = (firstOfMonth.getDay() + 6) % 7;
  const startCell = new Date(year, month, 1 - mondayBasedOffset, 12, 0, 0, 0);

  const cells: CalendarCell[] = [];
  for (let i = 0; i < 42; i++) {
    const cellDate = new Date(
      startCell.getFullYear(),
      startCell.getMonth(),
      startCell.getDate() + i,
      12,
      0,
      0,
      0,
    );
    const k = dayKey(cellDate);
    const disabled =
      (minKey !== null && k < minKey) || (maxKey !== null && k > maxKey);
    cells.push({
      date: cellDate,
      inMonth: cellDate.getMonth() === month && cellDate.getFullYear() === year,
      disabled,
    });
  }
  return cells;
}

/**
 * 主题同款液态玻璃日期选择器：
 * 遵循 HCT 动态色板与悬浮玻璃层级，支持年月快切、今天快捷定位与平滑切月动效。
 */
export function PrismDatePickerSheet(props: PrismDatePickerSheetProps) {
  const sheet = useSheetPresence(props.visible);
  if (!sheet.present) return null;
  return <PrismDatePickerSheetBody {...props} onExited={sheet.onExited} />;
}

function PrismDatePickerSheetBody({
  visible,
  value,
  title = "选择日期",
  minDate,
  maxDate,
  onConfirm,
  onClose,
  onExited,
}: PrismDatePickerSheetProps & { onExited: () => void }) {
  const { isDark, colorScheme } = usePrismTheme();
  const blockFill = usePrismNestedFill("block");
  const insetFill = usePrismNestedFill("inset");
  const reducedMotion = useReducedMotion();

  const yearLabelSize = useScaledFont(12);
  const heroDateSize = useScaledFont(22);
  const monthTitleSize = useScaledFont(15.5);
  const weekHeadSize = useScaledFont(11.5);
  const dayFontSize = useScaledFont(14);

  const initialDate = stripTime(value);
  const [prevVisible, setPrevVisible] = useState(visible);
  const [draftDate, setDraftDate] = useState<Date>(() => initialDate);
  const [viewYear, setViewYear] = useState<number>(() => initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(() => initialDate.getMonth());
  const [yearGridOpen, setYearGridOpen] = useState(false);

  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      const next = stripTime(value);
      setDraftDate(next);
      setViewYear(next.getFullYear());
      setViewMonth(next.getMonth());
      setYearGridOpen(false);
    }
  }

  const today = useMemo(() => stripTime(new Date()), []);
  const minKey = useMemo(
    () => (minDate ? dayKey(stripTime(minDate)) : null),
    [minDate],
  );
  const maxKey = useMemo(
    () => (maxDate ? dayKey(stripTime(maxDate)) : null),
    [maxDate],
  );

  const cells = useMemo(
    () => buildMonthCells(viewYear, viewMonth, minKey, maxKey),
    [viewYear, viewMonth, minKey, maxKey],
  );

  const yearOptions = useMemo(() => {
    const baseYear = today.getFullYear();
    const minY = minDate ? minDate.getFullYear() : baseYear - 6;
    const maxY = maxDate ? maxDate.getFullYear() : baseYear + 6;
    const start = Math.min(minY, viewYear - 3);
    const end = Math.max(maxY, viewYear + 3);
    const list: number[] = [];
    for (let y = start; y <= end; y++) list.push(y);
    return list;
  }, [maxDate, minDate, today, viewYear]);

  const shiftMonth = (delta: number) => {
    selectHaptic();
    const d = new Date(viewYear, viewMonth + delta, 1, 12, 0, 0, 0);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  const jumpToToday = () => {
    selectHaptic();
    const k = dayKey(today);
    const clamped =
      (minKey !== null && k < minKey) || (maxKey !== null && k > maxKey);
    if (!clamped) {
      setDraftDate(today);
    }
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
    setYearGridOpen(false);
  };

  const handleSelectCell = (cell: CalendarCell) => {
    if (cell.disabled) return;
    selectHaptic();
    setDraftDate(cell.date);
    if (!cell.inMonth) {
      setViewYear(cell.date.getFullYear());
      setViewMonth(cell.date.getMonth());
    }
  };

  const handleConfirm = () => {
    tapHaptic();
    onConfirm(stripTime(draftDate));
    onClose();
  };

  const heroTitle = `${draftDate.getMonth() + 1}月${draftDate.getDate()}日 ${WEEKDAY_CN[draftDate.getDay()]}`;
  const monthKey = `${viewYear}-${viewMonth}`;

  return (
    <PrismSheet visible={visible} onClose={onClose} onExited={onExited} title={title}>
      <View style={styles.root}>
        {/* 选中日期总览卡 */}
        <View
          style={[
            styles.heroCard,
            {
              backgroundColor: rgba(
                colorScheme.primary,
                isDark ? 0.16 : 0.1,
              ),
              borderColor: rgba(
                colorScheme.primary,
                isDark ? 0.28 : 0.18,
              ),
            },
          ]}
        >
          <View style={styles.heroTextCol}>
            <Text
              style={{
                fontSize: yearLabelSize,
                fontWeight: "600",
                color: colorScheme.primary,
              }}
            >
              {draftDate.getFullYear()}年
            </Text>
            <Text
              style={{
                marginTop: 2,
                fontSize: heroDateSize,
                fontWeight: "800",
                color: colorScheme.onSurface,
              }}
            >
              {heroTitle}
            </Text>
          </View>
          <PrismChip
            label="今天"
            icon="today-outline"
            size="sm"
            selected={sameDay(draftDate, today)}
            onPress={jumpToToday}
          />
        </View>

        {/* 年月切换栏 */}
        <View style={styles.navBar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="上个月"
            onPress={() => shiftMonth(-1)}
            style={[styles.navArrowBtn, { backgroundColor: blockFill }]}
          >
            <Ionicons
              name="chevron-back"
              size={18}
              color={colorScheme.onSurface}
            />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="快速切换年份与月份"
            onPress={() => {
              selectHaptic();
              setYearGridOpen((v) => !v);
            }}
            style={[styles.monthTogglePill, { backgroundColor: blockFill }]}
          >
            <Text
              style={{
                fontSize: monthTitleSize,
                fontWeight: "700",
                color: colorScheme.onSurface,
              }}
            >
              {viewYear}年 {viewMonth + 1}月
            </Text>
            <Ionicons
              name={yearGridOpen ? "chevron-up" : "chevron-down"}
              size={15}
              color={colorScheme.primary}
            />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="下个月"
            onPress={() => shiftMonth(1)}
            style={[styles.navArrowBtn, { backgroundColor: blockFill }]}
          >
            <Ionicons
              name="chevron-forward"
              size={18}
              color={colorScheme.onSurface}
            />
          </Pressable>
        </View>

        <Collapse open={yearGridOpen}>
          <View style={[styles.pickerWell, { backgroundColor: insetFill }]}>
            <Text
              style={[
                styles.quickSectionTitle,
                { color: colorScheme.onSurfaceVariant },
              ]}
            >
              选择年份
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.yearChipsRow}
            >
              {yearOptions.map((y) => (
                <PrismChip
                  key={y}
                  label={`${y}年`}
                  size="sm"
                  selected={y === viewYear}
                  onPress={() => {
                    selectHaptic();
                    setViewYear(y);
                  }}
                />
              ))}
            </ScrollView>

            <Text
              style={[
                styles.quickSectionTitle,
                { marginTop: 12, color: colorScheme.onSurfaceVariant },
              ]}
            >
              选择月份
            </Text>
            <View style={styles.monthGrid}>
              {MONTH_LABELS.map((label, mIdx) => {
                const selected = mIdx === viewMonth;
                return (
                  <Pressable
                    key={label}
                    accessibilityRole="button"
                    onPress={() => {
                      selectHaptic();
                      setViewMonth(mIdx);
                      setYearGridOpen(false);
                    }}
                    style={[
                      styles.monthCell,
                      {
                        backgroundColor: selected
                          ? colorScheme.primary
                          : blockFill,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 13,
                        fontWeight: selected ? "700" : "600",
                        color: selected
                          ? colorScheme.onPrimary
                          : colorScheme.onSurface,
                      }}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </Collapse>
        <Collapse open={!yearGridOpen}>
          <View style={[styles.calendarBox, { backgroundColor: insetFill }]}>
            <View style={styles.weekRow}>
              {WEEKDAY_HEADERS.map((w) => (
                <Text
                  key={w}
                  style={[
                    styles.weekHeadText,
                    { fontSize: weekHeadSize, color: colorScheme.onSurfaceVariant },
                  ]}
                >
                  {w}
                </Text>
              ))}
            </View>

            <Animated.View
              key={monthKey}
              entering={reducedMotion ? undefined : FadeIn.duration(160)}
              style={styles.daysGrid}
            >
              {cells.map((cell, idx) => {
                const isSelected = sameDay(cell.date, draftDate);
                const isToday = sameDay(cell.date, today);
                return (
                  <Pressable
                    key={`${cell.date.getFullYear()}-${cell.date.getMonth()}-${cell.date.getDate()}-${idx}`}
                    disabled={cell.disabled}
                    accessibilityRole="button"
                    accessibilityLabel={`${cell.date.getFullYear()}年${cell.date.getMonth() + 1}月${cell.date.getDate()}日`}
                    accessibilityState={{
                      selected: isSelected,
                      disabled: cell.disabled,
                    }}
                    onPress={() => handleSelectCell(cell)}
                    style={styles.daySlot}
                  >
                    <View
                      style={[
                        styles.dayCircle,
                        isSelected
                          ? { backgroundColor: colorScheme.primary }
                          : isToday
                            ? {
                                borderWidth: 1.5,
                                borderColor: colorScheme.primary,
                                backgroundColor: rgba(colorScheme.primary, 0.08),
                              }
                            : null,
                        cell.disabled ? styles.disabledCell : null,
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: dayFontSize,
                          fontWeight: isSelected || isToday ? "700" : "500",
                          color: isSelected
                            ? colorScheme.onPrimary
                            : isToday
                              ? colorScheme.primary
                              : cell.inMonth
                                ? colorScheme.onSurface
                                : rgba(colorScheme.onSurfaceVariant, 0.42),
                        }}
                      >
                        {cell.date.getDate()}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </Animated.View>
          </View>
        </Collapse>

        <View style={styles.footerRow}>
          <PrismButton
            label="取消"
            variant="tonal"
            size="md"
            onPress={onClose}
            style={styles.footerBtn}
          />
          <PrismButton
            label="确定"
            variant="filled"
            size="md"
            onPress={handleConfirm}
            style={styles.footerBtn}
          />
        </View>
      </View>
    </PrismSheet>
  );
}

const styles = StyleSheet.create({
  root: {
    paddingHorizontal: 16,
    paddingBottom: 6,
    gap: 12,
  },
  heroCard: {
    borderRadius: AppCorner.lg,
    borderCurve: "continuous",
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  heroTextCol: {
    flex: 1,
  },
  navBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  navArrowBtn: {
    width: 38,
    height: 38,
    borderRadius: AppCorner.full,
    alignItems: "center",
    justifyContent: "center",
  },
  monthTogglePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 16,
    height: 38,
    borderRadius: AppCorner.full,
  },
  pickerWell: {
    borderRadius: AppCorner.lg,
    borderCurve: "continuous",
    padding: 14,
  },
  quickSectionTitle: {
    fontSize: 11.5,
    fontWeight: "600",
    marginBottom: 8,
  },
  yearChipsRow: {
    gap: 6,
  },
  monthGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  monthCell: {
    width: "23%",
    flexGrow: 1,
    height: 40,
    borderRadius: AppCorner.md,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
  },
  calendarBox: {
    borderRadius: AppCorner.lg,
    borderCurve: "continuous",
    paddingHorizontal: 10,
    paddingVertical: 12,
  },
  weekRow: {
    flexDirection: "row",
    marginBottom: 6,
  },
  weekHeadText: {
    width: "14.2857%",
    textAlign: "center",
    fontWeight: "600",
  },
  daysGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  daySlot: {
    width: "14.2857%",
    aspectRatio: 1.08,
    alignItems: "center",
    justifyContent: "center",
    padding: 2,
  },
  dayCircle: {
    width: 36,
    height: 36,
    borderRadius: AppCorner.full,
    alignItems: "center",
    justifyContent: "center",
  },
  disabledCell: {
    opacity: 0.28,
  },
  footerRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 2,
  },
  footerBtn: {
    flex: 1,
  },
});
