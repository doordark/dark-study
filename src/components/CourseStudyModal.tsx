import { Collapse } from "@/components/Collapse";
import { UNIFIED_SHEET_HEIGHT_RATIO } from "@/components/prism/PrismSheet";
import { useAnimationActive } from "@/hooks/useAnimationActive";
import Ionicons from "@expo/vector-icons/Ionicons";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  PrismTextField,
  usePrismNestedFill,
} from "@/components/prism";
import { WhaleAvatar } from "@/components/WhaleAvatar";
import {
  cancelFocusCompletionNotification,
  scheduleFocusCompletionNotification,
} from "@/services/courseReminders";
import { playSfx, type SfxId } from "@/services/soundEffects";
import {
  useStudyProgress,
  type FocusSessionCompletion,
} from "@/store/useStudyProgress";
import { rgba } from "@/theme/hct";
import { usePrismTheme } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import type { Course, Schedule } from "@/types";
import {
  selectHaptic,
  successHaptic,
  tapHaptic,
  warnHaptic,
} from "@/utils/haptics";
import {
  FOCUS_PRESET_MINUTES,
  SHORT_BREAK_MINUTES,
  computeAttendanceSummary,
  computeFocusRemainingSec,
  courseIdentityKey,
  formatFocusCountdown,
  getCourseFocusMinutes,
  getCourseSlotsByKey,
  getTodayFocusMinutes,
  listDistinctScheduleCourses,
  type ActiveFocusSession,
  type AttendanceRecord,
  type AttendanceStatus,
  type FocusSessionMode,
} from "@/utils/studyProgress";
import { toIsoDate } from "@/utils/time";

export interface CourseStudyModalProps {
  visible: boolean;
  onExited?: () => void;
  onClose: () => void;
  course: Course | null;
  schedule: Schedule;
  isDark?: boolean;
  initialTab?: "focus" | "attendance";
  onVisitFarm?: () => void;
}

type StudyTab = "focus" | "attendance";

const AMBIENT_CHIME_NOTES: readonly SfxId[] = [
  "star_note_1",
  "star_note_3",
  "star_note_5",
  "star_note_6",
];
const AMBIENT_CHIME_INTERVAL_MS = 45_000;
const FOCUS_GOAL_PRESETS = [30, 60, 90, 120] as const;
const FOCUS_DURATION_HINTS: Record<number, string> = {
  15: "轻度启动",
  25: "标准番茄",
  45: "深度沉浸",
};

export function CourseStudyModal(props: CourseStudyModalProps) {
  return (
    <PrismSheet
      fillHeight
      visible={props.visible}
      onExited={props.onExited}
      onClose={props.onClose}
      title="专注与考勤"
      maxHeightRatio={UNIFIED_SHEET_HEIGHT_RATIO}
    >
      <CourseStudyModalBody {...props} />
    </PrismSheet>
  );
}

function CourseStudyModalBody({
  visible,
  onClose: _onClose,
  course,
  schedule,
  initialTab = "focus",
}: CourseStudyModalProps) {
  const { isDark, colorScheme } = usePrismTheme();
  const blockSurface = usePrismNestedFill("block");
  const insetSurface = usePrismNestedFill("inset");

  const attendanceByCourse = useStudyProgress((s) => s.attendanceByCourse);
  const customAbsenceLimits = useStudyProgress((s) => s.customAbsenceLimits);
  const focusLogs = useStudyProgress((s) => s.focusLogs);
  const dailyFocusGoalMinutes = useStudyProgress(
    (s) => s.dailyFocusGoalMinutes,
  );
  const setDailyFocusGoalMinutes = useStudyProgress(
    (s) => s.setDailyFocusGoalMinutes,
  );
  const activeFocusSession = useStudyProgress((s) => s.activeFocusSession);
  const recordAttendance = useStudyProgress((s) => s.recordAttendance);
  const removeAttendanceRecord = useStudyProgress(
    (s) => s.removeAttendanceRecord,
  );
  const setCustomAbsenceLimit = useStudyProgress(
    (s) => s.setCustomAbsenceLimit,
  );
  const startFocusSession = useStudyProgress((s) => s.startFocusSession);
  const pauseFocusSession = useStudyProgress((s) => s.pauseFocusSession);
  const resumeFocusSession = useStudyProgress((s) => s.resumeFocusSession);
  const tickOrSyncFocusSession = useStudyProgress(
    (s) => s.tickOrSyncFocusSession,
  );
  const completeActiveFocusSession = useStudyProgress(
    (s) => s.completeActiveFocusSession,
  );
  const clearFocusSession = useStudyProgress((s) => s.clearFocusSession);
  const setFocusAmbient = useStudyProgress((s) => s.setFocusAmbient);
  const setFocusNotificationId = useStudyProgress(
    (s) => s.setFocusNotificationId,
  );

  const distinctCourses = useMemo(
    () => listDistinctScheduleCourses(schedule),
    [schedule],
  );

  const activeSessionCourseKey = activeFocusSession?.courseKey ?? null;
  const initialKey = useMemo(() => {
    if (course) return courseIdentityKey(course);
    if (activeSessionCourseKey) return activeSessionCourseKey;
    return distinctCourses[0]?.courseKey ?? "free-study::";
  }, [activeSessionCourseKey, course, distinctCourses]);

  const [tab, setTab] = useState<StudyTab>(initialTab);
  const [manualKey, setManualKey] = useState<string | null>(null);
  const selectedKey = manualKey ?? initialKey;

  const activeEntry = useMemo(() => {
    const matched = distinctCourses.find((item) => item.courseKey === selectedKey);
    if (matched) return matched;
    if (course && courseIdentityKey(course) === selectedKey) {
      return {
        courseKey: selectedKey,
        course,
        slots: getCourseSlotsByKey(schedule, selectedKey).length
          ? getCourseSlotsByKey(schedule, selectedKey)
          : [course],
      };
    }
    return distinctCourses[0] ?? null;
  }, [course, distinctCourses, schedule, selectedKey]);

  const activeCourseKey = activeEntry?.courseKey ?? "free-study::";
  const activeCourseName = activeEntry?.course.name ?? "自由自习";
  const activeCourseSlots = useMemo(
    () => activeEntry?.slots ?? [],
    [activeEntry],
  );

  /* ---------------- Tab 1: 学科番茄专注（持久化状态） ---------------- */
  const [draftMode, setDraftMode] = useState<FocusSessionMode>("focus");
  const [presetMin, setPresetMin] = useState<number>(25);
  const [draftAmbientOn, setDraftAmbientOn] = useState<boolean>(false);
  const [celebration, setCelebration] = useState<FocusSessionCompletion | null>(
    null,
  );
  const [clockNow, setClockNow] = useState<number>(() => Date.now());
  const ambientNoteIndexRef = useRef(0);

  const sessionMode: FocusSessionMode = activeFocusSession
    ? activeFocusSession.mode
    : draftMode;
  const running = activeFocusSession?.running ?? false;
  const hasStarted = Boolean(activeFocusSession);
  const ambientOn = activeFocusSession
    ? activeFocusSession.ambientOn
    : draftAmbientOn;
  const focusCourseKey = activeFocusSession
    ? activeFocusSession.courseKey
    : activeCourseKey;
  const focusCourseName = activeFocusSession
    ? activeFocusSession.courseName
    : activeCourseName;

  const totalSec = activeFocusSession
    ? Math.max(1, activeFocusSession.totalSec)
    : Math.max(
        1,
        (draftMode === "break" ? SHORT_BREAK_MINUTES : presetMin) * 60,
      );
  const remainingSec = activeFocusSession
    ? computeFocusRemainingSec(activeFocusSession, clockNow)
    : totalSec;
  const progressRatio = Math.min(
    1,
    Math.max(0, (totalSec - remainingSec) / totalSec),
  );

  const courseFocusMinutes = useMemo(
    () => getCourseFocusMinutes(focusLogs, focusCourseKey),
    [focusLogs, focusCourseKey],
  );
  const todayFocusMinutes = useMemo(
    () => getTodayFocusMinutes(focusLogs),
    [focusLogs],
  );
  const [goalEditorOpen, setGoalEditorOpen] = useState(false);
  const [goalInput, setGoalInput] = useState(() =>
    String(dailyFocusGoalMinutes),
  );
  const goalRatio = Math.min(
    1,
    dailyFocusGoalMinutes > 0 ? todayFocusMinutes / dailyFocusGoalMinutes : 0,
  );
  const goalReached = todayFocusMinutes >= dailyFocusGoalMinutes;

  const scheduleForSession = useCallback(
    async (session: ActiveFocusSession, prevNotifId?: string | null) => {
      if (prevNotifId) {
        await cancelFocusCompletionNotification(prevNotifId);
      }
      if (!session.running || !session.endAt) return;
      const mins = Math.max(1, Math.round(session.totalSec / 60));
      const title =
        session.mode === "break"
          ? "短休结束 · 准备回到学习"
          : `${session.courseName} 专注完成`;
      const body =
        session.mode === "break"
          ? `${mins} 分钟短休已结束，回来开启下一轮番茄钟吧！`
          : `已完成 ${mins} 分钟「${session.courseName}」专注，休息一下吧！`;
      const notifId = await scheduleFocusCompletionNotification(
        session.endAt,
        title,
        body,
      );
      if (!notifId) return;
      const latest = useStudyProgress.getState().activeFocusSession;
      if (latest && latest.id === session.id && latest.running) {
        setFocusNotificationId(session.id, notifId);
      } else {
        await cancelFocusCompletionNotification(notifId);
      }
    },
    [setFocusNotificationId],
  );

  const settleActiveSession = useCallback(
    (early = false) => {
      const current = useStudyProgress.getState().activeFocusSession;
      if (!current) return;
      const prevNotifId = current.notificationId;
      const result = completeActiveFocusSession({ early });
      if (!result) return;
      void cancelFocusCompletionNotification(prevNotifId);
      successHaptic();
      playSfx(
        result.mode === "break" ? "whale_ui_ripple" : "star_constellation",
        {
          volume: result.mode === "break" ? 0.45 : 0.56,
          ignoreCooldown: true,
          bypassToggle: true,
        },
      );
      setCelebration(result);
    },
    [completeActiveFocusSession],
  );

  const activeSessionId = activeFocusSession?.id ?? null;
  const foreground = useAnimationActive(visible);

  useEffect(() => {
    if (!foreground || !activeSessionId) return;
    const syncOnce = () => {
      const now = Date.now();
      setClockNow(now);
      const synced = tickOrSyncFocusSession(now);
      if (synced.completed) {
        settleActiveSession(false);
      }
    };
    const initTimer = setTimeout(syncOnce, 0);
    const interval = running ? setInterval(syncOnce, 500) : null;
    return () => {
      clearTimeout(initTimer);
      if (interval) clearInterval(interval);
    };
  }, [activeSessionId, foreground, running, settleActiveSession, tickOrSyncFocusSession]);

  useEffect(() => {
    if (!foreground || !running || !ambientOn) return;
    const timer = setInterval(() => {
      const note =
        AMBIENT_CHIME_NOTES[
          ambientNoteIndexRef.current % AMBIENT_CHIME_NOTES.length
        ];
      ambientNoteIndexRef.current += 1;
      playSfx(note, {
        volume: 0.2,
        ignoreCooldown: true,
        bypassToggle: true,
      });
    }, AMBIENT_CHIME_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [running, ambientOn, foreground]);

  const handleSelectMode = (nextMode: FocusSessionMode) => {
    if (hasStarted) return;
    selectHaptic();
    setDraftMode(nextMode);
    setCelebration(null);
  };

  const handleSelectPreset = (minutes: number) => {
    if (hasStarted) return;
    selectHaptic();
    setDraftMode("focus");
    setPresetMin(minutes);
    setCelebration(null);
  };

  const handleToggleAmbient = () => {
    selectHaptic();
    const next = !ambientOn;
    setDraftAmbientOn(next);
    if (activeFocusSession) {
      setFocusAmbient(next);
    }
    if (next) {
      playSfx("star_note_3", {
        volume: 0.26,
        ignoreCooldown: true,
        bypassToggle: true,
      });
    }
  };

  const handleToggleRun = () => {
    tapHaptic();
    setCelebration(null);
    if (activeFocusSession) {
      if (activeFocusSession.running) {
        const prevNotifId = activeFocusSession.notificationId;
        pauseFocusSession();
        void cancelFocusCompletionNotification(prevNotifId);
      } else {
        const resumed = resumeFocusSession();
        if (resumed) {
          setClockNow(Date.now());
          void scheduleForSession(resumed);
        }
      }
      return;
    }

    const durationMinutes =
      draftMode === "break" ? SHORT_BREAK_MINUTES : presetMin;
    const started = startFocusSession({
      mode: draftMode,
      course: activeEntry?.course ?? activeCourseKey,
      courseName: activeCourseName,
      durationMinutes,
      ambientOn: draftAmbientOn,
    });
    setClockNow(started.startedAt);
    if (started.ambientOn) {
      playSfx("star_note_1", {
        volume: 0.24,
        ignoreCooldown: true,
        bypassToggle: true,
      });
    }
    void scheduleForSession(started);
  };

  const handleStartShortBreak = () => {
    tapHaptic();
    const prev = clearFocusSession();
    setCelebration(null);
    setDraftMode("break");
    const started = startFocusSession({
      mode: "break",
      course: activeEntry?.course ?? activeCourseKey,
      courseName: activeCourseName,
      durationMinutes: SHORT_BREAK_MINUTES,
      ambientOn: draftAmbientOn,
    });
    setClockNow(started.startedAt);
    void scheduleForSession(started, prev?.notificationId);
  };

  const handleResetTimer = () => {
    selectHaptic();
    const prev = clearFocusSession();
    void cancelFocusCompletionNotification(prev?.notificationId);
    setCelebration(null);
  };

  const handleFinishEarly = () => {
    settleActiveSession(true);
  };

  /* ---------------- Tab 2: 考勤与缺勤预警 ---------------- */
  const records: AttendanceRecord[] = useMemo(
    () => attendanceByCourse[activeCourseKey] ?? [],
    [attendanceByCourse, activeCourseKey],
  );
  const customLimit = customAbsenceLimits[activeCourseKey];
  const attendanceSummary = useMemo(
    () => computeAttendanceSummary(activeCourseSlots, records, customLimit),
    [activeCourseSlots, records, customLimit],
  );
  const defaultRedline = useMemo(
    () => computeAttendanceSummary(activeCourseSlots, [], undefined).redline,
    [activeCourseSlots],
  );

  const todayIso = toIsoDate(new Date());
  const redlineRatio = Math.min(
    1,
    attendanceSummary.redline > 0
      ? attendanceSummary.absent / attendanceSummary.redline
      : 0,
  );

  const handleCheckIn = (status: AttendanceStatus) => {
    if (status === "absent") {
      warnHaptic();
    } else {
      successHaptic();
    }
    recordAttendance(activeEntry?.course ?? activeCourseKey, status, {
      courseName: activeCourseName,
      dateIso: todayIso,
    });
  };

  const handleStepRedline = (delta: number) => {
    selectHaptic();
    const next = Math.max(1, Math.min(60, attendanceSummary.redline + delta));
    setCustomAbsenceLimit(activeCourseKey, next);
  };

  const handleSaveCustomGoal = () => {
    const parsed = Number.parseInt(goalInput.trim(), 10);
    if (!Number.isFinite(parsed) || parsed < 10 || parsed > 600) {
      warnHaptic();
      return;
    }
    successHaptic();
    setDailyFocusGoalMinutes(parsed);
    setGoalInput(String(parsed));
    setGoalEditorOpen(false);
  };

  const statusMeta = useMemo(
    (): Record<
      AttendanceStatus,
      {
        label: string;
        shortLabel: string;
        icon: keyof typeof Ionicons.glyphMap;
        tint: string;
        bg: string;
      }
    > => ({
      present: {
        label: "出勤 ✓",
        shortLabel: "出勤",
        icon: "checkmark-circle",
        tint: colorScheme.success,
        bg: colorScheme.successContainer,
      },
      leave: {
        label: "请假",
        shortLabel: "请假",
        icon: "document-text-outline",
        tint: colorScheme.warning,
        bg: colorScheme.warningContainer,
      },
      absent: {
        label: "缺勤",
        shortLabel: "缺勤",
        icon: "close-circle",
        tint: colorScheme.destructive,
        bg: colorScheme.errorContainer,
      },
    }),
    [colorScheme],
  );

  const runButtonTint = running
    ? colorScheme.warning
    : sessionMode === "break"
      ? colorScheme.success
      : colorScheme.primary;
  const statusPillBg =
    running && sessionMode === "break"
      ? colorScheme.successContainer
      : running
        ? colorScheme.primaryContainer
        : colorScheme.warningContainer;
  const statusPillText =
    running && sessionMode === "break"
      ? colorScheme.onSuccessContainer
      : running
        ? colorScheme.onPrimaryContainer
        : colorScheme.onWarningContainer;

  return (
    <View style={styles.root}>
      <PrismSegmentedControl
        role="tab"
        size="sm"
        value={tab}
        onChange={setTab}
        style={styles.tabSegment}
        options={[
          { key: "focus" as StudyTab, label: "学科番茄专注", icon: "timer-outline" },
          {
            key: "attendance" as StudyTab,
            label: "考勤与缺勤预警",
            icon: "shield-checkmark-outline",
          },
        ]}
      />

      {distinctCourses.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.courseScroll}
          contentContainerStyle={styles.courseScrollContent}
        >
          {distinctCourses.map((item) => {
            const isSel =
              tab === "focus" && activeFocusSession
                ? item.courseKey === focusCourseKey
                : item.courseKey === activeCourseKey;
            const lockedByFocus = tab === "focus" && hasStarted;
            const itemSummary = computeAttendanceSummary(
              item.slots,
              attendanceByCourse[item.courseKey],
              customAbsenceLimits[item.courseKey],
            );
            return (
              <PrismChip
                key={item.courseKey}
                label={item.course.name}
                size="sm"
                selected={isSel}
                disabled={lockedByFocus}
                leading={
                  itemSummary.riskLevel !== "safe" ? (
                    <View
                      style={[
                        styles.riskDot,
                        {
                          backgroundColor: isSel
                            ? colorScheme.onPrimary
                            : itemSummary.riskLevel === "danger"
                              ? colorScheme.destructive
                              : colorScheme.warning,
                        },
                      ]}
                    />
                  ) : undefined
                }
                onPress={() => {
                  selectHaptic();
                  setManualKey(item.courseKey);
                  setCelebration(null);
                }}
              />
            );
          })}
        </ScrollView>
      ) : null}

      <ScrollView
        style={styles.bodyScroll}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.bodyScrollContent}
      >
        {tab === "focus" ? (
          <View style={styles.sectionGap}>
            {/* 今日专注与目标设定大卡 */}
            <PrismCard radius={AppCorner.listGroup} padding={16}>
              <View style={styles.goalHeaderRow}>
                <View style={styles.goalLeftCol}>
                  <View style={styles.goalLabelRow}>
                    <Text
                      style={[
                        styles.goalTitle,
                        { color: colorScheme.onSurfaceVariant },
                      ]}
                    >
                      今日专注
                    </Text>
                    {goalReached ? (
                      <View
                        style={[
                          styles.goalReachedPill,
                          { backgroundColor: colorScheme.successContainer },
                        ]}
                      >
                        <Text
                          style={[
                            styles.goalReachedText,
                            { color: colorScheme.onSuccessContainer },
                          ]}
                        >
                          已达成目标
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <View style={styles.goalMetricRow}>
                    <Text
                      style={[styles.goalBigValue, { color: colorScheme.onSurface }]}
                    >
                      {todayFocusMinutes}
                    </Text>
                    <Text
                      style={[
                        styles.goalUnit,
                        { color: colorScheme.onSurfaceVariant },
                      ]}
                    >
                      分钟 / 目标 {dailyFocusGoalMinutes} 分钟
                    </Text>
                  </View>
                </View>

                <PrismButton
                  label={goalEditorOpen ? "收起" : "设目标"}
                  icon={goalEditorOpen ? "chevron-up" : "flag-outline"}
                  variant="tonal"
                  size="compact"
                  onPress={() => {
                    selectHaptic();
                    setGoalInput(String(dailyFocusGoalMinutes));
                    setGoalEditorOpen((v) => !v);
                  }}
                />
              </View>

              <View
                style={[styles.goalTrack, { backgroundColor: insetSurface }]}
              >
                <View
                  style={[
                    styles.goalFill,
                    {
                      width: `${Math.round(goalRatio * 100)}%`,
                      backgroundColor: goalReached
                        ? colorScheme.success
                        : colorScheme.primary,
                    },
                  ]}
                />
              </View>

              <Collapse open={goalEditorOpen}>
                <View style={styles.goalEditorWrap}>
                  <View style={styles.goalChipsRow}>
                    {FOCUS_GOAL_PRESETS.map((mins) => (
                      <PrismChip
                        key={mins}
                        label={`${mins} 分钟`}
                        size="sm"
                        selected={dailyFocusGoalMinutes === mins}
                        onPress={() => {
                          selectHaptic();
                          setDailyFocusGoalMinutes(mins);
                          setGoalInput(String(mins));
                          setGoalEditorOpen(false);
                        }}
                      />
                    ))}
                  </View>
                  <View style={styles.goalCustomRow}>
                    <PrismTextField
                      compact
                      accessibilityLabel="自定义每日专注目标分钟数"
                      value={goalInput}
                      onChangeText={setGoalInput}
                      placeholder="输入目标分钟（10-600）"
                      keyboardType="number-pad"
                      maxLength={3}
                      style={styles.flexOne}
                    />
                    <PrismButton
                      label="保存目标"
                      size="compact"
                      onPress={handleSaveCustomGoal}
                    />
                  </View>
                </View>
              </Collapse>
            </PrismCard>

            <PrismCard radius={AppCorner.listGroup} padding={16}>
              <View style={styles.cardHeaderRow}>
                <View style={styles.cardHeaderLeft}>
                  <View style={styles.courseTitleRow}>
                    <Text
                      numberOfLines={1}
                      style={[styles.courseTitle, { color: colorScheme.onSurface }]}
                    >
                      {focusCourseName}
                    </Text>
                    {hasStarted ? (
                      <View
                        style={[
                          styles.statusBadge,
                          { backgroundColor: statusPillBg },
                        ]}
                      >
                        <Text
                          style={[
                            styles.statusBadgeText,
                            { color: statusPillText },
                          ]}
                        >
                          {running
                            ? sessionMode === "break"
                              ? "短休中"
                              : "专注中"
                            : "已暂停"}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text
                    style={[
                      styles.courseMeta,
                      { color: colorScheme.onSurfaceVariant },
                    ]}
                  >
                    {!activeFocusSession && activeEntry?.course.teacher
                      ? `${activeEntry.course.teacher} · `
                      : ""}
                    本学科累计专注 {courseFocusMinutes} 分钟
                  </Text>
                </View>

                {sessionMode === "break" ? (
                  <View
                    style={[
                      styles.rewardPill,
                      { backgroundColor: colorScheme.successContainer },
                    ]}
                  >
                    <Text
                      style={[
                        styles.rewardPillText,
                        { color: colorScheme.onSuccessContainer },
                      ]}
                    >
                      放松充能
                    </Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.modeSwitchRow}>
                <View
                  style={[styles.flexOne, hasStarted ? styles.dimmed : null]}
                  pointerEvents={hasStarted ? "none" : "auto"}
                >
                  <PrismSegmentedControl
                    size="sm"
                    value={sessionMode}
                    onChange={handleSelectMode}
                    options={[
                      {
                        key: "focus" as FocusSessionMode,
                        label: "专注番茄",
                        icon: "flame-outline",
                      },
                      {
                        key: "break" as FocusSessionMode,
                        label: "5分钟短休",
                        icon: "cafe-outline",
                      },
                    ]}
                  />
                </View>

                <PrismChip
                  label={ambientOn ? "轻音开" : "轻音关"}
                  icon={ambientOn ? "musical-notes" : "volume-mute-outline"}
                  size="sm"
                  selected={ambientOn}
                  onPress={handleToggleAmbient}
                />
              </View>

              <View style={styles.clockBlock}>
                <Text
                  style={[styles.clockText, { color: colorScheme.onSurface }]}
                >
                  {formatFocusCountdown(remainingSec)}
                </Text>
                <Text
                  style={[
                    styles.clockHint,
                    { color: colorScheme.onSurfaceVariant },
                  ]}
                >
                  {sessionMode === "break"
                    ? running
                      ? "短休进行中 · 关闭弹窗也会继续计时并在结束时提醒"
                      : hasStarted
                        ? "短休已暂停 · 可继续休息或提前结束"
                        : "5 分钟短休 · 眺望远方、舒展肩颈再投入下一轮"
                    : running
                      ? "专注进行中 · 关闭弹窗或切后台仍精准计时"
                      : hasStarted
                        ? "已暂停 · 关闭弹窗会保留进度，可继续专注或提前结算"
                        : `选择番茄时长，专注 ${presetMin} 分钟开启高效学习`}
                </Text>

                <View
                  style={[
                    styles.progressTrack,
                    { backgroundColor: insetSurface },
                  ]}
                >
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${Math.round(progressRatio * 100)}%`,
                        backgroundColor:
                          sessionMode === "break"
                            ? colorScheme.success
                            : colorScheme.primary,
                      },
                    ]}
                  />
                </View>
              </View>

              {sessionMode === "focus" ? (
                <View style={styles.presetGrid}>
                  {FOCUS_PRESET_MINUTES.map((mins) => {
                    const selected =
                      (activeFocusSession
                        ? Math.round(activeFocusSession.totalSec / 60)
                        : presetMin) === mins;
                    return (
                      <PrismCard
                        key={mins}
                        radius={AppCorner.md}
                        padding={10}
                        isSelected={selected}
                        fillsSelection
                        disabled={hasStarted}
                        haptic
                        onPress={() => handleSelectPreset(mins)}
                        style={[
                          styles.flexOne,
                          hasStarted && !selected ? styles.dimmed : null,
                        ]}
                        contentStyle={styles.presetCardInner}
                      >
                        <Text
                          style={[
                            styles.presetTitle,
                            {
                              color: selected
                                ? colorScheme.onPrimary
                                : colorScheme.onSurface,
                            },
                          ]}
                        >
                          {mins} 分钟
                        </Text>
                        <Text
                          style={[
                            styles.presetSub,
                            {
                              color: selected
                                ? rgba(colorScheme.onPrimary, 0.86)
                                : colorScheme.onSurfaceVariant,
                            },
                          ]}
                        >
                          {FOCUS_DURATION_HINTS[mins] ?? "专注计时"}
                        </Text>
                      </PrismCard>
                    );
                  })}
                </View>
              ) : null}

              <View style={styles.controlActions}>
                <PrismButton
                  label={
                    running
                      ? "暂停"
                      : hasStarted
                        ? sessionMode === "break"
                          ? "继续短休"
                          : "继续专注"
                        : sessionMode === "break"
                          ? "开始 5 分钟短休"
                          : "开始专注"
                  }
                  icon={running ? "pause" : "play"}
                  variant="filled"
                  size="md"
                  tintColor={runButtonTint}
                  onPress={handleToggleRun}
                  style={styles.flexOne}
                />

                {hasStarted ? (
                  <>
                    <PrismButton
                      label={sessionMode === "break" ? "结束短休" : "提前结算"}
                      icon="checkmark-done"
                      variant="tonal"
                      size="md"
                      tintColor={colorScheme.success}
                      onPress={handleFinishEarly}
                    />
                    <Pressable
                      onPress={handleResetTimer}
                      accessibilityRole="button"
                      accessibilityLabel="重置计时"
                      style={[
                        styles.iconResetBtn,
                        { backgroundColor: blockSurface },
                      ]}
                    >
                      <Ionicons
                        name="refresh"
                        size={17}
                        color={colorScheme.onSurfaceVariant}
                      />
                    </Pressable>
                  </>
                ) : null}
              </View>
            </PrismCard>

            {celebration ? (
              <PrismCard
                radius={AppCorner.listGroup}
                padding={16}
                fill={rgba(colorScheme.success, isDark ? 0.16 : 0.1)}
              >
                {celebration.mode === "focus" ? (
                  <>
                    <View style={styles.celebrateRow}>
                      <View
                        style={[
                          styles.celebrateIcon,
                          { backgroundColor: colorScheme.successContainer },
                        ]}
                      >
                        <Ionicons
                          name="sparkles"
                          size={20}
                          color={colorScheme.success}
                        />
                      </View>
                      <View style={styles.celebrateTextCol}>
                        <Text
                          style={[
                            styles.celebrateTitle,
                            { color: colorScheme.onSuccessContainer },
                          ]}
                        >
                          已完成 {celebration.minutes} 分钟「{celebration.courseName}」专注！
                        </Text>
                        <Text
                          style={[
                            styles.celebrateSub,
                            { color: colorScheme.onSurfaceVariant },
                          ]}
                        >
                          今日累计专注 {todayFocusMinutes} / 目标 {dailyFocusGoalMinutes} 分钟
                        </Text>
                      </View>
                    </View>
                    <View style={styles.celebrateActions}>
                      <PrismButton
                        label="5分钟短休"
                        icon="cafe-outline"
                        variant="tonal"
                        size="section"
                        tintColor={colorScheme.primary}
                        onPress={handleStartShortBreak}
                        style={styles.flexOne}
                      />
                      <PrismButton
                        label="继续专注"
                        variant="filled"
                        size="section"
                        onPress={() => {
                          selectHaptic();
                          setCelebration(null);
                        }}
                        style={styles.flexOne}
                      />
                    </View>
                  </>
                ) : (
                  <>
                    <View style={styles.celebrateRow}>
                      <View
                        style={[
                          styles.celebrateIcon,
                          { backgroundColor: colorScheme.primaryContainer },
                        ]}
                      >
                        <Ionicons
                          name="cafe-outline"
                          size={20}
                          color={colorScheme.primary}
                        />
                      </View>
                      <View style={styles.celebrateTextCol}>
                        <Text
                          style={[
                            styles.celebrateTitle,
                            { color: colorScheme.onSurface },
                          ]}
                        >
                          短休完成 · 精力已充能！
                        </Text>
                        <Text
                          style={[
                            styles.celebrateSub,
                            { color: colorScheme.onSurfaceVariant },
                          ]}
                        >
                          已放松 {celebration.minutes} 分钟，准备开启下一轮「
                          {celebration.courseName}」专注吧
                        </Text>
                      </View>
                    </View>
                    <View style={styles.celebrateActions}>
                      <PrismButton
                        label="回到番茄专注"
                        variant="filled"
                        size="section"
                        onPress={() => {
                          selectHaptic();
                          setDraftMode("focus");
                          setCelebration(null);
                        }}
                        style={styles.flexOne}
                      />
                    </View>
                  </>
                )}
              </PrismCard>
            ) : null}
          </View>
        ) : (
          <View style={styles.sectionGap}>
            {attendanceSummary.riskLevel !== "safe" ? (
              <PrismCard
                radius={AppCorner.listGroup}
                padding={14}
                fill={
                  attendanceSummary.riskLevel === "danger"
                    ? colorScheme.errorContainer
                    : colorScheme.warningContainer
                }
                contentStyle={styles.riskBannerInner}
              >
                <WhaleAvatar size={38} variant="dock" />
                <View style={styles.riskTextCol}>
                  <Text
                    style={[
                      styles.riskTitle,
                      {
                        color:
                          attendanceSummary.riskLevel === "danger"
                            ? colorScheme.onErrorContainer
                            : colorScheme.onWarningContainer,
                      },
                    ]}
                  >
                    {attendanceSummary.riskLevel === "danger"
                      ? "大肥鱼紧急警报 · 已触发考勤红线！"
                      : "大肥鱼考勤提醒 · 即将触及红线"}
                  </Text>
                  <Text
                    style={[
                      styles.riskBody,
                      {
                        color:
                          attendanceSummary.riskLevel === "danger"
                            ? colorScheme.onErrorContainer
                            : colorScheme.onWarningContainer,
                      },
                    ]}
                  >
                    {attendanceSummary.riskLevel === "danger"
                      ? `「${activeCourseName}」已缺勤 ${attendanceSummary.absent} 次（红线 ${attendanceSummary.redline} 次），可能影响平时分或考试资格，下次务必到课并及时与老师沟通！`
                      : `「${activeCourseName}」已缺勤 ${attendanceSummary.absent} 次，距离红线（${attendanceSummary.redline} 次）仅剩 1 次余量，千万别再漏签啦！`}
                  </Text>
                </View>
              </PrismCard>
            ) : null}

            <PrismCard radius={AppCorner.listGroup} padding={16}>
              <View style={styles.cardHeaderRow}>
                <View style={styles.cardHeaderLeft}>
                  <Text
                    numberOfLines={1}
                    style={[styles.courseTitle, { color: colorScheme.onSurface }]}
                  >
                    {activeCourseName}
                  </Text>
                  <Text
                    style={[
                      styles.courseMeta,
                      { color: colorScheme.onSurfaceVariant },
                    ]}
                  >
                    出勤 {attendanceSummary.present} · 请假{" "}
                    {attendanceSummary.leave} · 预计总课次{" "}
                    {attendanceSummary.totalExpected}
                  </Text>
                </View>
                <View
                  style={[
                    styles.rewardPill,
                    {
                      backgroundColor:
                        attendanceSummary.riskLevel === "danger"
                          ? colorScheme.errorContainer
                          : attendanceSummary.riskLevel === "warn"
                            ? colorScheme.warningContainer
                            : colorScheme.successContainer,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.rewardPillText,
                      {
                        color:
                          attendanceSummary.riskLevel === "danger"
                            ? colorScheme.onErrorContainer
                            : attendanceSummary.riskLevel === "warn"
                              ? colorScheme.onWarningContainer
                              : colorScheme.onSuccessContainer,
                      },
                    ]}
                  >
                    {attendanceSummary.riskLevel === "danger"
                      ? "已触红线"
                      : attendanceSummary.riskLevel === "warn"
                        ? "剩余 1 次"
                        : `还可缺 ${attendanceSummary.remainingBeforeRedline} 次`}
                  </Text>
                </View>
              </View>

              <View style={styles.redlineMetaRow}>
                <Text
                  style={[styles.redlineCount, { color: colorScheme.onSurface }]}
                >
                  已缺勤 {attendanceSummary.absent} / 红线{" "}
                  {attendanceSummary.redline} 次
                </Text>
                <Text
                  style={[
                    styles.redlineDefault,
                    { color: colorScheme.onSurfaceVariant },
                  ]}
                >
                  默认 1/3 规则：{defaultRedline} 次
                </Text>
              </View>

              <View
                style={[styles.progressTrack, { backgroundColor: insetSurface }]}
              >
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${Math.round(redlineRatio * 100)}%`,
                      backgroundColor:
                        attendanceSummary.riskLevel === "danger"
                          ? colorScheme.destructive
                          : attendanceSummary.riskLevel === "warn"
                            ? colorScheme.warning
                            : colorScheme.success,
                    },
                  ]}
                />
              </View>

              <View
                style={[styles.stepperBox, { backgroundColor: blockSurface }]}
              >
                <View>
                  <Text
                    style={[
                      styles.stepperTitle,
                      { color: colorScheme.onSurface },
                    ]}
                  >
                    自定义缺勤红线
                  </Text>
                  <Text
                    style={[
                      styles.stepperSub,
                      { color: colorScheme.onSurfaceVariant },
                    ]}
                  >
                    按老师要求手动调整上限
                  </Text>
                </View>
                <View style={styles.stepperControls}>
                  {customLimit !== undefined ? (
                    <PrismChip
                      label="恢复默认"
                      size="sm"
                      onPress={() => {
                        selectHaptic();
                        setCustomAbsenceLimit(activeCourseKey, null);
                      }}
                    />
                  ) : null}
                  <Pressable
                    onPress={() => handleStepRedline(-1)}
                    disabled={attendanceSummary.redline <= 1}
                    accessibilityRole="button"
                    accessibilityLabel="减少缺勤红线"
                    style={[
                      styles.stepBtn,
                      { backgroundColor: insetSurface },
                      attendanceSummary.redline <= 1 ? styles.dimmed : null,
                    ]}
                  >
                    <Ionicons
                      name="remove"
                      size={15}
                      color={colorScheme.onSurface}
                    />
                  </Pressable>
                  <Text
                    style={[
                      styles.stepperVal,
                      { color: colorScheme.onSurface },
                    ]}
                  >
                    {attendanceSummary.redline}
                  </Text>
                  <Pressable
                    onPress={() => handleStepRedline(1)}
                    accessibilityRole="button"
                    accessibilityLabel="增加缺勤红线"
                    style={[styles.stepBtn, { backgroundColor: insetSurface }]}
                  >
                    <Ionicons
                      name="add"
                      size={15}
                      color={colorScheme.onSurface}
                    />
                  </Pressable>
                </View>
              </View>
            </PrismCard>

            <PrismCard radius={AppCorner.listGroup} padding={14}>
              <Text
                style={[styles.blockTitle, { color: colorScheme.onSurface }]}
              >
                今日打卡（{todayIso}）
              </Text>
              <View style={styles.checkInRow}>
                {(["present", "leave", "absent"] as const).map((status) => {
                  const meta = statusMeta[status];
                  return (
                    <PrismCard
                      key={status}
                      radius={AppCorner.md}
                      padding={10}
                      haptic
                      fill={meta.bg}
                      onPress={() => handleCheckIn(status)}
                      style={styles.flexOne}
                      contentStyle={styles.checkInBtnInner}
                    >
                      <Ionicons name={meta.icon} size={15} color={meta.tint} />
                      <Text style={[styles.checkInLabel, { color: meta.tint }]}>
                        {meta.label}
                      </Text>
                    </PrismCard>
                  );
                })}
              </View>
            </PrismCard>

            <PrismCard radius={AppCorner.listGroup} padding={14}>
              <Text
                style={[styles.blockTitle, { color: colorScheme.onSurface }]}
              >
                近期打卡记录（{records.length}）
              </Text>
              {records.length === 0 ? (
                <View style={styles.emptyRecords}>
                  <Ionicons
                    name="calendar-outline"
                    size={22}
                    color={colorScheme.onSurfaceVariant}
                  />
                  <Text
                    style={[
                      styles.emptyRecordsText,
                      { color: colorScheme.onSurfaceVariant },
                    ]}
                  >
                    还没有这门课的打卡记录，点上方按钮即可一键记录
                  </Text>
                </View>
              ) : (
                <View style={styles.recordsList}>
                  {records.slice(0, 30).map((rec) => {
                    const meta = statusMeta[rec.status];
                    return (
                      <View
                        key={rec.id}
                        style={[
                          styles.recordRow,
                          { backgroundColor: blockSurface },
                        ]}
                      >
                        <View style={styles.recordLeft}>
                          <View
                            style={[
                              styles.recordBadge,
                              { backgroundColor: meta.bg },
                            ]}
                          >
                            <Text
                              style={[
                                styles.recordBadgeText,
                                { color: meta.tint },
                              ]}
                            >
                              {meta.shortLabel}
                            </Text>
                          </View>
                          <Text
                            style={[
                              styles.recordDate,
                              { color: colorScheme.onSurface },
                            ]}
                          >
                            {rec.dateIso}
                          </Text>
                          {rec.note ? (
                            <Text
                              numberOfLines={1}
                              style={[
                                styles.recordNote,
                                { color: colorScheme.onSurfaceVariant },
                              ]}
                            >
                              {rec.note}
                            </Text>
                          ) : null}
                        </View>
                        <Pressable
                          onPress={() => {
                            selectHaptic();
                            removeAttendanceRecord(activeCourseKey, rec.id);
                          }}
                          accessibilityRole="button"
                          accessibilityLabel={`删除 ${rec.dateIso} 记录`}
                          hitSlop={8}
                          style={[
                            styles.deleteBtn,
                            { backgroundColor: insetSurface },
                          ]}
                        >
                          <Ionicons
                            name="trash-outline"
                            size={13.5}
                            color={colorScheme.onSurfaceVariant}
                          />
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
              )}
            </PrismCard>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  goalHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  goalLeftCol: {
    flex: 1,
    minWidth: 0,
  },
  goalLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  goalTitle: {
    fontSize: 12.5,
    fontWeight: "700",
  },
  goalReachedPill: {
    borderRadius: AppCorner.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  goalReachedText: {
    fontSize: 10.5,
    fontWeight: "700",
  },
  goalMetricRow: {
    marginTop: 4,
    flexDirection: "row",
    alignItems: "baseline",
    gap: 6,
  },
  goalBigValue: {
    fontSize: 30,
    fontWeight: "900",
    fontVariant: ["tabular-nums"],
  },
  goalUnit: {
    fontSize: 12.5,
    fontWeight: "600",
  },
  goalTrack: {
    marginTop: 12,
    height: 8,
    width: "100%",
    borderRadius: AppCorner.full,
    overflow: "hidden",
  },
  goalFill: {
    height: "100%",
    borderRadius: AppCorner.full,
  },
  goalEditorWrap: {
    marginTop: 12,
    gap: 10,
  },
  goalChipsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  goalCustomRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  tabSegment: {
    marginHorizontal: 20,
    marginBottom: 10,
  },
  courseScroll: {
    flexGrow: 0,
    marginBottom: 10,
  },
  courseScrollContent: {
    paddingHorizontal: 20,
    gap: 6,
  },
  riskDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  bodyScroll: {
    flex: 1,
    paddingHorizontal: 20,
  },
  bodyScrollContent: {
    paddingBottom: 20,
  },
  sectionGap: {
    gap: 12,
  },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  cardHeaderLeft: {
    flex: 1,
    minWidth: 0,
  },
  courseTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  courseTitle: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: "800",
  },
  statusBadge: {
    borderRadius: AppCorner.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: "700",
  },
  courseMeta: {
    marginTop: 2,
    fontSize: 11,
  },
  rewardPill: {
    borderRadius: AppCorner.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  rewardPillText: {
    fontSize: 10.5,
    fontWeight: "700",
  },
  modeSwitchRow: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  flexOne: {
    flex: 1,
  },
  dimmed: {
    opacity: 0.45,
  },
  clockBlock: {
    marginTop: 14,
    alignItems: "center",
    paddingVertical: 6,
  },
  clockText: {
    fontSize: 46,
    fontWeight: "900",
    letterSpacing: 3,
    fontVariant: ["tabular-nums"],
  },
  clockHint: {
    marginTop: 4,
    textAlign: "center",
    fontSize: 11.5,
    fontWeight: "500",
  },
  progressTrack: {
    marginTop: 14,
    height: 9,
    width: "100%",
    overflow: "hidden",
    borderRadius: AppCorner.full,
  },
  progressFill: {
    height: "100%",
    borderRadius: AppCorner.full,
  },
  presetGrid: {
    marginTop: 12,
    flexDirection: "row",
    gap: 8,
  },
  presetCardInner: {
    alignItems: "center",
  },
  presetTitle: {
    fontSize: 13,
    fontWeight: "700",
  },
  presetSub: {
    marginTop: 2,
    fontSize: 10,
  },
  controlActions: {
    marginTop: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  iconResetBtn: {
    width: 44,
    height: 44,
    borderRadius: AppCorner.md,
    alignItems: "center",
    justifyContent: "center",
  },
  celebrateRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  celebrateIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  celebrateTextCol: {
    marginLeft: 12,
    flex: 1,
  },
  celebrateTitle: {
    fontSize: 14,
    fontWeight: "800",
  },
  celebrateSub: {
    marginTop: 2,
    fontSize: 11,
  },
  celebrateActions: {
    marginTop: 12,
    flexDirection: "row",
    gap: 8,
  },
  loopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  loopTextCol: {
    flex: 1,
  },
  loopTitle: {
    fontSize: 12.5,
    fontWeight: "700",
  },
  loopSub: {
    marginTop: 2,
    fontSize: 11,
    lineHeight: 16,
  },
  riskBannerInner: {
    flexDirection: "row",
    alignItems: "center",
  },
  riskTextCol: {
    marginLeft: 12,
    flex: 1,
  },
  riskTitle: {
    fontSize: 12.5,
    fontWeight: "800",
  },
  riskBody: {
    marginTop: 2,
    fontSize: 11,
    lineHeight: 16,
  },
  redlineMetaRow: {
    marginTop: 12,
    marginBottom: 6,
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
  },
  redlineCount: {
    fontSize: 13,
    fontWeight: "700",
  },
  redlineDefault: {
    fontSize: 10.5,
  },
  stepperBox: {
    marginTop: 14,
    borderRadius: AppCorner.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  stepperTitle: {
    fontSize: 12,
    fontWeight: "600",
  },
  stepperSub: {
    marginTop: 1,
    fontSize: 10,
  },
  stepperControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  stepBtn: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  stepperVal: {
    minWidth: 24,
    textAlign: "center",
    fontSize: 13,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  blockTitle: {
    marginBottom: 10,
    fontSize: 12.5,
    fontWeight: "700",
  },
  checkInRow: {
    flexDirection: "row",
    gap: 8,
  },
  checkInBtnInner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  checkInLabel: {
    fontSize: 12.5,
    fontWeight: "700",
  },
  emptyRecords: {
    alignItems: "center",
    paddingVertical: 18,
  },
  emptyRecordsText: {
    marginTop: 6,
    fontSize: 11.5,
    textAlign: "center",
  },
  recordsList: {
    gap: 8,
  },
  recordRow: {
    borderRadius: AppCorner.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  recordLeft: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    minWidth: 0,
  },
  recordBadge: {
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  recordBadgeText: {
    fontSize: 10.5,
    fontWeight: "700",
  },
  recordDate: {
    marginLeft: 10,
    fontSize: 12,
    fontWeight: "600",
  },
  recordNote: {
    marginLeft: 8,
    maxWidth: 120,
    fontSize: 11,
  },
  deleteBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
});
