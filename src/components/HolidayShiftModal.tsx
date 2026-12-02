import { UNIFIED_SHEET_HEIGHT_RATIO } from "@/components/prism/PrismSheet";
import Ionicons from "@expo/vector-icons/Ionicons";
import React, { useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import {
  PrismButton,
  PrismCard,
  PrismChip,
  PrismSegmentedControl,
  PrismSheet,
  PrismSwitch,
  usePrismNestedFill,
} from "@/components/prism";
import { coursePalette, WEEKDAY_LABELS } from "@/constants/palette";
import { rgba } from "@/theme/hct";
import { usePrismTheme } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import type { Course, Schedule } from "@/types";
import { selectHaptic, successHaptic, tapHaptic, warnHaptic } from "@/utils/haptics";
import {
  dateToWeekAndWeekday,
  getCoursesOnDate,
  planHolidayCancelDay,
  planHolidayMoveDay,
  planHolidaySwapDays,
  weekAndWeekdayToDate,
} from "@/utils/holidayShift";
import {
  formatDateLabel,
  getCourseTime,
  getDateInfo,
  getSemesterStatus,
  parseIsoDate,
} from "@/utils/time";

export interface HolidayShiftModalProps {
  visible: boolean;
  onExited?: () => void;
  onClose: () => void;
  schedule: Schedule;
  onApplyCourses: (nextCourses: Course[], summary: string) => void;
}

type ShiftMode = "cancel" | "move" | "swap";

interface DaySlot {
  week: number;
  weekday: number;
}

const MODE_OPTIONS: {
  key: ShiftMode;
  title: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { key: "cancel", title: "整日放假", subtitle: "停课一天", icon: "sunny-outline" },
  {
    key: "move",
    title: "调休补课",
    subtitle: "A日移到B日",
    icon: "arrow-forward-outline",
  },
  {
    key: "swap",
    title: "两日互换",
    subtitle: "A/B互换",
    icon: "swap-horizontal-outline",
  },
];

function shortMonthDay(iso: string): string {
  const d = parseIsoDate(iso);
  if (!Number.isFinite(d.getTime())) return "--";
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function DayPickerCard({
  label,
  accent,
  schedule,
  totalWeeks,
  slot,
  onChange,
  courseCount,
}: {
  label: string;
  accent: string;
  schedule: Schedule;
  totalWeeks: number;
  slot: DaySlot;
  onChange: (next: DaySlot) => void;
  courseCount: number;
}) {
  const { colorScheme } = usePrismTheme();
  const blockSurface = usePrismNestedFill("block");
  const insetSurface = usePrismNestedFill("inset");

  const iso = useMemo(
    () => weekAndWeekdayToDate(schedule, slot.week, slot.weekday),
    [schedule, slot.week, slot.weekday],
  );
  const validPos = useMemo(
    () => dateToWeekAndWeekday(schedule, iso),
    [schedule, iso],
  );
  const weekDayDates = useMemo(
    () =>
      WEEKDAY_LABELS.map((_, idx) =>
        weekAndWeekdayToDate(schedule, slot.week, idx + 1),
      ),
    [schedule, slot.week],
  );

  const stepWeek = (delta: number) => {
    const nextWeek = Math.min(totalWeeks, Math.max(1, slot.week + delta));
    if (nextWeek !== slot.week) {
      selectHaptic();
      onChange({ ...slot, week: nextWeek });
    }
  };

  return (
    <PrismCard radius={AppCorner.listGroup} padding={14}>
      <View style={styles.dayHeaderRow}>
        <View style={styles.inlineRowGap8}>
          <View style={[styles.dot8, { backgroundColor: accent }]} />
          <Text style={[styles.dayCardTitle, { color: colorScheme.onSurface }]}>
            {label}
          </Text>
        </View>
        <View style={[styles.countBadge, { backgroundColor: insetSurface }]}>
          <Text
            style={[
              styles.countBadgeText,
              { color: colorScheme.onSurfaceVariant },
            ]}
          >
            {courseCount > 0 ? `当天 ${courseCount} 门课` : "当天无课"}
          </Text>
        </View>
      </View>

      <View style={[styles.weekStepBar, { backgroundColor: insetSurface }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="上一周"
          disabled={slot.week <= 1}
          onPress={() => stepWeek(-1)}
          style={[
            styles.stepIconBtn,
            { backgroundColor: blockSurface },
            slot.week <= 1 ? styles.dimmed : null,
          ]}
        >
          <Ionicons
            name="chevron-back"
            size={15}
            color={colorScheme.onSurfaceVariant}
          />
        </Pressable>
        <View style={styles.weekTextCol}>
          <Text style={[styles.weekLabelText, { color: colorScheme.onSurface }]}>
            第 {slot.week} 周 · {WEEKDAY_LABELS[slot.weekday - 1]}
          </Text>
          <Text
            style={[
              styles.weekDateSub,
              { color: colorScheme.onSurfaceVariant },
            ]}
          >
            {formatDateLabel(iso)}（{iso}）
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="下一周"
          disabled={slot.week >= totalWeeks}
          onPress={() => stepWeek(1)}
          style={[
            styles.stepIconBtn,
            { backgroundColor: blockSurface },
            slot.week >= totalWeeks ? styles.dimmed : null,
          ]}
        >
          <Ionicons
            name="chevron-forward"
            size={15}
            color={colorScheme.onSurfaceVariant}
          />
        </Pressable>
      </View>

      <View style={styles.weekdayGrid}>
        {WEEKDAY_LABELS.map((dayLabel, idx) => {
          const day = idx + 1;
          const active = slot.weekday === day;
          const dayIso = weekDayDates[idx];
          const inRange = Boolean(dateToWeekAndWeekday(schedule, dayIso));
          return (
            <Pressable
              key={day}
              disabled={!inRange}
              onPress={() => {
                selectHaptic();
                onChange({ ...slot, weekday: day });
              }}
              style={[
                styles.weekdayBtn,
                {
                  backgroundColor: active ? colorScheme.primary : insetSurface,
                },
                !inRange ? styles.dimmed : null,
              ]}
            >
              <Text
                style={[
                  styles.weekdayBtnLabel,
                  {
                    color: active
                      ? colorScheme.onPrimary
                      : colorScheme.onSurface,
                  },
                ]}
              >
                {dayLabel.replace("周", "")}
              </Text>
              <Text
                style={[
                  styles.weekdayBtnDate,
                  {
                    color: active
                      ? rgba(colorScheme.onPrimary, 0.85)
                      : colorScheme.onSurfaceVariant,
                  },
                ]}
              >
                {shortMonthDay(dayIso)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {!validPos ? (
        <Text
          style={[styles.rangeWarnText, { color: colorScheme.destructive }]}
        >
          该日期超出本学期范围（{schedule.startDate} ~ {schedule.endDate}）
        </Text>
      ) : null}
    </PrismCard>
  );
}

function PreviewCourseRow({
  course,
  schedule,
  tag,
  tagTone = "sky",
}: {
  course: Course;
  schedule: Schedule;
  tag: string;
  tagTone?: "sky" | "rose" | "amber" | "emerald";
}) {
  const { colorScheme } = usePrismTheme();
  const insetSurface = usePrismNestedFill("inset");
  const palette = coursePalette[course.color] ?? coursePalette.sky;
  const time = getCourseTime(
    schedule.periods,
    course.startPeriod,
    course.endPeriod,
    course,
  );
  const tagBg =
    tagTone === "rose"
      ? colorScheme.errorContainer
      : tagTone === "amber"
        ? colorScheme.warningContainer
        : tagTone === "emerald"
          ? colorScheme.successContainer
          : colorScheme.primaryContainer;
  const tagFg =
    tagTone === "rose"
      ? colorScheme.onErrorContainer
      : tagTone === "amber"
        ? colorScheme.onWarningContainer
        : tagTone === "emerald"
          ? colorScheme.onSuccessContainer
          : colorScheme.onPrimaryContainer;

  return (
    <View style={[styles.previewCourseRow, { backgroundColor: insetSurface }]}>
      <View style={[styles.courseStripe, { backgroundColor: palette.solid }]} />
      <View style={styles.flexOne}>
        <Text
          numberOfLines={1}
          style={[styles.previewCourseName, { color: colorScheme.onSurface }]}
        >
          {course.name}
        </Text>
        <Text
          numberOfLines={1}
          style={[
            styles.previewCourseMeta,
            { color: colorScheme.onSurfaceVariant },
          ]}
        >
          {time.startTime}–{time.endTime} · 第{course.startPeriod}
          {course.endPeriod !== course.startPeriod
            ? `–${course.endPeriod}`
            : ""}
          节{course.classroom ? ` · ${course.classroom}` : ""}
        </Text>
      </View>
      <View style={[styles.previewTag, { backgroundColor: tagBg }]}>
        <Text style={[styles.previewTagText, { color: tagFg }]}>{tag}</Text>
      </View>
    </View>
  );
}

export function HolidayShiftModal(props: HolidayShiftModalProps) {
  return (
    <PrismSheet
      fillHeight
      visible={props.visible}
      onExited={props.onExited}
      onClose={props.onClose}
      title="法定节假日调休 / 停课"
      maxHeightRatio={UNIFIED_SHEET_HEIGHT_RATIO}
    >
      <HolidayShiftSheetBody {...props} />
    </PrismSheet>
  );
}

function HolidayShiftSheetBody({
  onClose,
  schedule,
  onApplyCourses,
}: HolidayShiftModalProps) {
  const { colorScheme } = usePrismTheme();
  const totalWeeks = Math.max(1, schedule.totalWeeks || 18);
  const defaultSlot = useMemo<DaySlot>(() => {
    const status = getSemesterStatus(schedule);
    const info = getDateInfo(schedule.startDate);
    return {
      week: status.clampedWeek,
      weekday: Math.min(7, Math.max(1, info.weekday)),
    };
  }, [schedule]);

  const [mode, setMode] = useState<ShiftMode>("move");
  const [slotA, setSlotA] = useState<DaySlot>(defaultSlot);
  const [slotB, setSlotB] = useState<DaySlot>(() => ({
    week: defaultSlot.week,
    weekday: defaultSlot.weekday === 7 ? 6 : 7,
  }));
  const [replaceTargetDay, setReplaceTargetDay] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const clampedSlotA = useMemo<DaySlot>(
    () => ({
      week: Math.min(totalWeeks, Math.max(1, slotA.week)),
      weekday: Math.min(7, Math.max(1, slotA.weekday)),
    }),
    [slotA, totalWeeks],
  );
  const clampedSlotB = useMemo<DaySlot>(
    () => ({
      week: Math.min(totalWeeks, Math.max(1, slotB.week)),
      weekday: Math.min(7, Math.max(1, slotB.weekday)),
    }),
    [slotB, totalWeeks],
  );

  const dateAIso = useMemo(
    () => weekAndWeekdayToDate(schedule, clampedSlotA.week, clampedSlotA.weekday),
    [schedule, clampedSlotA],
  );
  const dateBIso = useMemo(
    () => weekAndWeekdayToDate(schedule, clampedSlotB.week, clampedSlotB.weekday),
    [schedule, clampedSlotB],
  );

  const validA = useMemo(
    () => Boolean(dateToWeekAndWeekday(schedule, dateAIso)),
    [schedule, dateAIso],
  );
  const validB = useMemo(
    () => Boolean(dateToWeekAndWeekday(schedule, dateBIso)),
    [schedule, dateBIso],
  );
  const sameDay = dateAIso === dateBIso;

  const coursesA = useMemo(
    () => getCoursesOnDate(schedule, dateAIso),
    [schedule, dateAIso],
  );
  const coursesB = useMemo(
    () => getCoursesOnDate(schedule, dateBIso),
    [schedule, dateBIso],
  );

  const canApply = useMemo(() => {
    if (!validA) return false;
    if (mode === "cancel") return coursesA.length > 0;
    if (!validB || sameDay) return false;
    if (mode === "move") {
      return coursesA.length > 0 || (replaceTargetDay && coursesB.length > 0);
    }
    return coursesA.length > 0 || coursesB.length > 0;
  }, [
    validA,
    validB,
    sameDay,
    mode,
    coursesA.length,
    coursesB.length,
    replaceTargetDay,
  ]);

  const handleApply = () => {
    setErrorMsg("");
    try {
      if (mode === "cancel") {
        const res = planHolidayCancelDay(schedule, dateAIso);
        successHaptic();
        onApplyCourses(res.courses, res.summary);
        onClose();
        return;
      }
      if (mode === "move") {
        const res = planHolidayMoveDay(schedule, dateAIso, dateBIso, {
          replaceTargetDay,
        });
        successHaptic();
        onApplyCourses(res.courses, res.summary);
        onClose();
        return;
      }
      const res = planHolidaySwapDays(schedule, dateAIso, dateBIso);
      successHaptic();
      onApplyCourses(res.courses, res.summary);
      onClose();
    } catch (error) {
      warnHaptic();
      setErrorMsg(
        error instanceof Error ? error.message : "调休执行失败，请重试",
      );
    }
  };

  return (
    <View style={styles.root}>
      <Text
        style={[styles.topSubtitle, { color: colorScheme.onSurfaceVariant }]}
      >
        仅调整所选日期单次课程，其余周次完全不受影响
      </Text>

      <PrismSegmentedControl
        size="md"
        value={mode}
        onChange={(next) => {
          tapHaptic();
          setErrorMsg("");
          setMode(next);
        }}
        style={styles.modeSeg}
        options={MODE_OPTIONS.map((item) => ({
          key: item.key,
          label: item.title,
          subtitle: item.subtitle,
          icon: item.icon,
        }))}
      />

      <ScrollView
        style={styles.bodyScroll}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.bodyScrollContent}
      >
        <DayPickerCard
          label={
            mode === "cancel"
              ? "选择放假停课日期"
              : mode === "move"
                ? "原上课日期（A日 · 移出课程）"
                : "日期 A"
          }
          accent={
            mode === "cancel" ? colorScheme.destructive : colorScheme.primary
          }
          schedule={schedule}
          totalWeeks={totalWeeks}
          slot={clampedSlotA}
          onChange={(next) => {
            setErrorMsg("");
            setSlotA(next);
          }}
          courseCount={coursesA.length}
        />

        {mode !== "cancel" ? (
          <>
            <View style={styles.swapDividerRow}>
              <View
                style={[styles.hairline, { backgroundColor: colorScheme.divider }]}
              />
              <PrismChip
                label={mode === "move" ? "对调 A / B" : "互换 A / B"}
                icon={mode === "move" ? "arrow-down" : "swap-vertical"}
                size="sm"
                selected={false}
                onPress={() => {
                  tapHaptic();
                  setSlotA(clampedSlotB);
                  setSlotB(clampedSlotA);
                }}
              />
              <View
                style={[styles.hairline, { backgroundColor: colorScheme.divider }]}
              />
            </View>

            <DayPickerCard
              label={
                mode === "move"
                  ? "目标补课日期（B日 · 移入课程）"
                  : "日期 B"
              }
              accent={colorScheme.tertiary}
              schedule={schedule}
              totalWeeks={totalWeeks}
              slot={clampedSlotB}
              onChange={(next) => {
                setErrorMsg("");
                setSlotB(next);
              }}
              courseCount={coursesB.length}
            />
          </>
        ) : null}

        {mode === "move" ? (
          <PrismCard
            radius={AppCorner.listGroup}
            padding={14}
            onPress={() => {
              selectHaptic();
              setReplaceTargetDay((v) => !v);
            }}
            contentStyle={styles.switchCardInner}
          >
            <View style={styles.switchTextCol}>
              <Text
                style={[styles.switchTitle, { color: colorScheme.onSurface }]}
              >
                覆盖目标日原有课程
              </Text>
              <Text
                style={[
                  styles.switchSub,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                {replaceTargetDay
                  ? "开启：将清空目标补课日原有课程，仅保留调入的课程"
                  : "关闭：保留目标日原有课程，调入的课程与之并存"}
              </Text>
            </View>
            <PrismSwitch
              value={replaceTargetDay}
              onValueChange={setReplaceTargetDay}
            />
          </PrismCard>
        ) : null}

        <PrismCard radius={AppCorner.listGroup} padding={14}>
          <Text style={[styles.previewTitle, { color: colorScheme.onSurface }]}>
            变更预览
          </Text>

          {mode !== "cancel" && sameDay ? (
            <Text style={[styles.warnNotice, { color: colorScheme.warning }]}>
              日期 A 与日期 B 相同，请选择两个不同的日期。
            </Text>
          ) : mode === "cancel" ? (
            coursesA.length === 0 ? (
              <Text
                style={[
                  styles.emptyNotice,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                {formatDateLabel(dateAIso)} 当天没有排课，无需停课操作。
              </Text>
            ) : (
              <View style={styles.previewList}>
                <Text
                  style={[
                    styles.previewHint,
                    { color: colorScheme.onSurfaceVariant },
                  ]}
                >
                  将取消以下 {coursesA.length} 门课在{" "}
                  {formatDateLabel(dateAIso)} 的上课安排：
                </Text>
                {coursesA.map((c) => (
                  <PreviewCourseRow
                    key={c.id}
                    course={c}
                    schedule={schedule}
                    tag={
                      c.weeks.length > 1
                        ? `保留其余 ${c.weeks.length - 1} 周`
                        : "仅此一周将移除"
                    }
                    tagTone="rose"
                  />
                ))}
              </View>
            )
          ) : mode === "move" ? (
            <View style={styles.previewList}>
              {coursesA.length === 0 ? (
                <Text
                  style={[
                    styles.emptyNotice,
                    { color: colorScheme.onSurfaceVariant },
                  ]}
                >
                  原上课日（{formatDateLabel(dateAIso)}）当天无课。
                </Text>
              ) : (
                <>
                  <Text
                    style={[
                      styles.previewHint,
                      { color: colorScheme.onSurfaceVariant },
                    ]}
                  >
                    将以下 {coursesA.length} 门课从{" "}
                    {formatDateLabel(dateAIso)} 移至{" "}
                    {formatDateLabel(dateBIso)}：
                  </Text>
                  {coursesA.map((c) => (
                    <PreviewCourseRow
                      key={c.id}
                      course={c}
                      schedule={schedule}
                      tag={`移至第${clampedSlotB.week}周${WEEKDAY_LABELS[clampedSlotB.weekday - 1]}`}
                      tagTone="sky"
                    />
                  ))}
                </>
              )}
              {coursesB.length > 0 ? (
                <View style={styles.previewSubList}>
                  <Text
                    style={[
                      styles.targetRuleHint,
                      {
                        color: replaceTargetDay
                          ? colorScheme.destructive
                          : colorScheme.warning,
                      },
                    ]}
                  >
                    {replaceTargetDay
                      ? `目标日原有 ${coursesB.length} 门课将被清空：`
                      : `目标日原有 ${coursesB.length} 门课将保留并存：`}
                  </Text>
                  {coursesB.map((c) => (
                    <PreviewCourseRow
                      key={`b-${c.id}`}
                      course={c}
                      schedule={schedule}
                      tag={replaceTargetDay ? "当日清空" : "保留并存"}
                      tagTone={replaceTargetDay ? "rose" : "amber"}
                    />
                  ))}
                </View>
              ) : null}
            </View>
          ) : (
            <View style={styles.previewList}>
              {coursesA.length === 0 && coursesB.length === 0 ? (
                <Text
                  style={[
                    styles.emptyNotice,
                    { color: colorScheme.onSurfaceVariant },
                  ]}
                >
                  这两天均无课程安排。
                </Text>
              ) : (
                <>
                  <Text
                    style={[
                      styles.previewHint,
                      { color: colorScheme.onSurfaceVariant },
                    ]}
                  >
                    {formatDateLabel(dateAIso)}（{coursesA.length} 门） ⇄{" "}
                    {formatDateLabel(dateBIso)}（{coursesB.length} 门）
                  </Text>
                  {coursesA.map((c) => (
                    <PreviewCourseRow
                      key={`sa-${c.id}`}
                      course={c}
                      schedule={schedule}
                      tag={`→ 第${clampedSlotB.week}周${WEEKDAY_LABELS[clampedSlotB.weekday - 1]}`}
                      tagTone="sky"
                    />
                  ))}
                  {coursesB.map((c) => (
                    <PreviewCourseRow
                      key={`sb-${c.id}`}
                      course={c}
                      schedule={schedule}
                      tag={`→ 第${clampedSlotA.week}周${WEEKDAY_LABELS[clampedSlotA.weekday - 1]}`}
                      tagTone="emerald"
                    />
                  ))}
                </>
              )}
            </View>
          )}
        </PrismCard>

        {errorMsg ? (
          <Text style={[styles.errorText, { color: colorScheme.destructive }]}>
            {errorMsg}
          </Text>
        ) : null}
      </ScrollView>

      <View style={styles.footerRow}>
        <PrismButton label="取消" variant="tonal" size="md" onPress={onClose} />
        <PrismButton
          label={
            mode === "cancel"
              ? "确认整日停课"
              : mode === "move"
                ? "确认调休补课"
                : "确认互换课表"
          }
          variant="filled"
          size="md"
          disabled={!canApply}
          tintColor={
            mode === "cancel" ? colorScheme.destructive : colorScheme.primary
          }
          onPress={handleApply}
          style={styles.flexOne}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  flexOne: {
    flex: 1,
  },
  dimmed: {
    opacity: 0.3,
  },
  topSubtitle: {
    paddingHorizontal: 20,
    fontSize: 11.5,
    marginBottom: 10,
  },
  modeSeg: {
    marginHorizontal: 20,
    marginBottom: 12,
  },
  bodyScroll: {
    flex: 1,
    paddingHorizontal: 20,
  },
  bodyScrollContent: {
    gap: 12,
    paddingBottom: 12,
  },
  dayHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  inlineRowGap8: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  dot8: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  dayCardTitle: {
    fontSize: 13,
    fontWeight: "700",
  },
  countBadge: {
    borderRadius: AppCorner.full,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  countBadgeText: {
    fontSize: 10.5,
    fontWeight: "600",
  },
  weekStepBar: {
    marginTop: 10,
    borderRadius: AppCorner.md,
    paddingHorizontal: 10,
    paddingVertical: 7,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  stepIconBtn: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  weekTextCol: {
    alignItems: "center",
  },
  weekLabelText: {
    fontSize: 12.5,
    fontWeight: "700",
  },
  weekDateSub: {
    fontSize: 10.5,
  },
  weekdayGrid: {
    marginTop: 8,
    flexDirection: "row",
    gap: 4,
  },
  weekdayBtn: {
    flex: 1,
    alignItems: "center",
    borderRadius: AppCorner.sm,
    paddingVertical: 6,
  },
  weekdayBtnLabel: {
    fontSize: 10.5,
    fontWeight: "700",
  },
  weekdayBtnDate: {
    marginTop: 2,
    fontSize: 8.5,
  },
  rangeWarnText: {
    marginTop: 8,
    fontSize: 11,
    fontWeight: "500",
  },
  swapDividerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  hairline: {
    height: StyleSheet.hairlineWidth,
    flex: 1,
  },
  switchCardInner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  switchTextCol: {
    flex: 1,
  },
  switchTitle: {
    fontSize: 12.5,
    fontWeight: "600",
  },
  switchSub: {
    marginTop: 2,
    fontSize: 10.5,
  },
  previewTitle: {
    fontSize: 12.5,
    fontWeight: "700",
  },
  warnNotice: {
    marginTop: 8,
    fontSize: 11.5,
  },
  emptyNotice: {
    marginTop: 8,
    fontSize: 11.5,
  },
  previewList: {
    marginTop: 8,
    gap: 8,
  },
  previewSubList: {
    marginTop: 4,
    gap: 6,
  },
  previewHint: {
    fontSize: 11,
  },
  targetRuleHint: {
    fontSize: 11,
    fontWeight: "600",
  },
  previewCourseRow: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: AppCorner.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  courseStripe: {
    marginRight: 10,
    width: 4,
    height: 28,
    borderRadius: 2,
  },
  previewCourseName: {
    fontSize: 12.5,
    fontWeight: "600",
  },
  previewCourseMeta: {
    marginTop: 2,
    fontSize: 10.5,
  },
  previewTag: {
    marginLeft: 8,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  previewTagText: {
    fontSize: 10,
    fontWeight: "600",
  },
  errorText: {
    fontSize: 12,
    fontWeight: "500",
  },
  footerRow: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 6,
    flexDirection: "row",
    gap: 10,
  },
});
