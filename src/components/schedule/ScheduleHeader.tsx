import Ionicons from "@expo/vector-icons/Ionicons";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type ScrollViewInstance,
} from "react-native";
import Animated, {
  FadeIn,
  FadeOut,
  useReducedMotion,
} from "react-native-reanimated";

import { FocusMiniBanner } from "@/components/FocusMiniBanner";
import { GlassContainer } from "@/components/GlassContainer";
import { PrismButton, PrismCard } from "@/components/prism";
import {
  undoSchedulePreview,
  useLastScheduleChange,
  type ScheduleChange,
} from "@/services/assistantSchedule";
import { useSettings } from "@/store/useSettings";
import { useStore } from "@/store/useStore";
import {
  useStudyProgress,
  type FocusSessionCompletion,
} from "@/store/useStudyProgress";
import { rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner, resolveSurfaceColor } from "@/theme/prismTokens";
import type { Course, Schedule } from "@/types";
import {
  TASK_TYPES,
  formatTaskCountdown,
  getUpcomingTasks,
} from "@/utils/courseTasks";
import { selectHaptic } from "@/utils/haptics";
import {
  courseIdentityKey,
  getAttendanceRiskCourses,
} from "@/utils/studyProgress";

export type ScheduleViewMode = "day" | "week";

export interface HolidayUndoNotice {
  scheduleId: string;
  prevCourses: Course[];
  summary: string;
}

export interface ScheduleHeaderProps {
  schedule: Schedule;
  activeScheduleId: string;
  activeWeek: number;
  totalWeeks: number;
  currentRealWeek: number | null;
  viewDateLabel: string;
  viewWeekdayLabel: string;
  semesterBadge: string;
  showBackToToday: boolean;
  mode: ScheduleViewMode;
  clockText: string;
  secretCharge: number;
  isDark: boolean;
  studyModalOpen: boolean;
  holidayUndo: HolidayUndoNotice | null;
  nowMs: number;
  onOpenSwitcher: () => void;
  onAfterHoursPlatform: () => void;
  onAfterHoursPermission: () => void;
  onWeekTitleLongPress: () => void;
  onJumpToToday: () => void;
  onChangeMode: (mode: ScheduleViewMode) => void;
  onClockTap: () => void;
  onSelectWeek: (week: number) => void;
  onUndoHolidayShift: () => void;
  onDismissHolidayUndo: () => void;
  onOpenTaskSheet: () => void;
  onOpenStudyModal: (
    targetCourse: Course | null,
    tab: "focus" | "attendance",
  ) => void;
  onOpenPeerCompare: () => void;
  onOpenSearchStats: () => void;
  onOpenHolidayShift: () => void;
  onOpenExport: () => void;
  onAddCourse?: () => void;
  onImport?: () => void;
}

const AssistantUndoBanner = React.memo(function AssistantUndoBanner() {
  const { isDark, colorScheme } = usePrismTheme();
  const lastChange = useLastScheduleChange((s) => s.change);
  const lastChangeLabel = useLastScheduleChange((s) => s.label);
  const [undoChoice, setUndoChoice] = useState<ScheduleChange | null>(null);
  const [undoFailed, setUndoFailed] = useState<ScheduleChange | null>(null);

  if (!lastChange) return null;

  return (
    <View
      style={[
        styles.noticeBanner,
        {
          backgroundColor: rgba(colorScheme.primary, isDark ? 0.16 : 0.1),
        },
      ]}
    >
      <View style={styles.noticeRow}>
        <Text
          style={[styles.noticeText, { color: colorScheme.onSurface }]}
          numberOfLines={2}
        >
          {lastChangeLabel}
        </Text>
        {undoChoice === lastChange ? (
          <>
            <Pressable
              accessibilityRole="button"
              onPress={() => setUndoChoice(null)}
              style={styles.noticeActionBtn}
            >
              <Text
                style={[
                  styles.noticeActionMuted,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                取消
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setUndoChoice(null);
                if (!undoSchedulePreview(lastChange)) setUndoFailed(lastChange);
              }}
              style={styles.noticeActionBtn}
            >
              <Text
                style={[
                  styles.noticeActionPrimary,
                  { color: colorScheme.primary },
                ]}
              >
                确认撤销
              </Text>
            </Pressable>
          </>
        ) : undoFailed !== lastChange ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => setUndoChoice(lastChange)}
            style={styles.noticeActionBtn}
          >
            <Text
              style={[
                styles.noticeActionPrimary,
                { color: colorScheme.primary },
              ]}
            >
              撤销上次变更
            </Text>
          </Pressable>
        ) : null}
      </View>
      {undoFailed === lastChange ? (
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.noticeWarnText, { color: colorScheme.warning }]}
        >
          相关课表已有后续编辑，已保留当前内容。
        </Text>
      ) : null}
    </View>
  );
});

const StudyToolsPill = React.memo(function StudyToolsPill({
  schedule,
  pillStyle,
  textColor,
  onPress,
}: {
  schedule: Schedule;
  pillStyle: object;
  textColor: string;
  onPress: () => void;
}) {
  const { colorScheme } = usePrismTheme();
  const attendanceByCourse = useStudyProgress((s) => s.attendanceByCourse);
  const customAbsenceLimits = useStudyProgress((s) => s.customAbsenceLimits);
  const activeFocusSession = useStudyProgress((s) => s.activeFocusSession);

  const attendanceRiskCount = useMemo(
    () =>
      getAttendanceRiskCourses(
        schedule,
        attendanceByCourse,
        customAbsenceLimits,
      ).length,
    [schedule, attendanceByCourse, customAbsenceLimits],
  );

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={[styles.quickToolPill, pillStyle]}
    >
      <Ionicons name="timer-outline" size={13} color={colorScheme.success} />
      <Text style={[styles.quickToolLabel, { color: textColor }]}>
        专注 / 考勤
      </Text>
      {activeFocusSession ? (
        <View
          style={[
            styles.focusDot,
            {
              backgroundColor: activeFocusSession.running
                ? activeFocusSession.mode === "break"
                  ? colorScheme.success
                  : colorScheme.primary
                : colorScheme.warning,
            },
          ]}
        />
      ) : null}
      {attendanceRiskCount > 0 ? (
        <View
          style={[
            styles.countBadge,
            { backgroundColor: colorScheme.destructive },
          ]}
        >
          <Text style={styles.countBadgeText}>{attendanceRiskCount}</Text>
        </View>
      ) : null}
    </Pressable>
  );
});

const ScheduleFocusBanners = React.memo(function ScheduleFocusBanners({
  courses,
  isDark,
  studyModalOpen,
  onOpenStudyModal,
}: {
  courses: Course[];
  isDark: boolean;
  studyModalOpen: boolean;
  onOpenStudyModal: (
    targetCourse: Course | null,
    tab: "focus" | "attendance",
  ) => void;
}) {
  const { colorScheme, useLegacyBackdrop } = usePrismTheme();
  const material = useSettings((s) => s.material);
  const useGlassSurface =
    useLegacyBackdrop ||
    material === "glass" ||
    material === "frosted" ||
    material === "clear";
  const activeFocusSession = useStudyProgress((s) => s.activeFocusSession);
  const [focusDoneNotice, setFocusDoneNotice] =
    useState<FocusSessionCompletion | null>(null);

  const doneInner = focusDoneNotice ? (
    <View style={styles.focusDoneRow}>
      <Ionicons
        name={focusDoneNotice.mode === "break" ? "cafe-outline" : "sparkles"}
        size={14}
        color={colorScheme.success}
      />
      <Pressable
        onPress={() => {
          const matched =
            courses.find(
              (c) => courseIdentityKey(c) === focusDoneNotice.courseKey,
            ) ?? null;
          setFocusDoneNotice(null);
          onOpenStudyModal(matched, "focus");
        }}
        style={styles.focusDonePress}
      >
        <Text
          numberOfLines={1}
          style={[styles.focusDoneText, { color: colorScheme.success }]}
        >
          {focusDoneNotice.mode === "break"
            ? `短休结束 · 准备回到「${focusDoneNotice.courseName}」`
            : `「${focusDoneNotice.courseName}」专注完成 · +${focusDoneNotice.reward?.coins ?? 0} dark币`}
        </Text>
      </Pressable>
      <Pressable
        onPress={() => setFocusDoneNotice(null)}
        accessibilityRole="button"
        accessibilityLabel="关闭专注完成提示"
        hitSlop={8}
        style={styles.iconHitPad}
      >
        <Ionicons
          name="close"
          size={14}
          color={colorScheme.onSurfaceVariant}
        />
      </Pressable>
    </View>
  ) : null;

  return (
    <>
      {activeFocusSession && !studyModalOpen ? (
        <FocusMiniBanner
          isDark={isDark}
          onOpenModal={() => {
            const matched =
              courses.find(
                (c) => courseIdentityKey(c) === activeFocusSession.courseKey,
              ) ?? null;
            onOpenStudyModal(matched, "focus");
          }}
          onSessionFinished={(completion) => {
            setFocusDoneNotice(completion);
          }}
        />
      ) : null}

      {focusDoneNotice && !activeFocusSession && !studyModalOpen ? (
        <View style={styles.bannerSlot}>
          {useGlassSurface ? (
            <GlassContainer radius={16} intensity={40} borderOpacity={0.25}>
              {doneInner}
            </GlassContainer>
          ) : (
            <PrismCard radius={AppCorner.md}>{doneInner}</PrismCard>
          )}
        </View>
      ) : null}
    </>
  );
});

export const ScheduleHeader = React.memo(function ScheduleHeader({
  schedule,
  activeScheduleId,
  activeWeek,
  totalWeeks,
  currentRealWeek,
  viewDateLabel,
  viewWeekdayLabel,
  semesterBadge,
  showBackToToday,
  mode,
  clockText,
  secretCharge,
  isDark,
  studyModalOpen,
  holidayUndo,
  nowMs,
  onOpenSwitcher,
  onAfterHoursPlatform,
  onAfterHoursPermission,
  onWeekTitleLongPress,
  onJumpToToday,
  onChangeMode,
  onClockTap,
  onSelectWeek,
  onUndoHolidayShift,
  onDismissHolidayUndo,
  onOpenTaskSheet,
  onOpenStudyModal,
  onOpenPeerCompare,
  onOpenSearchStats,
  onOpenHolidayShift,
  onOpenExport,
  onAddCourse,
  onImport,
}: ScheduleHeaderProps) {
  const { colorScheme, useLegacyBackdrop } = usePrismTheme();
  const material = useSettings((s) => s.material);
  const useGlassSurface =
    useLegacyBackdrop ||
    material === "glass" ||
    material === "frosted" ||
    material === "clear";
  const reducedMotion = useReducedMotion();
  const { width: winW } = useWindowDimensions();
  const weekScrollRef = useRef<ScrollViewInstance>(null);
  const [taskBannerCollapsed, setTaskBannerCollapsed] = useState(false);
  const courseTasks = useStore((s) => s.courseTasks);

  const weekTitleSize = useScaledFont(24);
  const dateSubSize = useScaledFont(12);

  const upcomingTasks = useMemo(
    () => getUpcomingTasks(courseTasks, nowMs, 5),
    [courseTasks, nowMs],
  );
  const pendingTaskCount = useMemo(
    () => courseTasks.reduce((n, t) => n + (t.completedAt ? 0 : 1), 0),
    [courseTasks],
  );

  /** 横向周次条自动滚到当前选中周居中 */
  useEffect(() => {
    // 每颗周次胶囊 34px + 6px 间距 = 40px，容器左右外边距各 16px，内部左右内边距各 6px
    const viewportW = Math.max(0, winW - 32);
    const x = Math.max(0, (activeWeek - 1) * 40 + 23 - viewportW / 2);
    const id = setTimeout(() => {
      weekScrollRef.current?.scrollTo({ x, animated: !reducedMotion });
    }, 40);
    return () => clearTimeout(id);
  }, [activeWeek, winW, reducedMotion]);

  const topTask = upcomingTasks.length > 0 ? upcomingTasks[0] : null;
  const topCountdown = topTask ? formatTaskCountdown(topTask.dueAt, nowMs) : null;

  const cardSurface = resolveSurfaceColor(colorScheme, "card");
  const pillSurfaceStyle = useGlassSurface
    ? {
        borderWidth: 1,
        borderColor: isDark
          ? "rgba(255,255,255,0.12)"
          : "rgba(255,255,255,0.45)",
        backgroundColor: isDark
          ? "rgba(255,255,255,0.07)"
          : "rgba(255,255,255,0.52)",
      }
    : {
        backgroundColor: cardSurface,
      };

  const viewSwitcherContent = (
    <View style={styles.switcherRow}>
      {(
        [
          ["day", "today"],
          ["week", "grid"],
        ] as const
      ).map(([key, icon]) => {
        const active = mode === key;
        return (
          <Pressable
            key={key}
            onPress={() => onChangeMode(key)}
            onLongPress={onAfterHoursPermission}
            delayLongPress={1400}
            accessibilityRole="button"
            accessibilityLabel={key === "day" ? "日视图" : "周视图"}
            style={[
              styles.switcherBtn,
              active ? { backgroundColor: colorScheme.primary } : null,
            ]}
          >
            <Ionicons
              name={icon}
              size={14}
              color={
                active ? colorScheme.onPrimary : colorScheme.onSurfaceVariant
              }
            />
          </Pressable>
        );
      })}
    </View>
  );

  const clockContent = (
    <Pressable
      onPress={onClockTap}
      style={[
        styles.clockBtn,
        secretCharge > 0
          ? {
              backgroundColor: rgba(
                colorScheme.primary,
                0.05 + secretCharge * 0.025,
              ),
            }
          : null,
      ]}
    >
      <Ionicons
        name={secretCharge >= 5 ? "sparkles" : "time-outline"}
        size={12}
        color={
          secretCharge >= 3 ? colorScheme.primary : colorScheme.onSurfaceVariant
        }
      />
      <Text
        numberOfLines={1}
        style={[
          styles.clockText,
          {
            color:
              secretCharge >= 3
                ? colorScheme.primary
                : colorScheme.onSurface,
          },
        ]}
      >
        {clockText}
      </Text>
      {secretCharge > 0 ? (
        <View pointerEvents="none" style={styles.secretDotsRow}>
          {Array.from({ length: Math.min(secretCharge, 6) }).map((_, idx) => (
            <View
              key={idx}
              style={[
                styles.secretDot,
                {
                  backgroundColor:
                    idx >= 4 ? colorScheme.warning : colorScheme.primary,
                },
              ]}
            />
          ))}
        </View>
      ) : null}
    </Pressable>
  );

  const weekBarContent = (
    <ScrollView
      ref={weekScrollRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ flexGrow: 0 }}
      contentContainerStyle={styles.weekScrollContent}
    >
      {Array.from({ length: totalWeeks }, (_, i) => i + 1).map((w) => {
        const isNow = currentRealWeek !== null && w === currentRealWeek;
        const isSel = w === activeWeek;
        return (
          <Pressable
            key={w}
            onPress={() => onSelectWeek(w)}
            accessibilityRole="button"
            accessibilityLabel={`第 ${w} 周`}
            accessibilityState={{ selected: isSel }}
          >
            <View
              style={[
                styles.weekChip,
                isSel
                  ? { backgroundColor: colorScheme.primary }
                  : isNow
                    ? {
                        backgroundColor: rgba(
                          colorScheme.primary,
                          isDark ? 0.2 : 0.12,
                        ),
                      }
                    : null,
              ]}
            >
              <Text
                style={[
                  styles.weekChipText,
                  {
                    color: isSel
                      ? colorScheme.onPrimary
                      : isNow
                        ? colorScheme.primary
                        : colorScheme.onSurfaceVariant,
                  },
                ]}
              >
                {w}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );

  const taskBannerContent =
    topTask && topCountdown ? (
      <View style={styles.taskBannerRow}>
        <Pressable onPress={onOpenTaskSheet} style={styles.taskBannerPress}>
          <View
            style={[
              styles.taskTypePill,
              {
                backgroundColor:
                  topTask.type === "exam"
                    ? colorScheme.errorContainer
                    : topTask.type === "review"
                      ? colorScheme.tertiaryContainer
                      : colorScheme.primaryContainer,
              },
            ]}
          >
            <Text
              style={[
                styles.taskTypeText,
                {
                  color:
                    topTask.type === "exam"
                      ? colorScheme.onErrorContainer
                      : topTask.type === "review"
                        ? colorScheme.onTertiaryContainer
                        : colorScheme.onPrimaryContainer,
                },
              ]}
            >
              {TASK_TYPES[topTask.type]}
            </Text>
          </View>
          <Text
            numberOfLines={1}
            style={[styles.taskTitleText, { color: colorScheme.onSurface }]}
          >
            {topTask.title}
            {topTask.location ? ` · ${topTask.location}` : ""}
          </Text>
          <View
            style={[
              styles.taskCountdownPill,
              {
                backgroundColor: topCountdown.overdue
                  ? colorScheme.errorContainer
                  : topCountdown.urgent
                    ? colorScheme.warningContainer
                    : rgba(colorScheme.primary, isDark ? 0.2 : 0.12),
              },
            ]}
          >
            <Text
              style={[
                styles.taskCountdownText,
                {
                  color: topCountdown.overdue
                    ? colorScheme.onErrorContainer
                    : topCountdown.urgent
                      ? colorScheme.onWarningContainer
                      : colorScheme.primary,
                },
              ]}
            >
              {topCountdown.label}
            </Text>
          </View>
          {upcomingTasks.length > 1 ? (
            <Text
              style={[
                styles.taskMoreText,
                { color: colorScheme.onSurfaceVariant },
              ]}
            >
              +{upcomingTasks.length - 1}
            </Text>
          ) : null}
        </Pressable>
        <Pressable
          onPress={() => {
            selectHaptic();
            setTaskBannerCollapsed(true);
          }}
          accessibilityRole="button"
          accessibilityLabel="折叠倒计时条"
          hitSlop={8}
          style={styles.taskCollapseBtn}
        >
          <Ionicons
            name="chevron-up"
            size={14}
            color={colorScheme.onSurfaceVariant}
          />
        </Pressable>
      </View>
    ) : null;

  return (
    <>
      {/* ---------- 顶部：日期 + 周次 + 回今天 + 视图切换 ---------- */}
      <View style={styles.headerRoot}>
        <AssistantUndoBanner />

        {holidayUndo && holidayUndo.scheduleId === activeScheduleId ? (
          <View
            style={[
              styles.holidayBanner,
              { backgroundColor: colorScheme.warningContainer },
            ]}
          >
            <Ionicons
              name="swap-horizontal"
              size={14}
              color={colorScheme.warning}
            />
            <Text
              style={[
                styles.holidayText,
                { color: colorScheme.onWarningContainer },
              ]}
              numberOfLines={2}
            >
              {holidayUndo.summary}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={onUndoHolidayShift}
              style={[
                styles.holidayUndoBtn,
                { backgroundColor: rgba(colorScheme.warning, 0.2) },
              ]}
            >
              <Text
                style={[
                  styles.holidayUndoText,
                  { color: colorScheme.onWarningContainer },
                ]}
              >
                撤销
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="关闭提示"
              onPress={onDismissHolidayUndo}
              hitSlop={6}
              style={styles.iconHitPad}
            >
              <Ionicons
                name="close"
                size={14}
                color={colorScheme.onWarningContainer}
              />
            </Pressable>
          </View>
        ) : null}

        {/* 课表名称 + 学期外状态标签 + 右侧悬浮玻璃操作按钮（导入 / 添加课程） */}
        <View style={styles.topRow}>
          <View style={styles.schedulePickWrap}>
            <Pressable
              onPress={onOpenSwitcher}
              onLongPress={onAfterHoursPlatform}
              delayLongPress={1600}
              style={styles.schedulePickBtn}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.schedulePickText,
                  { color: colorScheme.primary },
                ]}
              >
                {schedule.name}
              </Text>
              <Ionicons
                name="chevron-down"
                size={12}
                color={colorScheme.primary}
                style={{ marginLeft: 3, flexShrink: 0 }}
              />
            </Pressable>
            {semesterBadge ? (
              <View
                style={[
                  styles.semesterBadge,
                  { backgroundColor: colorScheme.warningContainer },
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    styles.semesterBadgeText,
                    { color: colorScheme.onWarningContainer },
                  ]}
                >
                  {semesterBadge}
                </Text>
              </View>
            ) : null}
          </View>

          {onImport || onAddCourse ? (
            <View style={styles.topActionsRow}>
              {onImport ? (
                <PrismButton
                  variant="glass"
                  size="bar"
                  icon="sparkles-outline"
                  accessibilityLabel="导入课表"
                  onPress={onImport}
                />
              ) : null}
              {onAddCourse ? (
                <PrismButton
                  variant="glass"
                  size="bar"
                  icon="add"
                  accessibilityLabel="添加课程"
                  onPress={onAddCourse}
                />
              ) : null}
            </View>
          ) : null}
        </View>

        <View style={styles.titleRow}>
          <View style={styles.titleCol}>
            <Pressable
              onLongPress={onWeekTitleLongPress}
              delayLongPress={800}
              style={{ width: "100%" }}
            >
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
                style={[
                  styles.weekTitle,
                  { fontSize: weekTitleSize, color: colorScheme.onSurface },
                ]}
              >
                第 {activeWeek} 周
              </Text>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
                style={[
                  styles.dateSub,
                  {
                    fontSize: dateSubSize,
                    color: colorScheme.onSurfaceVariant,
                  },
                ]}
              >
                {viewDateLabel} {viewWeekdayLabel}
              </Text>
            </Pressable>
          </View>

          <View style={styles.rightControls}>
            {/* 偏离今天/本周时出现「回今天」一键复位胶囊 */}
            {showBackToToday ? (
              <Animated.View
                entering={reducedMotion ? undefined : FadeIn.duration(160)}
                exiting={reducedMotion ? undefined : FadeOut.duration(140)}
              >
                <Pressable
                  onPress={onJumpToToday}
                  accessibilityRole="button"
                  accessibilityLabel="回到今天"
                  style={[
                    styles.todayPill,
                    {
                      backgroundColor: rgba(
                        colorScheme.primary,
                        isDark ? 0.22 : 0.14,
                      ),
                    },
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.todayPillText,
                      { color: colorScheme.primary },
                    ]}
                  >
                    今
                  </Text>
                </Pressable>
              </Animated.View>
            ) : null}

            {/* 视图切换 */}
            {useGlassSurface ? (
              <GlassContainer
                radius={14}
                intensity={42}
                borderOpacity={0.2}
                style={{ height: 32, justifyContent: "center" }}
              >
                {viewSwitcherContent}
              </GlassContainer>
            ) : (
              <PrismCard radius={14} style={{ height: 32 }}>
                {viewSwitcherContent}
              </PrismCard>
            )}

            {/* 时钟 */}
            {useGlassSurface ? (
              <GlassContainer
                radius={14}
                intensity={42}
                borderOpacity={0.2 + secretCharge * 0.045}
                style={{ height: 32, justifyContent: "center" }}
              >
                {clockContent}
              </GlassContainer>
            ) : (
              <PrismCard radius={14} style={{ height: 32 }}>
                {clockContent}
              </PrismCard>
            )}
          </View>
        </View>
      </View>

      {/* ---------- 周次横向选择（自动滚至当前周居中） ---------- */}
      <View style={styles.weekBarOuter}>
        {useGlassSurface ? (
          <GlassContainer radius={16} intensity={40} borderOpacity={0.2}>
            {weekBarContent}
          </GlassContainer>
        ) : (
          <PrismCard radius={AppCorner.md}>{weekBarContent}</PrismCard>
        )}
      </View>

      {/* ---------- 快捷工具胶囊条（待办 / 专注 / 对比 / 搜索统计 / 调休 / 导出壁纸） ---------- */}
      <View style={styles.quickToolsRow}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0, height: 34 }}
          contentContainerStyle={styles.quickToolsScroll}
        >
          <Pressable
            onPress={onOpenTaskSheet}
            accessibilityRole="button"
            style={[styles.quickToolPill, pillSurfaceStyle]}
          >
            <Ionicons
              name="checkbox-outline"
              size={13}
              color={colorScheme.destructive}
            />
            <Text
              style={[styles.quickToolLabel, { color: colorScheme.onSurface }]}
            >
              待办/考试
            </Text>
            {pendingTaskCount > 0 ? (
              <View
                style={[
                  styles.countBadge,
                  { backgroundColor: colorScheme.destructive },
                ]}
              >
                <Text style={styles.countBadgeText}>{pendingTaskCount}</Text>
              </View>
            ) : null}
          </Pressable>

          <StudyToolsPill
            schedule={schedule}
            pillStyle={pillSurfaceStyle}
            textColor={colorScheme.onSurface}
            onPress={() => onOpenStudyModal(null, "focus")}
          />

          <Pressable
            onPress={() => {
              selectHaptic();
              onOpenPeerCompare();
            }}
            accessibilityRole="button"
            style={[styles.quickToolPill, pillSurfaceStyle]}
          >
            <Ionicons
              name="people-outline"
              size={13}
              color={colorScheme.primary}
            />
            <Text
              style={[styles.quickToolLabel, { color: colorScheme.onSurface }]}
            >
              空课对比
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              selectHaptic();
              onOpenSearchStats();
            }}
            accessibilityRole="button"
            style={[styles.quickToolPill, pillSurfaceStyle]}
          >
            <Ionicons
              name="search-outline"
              size={13}
              color={colorScheme.primary}
            />
            <Text
              style={[styles.quickToolLabel, { color: colorScheme.onSurface }]}
            >
              搜索与统计
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              selectHaptic();
              onOpenHolidayShift();
            }}
            accessibilityRole="button"
            style={[styles.quickToolPill, pillSurfaceStyle]}
          >
            <Ionicons
              name="swap-horizontal-outline"
              size={13}
              color={colorScheme.warning}
            />
            <Text
              style={[styles.quickToolLabel, { color: colorScheme.onSurface }]}
            >
              节假日调休
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              selectHaptic();
              onOpenExport();
            }}
            accessibilityRole="button"
            style={[styles.quickToolPill, pillSurfaceStyle]}
          >
            <Ionicons
              name="share-outline"
              size={13}
              color={colorScheme.tertiary}
            />
            <Text
              style={[styles.quickToolLabel, { color: colorScheme.onSurface }]}
            >
              导出与壁纸
            </Text>
          </Pressable>
        </ScrollView>
      </View>

      {/* ---------- 番茄专注 / 短休迷你悬浮条（关闭学习弹窗后仍持续计时） ---------- */}
      <ScheduleFocusBanners
        courses={schedule.courses}
        isDark={isDark}
        studyModalOpen={studyModalOpen}
        onOpenStudyModal={onOpenStudyModal}
      />

      {/* ---------- 考试 / DDL 倒计时条（有未完成任务时显示，可折叠） ---------- */}
      {topTask && topCountdown ? (
        <View style={styles.bannerSlot}>
          {taskBannerCollapsed ? (
            <Pressable
              onPress={() => {
                selectHaptic();
                setTaskBannerCollapsed(false);
              }}
              style={[styles.quickToolPill, pillSurfaceStyle]}
            >
              <Ionicons
                name="alarm-outline"
                size={12}
                color={colorScheme.destructive}
              />
              <Text
                style={[
                  styles.collapsedTaskText,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                倒计时 · {upcomingTasks.length} 项待办
              </Text>
              <Ionicons
                name="chevron-down"
                size={12}
                color={colorScheme.onSurfaceVariant}
                style={{ marginLeft: 4 }}
              />
            </Pressable>
          ) : useGlassSurface ? (
            <GlassContainer radius={16} intensity={40} borderOpacity={0.22}>
              {taskBannerContent}
            </GlassContainer>
          ) : (
            <PrismCard radius={AppCorner.md}>{taskBannerContent}</PrismCard>
          )}
        </View>
      ) : null}
    </>
  );
});

const styles = StyleSheet.create({
  headerRoot: {
    paddingHorizontal: 16,
    paddingTop: 4,
  },
  noticeBanner: {
    marginBottom: 8,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  noticeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  noticeText: {
    flex: 1,
    fontSize: 12,
  },
  noticeActionBtn: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  noticeActionMuted: {
    fontSize: 12,
  },
  noticeActionPrimary: {
    fontSize: 12,
    fontWeight: "600",
  },
  noticeWarnText: {
    paddingBottom: 4,
    fontSize: 12,
  },
  holidayBanner: {
    marginBottom: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  holidayText: {
    flex: 1,
    fontSize: 12,
  },
  holidayUndoBtn: {
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  holidayUndoText: {
    fontSize: 12,
    fontWeight: "700",
  },
  iconHitPad: {
    padding: 4,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: 8,
  },
  schedulePickWrap: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    columnGap: 8,
  },
  schedulePickBtn: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    borderRadius: AppCorner.full,
    paddingVertical: 2,
    paddingRight: 6,
    flexShrink: 1,
  },
  schedulePickText: {
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.4,
    flexShrink: 1,
  },
  semesterBadge: {
    flexShrink: 0,
    borderRadius: AppCorner.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  semesterBadgeText: {
    fontSize: 10,
    fontWeight: "700",
  },
  topActionsRow: {
    flexShrink: 0,
    flexDirection: "row",
    alignItems: "center",
    columnGap: 8,
  },
  titleRow: {
    marginTop: 2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: 8,
  },
  titleCol: {
    flex: 1,
    minWidth: 0,
  },
  weekTitle: {
    fontWeight: "800",
    lineHeight: 29,
  },
  dateSub: {
    marginTop: 2,
    fontWeight: "500",
    lineHeight: 16,
  },
  rightControls: {
    flexShrink: 0,
    flexDirection: "row",
    alignItems: "center",
    columnGap: 6,
  },
  todayPill: {
    height: 32,
    minWidth: 32,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 14,
    paddingHorizontal: 10,
  },
  todayPillText: {
    fontSize: 11.5,
    fontWeight: "700",
  },
  switcherRow: {
    height: 32,
    flexDirection: "row",
    alignItems: "center",
    padding: 2,
  },
  switcherBtn: {
    height: "100%",
    width: 32,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 11,
  },
  clockBtn: {
    height: 32,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  clockText: {
    marginLeft: 4,
    fontSize: 11.5,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  secretDotsRow: {
    position: "absolute",
    left: 8,
    right: 8,
    bottom: 2,
    flexDirection: "row",
    justifyContent: "center",
    gap: 3,
  },
  secretDot: {
    width: 2.5,
    height: 2.5,
    borderRadius: 2,
  },
  weekBarOuter: {
    marginTop: 8,
    flexShrink: 0,
    paddingHorizontal: 16,
  },
  weekScrollContent: {
    paddingHorizontal: 6,
    paddingVertical: 5,
    gap: 6,
    alignItems: "center",
  },
  weekChip: {
    height: 28,
    minWidth: 34,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    paddingHorizontal: 6,
  },
  weekChipText: {
    fontSize: 12,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  quickToolsRow: {
    marginTop: 8,
    height: 34,
    flexShrink: 0,
  },
  quickToolsScroll: {
    paddingHorizontal: 16,
    gap: 8,
    alignItems: "center",
  },
  quickToolPill: {
    height: 34,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: AppCorner.full,
    paddingHorizontal: 12,
  },
  quickToolLabel: {
    marginLeft: 5,
    fontSize: 11.5,
    fontWeight: "600",
  },
  focusDot: {
    marginLeft: 5,
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  countBadge: {
    marginLeft: 5,
    borderRadius: AppCorner.full,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  countBadgeText: {
    fontSize: 9.5,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  bannerSlot: {
    marginTop: 8,
    flexShrink: 0,
    paddingHorizontal: 16,
  },
  focusDoneRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  focusDonePress: {
    marginHorizontal: 8,
    minWidth: 0,
    flex: 1,
  },
  focusDoneText: {
    fontSize: 11.5,
    fontWeight: "700",
  },
  collapsedTaskText: {
    marginLeft: 5,
    fontSize: 11,
    fontWeight: "600",
  },
  taskBannerRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  taskBannerPress: {
    minWidth: 0,
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  taskTypePill: {
    marginRight: 8,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  taskTypeText: {
    fontSize: 10,
    fontWeight: "700",
  },
  taskTitleText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "700",
  },
  taskCountdownPill: {
    marginLeft: 8,
    flexShrink: 0,
    borderRadius: AppCorner.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  taskCountdownText: {
    fontSize: 10,
    fontWeight: "700",
  },
  taskMoreText: {
    marginLeft: 6,
    fontSize: 10,
    fontWeight: "600",
  },
  taskCollapseBtn: {
    marginLeft: 6,
    padding: 4,
  },
});
