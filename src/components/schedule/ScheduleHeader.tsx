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
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  FadeIn,
  FadeOut,
  useReducedMotion,
} from "react-native-reanimated";

import { FocusMiniBanner } from "@/components/FocusMiniBanner";
import { PrismCard } from "@/components/prism";
import { PrismPill } from "@/components/prism/PrismPill";
import { PrismSelectionTrack } from "@/components/prism/PrismSelectionTrack";
import {
  undoSchedulePreview,
  useLastScheduleChange,
  type ScheduleChange,
} from "@/services/assistantSchedule";
import { useStore } from "@/store/useStore";
import {
  useStudyProgress,
  type FocusSessionCompletion,
} from "@/store/useStudyProgress";
import { rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import type { Course, Schedule } from "@/types";
import {
  TASK_TYPES,
  formatTaskCountdown,
  getUpcomingTasks,
} from "@/utils/courseTasks";
import { selectHaptic } from "@/utils/haptics";
import { courseIdentityKey } from "@/utils/studyProgress";

export type ScheduleViewMode = "day" | "week";

const SCHEDULE_MODES = ["day", "week"] as const;
const WEEK_ITEM_WIDTH = 34;
const WEEK_ITEM_GAP = 6;
const WEEK_TRACK_PADDING = 6;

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
  const { colorScheme } = usePrismTheme();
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
          <PrismCard radius={AppCorner.md}>{doneInner}</PrismCard>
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
}: ScheduleHeaderProps) {
  const { colorScheme, liquidGlassMode } = usePrismTheme();
  const reducedMotion = useReducedMotion();
  const allowControlFade = !reducedMotion && liquidGlassMode === "none";
  const { width: winW, fontScale } = useWindowDimensions();
  const weekScrollRef = useRef<ScrollViewInstance>(null);
  const weekScrollGesture = useMemo(() => Gesture.Native(), []);
  const [taskBannerCollapsed, setTaskBannerCollapsed] = useState(false);
  const courseTasks = useStore((s) => s.courseTasks);

  const weekTitleSize = useScaledFont(22);
  const dateSubSize = useScaledFont(11.5);
  // With large text, place the controls on their own line for both date states.
  const stackedHeader = winW < 356 + Math.max(0, weekTitleSize * fontScale / 22 - 1) * 180;

  const upcomingTasks = useMemo(
    () => getUpcomingTasks(courseTasks, nowMs, 5),
    [courseTasks, nowMs],
  );

  /** 横向周次条自动滚到当前选中周居中 */
  useEffect(() => {
    const viewportW = Math.max(0, winW - 32);
    const center = (activeWeek - 1) * (WEEK_ITEM_WIDTH + WEEK_ITEM_GAP) + WEEK_TRACK_PADDING + WEEK_ITEM_WIDTH / 2;
    const x = Math.max(0, center - viewportW / 2);
    const id = setTimeout(() => {
      weekScrollRef.current?.scrollTo({ x, animated: !reducedMotion });
    }, 40);
    return () => clearTimeout(id);
  }, [activeWeek, winW, reducedMotion]);

  const topTask = upcomingTasks.length > 0 ? upcomingTasks[0] : null;
  const topCountdown = topTask ? formatTaskCountdown(topTask.dueAt, nowMs) : null;

  const viewSwitcherContent = (
    <PrismPill style={styles.switcherPill}>
      <PrismSelectionTrack
        selectedIndex={mode === "day" ? 0 : 1}
        itemWidth={30}
        insetX={4.5}
        insetY={4.5}
        radius={AppCorner.full}
        style={styles.switcherRow}
        draggable
        onSelect={(index) => onChangeMode(SCHEDULE_MODES[index])}
        options={SCHEDULE_MODES.map((key) => ({
          label: key === "day" ? "日视图" : "周视图",
          onLongPress: onAfterHoursPermission,
          delayLongPress: 1400,
          content: (
            <Ionicons
              name={key === "day" ? "today" : "grid"}
              size={14}
              color={mode === key ? colorScheme.primary : colorScheme.onSurfaceVariant}
            />
          ),
        }))}
      />
    </PrismPill>
  );

  const clockContent = (
    <PrismPill
      onPress={onClockTap}
      accessibilityLabel={clockText}
      contentStyle={[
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
    </PrismPill>
  );

  const weekBarContent = (
    <GestureDetector gesture={weekScrollGesture}>
      <ScrollView
        ref={weekScrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.weekScroll}
        contentContainerStyle={styles.weekScrollContent}
      >
        <PrismSelectionTrack
          selectedIndex={activeWeek - 1}
          markedIndex={currentRealWeek == null ? undefined : currentRealWeek - 1}
          itemWidth={WEEK_ITEM_WIDTH}
          gap={WEEK_ITEM_GAP}
          insetX={1}
          style={styles.weekTrack}
          draggable
          scrollGesture={weekScrollGesture}
          onSelect={(index) => onSelectWeek(index + 1)}
          options={Array.from({ length: totalWeeks }, (_, index) => {
            const week = index + 1;
            return {
              label: `第 ${week} 周`,
              content: (
                <Text style={[styles.weekChipText, {
                  color: week === activeWeek || week === currentRealWeek
                    ? colorScheme.primary
                    : colorScheme.onSurfaceVariant,
                }]}>
                  {week}
                </Text>
              ),
            };
          })}
        />
      </ScrollView>
    </GestureDetector>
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

        {/* 课表名称 + 学期外状态标签 */}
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
        </View>

        <View style={[styles.titleRow, stackedHeader && styles.stackedTitleRow]}>
          <Pressable
            onLongPress={onWeekTitleLongPress}
            delayLongPress={800}
            style={[styles.weekDateRow, stackedHeader && styles.stackedWeekDateRow]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.weekTitle,
                { fontSize: weekTitleSize, color: colorScheme.onSurface },
              ]}
            >
              第 {activeWeek} 周
            </Text>
            <Text
              numberOfLines={1}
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
          <View style={[styles.rightControls, stackedHeader && styles.stackedRightControls]}>
            <View style={styles.todaySlot}>
              {showBackToToday ? (
                <Animated.View
                  entering={allowControlFade ? FadeIn.duration(160) : undefined}
                  exiting={allowControlFade ? FadeOut.duration(140) : undefined}
                >
                  <PrismPill
                    onPress={onJumpToToday}
                    accessibilityLabel="回到今天"
                    contentStyle={styles.todayPill}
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
                  </PrismPill>
                </Animated.View>
              ) : null}
            </View>

            {/* 视图切换 */}
            {viewSwitcherContent}

            {/* 时钟 */}
            {clockContent}
          </View>
        </View>
      </View>

      {/* ---------- 周次横向选择（自动滚至当前周居中） ---------- */}
      <View style={styles.weekBarOuter}>
        <PrismPill>{weekBarContent}</PrismPill>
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
            <PrismCard
              radius={17}
              onPress={() => {
                selectHaptic();
                setTaskBannerCollapsed(false);
              }}
              style={styles.quickToolCard}
              contentStyle={styles.quickToolPill}
              accessibilityRole="button"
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
            </PrismCard>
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
    flexShrink: 1,
    borderRadius: AppCorner.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  semesterBadgeText: {
    fontSize: 10,
    fontWeight: "700",
  },
  titleRow: {
    marginTop: 2,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 32,
  },
  stackedTitleRow: {
    flexDirection: "column",
    alignItems: "stretch",
  },
  weekDateRow: {
    flexDirection: "row",
    alignItems: "baseline",
    flex: 1,
    minWidth: 0,
    gap: 5,
  },
  stackedWeekDateRow: {
    flex: 0,
  },
  weekTitle: {
    flexShrink: 0,
    fontWeight: "800",
  },
  dateSub: {
    flexShrink: 1,
    fontWeight: "500",
  },
  rightControls: {
    flexShrink: 0,
    flexDirection: "row",
    alignItems: "center",
    columnGap: 4,
  },
  stackedRightControls: {
    alignSelf: "flex-end",
  },
  todaySlot: {
    width: 28,
    minHeight: 32,
  },
  todayPill: {
    minHeight: 32,
    width: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  todayPillText: {
    fontSize: 11.5,
    fontWeight: "700",
  },
  switcherPill: { paddingHorizontal: 2 },
  switcherRow: {
    height: 32,
  },
  clockBtn: {
    minHeight: 32,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  clockText: {
    marginLeft: 3,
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
  weekScroll: { flexGrow: 0, borderRadius: AppCorner.full, overflow: "hidden" },
  weekScrollContent: { paddingHorizontal: WEEK_TRACK_PADDING, paddingVertical: 3 },
  weekTrack: { height: 32 },
  weekChipText: {
    fontSize: 12,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  quickToolCard: {
    alignSelf: "flex-start",
  },
  quickToolPill: {
    height: 34,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: AppCorner.full,
    paddingHorizontal: 12,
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
