import { UNIFIED_SHEET_HEIGHT_RATIO } from "@/components/prism/PrismSheet";
import Ionicons from "@expo/vector-icons/Ionicons";
import React, { useMemo, useState } from "react";
import {
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import {
  PrismCard,
  PrismChip,
  PrismSegmentedControl,
  PrismSheet,
  usePrismNestedFill,
} from "@/components/prism";
import { coursePalette, WEEKDAY_LABELS } from "@/constants/palette";
import { useStudyProgress } from "@/store/useStudyProgress";
import { rgba } from "@/theme/hct";
import { usePrismTheme } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import type { Course, Schedule } from "@/types";
import { selectHaptic, tapHaptic } from "@/utils/haptics";
import {
  computeScheduleStats,
  searchScheduleCourses,
} from "@/utils/scheduleExport";
import {
  buildStudyReviewSummary,
  getAttendanceRiskCourses,
} from "@/utils/studyProgress";
import {
  countDistinctCourses,
  formatWeeksCompact,
  getCourseTime,
} from "@/utils/time";

export interface CourseSearchStatsModalProps {
  visible: boolean;
  onExited?: () => void;
  onClose: () => void;
  schedule: Schedule;
  currentWeek: number;
  onSelectCourse: (course: Course, targetWeek?: number) => void;
}

type ModalTab = "search" | "stats" | "review";

export function CourseSearchStatsModal(props: CourseSearchStatsModalProps) {
  return (
    <PrismSheet
      fillHeight
      visible={props.visible}
      onExited={props.onExited}
      onClose={props.onClose}
      title="搜索 · 统计 · 复盘"
      maxHeightRatio={UNIFIED_SHEET_HEIGHT_RATIO}
    >
      <CourseSearchStatsBody {...props} />
    </PrismSheet>
  );
}

function CourseSearchStatsBody({
  onClose,
  schedule,
  currentWeek,
  onSelectCourse,
}: CourseSearchStatsModalProps) {
  const { isDark, colorScheme } = usePrismTheme();
  const insetSurface = usePrismNestedFill("inset");

  const [tab, setTab] = useState<ModalTab>("search");
  const [query, setQuery] = useState("");
  const [onlyCurrentWeek, setOnlyCurrentWeek] = useState(false);

  const focusLogs = useStudyProgress((s) => s.focusLogs);
  const attendanceByCourse = useStudyProgress((s) => s.attendanceByCourse);
  const customAbsenceLimits = useStudyProgress((s) => s.customAbsenceLimits);

  const studyReview = useMemo(
    () => buildStudyReviewSummary(focusLogs, attendanceByCourse),
    [focusLogs, attendanceByCourse],
  );

  const attendanceRisks = useMemo(
    () =>
      getAttendanceRiskCourses(
        schedule,
        attendanceByCourse,
        customAbsenceLimits,
      ),
    [schedule, attendanceByCourse, customAbsenceLimits],
  );

  const maxDailyFocusMinutes = useMemo(
    () => Math.max(15, ...studyReview.dailyLast7.map((d) => d.minutes)),
    [studyReview.dailyLast7],
  );

  const searchResults = useMemo(() => {
    const matched = searchScheduleCourses(schedule, query);
    if (!onlyCurrentWeek) return matched;
    return matched.filter((c) => c.weeks.includes(currentWeek));
  }, [schedule, query, onlyCurrentWeek, currentWeek]);

  const distinctResultCount = useMemo(
    () => countDistinctCourses(searchResults),
    [searchResults],
  );

  const stats = useMemo(() => computeScheduleStats(schedule), [schedule]);

  const maxWeekdayHours = useMemo(
    () => Math.max(0.5, ...stats.weeklyHoursByWeekday),
    [stats.weeklyHoursByWeekday],
  );

  const maxWeekSessions = useMemo(
    () => Math.max(1, ...stats.sessionsPerWeek),
    [stats.sessionsPerWeek],
  );

  const courseBreakdown = useMemo(() => {
    const totalWeeks = Math.max(1, schedule.totalWeeks || 18);
    const map = new Map<
      string,
      {
        name: string;
        teacher: string;
        color: Course["color"];
        credits: number;
        totalPeriods: number;
        totalSessions: number;
        sampleCourse: Course;
      }
    >();

    for (const c of schedule.courses) {
      const name = c.name.trim();
      if (!name) continue;
      const key = `${name}|${(c.teacher ?? "").trim()}`;
      const validWeeks = [...new Set(c.weeks)].filter(
        (w) => Number.isInteger(w) && w >= 1 && w <= totalWeeks,
      );
      const periodsPerSession = Math.max(1, c.endPeriod - c.startPeriod + 1);
      const addedPeriods = validWeeks.length * periodsPerSession;
      const creditVal =
        typeof c.credits === "number" &&
        Number.isFinite(c.credits) &&
        c.credits > 0
          ? c.credits
          : 0;
      const prev = map.get(key);
      if (prev) {
        prev.totalPeriods += addedPeriods;
        prev.totalSessions += validWeeks.length;
        if (creditVal > prev.credits) prev.credits = creditVal;
      } else {
        map.set(key, {
          name,
          teacher: c.teacher,
          color: c.color,
          credits: creditVal,
          totalPeriods: addedPeriods,
          totalSessions: validWeeks.length,
          sampleCourse: c,
        });
      }
    }

    return [...map.values()].sort(
      (a, b) => b.totalPeriods - a.totalPeriods || b.credits - a.credits,
    );
  }, [schedule.courses, schedule.totalWeeks]);

  const topCourseBarColors = useMemo(
    () => [
      colorScheme.primary,
      colorScheme.tertiary,
      colorScheme.success,
      colorScheme.warning,
      colorScheme.destructive,
      colorScheme.secondary,
    ],
    [colorScheme],
  );

  const handleSelectCourse = (course: Course) => {
    tapHaptic();
    Keyboard.dismiss();
    const targetWeek = course.weeks.includes(currentWeek)
      ? currentWeek
      : course.weeks[0];
    onSelectCourse(course, targetWeek);
    onClose();
  };

  return (
    <View style={styles.root}>
      <Text
        style={[styles.topSubtitle, { color: colorScheme.onSurfaceVariant }]}
      >
        {schedule.name} · 共 {schedule.totalWeeks} 周
      </Text>

      <PrismSegmentedControl
        role="tab"
        size="sm"
        value={tab}
        onChange={setTab}
        style={styles.tabSegment}
        options={[
          { key: "search" as ModalTab, label: "课程搜索", icon: "search-outline" },
          { key: "stats" as ModalTab, label: "学期统计", icon: "bar-chart-outline" },
          { key: "review" as ModalTab, label: "学习复盘", icon: "flame-outline" },
        ]}
      />

      {tab === "search" ? (
        <View style={styles.searchTabWrap}>
          <View style={[styles.searchBox, { backgroundColor: insetSurface }]}>
            <Ionicons
              name="search"
              size={16}
              color={colorScheme.onSurfaceVariant}
            />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="搜索课程名、教师、教室或备注…"
              placeholderTextColor={colorScheme.onSurfaceVariant}
              returnKeyType="search"
              style={[styles.searchInput, { color: colorScheme.onSurface }]}
            />
            {query.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="清空搜索"
                onPress={() => setQuery("")}
                hitSlop={8}
              >
                <Ionicons
                  name="close-circle"
                  size={16}
                  color={colorScheme.onSurfaceVariant}
                />
              </Pressable>
            ) : null}
          </View>

          <View style={styles.filterMetaRow}>
            <View style={styles.filterChipsRow}>
              <PrismChip
                label="整学期"
                size="sm"
                selected={!onlyCurrentWeek}
                onPress={() => {
                  selectHaptic();
                  setOnlyCurrentWeek(false);
                }}
              />
              <PrismChip
                label={`仅第 ${currentWeek} 周`}
                size="sm"
                selected={onlyCurrentWeek}
                onPress={() => {
                  selectHaptic();
                  setOnlyCurrentWeek(true);
                }}
              />
            </View>
            <Text
              style={[styles.countText, { color: colorScheme.onSurfaceVariant }]}
            >
              {distinctResultCount} 门课 · {searchResults.length} 条排课
            </Text>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollGap}
          >
            {searchResults.length === 0 ? (
              <PrismCard
                radius={AppCorner.listGroup}
                padding={28}
                contentStyle={styles.emptyBox}
              >
                <Ionicons
                  name="search-outline"
                  size={30}
                  color={colorScheme.onSurfaceVariant}
                />
                <Text
                  style={[styles.emptyTitle, { color: colorScheme.onSurface }]}
                >
                  未找到匹配的课程
                </Text>
                <Text
                  style={[
                    styles.emptySub,
                    { color: colorScheme.onSurfaceVariant },
                  ]}
                >
                  试试输入课程关键词、教师姓名或教学楼名称
                </Text>
              </PrismCard>
            ) : (
              searchResults.map((course) => {
                const palette = coursePalette[course.color] ?? coursePalette.sky;
                const time = getCourseTime(
                  schedule.periods,
                  course.startPeriod,
                  course.endPeriod,
                  course,
                );
                const inThisWeek = course.weeks.includes(currentWeek);
                const weeksLabel = formatWeeksCompact(course.weeks);

                return (
                  <PrismCard
                    key={course.id}
                    radius={AppCorner.listGroup}
                    padding={14}
                    haptic
                    onPress={() => handleSelectCourse(course)}
                    contentStyle={styles.courseCardInner}
                  >
                    <View
                      style={[
                        styles.courseStripe,
                        { backgroundColor: palette.solid },
                      ]}
                    />
                    <View style={styles.flexOne}>
                      <View style={styles.courseTitleRow}>
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.courseName,
                            { color: colorScheme.onSurface },
                          ]}
                        >
                          {course.name}
                        </Text>
                        {typeof course.credits === "number" &&
                        course.credits > 0 ? (
                          <View
                            style={[
                              styles.miniTag,
                              { backgroundColor: colorScheme.tertiaryContainer },
                            ]}
                          >
                            <Text
                              style={[
                                styles.miniTagText,
                                { color: colorScheme.onTertiaryContainer },
                              ]}
                            >
                              {course.credits} 学分
                            </Text>
                          </View>
                        ) : null}
                        {inThisWeek ? (
                          <View
                            style={[
                              styles.miniTag,
                              { backgroundColor: colorScheme.primaryContainer },
                            ]}
                          >
                            <Text
                              style={[
                                styles.miniTagText,
                                { color: colorScheme.onPrimaryContainer },
                              ]}
                            >
                              本周
                            </Text>
                          </View>
                        ) : null}
                      </View>

                      <Text
                        numberOfLines={1}
                        style={[
                          styles.courseTimeText,
                          { color: colorScheme.onSurfaceVariant },
                        ]}
                      >
                        {WEEKDAY_LABELS[course.weekday - 1] ??
                          `周${course.weekday}`}{" "}
                        {time.startTime}–{time.endTime} · 第{course.startPeriod}
                        {course.endPeriod !== course.startPeriod
                          ? `–${course.endPeriod}`
                          : ""}
                        节{weeksLabel ? ` · ${weeksLabel}` : ""}
                      </Text>

                      <Text
                        numberOfLines={1}
                        style={[
                          styles.courseDetailText,
                          { color: colorScheme.onSurfaceVariant },
                        ]}
                      >
                        {[
                          course.classroom?.trim(),
                          course.teacher?.trim(),
                          course.note?.trim(),
                        ]
                          .filter(Boolean)
                          .join(" · ") || "轻点跳转到对应周次查看"}
                      </Text>
                    </View>
                    <Ionicons
                      name="chevron-forward"
                      size={16}
                      color={colorScheme.onSurfaceVariant}
                    />
                  </PrismCard>
                );
              })
            )}
          </ScrollView>
        </View>
      ) : tab === "stats" ? (
        <ScrollView
          style={styles.bodyScroll}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.bodyScrollContent}
        >
          <PrismCard
            radius={AppCorner.listGroup}
            padding={14}
            fill={rgba(colorScheme.success, isDark ? 0.16 : 0.1)}
            haptic
            onPress={() => {
              selectHaptic();
              setTab("review");
            }}
            contentStyle={styles.reviewShortcutInner}
          >
            <View style={styles.flexOne}>
              <Text style={[styles.shortcutTitle, { color: colorScheme.success }]}>
                学习复盘速览
              </Text>
              <Text
                numberOfLines={1}
                style={[
                  styles.shortcutSub,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                累计专注 {studyReview.totalFocusMinutes} 分钟 · 连续{" "}
                {studyReview.streakDays} 天 · 出勤率{" "}
                {studyReview.attendance.attendanceRate !== null
                  ? `${Math.round(studyReview.attendance.attendanceRate * 100)}%`
                  : "--"}
              </Text>
            </View>
            <View style={styles.inlineIconRow}>
              <Text style={[styles.shortcutLink, { color: colorScheme.success }]}>
                看详情
              </Text>
              <Ionicons
                name="chevron-forward"
                size={13}
                color={colorScheme.success}
              />
            </View>
          </PrismCard>

          <View style={styles.kpiGrid}>
            <PrismCard
              radius={AppCorner.listGroup}
              padding={14}
              style={styles.kpiTile}
            >
              <Text
                style={[
                  styles.kpiLabel,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                去重课程门数
              </Text>
              <Text style={[styles.kpiValue, { color: colorScheme.primary }]}>
                {stats.uniqueCourseCount}
                <Text style={styles.kpiUnit}> 门</Text>
              </Text>
              <Text
                style={[styles.kpiSub, { color: colorScheme.onSurfaceVariant }]}
              >
                共 {stats.slotCount} 条排课时段
              </Text>
            </PrismCard>

            <PrismCard
              radius={AppCorner.listGroup}
              padding={14}
              style={styles.kpiTile}
            >
              <Text
                style={[
                  styles.kpiLabel,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                本学期总学分
              </Text>
              <Text style={[styles.kpiValue, { color: colorScheme.tertiary }]}>
                {stats.totalCredits}
                <Text style={styles.kpiUnit}> 分</Text>
              </Text>
              <Text
                style={[styles.kpiSub, { color: colorScheme.onSurfaceVariant }]}
              >
                按课程去重汇总
              </Text>
            </PrismCard>

            <PrismCard
              radius={AppCorner.listGroup}
              padding={14}
              style={styles.kpiTile}
            >
              <Text
                style={[
                  styles.kpiLabel,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                学期总学时
              </Text>
              <Text style={[styles.kpiValue, { color: colorScheme.success }]}>
                {stats.totalClassHours}
                <Text style={styles.kpiUnit}> 节</Text>
              </Text>
              <Text
                style={[styles.kpiSub, { color: colorScheme.onSurfaceVariant }]}
              >
                约 {stats.totalClockHours} 小时课堂
              </Text>
            </PrismCard>

            <PrismCard
              radius={AppCorner.listGroup}
              padding={14}
              style={styles.kpiTile}
            >
              <Text
                style={[
                  styles.kpiLabel,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                总上课次数
              </Text>
              <Text style={[styles.kpiValue, { color: colorScheme.warning }]}>
                {stats.totalSessions}
                <Text style={styles.kpiUnit}> 次</Text>
              </Text>
              <Text
                style={[styles.kpiSub, { color: colorScheme.onSurfaceVariant }]}
              >
                {stats.busiestWeekday
                  ? `最忙：${WEEKDAY_LABELS[stats.busiestWeekday - 1]}`
                  : "暂无排课"}
              </Text>
            </PrismCard>
          </View>

          <PrismCard radius={AppCorner.listGroup} padding={16}>
            <View style={styles.cardHeaderRow}>
              <Text
                style={[styles.sectionTitle, { color: colorScheme.onSurface }]}
              >
                每日负荷分布（周均小时）
              </Text>
              {stats.busiestWeekday ? (
                <View
                  style={[
                    styles.pillTag,
                    { backgroundColor: colorScheme.primaryContainer },
                  ]}
                >
                  <Text
                    style={[
                      styles.pillTagText,
                      { color: colorScheme.onPrimaryContainer },
                    ]}
                  >
                    最忙 {WEEKDAY_LABELS[stats.busiestWeekday - 1]}
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={styles.barChartRow}>
              {stats.weeklyHoursByWeekday.map((hours, idx) => {
                const isBusiest = stats.busiestWeekday === idx + 1 && hours > 0;
                const ratio =
                  hours > 0 ? Math.max(0.08, hours / maxWeekdayHours) : 0;
                const barHeight = Math.round(ratio * 88);
                return (
                  <View key={idx} style={styles.barCol}>
                    <Text
                      style={[
                        styles.barTopText,
                        { color: colorScheme.onSurfaceVariant },
                      ]}
                    >
                      {hours > 0 ? `${hours}h` : "-"}
                    </Text>
                    <View style={styles.barTrack}>
                      <View
                        style={{
                          height: Math.max(4, barHeight),
                          width: "68%",
                          borderRadius: 8,
                          backgroundColor: isBusiest
                            ? colorScheme.primary
                            : hours > 0
                              ? rgba(colorScheme.primary, 0.45)
                              : insetSurface,
                        }}
                      />
                    </View>
                    <Text
                      style={[
                        styles.barAxisLabel,
                        {
                          color: isBusiest
                            ? colorScheme.primary
                            : colorScheme.onSurfaceVariant,
                        },
                      ]}
                    >
                      {WEEKDAY_LABELS[idx].replace("周", "")}
                    </Text>
                  </View>
                );
              })}
            </View>
          </PrismCard>

          <PrismCard radius={AppCorner.listGroup} padding={16}>
            <View style={styles.cardHeaderRow}>
              <Text
                style={[styles.sectionTitle, { color: colorScheme.onSurface }]}
              >
                各教学周课次走势
              </Text>
              <Text
                style={[
                  styles.sectionMeta,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                第 {currentWeek} 周：{stats.sessionsPerWeek[currentWeek - 1] ?? 0}{" "}
                次课
              </Text>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.weekChartScroll}
              contentContainerStyle={styles.weekChartContent}
            >
              {stats.sessionsPerWeek.map((count, idx) => {
                const weekNum = idx + 1;
                const isCurrent = weekNum === currentWeek;
                const h =
                  count > 0
                    ? Math.max(8, Math.round((count / maxWeekSessions) * 56))
                    : 4;
                return (
                  <View key={weekNum} style={styles.weekChartCol}>
                    <Text
                      style={[
                        styles.weekChartNum,
                        { color: colorScheme.onSurfaceVariant },
                      ]}
                    >
                      {count > 0 ? count : ""}
                    </Text>
                    <View
                      style={{
                        height: h,
                        width: 14,
                        borderRadius: 6,
                        backgroundColor: isCurrent
                          ? colorScheme.tertiary
                          : count > 0
                            ? rgba(colorScheme.tertiary, 0.42)
                            : insetSurface,
                      }}
                    />
                    <Text
                      style={[
                        styles.weekChartAxis,
                        {
                          color: isCurrent
                            ? colorScheme.tertiary
                            : colorScheme.onSurfaceVariant,
                        },
                      ]}
                    >
                      {weekNum}
                    </Text>
                  </View>
                );
              })}
            </ScrollView>
          </PrismCard>

          {courseBreakdown.length > 0 ? (
            <PrismCard radius={AppCorner.listGroup} padding={16}>
              <Text
                style={[
                  styles.sectionTitle,
                  styles.breakdownHeading,
                  { color: colorScheme.onSurface },
                ]}
              >
                课程学时与学分明细
              </Text>
              <View style={styles.breakdownList}>
                {courseBreakdown.map((item) => {
                  const palette =
                    coursePalette[item.color] ?? coursePalette.sky;
                  return (
                    <Pressable
                      key={`${item.name}-${item.teacher}`}
                      onPress={() => handleSelectCourse(item.sampleCourse)}
                      style={[
                        styles.breakdownRow,
                        { backgroundColor: insetSurface },
                      ]}
                    >
                      <View
                        style={[
                          styles.breakdownDot,
                          { backgroundColor: palette.solid },
                        ]}
                      />
                      <View style={styles.flexOne}>
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.breakdownName,
                            { color: colorScheme.onSurface },
                          ]}
                        >
                          {item.name}
                        </Text>
                        {item.teacher ? (
                          <Text
                            style={[
                              styles.breakdownTeacher,
                              { color: colorScheme.onSurfaceVariant },
                            ]}
                          >
                            {item.teacher}
                          </Text>
                        ) : null}
                      </View>
                      <Text
                        style={[
                          styles.breakdownRight,
                          { color: colorScheme.onSurfaceVariant },
                        ]}
                      >
                        {item.totalPeriods} 节
                        {item.credits > 0 ? ` · ${item.credits} 分` : ""}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </PrismCard>
          ) : null}
        </ScrollView>
      ) : (
        <ScrollView
          style={styles.bodyScroll}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.bodyScrollContent}
        >
          <View style={styles.kpiGrid}>
            <PrismCard
              radius={AppCorner.listGroup}
              padding={14}
              style={styles.kpiTile}
            >
              <Text
                style={[
                  styles.kpiLabel,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                累计专注时长
              </Text>
              <Text style={[styles.kpiValue, { color: colorScheme.primary }]}>
                {studyReview.totalFocusMinutes}
                <Text style={styles.kpiUnit}> 分</Text>
              </Text>
              <Text
                style={[styles.kpiSub, { color: colorScheme.onSurfaceVariant }]}
              >
                约 {(studyReview.totalFocusMinutes / 60).toFixed(1)} 小时 ·{" "}
                {studyReview.totalFocusSessions} 次番茄
              </Text>
            </PrismCard>

            <PrismCard
              radius={AppCorner.listGroup}
              padding={14}
              style={styles.kpiTile}
            >
              <Text
                style={[
                  styles.kpiLabel,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                连续学习天数
              </Text>
              <Text style={[styles.kpiValue, { color: colorScheme.warning }]}>
                {studyReview.streakDays}
                <Text style={styles.kpiUnit}> 天</Text>
              </Text>
              <Text
                style={[styles.kpiSub, { color: colorScheme.onSurfaceVariant }]}
              >
                近 7 天活跃 {studyReview.activeDaysLast7} / 7 天
              </Text>
            </PrismCard>

            <PrismCard
              radius={AppCorner.listGroup}
              padding={14}
              style={styles.kpiTile}
            >
              <Text
                style={[
                  styles.kpiLabel,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                近 7 天专注
              </Text>
              <Text style={[styles.kpiValue, { color: colorScheme.tertiary }]}>
                {studyReview.last7DaysMinutes}
                <Text style={styles.kpiUnit}> 分</Text>
              </Text>
              <Text
                style={[styles.kpiSub, { color: colorScheme.onSurfaceVariant }]}
              >
                今日专注 {studyReview.todayFocusMinutes} 分钟
              </Text>
            </PrismCard>

            <PrismCard
              radius={AppCorner.listGroup}
              padding={14}
              style={styles.kpiTile}
            >
              <Text
                style={[
                  styles.kpiLabel,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                综合出勤率
              </Text>
              <Text style={[styles.kpiValue, { color: colorScheme.success }]}>
                {studyReview.attendance.attendanceRate !== null
                  ? Math.round(studyReview.attendance.attendanceRate * 100)
                  : "--"}
                {studyReview.attendance.attendanceRate !== null ? (
                  <Text style={styles.kpiUnit}>%</Text>
                ) : null}
              </Text>
              <Text
                style={[styles.kpiSub, { color: colorScheme.onSurfaceVariant }]}
              >
                已记录 {studyReview.attendance.totalRecords} 次 ·{" "}
                {studyReview.attendance.trackedCourses} 门课
              </Text>
            </PrismCard>
          </View>

          <PrismCard radius={AppCorner.listGroup} padding={16}>
            <View style={styles.cardHeaderRow}>
              <Text
                style={[styles.sectionTitle, { color: colorScheme.onSurface }]}
              >
                近 7 天专注节奏（分钟）
              </Text>
              <Text
                style={[
                  styles.sectionMeta,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                共 {studyReview.last7DaysMinutes} 分钟
              </Text>
            </View>

            <View style={styles.barChartRow}>
              {studyReview.dailyLast7.map((bucket) => {
                const ratio =
                  bucket.minutes > 0
                    ? Math.max(0.1, bucket.minutes / maxDailyFocusMinutes)
                    : 0;
                const barHeight = Math.round(ratio * 84);
                return (
                  <View key={bucket.dateIso} style={styles.barCol}>
                    <Text
                      style={[
                        styles.barTopText,
                        { color: colorScheme.onSurfaceVariant },
                      ]}
                    >
                      {bucket.minutes > 0 ? `${bucket.minutes}m` : "-"}
                    </Text>
                    <View style={styles.barTrackShort}>
                      <View
                        style={{
                          height: Math.max(4, barHeight),
                          width: "66%",
                          borderRadius: 8,
                          backgroundColor: bucket.isToday
                            ? colorScheme.success
                            : bucket.minutes > 0
                              ? rgba(colorScheme.success, 0.48)
                              : insetSurface,
                        }}
                      />
                    </View>
                    <Text
                      style={[
                        styles.barAxisLabel,
                        {
                          color: bucket.isToday
                            ? colorScheme.success
                            : colorScheme.onSurfaceVariant,
                        },
                      ]}
                    >
                      {bucket.shortWeekday}
                    </Text>
                  </View>
                );
              })}
            </View>
          </PrismCard>

          <PrismCard radius={AppCorner.listGroup} padding={16}>
            <View style={[styles.cardHeaderRow, styles.breakdownHeading]}>
              <Text
                style={[styles.sectionTitle, { color: colorScheme.onSurface }]}
              >
                专注学科排行分布
              </Text>
              <Text
                style={[
                  styles.sectionMeta,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                共 {studyReview.topCourses.length} 门学科
              </Text>
            </View>

            {studyReview.topCourses.length === 0 ? (
              <View style={styles.emptyFocusBox}>
                <Ionicons
                  name="timer-outline"
                  size={26}
                  color={colorScheme.onSurfaceVariant}
                />
                <Text
                  style={[styles.emptyTitle, { color: colorScheme.onSurface }]}
                >
                  还没有专注记录
                </Text>
                <Text
                  style={[
                    styles.emptySub,
                    { color: colorScheme.onSurfaceVariant },
                  ]}
                >
                  在课表页点「专注 / 考勤」开启第一个番茄钟吧
                </Text>
              </View>
            ) : (
              <View style={styles.topCoursesList}>
                {studyReview.topCourses.slice(0, 6).map((item, idx) => {
                  const barColor =
                    topCourseBarColors[idx % topCourseBarColors.length];
                  const pct = Math.round(item.ratio * 100);
                  return (
                    <View key={item.courseKey}>
                      <View style={styles.topCourseHeader}>
                        <View style={styles.topCourseLeft}>
                          <View
                            style={[
                              styles.breakdownDot,
                              { backgroundColor: barColor },
                            ]}
                          />
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.topCourseName,
                              { color: colorScheme.onSurface },
                            ]}
                          >
                            {item.courseName}
                          </Text>
                        </View>
                        <Text
                          style={[
                            styles.topCourseStats,
                            { color: colorScheme.onSurfaceVariant },
                          ]}
                        >
                          {item.minutes} 分钟 · {item.sessions} 次 ({pct}%)
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.topCourseTrack,
                          { backgroundColor: insetSurface },
                        ]}
                      >
                        <View
                          style={[
                            styles.topCourseFill,
                            {
                              width: `${Math.max(4, pct)}%`,
                              backgroundColor: barColor,
                            },
                          ]}
                        />
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </PrismCard>

          <PrismCard radius={AppCorner.listGroup} padding={16}>
            <View style={styles.cardHeaderRow}>
              <Text
                style={[styles.sectionTitle, { color: colorScheme.onSurface }]}
              >
                学期考勤总览
              </Text>
              <Text
                style={[
                  styles.sectionMeta,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                {studyReview.attendance.trackedCourses} 门课有打卡
              </Text>
            </View>

            {studyReview.attendance.totalRecords === 0 ? (
              <Text
                style={[
                  styles.emptyAttText,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                暂无考勤打卡记录，可在课程快捷菜单或「专注 / 考勤」中一键签到。
              </Text>
            ) : (
              <>
                <View
                  style={[
                    styles.attRatioTrack,
                    { backgroundColor: insetSurface },
                  ]}
                >
                  {studyReview.attendance.present > 0 ? (
                    <View
                      style={{
                        flex: studyReview.attendance.present,
                        backgroundColor: colorScheme.success,
                      }}
                    />
                  ) : null}
                  {studyReview.attendance.leave > 0 ? (
                    <View
                      style={{
                        flex: studyReview.attendance.leave,
                        backgroundColor: colorScheme.warning,
                      }}
                    />
                  ) : null}
                  {studyReview.attendance.absent > 0 ? (
                    <View
                      style={{
                        flex: studyReview.attendance.absent,
                        backgroundColor: colorScheme.destructive,
                      }}
                    />
                  ) : null}
                </View>

                <View style={styles.attCountersRow}>
                  <View
                    style={[
                      styles.attCounterBox,
                      { backgroundColor: colorScheme.successContainer },
                    ]}
                  >
                    <Text
                      style={[
                        styles.attCounterNum,
                        { color: colorScheme.onSuccessContainer },
                      ]}
                    >
                      {studyReview.attendance.present}
                    </Text>
                    <Text
                      style={[
                        styles.attCounterLbl,
                        { color: colorScheme.onSuccessContainer },
                      ]}
                    >
                      出勤
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.attCounterBox,
                      { backgroundColor: colorScheme.warningContainer },
                    ]}
                  >
                    <Text
                      style={[
                        styles.attCounterNum,
                        { color: colorScheme.onWarningContainer },
                      ]}
                    >
                      {studyReview.attendance.leave}
                    </Text>
                    <Text
                      style={[
                        styles.attCounterLbl,
                        { color: colorScheme.onWarningContainer },
                      ]}
                    >
                      请假
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.attCounterBox,
                      { backgroundColor: colorScheme.errorContainer },
                    ]}
                  >
                    <Text
                      style={[
                        styles.attCounterNum,
                        { color: colorScheme.onErrorContainer },
                      ]}
                    >
                      {studyReview.attendance.absent}
                    </Text>
                    <Text
                      style={[
                        styles.attCounterLbl,
                        { color: colorScheme.onErrorContainer },
                      ]}
                    >
                      缺勤
                    </Text>
                  </View>
                </View>

                {attendanceRisks.length > 0 ? (
                  <View style={styles.risksWrap}>
                    <Text
                      style={[
                        styles.risksHeading,
                        { color: colorScheme.destructive },
                      ]}
                    >
                      缺勤预警学科（{attendanceRisks.length}）
                    </Text>
                    {attendanceRisks.map((item) => (
                      <View
                        key={item.courseKey}
                        style={[
                          styles.riskRow,
                          { backgroundColor: insetSurface },
                        ]}
                      >
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.riskCourseName,
                            { color: colorScheme.onSurface },
                          ]}
                        >
                          {item.courseName}
                        </Text>
                        <View
                          style={[
                            styles.pillTag,
                            {
                              backgroundColor:
                                item.summary.riskLevel === "danger"
                                  ? colorScheme.errorContainer
                                  : colorScheme.warningContainer,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.pillTagText,
                              {
                                color:
                                  item.summary.riskLevel === "danger"
                                    ? colorScheme.onErrorContainer
                                    : colorScheme.onWarningContainer,
                              },
                            ]}
                          >
                            缺勤 {item.summary.absent} / 红线{" "}
                            {item.summary.redline}
                          </Text>
                        </View>
                      </View>
                    ))}
                  </View>
                ) : null}
              </>
            )}
          </PrismCard>
        </ScrollView>
      )}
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
  topSubtitle: {
    paddingHorizontal: 20,
    fontSize: 11.5,
    marginBottom: 10,
  },
  tabSegment: {
    marginHorizontal: 20,
    marginBottom: 12,
  },
  searchTabWrap: {
    flex: 1,
    paddingHorizontal: 20,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: AppCorner.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  searchInput: {
    marginLeft: 8,
    flex: 1,
    paddingVertical: 0,
    fontSize: 13.5,
  },
  filterMetaRow: {
    marginTop: 10,
    marginBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  filterChipsRow: {
    flexDirection: "row",
    gap: 6,
  },
  countText: {
    fontSize: 11,
  },
  scrollGap: {
    gap: 8,
    paddingBottom: 20,
  },
  emptyBox: {
    alignItems: "center",
  },
  emptyTitle: {
    marginTop: 8,
    fontSize: 13,
    fontWeight: "600",
  },
  emptySub: {
    marginTop: 4,
    fontSize: 11.5,
    textAlign: "center",
  },
  courseCardInner: {
    flexDirection: "row",
    alignItems: "center",
  },
  courseStripe: {
    marginRight: 12,
    height: 44,
    width: 4,
    borderRadius: 2,
  },
  courseTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  courseName: {
    flex: 1,
    fontSize: 14,
    fontWeight: "700",
  },
  miniTag: {
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  miniTagText: {
    fontSize: 10,
    fontWeight: "700",
  },
  courseTimeText: {
    marginTop: 3,
    fontSize: 11.5,
    fontWeight: "500",
  },
  courseDetailText: {
    marginTop: 2,
    fontSize: 11,
  },
  bodyScroll: {
    flex: 1,
    paddingHorizontal: 20,
  },
  bodyScrollContent: {
    gap: 12,
    paddingBottom: 20,
  },
  reviewShortcutInner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  shortcutTitle: {
    fontSize: 12.5,
    fontWeight: "700",
  },
  shortcutSub: {
    marginTop: 2,
    fontSize: 11,
  },
  inlineIconRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  shortcutLink: {
    fontSize: 11,
    fontWeight: "700",
  },
  kpiGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  kpiTile: {
    minWidth: "46%",
    flex: 1,
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: "500",
  },
  kpiValue: {
    marginTop: 4,
    fontSize: 22,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  kpiUnit: {
    fontSize: 12,
    fontWeight: "600",
  },
  kpiSub: {
    marginTop: 2,
    fontSize: 10.5,
  },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: "700",
  },
  sectionMeta: {
    fontSize: 10.5,
  },
  pillTag: {
    borderRadius: AppCorner.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  pillTagText: {
    fontSize: 10,
    fontWeight: "700",
  },
  barChartRow: {
    marginTop: 14,
    height: 140,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: 4,
  },
  barCol: {
    flex: 1,
    alignItems: "center",
  },
  barTopText: {
    marginBottom: 4,
    fontSize: 9.5,
    fontWeight: "600",
  },
  barTrack: {
    height: 88,
    width: "100%",
    alignItems: "center",
    justifyContent: "flex-end",
  },
  barTrackShort: {
    height: 84,
    width: "100%",
    alignItems: "center",
    justifyContent: "flex-end",
  },
  barAxisLabel: {
    marginTop: 6,
    fontSize: 10.5,
    fontWeight: "600",
  },
  weekChartScroll: {
    marginTop: 12,
  },
  weekChartContent: {
    gap: 6,
    alignItems: "flex-end",
    paddingVertical: 4,
  },
  weekChartCol: {
    width: 28,
    alignItems: "center",
  },
  weekChartNum: {
    marginBottom: 4,
    fontSize: 9,
  },
  weekChartAxis: {
    marginTop: 4,
    fontSize: 9.5,
    fontWeight: "600",
  },
  breakdownHeading: {
    marginBottom: 10,
  },
  breakdownList: {
    gap: 8,
  },
  breakdownRow: {
    borderRadius: AppCorner.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
    flexDirection: "row",
    alignItems: "center",
  },
  breakdownDot: {
    marginRight: 10,
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  breakdownName: {
    fontSize: 12.5,
    fontWeight: "600",
  },
  breakdownTeacher: {
    fontSize: 10.5,
  },
  breakdownRight: {
    fontSize: 11,
    fontWeight: "600",
  },
  emptyFocusBox: {
    alignItems: "center",
    paddingVertical: 20,
  },
  topCoursesList: {
    gap: 12,
  },
  topCourseHeader: {
    marginBottom: 4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  topCourseLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    paddingRight: 8,
  },
  topCourseName: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: "700",
  },
  topCourseStats: {
    flexShrink: 0,
    fontSize: 11,
    fontWeight: "600",
  },
  topCourseTrack: {
    height: 8,
    width: "100%",
    overflow: "hidden",
    borderRadius: AppCorner.full,
  },
  topCourseFill: {
    height: "100%",
    borderRadius: AppCorner.full,
  },
  emptyAttText: {
    marginTop: 8,
    fontSize: 11.5,
  },
  attRatioTrack: {
    marginTop: 12,
    height: 11,
    width: "100%",
    flexDirection: "row",
    overflow: "hidden",
    borderRadius: AppCorner.full,
  },
  attCountersRow: {
    marginTop: 12,
    flexDirection: "row",
    gap: 8,
  },
  attCounterBox: {
    flex: 1,
    alignItems: "center",
    borderRadius: AppCorner.md,
    paddingVertical: 8,
  },
  attCounterNum: {
    fontSize: 15,
    fontWeight: "800",
  },
  attCounterLbl: {
    fontSize: 10,
    fontWeight: "600",
  },
  risksWrap: {
    marginTop: 12,
    gap: 6,
  },
  risksHeading: {
    fontSize: 11,
    fontWeight: "700",
  },
  riskRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: AppCorner.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  riskCourseName: {
    flex: 1,
    paddingRight: 8,
    fontSize: 12,
    fontWeight: "600",
  },
});
