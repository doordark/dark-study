import Ionicons from "@expo/vector-icons/Ionicons";
import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, useReducedMotion } from "react-native-reanimated";

import {
  PrismButton,
  PrismListGroup,
  PrismRow,
  PrismSegmentedControl,
  usePrismNestedFill,
} from "@/components/prism";
import { rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import type { Schedule } from "@/types";
import { selectHaptic, tapHaptic } from "@/utils/haptics";
import {
  addDays,
  countDistinctCourses,
  mondayOf,
  parseIsoDate,
} from "@/utils/time";

export interface ExportScopeGroupProps {
  schedules: Schedule[];
  activeScheduleId?: string;
  selectedSchedule: Schedule;
  onSelectSchedule: (scheduleId: string) => void;
  showScopeModeControl?: boolean;
  allWeeks?: boolean;
  onChangeAllWeeks?: (allWeeks: boolean) => void;
  showWeekSelector?: boolean;
  selectedWeek: number;
  currentRealWeek: number;
  isRealWeekActive: boolean;
  onSelectWeek: (week: number) => void;
  showWeekendControl?: boolean;
  showWeekend?: boolean;
  onChangeShowWeekend?: (showWeekend: boolean) => void;
  atTop?: boolean;
  header?: string;
}

type ScopeModeKey = "week" | "all";
type DayRangeKey = "5d" | "7d";

const SCOPE_MODE_OPTIONS: readonly { key: ScopeModeKey; label: string }[] = [
  { key: "week", label: "单周课表" },
  { key: "all", label: "学期总课表" },
];

const DAY_RANGE_OPTIONS: readonly { key: DayRangeKey; label: string }[] = [
  { key: "5d", label: "周一至五（5天）" },
  { key: "7d", label: "含周末（7天）" },
];

function formatWeekDateRange(startDate: string, week: number): string {
  const base = parseIsoDate(startDate);
  if (Number.isNaN(base.getTime())) return `第 ${week} 周`;
  const mon = addDays(mondayOf(base), (week - 1) * 7);
  const sun = addDays(mon, 6);
  const fmt = (d: Date) =>
    `${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
  return `${fmt(mon)} – ${fmt(sun)}`;
}

export function ExportScopeGroup({
  schedules,
  activeScheduleId,
  selectedSchedule,
  onSelectSchedule,
  showScopeModeControl = false,
  allWeeks = false,
  onChangeAllWeeks,
  showWeekSelector = true,
  selectedWeek,
  currentRealWeek,
  isRealWeekActive,
  onSelectWeek,
  showWeekendControl = false,
  showWeekend = true,
  onChangeShowWeekend,
  atTop = false,
  header = "课表与周次",
}: ExportScopeGroupProps) {
  const { colorScheme } = usePrismTheme();
  const insetFill = usePrismNestedFill("inset");
  const reducedMotion = useReducedMotion();

  const [semesterOpen, setSemesterOpen] = useState(false);
  const [weekGridOpen, setWeekGridOpen] = useState(false);

  const sectionLabelSize = useScaledFont(13);
  const hintSize = useScaledFont(12);
  const chipSize = useScaledFont(12);

  const totalWeeks = Math.max(1, selectedSchedule.totalWeeks || 18);
  const clampedWeek = Math.min(totalWeeks, Math.max(1, selectedWeek));
  const canSwitchSemester = schedules.length > 1;
  const distinctCount = useMemo(
    () => countDistinctCourses(selectedSchedule.courses),
    [selectedSchedule.courses],
  );
  const dateRangeText = useMemo(
    () => formatWeekDateRange(selectedSchedule.startDate, clampedWeek),
    [selectedSchedule.startDate, clampedWeek],
  );
  const weekNumbers = useMemo(
    () => Array.from({ length: totalWeeks }, (_, idx) => idx + 1),
    [totalWeeks],
  );

  const semesterSubtitle = `${distinctCount} 门课 · 共 ${totalWeeks} 周${
    activeScheduleId && selectedSchedule.id === activeScheduleId
      ? "（当前课表）"
      : ""
  }`;
  const weekSubtitle =
    isRealWeekActive && clampedWeek === currentRealWeek
      ? `${dateRangeText} · 本周`
      : dateRangeText;
  const effectiveShowWeek = showWeekSelector && !(showScopeModeControl && allWeeks);

  return (
    <PrismListGroup header={header} atTop={atTop}>
      {/* 目标学期 */}
      <PrismRow
        title="目标学期"
        subtitle={semesterSubtitle}
        value={selectedSchedule.name}
        trailing={
          canSwitchSemester ? (
            <Ionicons
              name={semesterOpen ? "chevron-up" : "chevron-down"}
              size={16}
              color={colorScheme.onSurfaceVariant}
            />
          ) : undefined
        }
        onPress={
          canSwitchSemester
            ? () => {
                setSemesterOpen((v) => !v);
              }
            : undefined
        }
      />

      {canSwitchSemester && semesterOpen ? (
        <Animated.View
          entering={reducedMotion ? undefined : FadeIn.duration(160)}
          style={[styles.expandedPanel, { backgroundColor: insetFill }]}
        >
          {schedules.map((item, idx) => {
            const isSelected = item.id === selectedSchedule.id;
            const itemCount = countDistinctCourses(item.courses);
            const itemWeeks = Math.max(1, item.totalWeeks || 18);
            const isCurrent = Boolean(
              activeScheduleId && item.id === activeScheduleId,
            );
            return (
              <React.Fragment key={item.id}>
                {idx > 0 ? (
                  <View
                    style={[
                      styles.innerDivider,
                      { backgroundColor: colorScheme.divider },
                    ]}
                  />
                ) : null}
                <PrismRow
                  minHeight={46}
                  paddingHorizontal={12}
                  title={item.name}
                  subtitle={`${itemCount} 门课 · 共 ${itemWeeks} 周${
                    isCurrent ? " · 当前课表" : ""
                  }`}
                  selected={isSelected}
                  onPress={() => {
                    selectHaptic();
                    onSelectSchedule(item.id);
                    setSemesterOpen(false);
                  }}
                />
              </React.Fragment>
            );
          })}
        </Animated.View>
      ) : null}

      {/* 课表范围（单周 / 学期总课表） */}
      {showScopeModeControl && onChangeAllWeeks ? (
        <View style={styles.groupBlock}>
          <Text
            style={{
              marginBottom: 8,
              fontSize: sectionLabelSize,
              fontWeight: "600",
              color: colorScheme.onSurfaceVariant,
            }}
          >
            课表范围
          </Text>
          <PrismSegmentedControl
            size="sm"
            options={SCOPE_MODE_OPTIONS}
            value={allWeeks ? "all" : "week"}
            onChange={(next) => {
              selectHaptic();
              onChangeAllWeeks(next === "all");
            }}
          />
          {allWeeks ? (
            <Text
              style={{
                marginTop: 8,
                fontSize: hintSize,
                lineHeight: Math.round(hintSize * 1.4),
                color: colorScheme.onSurfaceVariant,
              }}
            >
              展示整学期全部课程（冲突时段将自动并排展示，并标注上课周次）。
            </Text>
          ) : null}
        </View>
      ) : null}

      {/* 选择周次 */}
      {effectiveShowWeek ? (
        <PrismRow
          title="选择周次"
          subtitle={weekSubtitle}
          onPress={() => setWeekGridOpen((v) => !v)}
          trailing={
            <View style={styles.weekTrailing}>
              <Pressable
                hitSlop={6}
                disabled={clampedWeek <= 1}
                accessibilityRole="button"
                accessibilityLabel="上一周"
                onPress={(e) => {
                  e.stopPropagation();
                  selectHaptic();
                  onSelectWeek(Math.max(1, clampedWeek - 1));
                }}
                style={[
                  styles.stepBtn,
                  { backgroundColor: insetFill },
                  clampedWeek <= 1 ? styles.dimmed : null,
                ]}
              >
                <Ionicons
                  name="chevron-back"
                  size={14}
                  color={colorScheme.onSurfaceVariant}
                />
              </Pressable>

              <Text
                style={[
                  styles.weekValueText,
                  { color: colorScheme.onSurface },
                ]}
              >
                第 {clampedWeek} 周
              </Text>

              <Pressable
                hitSlop={6}
                disabled={clampedWeek >= totalWeeks}
                accessibilityRole="button"
                accessibilityLabel="下一周"
                onPress={(e) => {
                  e.stopPropagation();
                  selectHaptic();
                  onSelectWeek(Math.min(totalWeeks, clampedWeek + 1));
                }}
                style={[
                  styles.stepBtn,
                  { backgroundColor: insetFill },
                  clampedWeek >= totalWeeks ? styles.dimmed : null,
                ]}
              >
                <Ionicons
                  name="chevron-forward"
                  size={14}
                  color={colorScheme.onSurfaceVariant}
                />
              </Pressable>

              <Ionicons
                name={weekGridOpen ? "chevron-up" : "chevron-down"}
                size={15}
                color={colorScheme.onSurfaceVariant}
                style={styles.expandIcon}
              />
            </View>
          }
        />
      ) : null}

      {effectiveShowWeek && weekGridOpen ? (
        <Animated.View
          entering={reducedMotion ? undefined : FadeIn.duration(160)}
          style={styles.weekGridBlock}
        >
          <View style={styles.weekGridHeader}>
            <Text style={{ fontSize: hintSize, color: colorScheme.onSurfaceVariant }}>
              点击快捷跳转周次
            </Text>
            {clampedWeek !== currentRealWeek ? (
              <PrismButton
                label={isRealWeekActive ? "回到本周" : `第 ${currentRealWeek} 周`}
                variant="text"
                size="compact"
                onPress={() => {
                  selectHaptic();
                  onSelectWeek(currentRealWeek);
                  setWeekGridOpen(false);
                }}
              />
            ) : null}
          </View>

          <View style={styles.weekGrid}>
            {weekNumbers.map((w) => {
              const selected = w === clampedWeek;
              const isCurrent = w === currentRealWeek;
              return (
                <Pressable
                  key={w}
                  accessibilityRole="button"
                  accessibilityLabel={`第 ${w} 周`}
                  accessibilityState={{ selected }}
                  onPress={() => {
                    tapHaptic();
                    onSelectWeek(w);
                    setWeekGridOpen(false);
                  }}
                  style={[
                    styles.weekCell,
                    {
                      backgroundColor: selected ? colorScheme.primary : insetFill,
                      borderColor:
                        !selected && isCurrent
                          ? rgba(colorScheme.primary, 0.5)
                          : "transparent",
                      borderWidth: !selected && isCurrent ? 1.5 : 0,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: chipSize,
                      fontWeight: selected || isCurrent ? "700" : "500",
                      color: selected
                        ? colorScheme.onPrimary
                        : isCurrent
                          ? colorScheme.primary
                          : colorScheme.onSurface,
                    }}
                  >
                    {w}
                  </Text>
                  {isCurrent && !selected ? (
                    <View
                      style={[
                        styles.currentDot,
                        { backgroundColor: colorScheme.primary },
                      ]}
                    />
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </Animated.View>
      ) : null}

      {/* 显示天数范围 */}
      {showWeekendControl && onChangeShowWeekend ? (
        <View style={styles.groupBlock}>
          <Text
            style={{
              marginBottom: 8,
              fontSize: sectionLabelSize,
              fontWeight: "600",
              color: colorScheme.onSurfaceVariant,
            }}
          >
            显示天数
          </Text>
          <PrismSegmentedControl
            size="sm"
            options={DAY_RANGE_OPTIONS}
            value={showWeekend ? "7d" : "5d"}
            onChange={(next) => {
              selectHaptic();
              onChangeShowWeekend(next === "7d");
            }}
          />
        </View>
      ) : null}
    </PrismListGroup>
  );
}

const styles = StyleSheet.create({
  expandedPanel: {
    marginHorizontal: 12,
    marginBottom: 12,
    borderRadius: AppCorner.md,
    borderCurve: "continuous",
    overflow: "hidden",
  },
  innerDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 12,
  },
  weekTrailing: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  stepBtn: {
    width: 26,
    height: 26,
    borderRadius: AppCorner.full,
    alignItems: "center",
    justifyContent: "center",
  },
  dimmed: {
    opacity: 0.35,
  },
  weekValueText: {
    minWidth: 50,
    textAlign: "center",
    fontSize: 13.5,
    fontWeight: "600",
  },
  expandIcon: {
    marginLeft: 2,
  },
  weekGridBlock: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 14,
  },
  weekGridHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 28,
    marginBottom: 8,
  },
  weekGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  weekCell: {
    width: "18.4%",
    height: 36,
    borderRadius: AppCorner.sm,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  currentDot: {
    position: "absolute",
    bottom: 4,
    width: 4,
    height: 4,
    borderRadius: AppCorner.full,
  },
  groupBlock: {
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
});
