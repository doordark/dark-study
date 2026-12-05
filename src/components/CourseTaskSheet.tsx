import { Collapse } from "@/components/Collapse";
import { UNIFIED_SHEET_HEIGHT_RATIO } from "@/components/prism/PrismSheet";
import Ionicons from "@expo/vector-icons/Ionicons";
import React, { useMemo, useState } from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import {
  prismAlert,
  PrismButton,
  PrismCard,
  PrismChip,
  PrismDatePickerSheet,
  PrismSegmentedControl,
  PrismSheet,
  PrismTimePickerSheet,
  SelectionBadge,
  usePrismNestedFill,
} from "@/components/prism";
import { useForegroundClock } from "@/hooks/useForegroundClock";
import { ensureReminderPermission } from "@/services/courseReminders";
import { useStore } from "@/store/useStore";
import { rgba } from "@/theme/hct";
import { usePrismTheme } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import type { Course, Schedule } from "@/types";
import {
  EXAM_MODES,
  TASK_REMINDERS,
  TASK_TYPES,
  formatTaskCountdown,
  type CourseExamMode,
  type CourseTask,
  type CourseTaskDraft,
  type CourseTaskLink,
  type CourseTaskType,
  type TaskReminder,
} from "@/utils/courseTasks";
import { selectHaptic } from "@/utils/haptics";
import {
  buildExamTimeline,
  type ExamTicketItem,
} from "@/utils/studyProgress";

export interface CourseTaskSheetProps {
  visible: boolean;
  onExited?: () => void;
  schedule: Schedule;
  /** 可选：从某门课程快捷入口打开时预填关联课程 */
  initialCourse?: Course | null;
  /** 可选：打开时直接进入新建任务表单 */
  initialCreate?: boolean;
  onClose: () => void;
}

type FilterType = "all" | "examWeek" | CourseTaskType;

const REMINDER_LABELS: Record<TaskReminder, string> = {
  0: "不提醒",
  15: "提前 15 分钟",
  60: "提前 1 小时",
  1440: "提前 1 天",
};

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatDateYmd(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function formatClockHm(d: Date): string {
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function formatDueDisplay(ms: number): string {
  const d = new Date(ms);
  return `${d.getMonth() + 1}月${d.getDate()}日 ${formatClockHm(d)}`;
}

function defaultDueAt(daysAhead = 1, hour = 21, minute = 0): number {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  d.setHours(hour, minute, 0, 0);
  if (d.getTime() <= Date.now()) {
    d.setDate(d.getDate() + 1);
  }
  return d.getTime();
}

export function CourseTaskSheet(props: CourseTaskSheetProps) {
  return <CourseTaskSheetHost {...props} />;
}

function CourseTaskSheetHost({
  visible,
  onExited,
  schedule,
  initialCourse,
  initialCreate = false,
  onClose,
}: CourseTaskSheetProps) {
  const courseTasks = useStore((s) => s.courseTasks);
  const addCourseTask = useStore((s) => s.addCourseTask);
  const updateCourseTask = useStore((s) => s.updateCourseTask);
  const toggleCourseTask = useStore((s) => s.toggleCourseTask);
  const removeCourseTask = useStore((s) => s.removeCourseTask);
  const clearCompletedCourseTasks = useStore(
    (s) => s.clearCompletedCourseTasks,
  );

  const now = useForegroundClock();
  const nowMs = now.getTime();

  const distinctCourses = useMemo(() => {
    const seen = new Set<string>();
    const list: Course[] = [];
    for (const c of schedule.courses) {
      const key = c.name.trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      list.push(c);
    }
    return list;
  }, [schedule.courses]);

  const [filter, setFilter] = useState<FilterType>("all");
  const [showCompleted, setShowCompleted] = useState(true);

  const [viewMode, setViewMode] = useState<"list" | "form">(
    initialCreate || initialCourse ? "form" : "list",
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [taskType, setTaskType] = useState<CourseTaskType>("homework");
  const [dueAt, setDueAt] = useState<number>(() => defaultDueAt(1, 22, 0));
  const [dateInput, setDateInput] = useState(() =>
    formatDateYmd(new Date(defaultDueAt(1, 22, 0))),
  );
  const [timeInput, setTimeInput] = useState(() =>
    formatClockHm(new Date(defaultDueAt(1, 22, 0))),
  );
  const [reminder, setReminder] = useState<TaskReminder>(60);
  const [linkedCourse, setLinkedCourse] = useState<CourseTaskLink | undefined>(
    () =>
      initialCourse
        ? {
            scheduleId: schedule.id,
            courseId: initialCourse.id,
            courseName: initialCourse.name,
          }
        : undefined,
  );
  const [location, setLocation] = useState("");
  const [seat, setSeat] = useState("");
  const [examMode, setExamMode] = useState<CourseExamMode | undefined>(
    undefined,
  );
  const [note, setNote] = useState("");
  const [activePicker, setActivePicker] = useState<"date" | "time" | null>(null);

  const applyDueTimestamp = (ms: number) => {
    const d = new Date(ms);
    setDueAt(ms);
    setDateInput(formatDateYmd(d));
    setTimeInput(formatClockHm(d));
  };

  const openCreateForm = (
    presetCourse?: Course | null,
    presetType: CourseTaskType = "homework",
  ) => {
    selectHaptic();
    const initialMs =
      presetType === "exam" ? defaultDueAt(3, 9, 0) : defaultDueAt(1, 22, 0);
    setEditingId(null);
    setTitle("");
    setTaskType(presetType);
    applyDueTimestamp(initialMs);
    setReminder(presetType === "exam" ? 1440 : 60);
    setLinkedCourse(
      presetCourse
        ? {
            scheduleId: schedule.id,
            courseId: presetCourse.id,
            courseName: presetCourse.name,
          }
        : undefined,
    );
    setLocation("");
    setSeat("");
    setExamMode(undefined);
    setNote("");
    setActivePicker(null);
    setViewMode("form");
  };

  const openEditForm = (task: CourseTask) => {
    selectHaptic();
    setEditingId(task.id);
    setTitle(task.title);
    setTaskType(task.type);
    applyDueTimestamp(task.dueAt);
    setReminder(task.reminder);
    setLinkedCourse(task.course);
    setLocation(task.location ?? "");
    setSeat(task.seat ?? "");
    setExamMode(task.examMode);
    setNote(task.note ?? "");
    setActivePicker(null);
    setViewMode("form");
  };

  const applyQuickPreset = (daysAhead: number, hour: number, minute: number) => {
    selectHaptic();
    const d = new Date();
    d.setDate(d.getDate() + daysAhead);
    d.setHours(hour, minute, 0, 0);
    applyDueTimestamp(d.getTime());
    setActivePicker(null);
  };

  const openNativePicker = (pickerMode: "date" | "time") => {
    selectHaptic();
    setActivePicker(pickerMode);
  };

  const handleSave = () => {
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      prismAlert("请填写任务名称", "例如「高数期末考试」或「线代第3章作业」。");
      return;
    }
    const finalDueAt = dueAt;
    const draft: CourseTaskDraft = {
      title: trimmedTitle.slice(0, 120),
      type: taskType,
      dueAt: finalDueAt,
      reminder,
      course: linkedCourse,
      location:
        taskType === "exam"
          ? location.trim().slice(0, 80) || undefined
          : undefined,
      seat:
        taskType === "exam" ? seat.trim().slice(0, 32) || undefined : undefined,
      examMode: taskType === "exam" ? examMode : undefined,
      note: note.trim().slice(0, 200) || undefined,
    };
    try {
      if (editingId) {
        updateCourseTask(editingId, draft);
      } else {
        addCourseTask(draft);
      }
      if (reminder > 0) {
        void ensureReminderPermission().catch(() => {});
      }
      selectHaptic();
      setViewMode("list");
      setEditingId(null);
    } catch (error) {
      prismAlert(
        "保存失败",
        error instanceof Error ? error.message : "请检查填写内容后重试",
      );
    }
  };

  const confirmDeleteTask = (task: CourseTask) => {
    if (Platform.OS === "web") {
      removeCourseTask(task.id);
      if (editingId === task.id) {
        setEditingId(null);
        setViewMode("list");
      }
      return;
    }
    prismAlert("删除待办", `确定删除「${task.title}」吗？`, [
      { text: "取消", style: "cancel" },
      {
        text: "删除",
        style: "destructive",
        onPress: () => {
          removeCourseTask(task.id);
          if (editingId === task.id) {
            setEditingId(null);
            setViewMode("list");
          }
        },
      },
    ]);
  };

  const examTimeline = useMemo(
    () => buildExamTimeline(courseTasks, nowMs),
    [courseTasks, nowMs],
  );

  const counts = useMemo(() => {
    let pending = 0;
    let completed = 0;
    const byType: Record<FilterType, number> = {
      all: 0,
      examWeek: examTimeline.length,
      homework: 0,
      exam: 0,
      review: 0,
    };
    for (const t of courseTasks) {
      if (t.completedAt) {
        completed += 1;
      } else {
        pending += 1;
        byType.all += 1;
        byType[t.type] += 1;
      }
    }
    return { pending, completed, byType };
  }, [courseTasks, examTimeline.length]);

  const { pendingList, completedList } = useMemo(() => {
    const filtered =
      filter === "all"
        ? courseTasks
        : filter === "examWeek"
          ? courseTasks.filter((t) => t.type === "exam")
          : courseTasks.filter((t) => t.type === filter);
    const pendingItems = filtered
      .filter((t) => !t.completedAt)
      .sort((a, b) => a.dueAt - b.dueAt || a.id.localeCompare(b.id));
    const completedItems = filtered
      .filter((t) => Boolean(t.completedAt))
      .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));
    return { pendingList: pendingItems, completedList: completedItems };
  }, [courseTasks, filter]);

  const handleSheetClose = () => {
    if (viewMode === "form" && !initialCreate && !initialCourse) {
      setViewMode("list");
      setEditingId(null);
      return;
    }
    onClose();
  };

  const sheetTitle =
    viewMode === "list"
      ? "作业与考试倒计时"
      : editingId
        ? "编辑待办"
        : "新建作业 / 考试";

  return (
    <PrismSheet
      fillHeight
      visible={visible}
      onExited={onExited}
      onClose={handleSheetClose}
      title={sheetTitle}
      maxHeightRatio={UNIFIED_SHEET_HEIGHT_RATIO}
      headerLeft={
        viewMode === "form" ? (
          <HeaderBackBtn
            onPress={() => {
              setViewMode("list");
              setEditingId(null);
            }}
          />
        ) : undefined
      }
      headerRight={
        viewMode === "list" ? (
          <PrismButton
            label="新建"
            icon="add"
            variant="filled"
            size="compact"
            onPress={() => openCreateForm()}
          />
        ) : undefined
      }
    >
      <CourseTaskSheetBody
        scheduleId={schedule.id}
        viewMode={viewMode}
        filter={filter}
        setFilter={setFilter}
        showCompleted={showCompleted}
        setShowCompleted={setShowCompleted}
        editingId={editingId}
        title={title}
        setTitle={setTitle}
        taskType={taskType}
        setTaskType={setTaskType}
        dueAt={dueAt}
        dateInput={dateInput}
        timeInput={timeInput}
        applyDueTimestamp={applyDueTimestamp}
        reminder={reminder}
        setReminder={setReminder}
        linkedCourse={linkedCourse}
        setLinkedCourse={setLinkedCourse}
        location={location}
        setLocation={setLocation}
        seat={seat}
        setSeat={setSeat}
        examMode={examMode}
        setExamMode={setExamMode}
        note={note}
        setNote={setNote}
        activePicker={activePicker}
        setActivePicker={setActivePicker}
        distinctCourses={distinctCourses}
        counts={counts}
        examTimeline={examTimeline}
        pendingList={pendingList}
        completedList={completedList}
        nowMs={nowMs}
        openCreateForm={openCreateForm}
        openEditForm={openEditForm}
        applyQuickPreset={applyQuickPreset}
        openNativePicker={openNativePicker}
        handleSave={handleSave}
        toggleCourseTask={toggleCourseTask}
        confirmDeleteTask={confirmDeleteTask}
        clearCompletedCourseTasks={clearCompletedCourseTasks}
      />
    </PrismSheet>
  );
}

function HeaderBackBtn({ onPress }: { onPress: () => void }) {
  const { colorScheme } = usePrismTheme();
  const blockSurface = usePrismNestedFill("block");
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="返回待办列表"
      style={[styles.backBtn, { backgroundColor: blockSurface }]}
    >
      <Ionicons
        name="chevron-back"
        size={17}
        color={colorScheme.onSurfaceVariant}
      />
    </Pressable>
  );
}

interface BodyProps {
  scheduleId: string;
  viewMode: "list" | "form";
  filter: FilterType;
  setFilter: (f: FilterType) => void;
  showCompleted: boolean;
  setShowCompleted: React.Dispatch<React.SetStateAction<boolean>>;
  editingId: string | null;
  title: string;
  setTitle: (s: string) => void;
  taskType: CourseTaskType;
  setTaskType: (t: CourseTaskType) => void;
  dueAt: number;
  dateInput: string;
  timeInput: string;
  applyDueTimestamp: (ms: number) => void;
  reminder: TaskReminder;
  setReminder: (r: TaskReminder) => void;
  linkedCourse: CourseTaskLink | undefined;
  setLinkedCourse: (c: CourseTaskLink | undefined) => void;
  location: string;
  setLocation: (s: string) => void;
  seat: string;
  setSeat: (s: string) => void;
  examMode: CourseExamMode | undefined;
  setExamMode: React.Dispatch<React.SetStateAction<CourseExamMode | undefined>>;
  note: string;
  setNote: (s: string) => void;
  activePicker: "date" | "time" | null;
  setActivePicker: React.Dispatch<React.SetStateAction<"date" | "time" | null>>;
  distinctCourses: Course[];
  counts: { pending: number; completed: number; byType: Record<FilterType, number> };
  examTimeline: ExamTicketItem[];
  pendingList: CourseTask[];
  completedList: CourseTask[];
  nowMs: number;
  openCreateForm: (c?: Course | null, presetType?: CourseTaskType) => void;
  openEditForm: (task: CourseTask) => void;
  applyQuickPreset: (daysAhead: number, hour: number, minute: number) => void;
  openNativePicker: (mode: "date" | "time") => void;
  handleSave: () => void;
  toggleCourseTask: (id: string) => void;
  confirmDeleteTask: (task: CourseTask) => void;
  clearCompletedCourseTasks: () => void;
}

function CourseTaskSheetBody({
  scheduleId,
  viewMode,
  filter,
  setFilter,
  showCompleted,
  setShowCompleted,
  editingId,
  title,
  setTitle,
  taskType,
  setTaskType,
  dueAt,
  dateInput,
  timeInput,
  applyDueTimestamp,
  reminder,
  setReminder,
  linkedCourse,
  setLinkedCourse,
  location,
  setLocation,
  seat,
  setSeat,
  examMode,
  setExamMode,
  note,
  setNote,
  activePicker,
  setActivePicker,
  distinctCourses,
  counts,
  examTimeline,
  pendingList,
  completedList,
  nowMs,
  openCreateForm,
  openEditForm,
  applyQuickPreset,
  openNativePicker,
  handleSave,
  toggleCourseTask,
  confirmDeleteTask,
  clearCompletedCourseTasks,
}: BodyProps) {
  const { isDark, colorScheme } = usePrismTheme();
  const blockSurface = usePrismNestedFill("block");
  const insetSurface = usePrismNestedFill("inset");

  const typeMeta = useMemo(
    (): Record<
      CourseTaskType,
      { icon: keyof typeof Ionicons.glyphMap; bg: string; fg: string }
    > => ({
      homework: {
        icon: "document-text-outline",
        bg: colorScheme.primaryContainer,
        fg: colorScheme.onPrimaryContainer,
      },
      exam: {
        icon: "school-outline",
        bg: colorScheme.errorContainer,
        fg: colorScheme.onErrorContainer,
      },
      review: {
        icon: "book-outline",
        bg: colorScheme.tertiaryContainer,
        fg: colorScheme.onTertiaryContainer,
      },
    }),
    [colorScheme],
  );

  const renderTaskRow = (task: CourseTask) => {
    const done = Boolean(task.completedAt);
    const countdown = formatTaskCountdown(task.dueAt, nowMs);
    const tm = typeMeta[task.type];
    const badgeBg = done
      ? colorScheme.successContainer
      : countdown.overdue
        ? colorScheme.errorContainer
        : countdown.urgent
          ? colorScheme.warningContainer
          : colorScheme.primaryContainer;
    const badgeFg = done
      ? colorScheme.onSuccessContainer
      : countdown.overdue
        ? colorScheme.onErrorContainer
        : countdown.urgent
          ? colorScheme.onWarningContainer
          : colorScheme.onPrimaryContainer;

    return (
      <PrismCard
        key={task.id}
        radius={AppCorner.listGroup}
        padding={12}
        style={done ? styles.doneCard : undefined}
      >
        <View style={styles.taskRow}>
          <Pressable
            onPress={() => {
              selectHaptic();
              toggleCourseTask(task.id);
            }}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: done }}
            accessibilityLabel={done ? "标记为未完成" : "标记为已完成"}
            hitSlop={8}
            style={styles.checkWrap}
          >
            {done ? (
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

          <Pressable
            onPress={() => openEditForm(task)}
            style={styles.flexOne}
          >
            <View style={styles.taskTopRow}>
              <View style={styles.taskTitleWrap}>
                <View style={[styles.typeBadge, { backgroundColor: tm.bg }]}>
                  <Text style={[styles.typeBadgeText, { color: tm.fg }]}>
                    {TASK_TYPES[task.type]}
                  </Text>
                </View>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.taskTitle,
                    {
                      color: done
                        ? colorScheme.onSurfaceVariant
                        : colorScheme.onSurface,
                      textDecorationLine: done ? "line-through" : "none",
                    },
                  ]}
                >
                  {task.title}
                </Text>
              </View>

              <View
                style={[styles.countdownBadge, { backgroundColor: badgeBg }]}
              >
                <Text style={[styles.countdownBadgeText, { color: badgeFg }]}>
                  {done ? "已完成" : countdown.label}
                </Text>
              </View>
            </View>

            <View style={styles.taskMetaRow}>
              <View style={styles.inlineIconRow}>
                <Ionicons
                  name="time-outline"
                  size={11}
                  color={colorScheme.onSurfaceVariant}
                />
                <Text
                  style={[
                    styles.taskMetaText,
                    { color: colorScheme.onSurfaceVariant },
                  ]}
                >
                  {formatDueDisplay(task.dueAt)}
                </Text>
              </View>

              {task.course?.courseName ? (
                <View
                  style={[
                    styles.courseTag,
                    { backgroundColor: insetSurface },
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.courseTagText,
                      { color: colorScheme.onSurfaceVariant },
                    ]}
                  >
                    {task.course.courseName}
                  </Text>
                </View>
              ) : null}

              {task.reminder > 0 && !done ? (
                <View style={styles.inlineIconRow}>
                  <Ionicons
                    name="notifications-outline"
                    size={10.5}
                    color={colorScheme.primary}
                  />
                  <Text
                    style={[
                      styles.reminderTagText,
                      { color: colorScheme.primary },
                    ]}
                  >
                    {REMINDER_LABELS[task.reminder]}
                  </Text>
                </View>
              ) : null}
            </View>

            {task.type === "exam" &&
            (task.location || task.seat || task.examMode) ? (
              <View style={styles.examMetaRow}>
                {task.examMode ? (
                  <View
                    style={[
                      styles.typeBadge,
                      { backgroundColor: colorScheme.errorContainer },
                    ]}
                  >
                    <Text
                      style={[
                        styles.examChipText,
                        { color: colorScheme.onErrorContainer },
                      ]}
                    >
                      {EXAM_MODES[task.examMode]}
                    </Text>
                  </View>
                ) : null}
                {task.location ? (
                  <View
                    style={[
                      styles.inlineTag,
                      { backgroundColor: colorScheme.warningContainer },
                    ]}
                  >
                    <Ionicons
                      name="location-outline"
                      size={10}
                      color={colorScheme.onWarningContainer}
                    />
                    <Text
                      style={[
                        styles.examChipText,
                        { color: colorScheme.onWarningContainer },
                      ]}
                    >
                      考场 {task.location}
                    </Text>
                  </View>
                ) : null}
                {task.seat ? (
                  <View
                    style={[
                      styles.courseTag,
                      { backgroundColor: insetSurface },
                    ]}
                  >
                    <Text
                      style={[
                        styles.courseTagText,
                        { color: colorScheme.onSurfaceVariant },
                      ]}
                    >
                      座位 {task.seat}
                    </Text>
                  </View>
                ) : null}
              </View>
            ) : null}

            {task.note ? (
              <Text
                numberOfLines={2}
                style={[
                  styles.taskNote,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                {task.note}
              </Text>
            ) : null}
          </Pressable>

          <Pressable
            onPress={() => confirmDeleteTask(task)}
            accessibilityRole="button"
            accessibilityLabel={`删除 ${task.title}`}
            hitSlop={8}
            style={[styles.trashBtn, { backgroundColor: insetSurface }]}
          >
            <Ionicons
              name="trash-outline"
              size={13.5}
              color={colorScheme.onSurfaceVariant}
            />
          </Pressable>
        </View>
      </PrismCard>
    );
  };

  const renderExamTicket = (
    ticket: ExamTicketItem,
    index: number,
    total: number,
  ) => {
    const { task, countdown } = ticket;
    const isLast = index === total - 1;
    const dotColor = countdown.overdue
      ? colorScheme.destructive
      : ticket.isToday || countdown.urgent
        ? colorScheme.warning
        : colorScheme.primary;
    const badgeBg = countdown.overdue
      ? colorScheme.errorContainer
      : ticket.isToday || countdown.urgent
        ? colorScheme.warningContainer
        : colorScheme.primaryContainer;
    const badgeFg = countdown.overdue
      ? colorScheme.onErrorContainer
      : ticket.isToday || countdown.urgent
        ? colorScheme.onWarningContainer
        : colorScheme.onPrimaryContainer;

    return (
      <View key={task.id} style={styles.ticketRow}>
        <View style={styles.timelineTrack}>
          <View
            style={[
              styles.timelineDot,
              {
                backgroundColor: dotColor,
                borderColor: colorScheme.surfaceBright,
              },
            ]}
          />
          {!isLast ? (
            <View
              style={[
                styles.timelineStem,
                { backgroundColor: rgba(colorScheme.destructive, 0.28) },
              ]}
            />
          ) : null}
        </View>

        <PrismCard
          radius={AppCorner.listGroup}
          padding={14}
          haptic
          onPress={() => openEditForm(task)}
          style={styles.ticketCard}
        >
          <View style={styles.taskTopRow}>
            <View style={styles.taskTitleWrap}>
              <Ionicons
                name="calendar-outline"
                size={12}
                color={colorScheme.destructive}
              />
              <Text
                numberOfLines={1}
                style={[styles.ticketTimeText, { color: colorScheme.destructive }]}
              >
                {ticket.dateTimeLabel}
              </Text>
              {ticket.examModeLabel ? (
                <View
                  style={[
                    styles.typeBadge,
                    { backgroundColor: colorScheme.errorContainer },
                  ]}
                >
                  <Text
                    style={[
                      styles.typeBadgeText,
                      { color: colorScheme.onErrorContainer },
                    ]}
                  >
                    {ticket.examModeLabel}
                  </Text>
                </View>
              ) : null}
            </View>
            <View style={[styles.countdownBadge, { backgroundColor: badgeBg }]}>
              <Text style={[styles.countdownBadgeText, { color: badgeFg }]}>
                {countdown.label}
              </Text>
            </View>
          </View>

          <View style={styles.ticketBodyRow}>
            <View style={styles.flexOne}>
              <Text
                numberOfLines={1}
                style={[styles.ticketTitle, { color: colorScheme.onSurface }]}
              >
                {task.title}
              </Text>
              {task.course?.courseName && task.course.courseName !== task.title ? (
                <Text
                  numberOfLines={1}
                  style={[
                    styles.ticketSub,
                    { color: colorScheme.onSurfaceVariant },
                  ]}
                >
                  {task.course.courseName}
                </Text>
              ) : null}
            </View>
            <PrismChip
              label="考完"
              icon="checkmark-circle-outline"
              size="sm"
              onPress={() => {
                selectHaptic();
                toggleCourseTask(task.id);
              }}
            />
          </View>

          <View
            style={[
              styles.ticketDivider,
              { borderTopColor: rgba(colorScheme.destructive, 0.28) },
            ]}
          />

          <View style={styles.ticketStubRow}>
            <View style={[styles.ticketStubLoc, { backgroundColor: blockSurface }]}>
              <Text
                style={[
                  styles.stubLabel,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                考场地点
              </Text>
              <Text
                numberOfLines={1}
                style={[
                  styles.stubValue,
                  {
                    color: ticket.location
                      ? colorScheme.onSurface
                      : colorScheme.onSurfaceVariant,
                  },
                ]}
              >
                {ticket.location || "点击补充考场"}
              </Text>
            </View>
            <View
              style={[styles.ticketStubSeat, { backgroundColor: blockSurface }]}
            >
              <Text
                style={[
                  styles.stubLabel,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                座位号
              </Text>
              <Text
                numberOfLines={1}
                style={[
                  styles.stubValue,
                  {
                    color: ticket.seat
                      ? colorScheme.onSurface
                      : colorScheme.onSurfaceVariant,
                  },
                ]}
              >
                {ticket.seat || "待填"}
              </Text>
            </View>
          </View>

          {task.note ? (
            <View style={styles.ticketNoteRow}>
              <Ionicons
                name="document-text-outline"
                size={11}
                color={colorScheme.onSurfaceVariant}
              />
              <Text
                numberOfLines={1}
                style={[
                  styles.ticketNoteText,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                {task.note}
              </Text>
            </View>
          ) : null}
        </PrismCard>
      </View>
    );
  };

  return (
    <View style={styles.root}>
      <Text
        style={[styles.topSubtitle, { color: colorScheme.onSurfaceVariant }]}
      >
        {viewMode === "list"
          ? `待完成 ${counts.pending} 项 · 已完成 ${counts.completed} 项`
          : "支持自动本地提醒与大肥鱼考前感知"}
      </Text>

      {viewMode === "list" ? (
        <>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.filterScroll}
            contentContainerStyle={styles.filterScrollContent}
          >
            {(
              [
                ["all", "全部"],
                ["examWeek", "考试周准考证"],
                ["homework", "作业"],
                ["exam", "考试"],
                ["review", "复习"],
              ] as const
            ).map(([key, label]) => {
              const count = counts.byType[key];
              return (
                <PrismChip
                  key={key}
                  label={count > 0 ? `${label} ${count}` : label}
                  icon={key === "examWeek" ? "card-outline" : undefined}
                  size="sm"
                  tone={key === "examWeek" ? "destructive" : "primary"}
                  selected={filter === key}
                  onPress={() => {
                    selectHaptic();
                    setFilter(key);
                  }}
                />
              );
            })}
          </ScrollView>

          <ScrollView
            style={styles.listScroll}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.listScrollContent}
          >
            {filter === "examWeek" ? (
              <>
                <PrismCard
                  radius={AppCorner.listGroup}
                  padding={12}
                  fill={colorScheme.errorContainer}
                  style={styles.examBanner}
                  contentStyle={styles.examBannerInner}
                >
                  <View style={styles.flexOne}>
                    <Text
                      style={[
                        styles.examBannerTitle,
                        { color: colorScheme.onErrorContainer },
                      ]}
                    >
                      考试周 · 电子准考证
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.examBannerSub,
                        { color: colorScheme.onErrorContainer },
                      ]}
                    >
                      {examTimeline.length > 0
                        ? `待考 ${examTimeline.length} 场 · 下一场 ${examTimeline[0].courseName}（${examTimeline[0].countdown.label}）`
                        : "集中查看考试时间、考场号、座位号与开闭卷要求"}
                    </Text>
                  </View>
                  <PrismButton
                    label="录考试"
                    icon="add"
                    variant="filled"
                    size="compact"
                    tintColor={colorScheme.destructive}
                    onPress={() => openCreateForm(null, "exam")}
                  />
                </PrismCard>

                {examTimeline.length === 0 ? (
                  <PrismCard
                    radius={AppCorner.listGroup}
                    padding={28}
                    contentStyle={styles.emptyBox}
                  >
                    <Ionicons
                      name="school-outline"
                      size={28}
                      color={colorScheme.destructive}
                    />
                    <Text
                      style={[
                        styles.emptyTitle,
                        { color: colorScheme.onSurface },
                      ]}
                    >
                      暂无待考科目
                    </Text>
                    <Text
                      style={[
                        styles.emptySub,
                        { color: colorScheme.onSurfaceVariant },
                      ]}
                    >
                      录入考试时间、考场、座位号与开闭卷形式，自动生成考试周时间轴
                    </Text>
                    <PrismButton
                      label="添加第一场考试"
                      variant="filled"
                      size="section"
                      tintColor={colorScheme.destructive}
                      onPress={() => openCreateForm(null, "exam")}
                      style={styles.emptyBtn}
                    />
                  </PrismCard>
                ) : (
                  examTimeline.map((ticket, idx) =>
                    renderExamTicket(ticket, idx, examTimeline.length),
                  )
                )}
              </>
            ) : pendingList.length === 0 && completedList.length === 0 ? (
              <PrismCard
                radius={AppCorner.listGroup}
                padding={28}
                contentStyle={styles.emptyBox}
              >
                <Ionicons
                  name="calendar-clear-outline"
                  size={28}
                  color={colorScheme.onSurfaceVariant}
                />
                <Text
                  style={[styles.emptyTitle, { color: colorScheme.onSurface }]}
                >
                  还没有待办任务
                </Text>
                <Text
                  style={[
                    styles.emptySub,
                    { color: colorScheme.onSurfaceVariant },
                  ]}
                >
                  记下作业 DDL、考试时间和考场座位，到期自动提醒
                </Text>
                <PrismButton
                  label="添加作业或考试"
                  variant="filled"
                  size="section"
                  onPress={() => openCreateForm()}
                  style={styles.emptyBtn}
                />
              </PrismCard>
            ) : (
              <View style={styles.listGap}>
                {(filter === "all" || filter === "exam") &&
                examTimeline.length > 0 ? (
                  <PrismCard
                    radius={AppCorner.listGroup}
                    padding={12}
                    fill={rgba(colorScheme.destructive, isDark ? 0.16 : 0.08)}
                    haptic
                    onPress={() => {
                      selectHaptic();
                      setFilter("examWeek");
                    }}
                    contentStyle={styles.examShortcutInner}
                  >
                    <View style={styles.examShortcutLeft}>
                      <Ionicons
                        name="card-outline"
                        size={16}
                        color={colorScheme.destructive}
                      />
                      <View style={styles.examShortcutText}>
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.examBannerTitle,
                            { color: colorScheme.destructive },
                          ]}
                        >
                          考试周准考证 · {examTimeline.length} 场待考
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.examBannerSub,
                            { color: colorScheme.onSurfaceVariant },
                          ]}
                        >
                          下一场：{examTimeline[0].courseName} ·{" "}
                          {examTimeline[0].dateLabel}{" "}
                          {examTimeline[0].timeLabel}
                          {examTimeline[0].location
                            ? ` · ${examTimeline[0].location}`
                            : ""}
                          {examTimeline[0].seat ? ` ${examTimeline[0].seat}` : ""}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.inlineIconRow}>
                      <Text
                        style={[
                          styles.examLinkText,
                          { color: colorScheme.destructive },
                        ]}
                      >
                        准考证
                      </Text>
                      <Ionicons
                        name="chevron-forward"
                        size={13}
                        color={colorScheme.destructive}
                      />
                    </View>
                  </PrismCard>
                ) : null}

                {pendingList.map(renderTaskRow)}

                {completedList.length > 0 ? (
                  <View style={styles.completedSection}>
                    <View style={styles.completedHeader}>
                      <Pressable
                        onPress={() => setShowCompleted((v) => !v)}
                        style={styles.completedToggle}
                      >
                        <Ionicons
                          name={showCompleted ? "chevron-down" : "chevron-forward"}
                          size={13}
                          color={colorScheme.onSurfaceVariant}
                        />
                        <Text
                          style={[
                            styles.completedLabel,
                            { color: colorScheme.onSurfaceVariant },
                          ]}
                        >
                          已完成 ({completedList.length})
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => {
                          selectHaptic();
                          clearCompletedCourseTasks();
                        }}
                        hitSlop={8}
                      >
                        <Text
                          style={[
                            styles.clearCompletedText,
                            { color: colorScheme.destructive },
                          ]}
                        >
                          清空已完成
                        </Text>
                      </Pressable>
                    </View>
                    <Collapse open={showCompleted}>
                      <View>{completedList.map(renderTaskRow)}</View>
                    </Collapse>
                  </View>
                ) : null}
              </View>
            )}
          </ScrollView>
        </>
      ) : (
        <ScrollView
          style={styles.formScroll}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.formScrollContent}
        >
          <View style={styles.fieldBlock}>
            <Text
              style={[
                styles.fieldLabel,
                { color: colorScheme.onSurfaceVariant },
              ]}
            >
              类型
            </Text>
            <PrismSegmentedControl
              size="sm"
              value={taskType}
              onChange={setTaskType}
              options={(["homework", "exam", "review"] as const).map((t) => ({
                key: t,
                label: TASK_TYPES[t],
                icon: typeMeta[t].icon,
              }))}
            />
          </View>

          <View style={styles.fieldBlock}>
            <Text
              style={[
                styles.fieldLabel,
                { color: colorScheme.onSurfaceVariant },
              ]}
            >
              {taskType === "exam" ? "考试名称" : "任务名称"}
            </Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              maxLength={120}
              placeholder={
                taskType === "exam"
                  ? "例如：高等数学期末考试"
                  : taskType === "review"
                    ? "例如：复习数据结构第 4 章"
                    : "例如：线性代数第 3 次作业"
              }
              placeholderTextColor={colorScheme.onSurfaceVariant}
              style={[
                styles.textInput,
                {
                  backgroundColor: insetSurface,
                  color: colorScheme.onSurface,
                },
              ]}
            />
          </View>

          <View style={styles.fieldBlock}>
            <Text
              style={[
                styles.fieldLabel,
                { color: colorScheme.onSurfaceVariant },
              ]}
            >
              关联课程（可选）
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsRow}
            >
              <PrismChip
                label="不关联"
                size="sm"
                selected={!linkedCourse}
                onPress={() => setLinkedCourse(undefined)}
              />
              {distinctCourses.map((c) => {
                const selected =
                  linkedCourse?.courseName === c.name ||
                  linkedCourse?.courseId === c.id;
                return (
                  <PrismChip
                    key={c.id}
                    label={c.name}
                    size="sm"
                    selected={selected}
                    onPress={() =>
                      setLinkedCourse({
                        scheduleId,
                        courseId: c.id,
                        courseName: c.name,
                      })
                    }
                  />
                );
              })}
            </ScrollView>
          </View>

          <View style={styles.fieldBlock}>
            <Text
              style={[
                styles.fieldLabel,
                { color: colorScheme.onSurfaceVariant },
              ]}
            >
              {taskType === "exam" ? "考试时间" : "截止时间"}
            </Text>
            <View style={styles.presetChipsWrap}>
              {(
                [
                  ["今晚 22:00", 0, 22, 0],
                  ["明天 09:00", 1, 9, 0],
                  ["3天后", 3, 21, 0],
                  ["1周后", 7, 9, 0],
                ] as const
              ).map(([label, d, h, m]) => (
                <PrismChip
                  key={label}
                  label={label}
                  size="sm"
                  selected={false}
                  onPress={() => applyQuickPreset(d, h, m)}
                />
              ))}
            </View>

            <View style={styles.dateRow}>
              <Pressable
                onPress={() => openNativePicker("date")}
                style={[
                  styles.pickerBtn,
                  styles.flexOne,
                  { backgroundColor: insetSurface },
                ]}
              >
                <View style={styles.inlineIconRow}>
                  <Ionicons
                    name="calendar-outline"
                    size={15}
                    color={colorScheme.primary}
                  />
                  <Text
                    style={[
                      styles.pickerValue,
                      { color: colorScheme.onSurface },
                    ]}
                  >
                    {dateInput}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.pickerHint,
                    { color: colorScheme.onSurfaceVariant },
                  ]}
                >
                  选日期
                </Text>
              </Pressable>

              <Pressable
                onPress={() => openNativePicker("time")}
                style={[
                  styles.pickerBtn,
                  styles.timePickerBtn,
                  { backgroundColor: insetSurface },
                ]}
              >
                <View style={styles.inlineIconRow}>
                  <Ionicons
                    name="time-outline"
                    size={15}
                    color={colorScheme.primary}
                  />
                  <Text
                    style={[
                      styles.pickerValue,
                      { color: colorScheme.onSurface },
                    ]}
                  >
                    {timeInput}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.pickerHint,
                    { color: colorScheme.onSurfaceVariant },
                  ]}
                >
                  时间
                </Text>
              </Pressable>
            </View>

            <PrismDatePickerSheet
              visible={activePicker === "date"}
              title={taskType === "exam" ? "选择考试日期" : "选择截止日期"}
              value={new Date(dueAt)}
              onConfirm={(selected) => {
                const merged = new Date(dueAt);
                merged.setFullYear(
                  selected.getFullYear(),
                  selected.getMonth(),
                  selected.getDate(),
                );
                applyDueTimestamp(merged.getTime());
              }}
              onClose={() => setActivePicker(null)}
            />

            <PrismTimePickerSheet
              visible={activePicker === "time"}
              title={taskType === "exam" ? "选择考试时间" : "选择截止时间"}
              value={timeInput}
              onConfirm={(clock) => {
                const [h, m] = clock.split(":").map(Number);
                const merged = new Date(dueAt);
                merged.setHours(h || 0, m || 0, 0, 0);
                applyDueTimestamp(merged.getTime());
              }}
              onClose={() => setActivePicker(null)}
            />
          </View>

          <View style={styles.fieldBlock}>
            <Text
              style={[
                styles.fieldLabel,
                { color: colorScheme.onSurfaceVariant },
              ]}
            >
              本地提醒
            </Text>
            <View style={styles.wrapChips}>
              {TASK_REMINDERS.map((mins) => (
                <PrismChip
                  key={mins}
                  label={REMINDER_LABELS[mins]}
                  size="sm"
                  selected={reminder === mins}
                  onPress={() => {
                    selectHaptic();
                    setReminder(mins);
                  }}
                />
              ))}
            </View>
          </View>

          {taskType === "exam" ? (
            <PrismCard
              radius={AppCorner.listGroup}
              padding={12}
              fill={rgba(colorScheme.destructive, isDark ? 0.14 : 0.06)}
              style={styles.fieldBlock}
            >
              <Text
                style={[
                  styles.examBoxTitle,
                  { color: colorScheme.destructive },
                ]}
              >
                考场信息（可选）
              </Text>
              <View style={styles.examModeRow}>
                {(["closed", "open", "paper"] as const).map((m) => (
                  <PrismChip
                    key={m}
                    label={EXAM_MODES[m]}
                    size="sm"
                    tone="destructive"
                    selected={examMode === m}
                    onPress={() =>
                      setExamMode((prev) => (prev === m ? undefined : m))
                    }
                  />
                ))}
              </View>
              <View style={styles.dateRow}>
                <TextInput
                  value={location}
                  onChangeText={setLocation}
                  maxLength={80}
                  placeholder="考场号 / 教室（如 教三-201）"
                  placeholderTextColor={colorScheme.onSurfaceVariant}
                  style={[
                    styles.textInput,
                    styles.flexOne,
                    {
                      backgroundColor: insetSurface,
                      color: colorScheme.onSurface,
                    },
                  ]}
                />
                <TextInput
                  value={seat}
                  onChangeText={setSeat}
                  maxLength={32}
                  placeholder="座位号"
                  placeholderTextColor={colorScheme.onSurfaceVariant}
                  style={[
                    styles.textInput,
                    styles.seatInput,
                    {
                      backgroundColor: insetSurface,
                      color: colorScheme.onSurface,
                    },
                  ]}
                />
              </View>
            </PrismCard>
          ) : null}

          <View style={styles.fieldBlock}>
            <Text
              style={[
                styles.fieldLabel,
                { color: colorScheme.onSurfaceVariant },
              ]}
            >
              备注（可选）
            </Text>
            <TextInput
              value={note}
              onChangeText={setNote}
              maxLength={200}
              multiline
              textAlignVertical="top"
              placeholder="携带计算器/学生证、提交平台或复习重点"
              placeholderTextColor={colorScheme.onSurfaceVariant}
              style={[
                styles.textInput,
                styles.noteInput,
                {
                  backgroundColor: insetSurface,
                  color: colorScheme.onSurface,
                },
              ]}
            />
          </View>

          <PrismButton
            label={editingId ? "保存修改" : "添加待办"}
            variant="filled"
            size="md"
            fullWidth
            onPress={handleSave}
          />
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  backBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  topSubtitle: {
    paddingHorizontal: 20,
    fontSize: 11.5,
    marginBottom: 10,
  },
  filterScroll: {
    flexGrow: 0,
    marginBottom: 10,
  },
  filterScrollContent: {
    paddingHorizontal: 20,
    gap: 6,
  },
  listScroll: {
    flex: 1,
    paddingHorizontal: 20,
  },
  listScrollContent: {
    paddingBottom: 24,
  },
  listGap: {
    gap: 10,
  },
  flexOne: {
    flex: 1,
  },
  doneCard: {
    opacity: 0.65,
  },
  taskRow: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  checkWrap: {
    marginRight: 12,
    marginTop: 2,
  },
  uncheckedCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
  },
  taskTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  taskTitleWrap: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  typeBadge: {
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  typeBadgeText: {
    fontSize: 9.5,
    fontWeight: "700",
  },
  taskTitle: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: "700",
  },
  countdownBadge: {
    flexShrink: 0,
    borderRadius: AppCorner.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  countdownBadgeText: {
    fontSize: 10,
    fontWeight: "700",
  },
  taskMetaRow: {
    marginTop: 6,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
  },
  inlineIconRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  taskMetaText: {
    fontSize: 11,
  },
  courseTag: {
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  courseTagText: {
    fontSize: 10,
    fontWeight: "600",
  },
  reminderTagText: {
    fontSize: 10,
    fontWeight: "600",
  },
  examMetaRow: {
    marginTop: 6,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
  },
  inlineTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  examChipText: {
    fontSize: 10,
    fontWeight: "600",
  },
  taskNote: {
    marginTop: 5,
    fontSize: 11,
    lineHeight: 16,
  },
  trashBtn: {
    marginLeft: 8,
    marginTop: 2,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  ticketRow: {
    flexDirection: "row",
    marginBottom: 12,
  },
  timelineTrack: {
    marginRight: 10,
    alignItems: "center",
    paddingTop: 14,
  },
  timelineDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
  },
  timelineStem: {
    marginTop: 4,
    width: 2,
    flex: 1,
  },
  ticketCard: {
    flex: 1,
  },
  ticketTimeText: {
    fontSize: 11.5,
    fontWeight: "700",
  },
  ticketBodyRow: {
    marginTop: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  ticketTitle: {
    fontSize: 14.5,
    fontWeight: "800",
  },
  ticketSub: {
    marginTop: 2,
    fontSize: 11,
  },
  ticketDivider: {
    marginVertical: 10,
    borderTopWidth: 1,
    borderStyle: "dashed",
  },
  ticketStubRow: {
    flexDirection: "row",
    gap: 8,
  },
  ticketStubLoc: {
    flex: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  ticketStubSeat: {
    width: 108,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  stubLabel: {
    fontSize: 9.5,
    fontWeight: "600",
  },
  stubValue: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: "700",
  },
  ticketNoteRow: {
    marginTop: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  ticketNoteText: {
    flex: 1,
    fontSize: 10.5,
  },
  examBanner: {
    marginBottom: 12,
  },
  examBannerInner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  examBannerTitle: {
    fontSize: 13,
    fontWeight: "800",
  },
  examBannerSub: {
    marginTop: 2,
    fontSize: 11,
  },
  examShortcutInner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  examShortcutLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
  },
  examShortcutText: {
    marginLeft: 8,
    flex: 1,
    minWidth: 0,
  },
  examLinkText: {
    fontSize: 11,
    fontWeight: "700",
  },
  emptyBox: {
    alignItems: "center",
  },
  emptyTitle: {
    marginTop: 10,
    fontSize: 14,
    fontWeight: "700",
  },
  emptySub: {
    marginTop: 4,
    fontSize: 11.5,
    textAlign: "center",
  },
  emptyBtn: {
    marginTop: 14,
  },
  completedSection: {
    marginTop: 6,
  },
  completedHeader: {
    marginBottom: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  completedToggle: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 4,
  },
  completedLabel: {
    marginLeft: 4,
    fontSize: 11.5,
    fontWeight: "600",
  },
  clearCompletedText: {
    fontSize: 11,
    fontWeight: "600",
  },
  formScroll: {
    flex: 1,
    paddingHorizontal: 20,
  },
  formScrollContent: {
    paddingBottom: 24,
  },
  fieldBlock: {
    marginBottom: 14,
  },
  fieldLabel: {
    marginBottom: 6,
    fontSize: 11.5,
    fontWeight: "600",
  },
  textInput: {
    borderRadius: AppCorner.md,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 13.5,
  },
  chipsRow: {
    gap: 6,
  },
  presetChipsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginBottom: 8,
  },
  wrapChips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  dateRow: {
    flexDirection: "row",
    gap: 8,
  },
  pickerBtn: {
    borderRadius: AppCorner.md,
    paddingHorizontal: 14,
    paddingVertical: 11,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  timePickerBtn: {
    width: 140,
  },
  pickerValue: {
    marginLeft: 6,
    fontSize: 13,
    fontWeight: "600",
  },
  pickerHint: {
    fontSize: 10.5,
  },
  examBoxTitle: {
    marginBottom: 8,
    fontSize: 11.5,
    fontWeight: "700",
  },
  examModeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginBottom: 10,
  },
  seatInput: {
    width: 96,
  },
  noteInput: {
    minHeight: 72,
  },
});
