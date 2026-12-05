import { UNIFIED_SHEET_HEIGHT_RATIO, useSheetPresence } from "@/components/prism/PrismSheet";
import Ionicons from "@expo/vector-icons/Ionicons";
import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type ScrollViewInstance,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";

import { CourseExceptionForm } from "@/components/CourseExceptionForm";
import { PrismColorSwatch } from "@/components/prism/PrismColorSwatch";
import { CourseSelectionGrid } from "@/components/schedule/CourseSelectionGrid";
import {
  prismAlert,
  PrismButton,
  PrismCard,
  PrismChip,
  PrismDialog,
  PrismSegmentedControl,
  PrismSheet,
  PrismTimePickerSheet,
  usePrismNestedFill,
} from "@/components/prism";
import {
  courseColorNames,
  coursePalette,
  WEEKDAY_LABELS,
} from "@/constants/palette";
import { usePrismTheme } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import type { Course, CourseColor, Period, Schedule } from "@/types";
import {
  courseDeletionRows,
  sameCourseIdentity,
  validClock,
} from "@/utils/courseEditing";
import { findConflicts, normalizeClockInput } from "@/utils/time";

const COURSE_COLOR_LABELS: Record<CourseColor, string> = {
  sky: "天蓝",
  violet: "紫罗兰",
  emerald: "翡翠绿",
  amber: "琥珀黄",
  rose: "玫瑰红",
  cyan: "青色",
};
const WEEKDAYS = WEEKDAY_LABELS.map((_, i) => i + 1);

interface DeleteConfirmation {
  schedule: Schedule;
  weeks?: number[];
  recordOnly?: boolean;
  siblingCount: number;
  rows: Course[];
}

export interface CourseEditorPanelProps {
  visible: boolean;
  onExited?: () => void;
  periods: Period[];
  /** 学期总周数，默认 18 */
  totalWeeks?: number;
  /** 传入则为编辑，undefined 为新建 */
  course?: Course;
  /** 新建课程时的初始预填（如当前浏览星期、周视图空白格节次或复制已有课程） */
  initialDraft?: Partial<Omit<Course, "id">>;
  /** 直接进入「临时调整（调/停/补课）」子视图 */
  initialException?: boolean;
  exceptionSchedule?: Schedule;
  currentWeek?: number;
  onClose: () => void;
  onSave: (
    course: Omit<Course, "id"> & { id?: string },
    targetWeeks?: number[],
    additionalWeekdays?: number[],
  ) => void;
  /** 传入 targetWeeks 只删指定周次；recordOnly=true 仅删本条记录；否则删除整门课全部记录。 */
  onDelete?: (
    id: string,
    schedule: Schedule,
    targetWeeks?: number[],
    recordOnly?: boolean,
  ) => void;
}

const emptyDraft = (
  totalWeeks: number,
  periods: Period[],
  initial?: Partial<Omit<Course, "id">>,
): Omit<Course, "id"> => {
  const maxPeriod = periods[periods.length - 1]?.index ?? 12;
  const startPeriod = Math.min(Math.max(initial?.startPeriod ?? 1, 1), maxPeriod);
  const defaultEnd = initial?.endPeriod ?? Math.min(startPeriod + 1, maxPeriod);
  const endPeriod = Math.min(Math.max(defaultEnd, startPeriod), maxPeriod);
  return {
    name: initial?.name ?? "",
    teacher: initial?.teacher ?? "",
    classroom: initial?.classroom ?? "",
    weekday: Math.min(Math.max(initial?.weekday ?? 1, 1), 7),
    startPeriod,
    endPeriod,
    weeks: initial?.weeks?.length
      ? [...initial.weeks]
      : Array.from({ length: totalWeeks }, (_, i) => i + 1),
    color: initial?.color ?? "sky",
    startTime: initial?.startTime,
    endTime: initial?.endTime,
    credits: initial?.credits,
    note: initial?.note ?? "",
  };
};

function Field({
  label,
  value,
  placeholder,
  onChange,
  keyboardType,
  multiline,
  rightAction,
  onFocus,
}: {
  label: string;
  value: string;
  placeholder?: string;
  onChange: (v: string) => void;
  keyboardType?: "default" | "numeric" | "decimal-pad";
  multiline?: boolean;
  rightAction?: React.ReactNode;
  onFocus?: () => void;
}) {
  const { colorScheme } = usePrismTheme();
  const insetSurface = usePrismNestedFill("inset");

  return (
    <View style={styles.fieldWrap}>
      <Text style={[styles.fieldLabel, { color: colorScheme.onSurfaceVariant }]}>
        {label}
      </Text>
      <View style={styles.fieldRow}>
        <TextInput
          value={value}
          onChangeText={onChange}
          onFocus={onFocus}
          placeholder={placeholder}
          placeholderTextColor={colorScheme.onSurfaceVariant}
          keyboardType={keyboardType}
          multiline={multiline}
          textAlignVertical={multiline ? "top" : "center"}
          style={[
            styles.textInput,
            multiline ? styles.multilineInput : null,
            {
              backgroundColor: insetSurface,
              color: colorScheme.onSurface,
            },
          ]}
        />
        {rightAction}
      </View>
    </View>
  );
}

function resolveClockFallback(
  clock: string | undefined,
  fallback: string | undefined,
): string {
  const src = normalizeClockInput(clock || fallback || "08:00");
  return /^\d{2}:\d{2}$/.test(src) ? src : "08:00";
}

export function CourseEditorPanel(props: CourseEditorPanelProps) {
  return <CourseEditorPanelHost {...props} />;
}

function CourseEditorPanelHost({
  visible,
  onExited,
  periods,
  totalWeeks = 18,
  course,
  initialDraft,
  initialException = false,
  exceptionSchedule,
  currentWeek = 1,
  onClose,
  onSave,
  onDelete,
}: CourseEditorPanelProps) {
  const [draft, setDraft] = useState<Omit<Course, "id">>(() =>
    course
      ? (({ id: _id, ...rest }) => rest)(course)
      : emptyDraft(totalWeeks, periods, initialDraft),
  );
  const [creditText, setCreditText] = useState(() =>
    draft.credits != null ? String(draft.credits) : "",
  );
  const [weekdays, setWeekdays] = useState(() => [draft.weekday]);
  const setWeeks = useCallback((weeks: number[]) => setDraft((value) => ({ ...value, weeks })), []);

  const [scope, setScope] = useState<"record" | "selected">("record");
  const [exceptionOpen, setExceptionOpen] = useState(
    Boolean(initialException && course && exceptionSchedule),
  );
  const [deleteConfirmation, setDeleteConfirmation] =
    useState<DeleteConfirmation | null>(null);
  const [lastDeleteConfirmation, setLastDeleteConfirmation] =
    useState<DeleteConfirmation | null>(null);
  if (deleteConfirmation && deleteConfirmation !== lastDeleteConfirmation) {
    setLastDeleteConfirmation(deleteConfirmation);
  }
  const [lastCourse, setLastCourse] = useState(course);
  if (course && course !== lastCourse) {
    setLastCourse(course);
  }
  const deleteDialogOpen = Boolean(deleteConfirmation && course);
  const deleteDialogSheet = useSheetPresence(deleteDialogOpen);
  const dialogConfirmation = deleteConfirmation ?? lastDeleteConfirmation;
  const dialogCourse = course ?? lastCourse;
  const [timePickerField, setTimePickerField] = useState<
    "startTime" | "endTime" | null
  >(null);

  const closePanel = () => {
    if (deleteConfirmation) setDeleteConfirmation(null);
    else if (exceptionOpen) setExceptionOpen(false);
    else onClose();
  };

  const [targetWeeks, setTargetWeeks] = useState<number[]>(
    course?.weeks.includes(currentWeek)
      ? [currentWeek]
      : course?.weeks.slice(0, 1) ?? [],
  );

  const set = <K extends keyof Omit<Course, "id">>(
    key: K,
    value: Omit<Course, "id">[K],
  ) => setDraft((d) => ({ ...d, [key]: value }));

  const { height: winH } = useWindowDimensions();
  const scrollRef = useRef<ScrollViewInstance>(null);

  const focusTopField = () => {
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  };

  const periodOptions = useMemo(() => periods.map((p) => p.index), [periods]);
  const weekOptions = useMemo(
    () =>
      [
        ...new Set([
          ...Array.from({ length: totalWeeks }, (_, i) => i + 1),
          ...(course?.weeks ?? []),
        ]),
      ].sort((a, b) => a - b),
    [totalWeeks, course?.weeks],
  );

  const applyWeekPreset = (
    pool: number[],
    preset: "all" | "odd" | "even" | "firstHalf" | "secondHalf" | "clear",
    setter: (next: number[]) => void,
  ) => {
    const mid = Math.ceil(totalWeeks / 2);
    if (preset === "all") setter([...pool]);
    else if (preset === "odd") setter(pool.filter((w) => w % 2 === 1));
    else if (preset === "even") setter(pool.filter((w) => w % 2 === 0));
    else if (preset === "firstHalf") setter(pool.filter((w) => w <= mid));
    else if (preset === "secondHalf") setter(pool.filter((w) => w > mid));
    else setter([]);
  };

  const draftConflicts = useMemo(() => {
    if (!exceptionSchedule) return [];
    const activeWeeks = scope === "selected" ? targetWeeks : draft.weeks;
    if (!activeWeeks.length || !weekdays.length) return [];
    const normalizedStart = draft.startTime
      ? normalizeClockInput(draft.startTime)
      : undefined;
    const normalizedEnd = draft.endTime
      ? normalizeClockInput(draft.endTime)
      : undefined;
    const probes: Course[] = weekdays.map((weekday) => ({
      ...draft,
      id: `__draft_probe_${weekday}`,
      weekday,
      weeks: activeWeeks,
      startTime: validClock(normalizedStart) ? normalizedStart : undefined,
      endTime: validClock(normalizedEnd) ? normalizedEnd : undefined,
    }));
    const others = exceptionSchedule.courses
      .filter((c) => {
        if (!course || c.id !== course.id) return true;
        return scope === "selected";
      })
      .map((c) => {
        if (course && c.id === course.id && scope === "selected") {
          return {
            ...c,
            weeks: c.weeks.filter((w) => !targetWeeks.includes(w)),
          };
        }
        return c;
      });
    const map = findConflicts([...others, ...probes], undefined, periods);
    return [...new Set(probes.flatMap(({ id }) => map.get(id) ?? []))];
  }, [course, draft, exceptionSchedule, periods, scope, targetWeeks, weekdays]);

  const openTimePicker = (field: "startTime" | "endTime") => {
    setTimePickerField(field);
  };

  const openDeleteConfirmation = () => {
    if (!course || !exceptionSchedule) return;
    if (scope === "selected" && !targetWeeks.length) {
      prismAlert("请选择删除周次");
      return;
    }
    const weeks = scope === "selected" ? [...targetWeeks] : undefined;
    const allRows = courseDeletionRows(exceptionSchedule, course, weeks);
    if (!allRows.length) {
      prismAlert("没有可删除的上课记录");
      return;
    }
    const siblingCount = exceptionSchedule.courses.filter((row) =>
      sameCourseIdentity(row, course),
    ).length;
    Keyboard.dismiss();
    const defaultRecordOnly = !weeks && siblingCount > 1;
    setDeleteConfirmation({
      schedule: exceptionSchedule,
      weeks,
      recordOnly: defaultRecordOnly,
      siblingCount,
      rows: defaultRecordOnly ? [course] : allRows,
    });
  };

  const switchDeleteScope = (recordOnly: boolean) => {
    if (!deleteConfirmation || !course) return;
    const rows = recordOnly
      ? [course]
      : courseDeletionRows(deleteConfirmation.schedule, course);
    setDeleteConfirmation({ ...deleteConfirmation, recordOnly, rows });
  };

  const confirmDelete = () => {
    if (!course || !deleteConfirmation || !onDelete) return;
    setDeleteConfirmation(null);
    try {
      onDelete(
        course.id,
        deleteConfirmation.schedule,
        deleteConfirmation.weeks,
        deleteConfirmation.recordOnly,
      );
    } catch (error) {
      prismAlert(
        "删除失败",
        error instanceof Error ? error.message : "请重新打开课程后再试",
      );
    }
  };

  const handleSavePress = () => {
    const weekday = weekdays.includes(draft.weekday) ? draft.weekday : weekdays[0];
    if (weekday === undefined) {
      prismAlert("请至少选择一个星期");
      return;
    }
    if (scope === "selected" && !targetWeeks.length) {
      prismAlert("请选择修改周次");
      return;
    }
    if (scope === "record" && !draft.weeks.length) {
      prismAlert("请至少选择一个上课周次");
      return;
    }
    const trimmedCredit = creditText.trim();
    let parsedCredits: number | undefined;
    if (trimmedCredit) {
      const n = Number(trimmedCredit);
      if (!Number.isFinite(n) || n <= 0 || n > 30) {
        prismAlert("学分无效", "请输入 0 到 30 之间的数字，或留空。");
        return;
      }
      parsedCredits = n;
    }
    const cleanedDraft: Omit<Course, "id"> = {
      ...draft,
      weekday,
      name: draft.name.trim(),
      teacher: draft.teacher.trim(),
      classroom: draft.classroom.trim(),
      note: draft.note?.trim() ?? "",
      credits: parsedCredits,
      startTime: draft.startTime?.trim()
        ? normalizeClockInput(draft.startTime)
        : undefined,
      endTime: draft.endTime?.trim()
        ? normalizeClockInput(draft.endTime)
        : undefined,
    };
    onSave(
      course
        ? {
            ...cleanedDraft,
            id: course.id,
            weeks: scope === "selected" ? targetWeeks : cleanedDraft.weeks,
          }
        : cleanedDraft,
      scope === "selected" ? targetWeeks : undefined,
      weekdays.filter((day) => day !== weekday),
    );
  };

  return (
    <>
      <PrismSheet
        fillHeight
        visible={visible}
        onExited={onExited}
        onClose={closePanel}
        title={
          exceptionOpen
            ? "临时课程调整"
            : course
              ? "编辑课程"
              : "添加课程"
        }
        maxHeightRatio={UNIFIED_SHEET_HEIGHT_RATIO}
        dismissible={!deleteConfirmation}
      >
        <CourseEditorPanelBody
          scrollRef={scrollRef}
          exceptionOpen={exceptionOpen}
          setExceptionOpen={setExceptionOpen}
          course={course}
          exceptionSchedule={exceptionSchedule}
          currentWeek={currentWeek}
          onClose={onClose}
          draft={draft}
          weekdays={weekdays}
          setWeekdays={setWeekdays}
          setWeeks={setWeeks}
          setDraft={setDraft}
          set={set}
          creditText={creditText}
          setCreditText={setCreditText}
          scope={scope}
          setScope={setScope}
          targetWeeks={targetWeeks}
          setTargetWeeks={setTargetWeeks}
          periodOptions={periodOptions}
          weekOptions={weekOptions}
          periods={periods}
          timePickerField={timePickerField}
          setTimePickerField={setTimePickerField}
          openTimePicker={openTimePicker}
          applyWeekPreset={applyWeekPreset}
          draftConflicts={draftConflicts}
          focusTopField={focusTopField}
          handleSavePress={handleSavePress}
          openDeleteConfirmation={openDeleteConfirmation}
          hasDeleteHandler={Boolean(onDelete)}
        />
      </PrismSheet>

      {deleteDialogSheet.present && dialogConfirmation && dialogCourse ? (
        <PrismDialog
          visible={deleteDialogOpen}
          onExited={deleteDialogSheet.onExited}
          onClose={() => setDeleteConfirmation(null)}
          title="确认删除课程"
          message={`${dialogCourse.name} · ${
            dialogConfirmation.weeks
              ? "指定周次"
              : dialogConfirmation.recordOnly
                ? "仅删除本条上课记录"
                : "全部上课记录"
          }`}
          actions={[
            {
              label: "取消",
              role: "cancel",
              onPress: () => setDeleteConfirmation(null),
            },
            {
              label: "确认删除",
              role: "destructive",
              onPress: confirmDelete,
            },
          ]}
        >
          <DeleteDialogContent
            deleteConfirmation={dialogConfirmation}
            switchDeleteScope={switchDeleteScope}
            maxRowsHeight={winH * 0.28}
          />
        </PrismDialog>
      ) : null}
    </>
  );
}

function DeleteDialogContent({
  deleteConfirmation,
  switchDeleteScope,
  maxRowsHeight,
}: {
  deleteConfirmation: DeleteConfirmation;
  switchDeleteScope: (recordOnly: boolean) => void;
  maxRowsHeight: number;
}) {
  const { colorScheme } = usePrismTheme();
  const blockSurface = usePrismNestedFill("block");

  return (
    <View style={styles.dialogBody}>
      {!deleteConfirmation.weeks && deleteConfirmation.siblingCount > 1 ? (
        <PrismSegmentedControl
          size="sm"
          value={deleteConfirmation.recordOnly ? "one" : "all"}
          onChange={(next) => switchDeleteScope(next === "one")}
          style={styles.dialogScopeSeg}
          options={[
            { key: "one", label: "仅删本条记录" },
            {
              key: "all",
              label: `删除全部 ${deleteConfirmation.siblingCount} 条`,
            },
          ]}
        />
      ) : null}

      <ScrollView
        style={{ maxHeight: maxRowsHeight }}
        keyboardShouldPersistTaps="handled"
      >
        {deleteConfirmation.rows.map((row) => (
          <View
            key={row.id}
            style={[styles.deleteRowBox, { backgroundColor: blockSurface }]}
          >
            <Text style={[styles.deleteRowTitle, { color: colorScheme.onSurface }]}>
              {WEEKDAY_LABELS[row.weekday - 1]} · 第{row.startPeriod}
              {row.endPeriod !== row.startPeriod ? `–${row.endPeriod}` : ""}节
            </Text>
            <Text
              style={[
                styles.deleteRowWeeks,
                { color: colorScheme.onSurfaceVariant },
              ]}
            >
              第 {[...new Set(row.weeks)].sort((a, b) => a - b).join("、")} 周
            </Text>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

interface EditorBodyProps {
  scrollRef: React.RefObject<ScrollViewInstance | null>;
  exceptionOpen: boolean;
  setExceptionOpen: (v: boolean) => void;
  course?: Course;
  exceptionSchedule?: Schedule;
  currentWeek: number;
  onClose: () => void;
  draft: Omit<Course, "id">;
  weekdays: number[];
  setWeekdays: (days: number[]) => void;
  setWeeks: (weeks: number[]) => void;
  setDraft: React.Dispatch<React.SetStateAction<Omit<Course, "id">>>;
  set: <K extends keyof Omit<Course, "id">>(
    key: K,
    value: Omit<Course, "id">[K],
  ) => void;
  creditText: string;
  setCreditText: (v: string) => void;
  scope: "record" | "selected";
  setScope: (s: "record" | "selected") => void;
  targetWeeks: number[];
  setTargetWeeks: React.Dispatch<React.SetStateAction<number[]>>;
  periodOptions: number[];
  weekOptions: number[];
  periods: Period[];
  timePickerField: "startTime" | "endTime" | null;
  setTimePickerField: (f: "startTime" | "endTime" | null) => void;
  openTimePicker: (f: "startTime" | "endTime") => void;
  applyWeekPreset: (
    pool: number[],
    preset: "all" | "odd" | "even" | "firstHalf" | "secondHalf" | "clear",
    setter: (next: number[]) => void,
  ) => void;
  draftConflicts: string[];
  focusTopField: () => void;
  handleSavePress: () => void;
  openDeleteConfirmation: () => void;
  hasDeleteHandler: boolean;
}

function CourseEditorPanelBody({
  scrollRef,
  exceptionOpen,
  setExceptionOpen,
  course,
  exceptionSchedule,
  currentWeek,
  onClose,
  draft,
  weekdays,
  setWeekdays,
  setWeeks,
  setDraft,
  set,
  creditText,
  setCreditText,
  scope,
  setScope,
  targetWeeks,
  setTargetWeeks,
  periodOptions,
  weekOptions,
  periods,
  timePickerField,
  setTimePickerField,
  openTimePicker,
  applyWeekPreset,
  draftConflicts,
  focusTopField,
  handleSavePress,
  openDeleteConfirmation,
  hasDeleteHandler,
}: EditorBodyProps) {
  const { colorScheme } = usePrismTheme();
  const insetSurface = usePrismNestedFill("inset");
  const scrollGesture = useMemo(() => Gesture.Native(), []);

  const scrollBody = (
    <ScrollView
      ref={scrollRef}
      style={styles.scrollBody}
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      {exceptionOpen && course && exceptionSchedule ? (
        <CourseExceptionForm
          course={course}
          schedule={exceptionSchedule}
          currentWeek={currentWeek}
          onClose={() => setExceptionOpen(false)}
          onDone={onClose}
        />
      ) : (
        <>
          {course && exceptionSchedule ? (
            <View style={styles.exceptionBar}>
              <PrismChip
                label="临时调课 / 停课 / 补课"
                icon="swap-horizontal"
                size="sm"
                selected
                onPress={() => {
                  setExceptionOpen(true);
                  scrollRef.current?.scrollTo({ y: 0, animated: false });
                }}
              />
            </View>
          ) : null}

          <Field
            label="课程名称"
            value={draft.name}
            placeholder="如：数据结构"
            onChange={(v) => set("name", v)}
            onFocus={focusTopField}
          />
          <View style={styles.twoCols}>
            <View style={styles.flexOne}>
              <Field
                label="授课教师"
                value={draft.teacher}
                placeholder="选填"
                onChange={(v) => set("teacher", v)}
                onFocus={focusTopField}
              />
            </View>
            <View style={styles.creditCol}>
              <Field
                label="学分"
                value={creditText}
                placeholder="如 3.0"
                keyboardType="decimal-pad"
                onChange={setCreditText}
                onFocus={focusTopField}
              />
            </View>
          </View>
          <Field
            label="上课教室"
            value={draft.classroom}
            placeholder="如：教三 210"
            onChange={(v) => set("classroom", v)}
            onFocus={focusTopField}
          />
          <Field
            label="课程备注（选填：群号 / 教材 / 考核方式等）"
            value={draft.note ?? ""}
            placeholder="在日视图课程卡片上展示摘要"
            onChange={(v) => set("note", v)}
            multiline
          />

          {course ? (
            <View style={styles.scopeSection}>
              <Text
                style={[
                  styles.sectionLabel,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                修改 / 删除范围（本条：{WEEKDAY_LABELS[course.weekday - 1]} 第
                {course.startPeriod}
                {course.endPeriod !== course.startPeriod
                  ? `–${course.endPeriod}`
                  : ""}
                节）
              </Text>
              <PrismSegmentedControl
                size="sm"
                value={scope}
                onChange={setScope}
                options={[
                  { key: "record" as const, label: "整条重复记录" },
                  { key: "selected" as const, label: "仅指定周次" },
                ]}
              />

              {scope === "selected" ? (
                <>
                  <Text
                    style={[
                      styles.scopeHint,
                      { color: colorScheme.onSurfaceVariant },
                    ]}
                  >
                    仅拆分修改或删除本条记录中勾选的周次（已选{" "}
                    {targetWeeks.length} 周）
                  </Text>
                  <View style={styles.presetsWrap}>
                    {(
                      [
                        ["all", "全选"],
                        ["odd", "单周"],
                        ["even", "双周"],
                        ["clear", "清空"],
                      ] as const
                    ).map(([preset, title]) => (
                      <PrismChip
                        key={preset}
                        label={title}
                        size="sm"
                        selected={false}
                        onPress={() =>
                          applyWeekPreset(course.weeks, preset, setTargetWeeks)
                        }
                      />
                    ))}
                  </View>
                  <CourseSelectionGrid
                    options={course.weeks}
                    selected={targetWeeks}
                    onChange={setTargetWeeks}
                    scrollGesture={scrollGesture}
                    columns={8}
                  />
                </>
              ) : null}
            </View>
          ) : null}

          <Text
            style={[styles.sectionLabel, { color: colorScheme.onSurfaceVariant }]}
          >
            星期
          </Text>
          <View style={styles.weeksSection}>
            <CourseSelectionGrid
              options={WEEKDAYS}
              labels={WEEKDAY_LABELS}
              selected={weekdays}
              onChange={setWeekdays}
              scrollGesture={scrollGesture}
              columns={7}
            />
            <Text style={[styles.scopeHint, { color: colorScheme.onSurfaceVariant }]}>
              横向划过星期或周次可批量勾选或取消。所选星期共用下方节次和周次。
            </Text>
          </View>

          <View style={styles.periodCols}>
            <View style={styles.flexOne}>
              <Text
                style={[
                  styles.sectionLabel,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                开始节次 · 第{draft.startPeriod}节
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.periodScroll}
              >
                {periodOptions.map((p) => (
                  <PrismChip
                    key={p}
                    label={String(p)}
                    size="sm"
                    selected={draft.startPeriod === p}
                    onPress={() =>
                      setDraft((d) => ({
                        ...d,
                        startTime: undefined,
                        endTime: undefined,
                        startPeriod: p,
                        endPeriod: periodOptions.includes(d.endPeriod)
                          ? Math.max(p, d.endPeriod)
                          : p,
                      }))
                    }
                  />
                ))}
              </ScrollView>
            </View>
            <View style={styles.flexOne}>
              <Text
                style={[
                  styles.sectionLabel,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                结束节次 · 第{draft.endPeriod}节
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.periodScroll}
              >
                {periodOptions.map((p) => (
                  <PrismChip
                    key={p}
                    label={String(p)}
                    size="sm"
                    selected={draft.endPeriod === p}
                    disabled={p < draft.startPeriod}
                    onPress={() =>
                      setDraft((d) => ({
                        ...d,
                        endPeriod: p,
                        startTime: undefined,
                        endTime: undefined,
                      }))
                    }
                  />
                ))}
              </ScrollView>
            </View>
          </View>

          <View style={styles.twoCols}>
            <View style={styles.flexOne}>
              <Field
                label="精确开始时间（可选）"
                value={draft.startTime ?? ""}
                placeholder={
                  periods.find((p) => p.index === draft.startPeriod)
                    ?.startTime ?? "08:00"
                }
                onChange={(v) => set("startTime", v || undefined)}
                rightAction={
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="选择精确开始时间"
                    onPress={() => openTimePicker("startTime")}
                    style={[
                      styles.clockIconBtn,
                      { backgroundColor: insetSurface },
                    ]}
                  >
                    <Ionicons
                      name="time-outline"
                      size={17}
                      color={colorScheme.primary}
                    />
                  </Pressable>
                }
              />
            </View>
            <View style={styles.flexOne}>
              <Field
                label="精确结束时间（可选）"
                value={draft.endTime ?? ""}
                placeholder={
                  periods.find((p) => p.index === draft.endPeriod)?.endTime ??
                  "09:40"
                }
                onChange={(v) => set("endTime", v || undefined)}
                rightAction={
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="选择精确结束时间"
                    onPress={() => openTimePicker("endTime")}
                    style={[
                      styles.clockIconBtn,
                      { backgroundColor: insetSurface },
                    ]}
                  >
                    <Ionicons
                      name="time-outline"
                      size={17}
                      color={colorScheme.primary}
                    />
                  </Pressable>
                }
              />
            </View>
          </View>

          <PrismTimePickerSheet
            visible={timePickerField !== null}
            title={timePickerField === "endTime" ? "选择结束时间" : "选择开始时间"}
            value={
              timePickerField
                ? resolveClockFallback(
                    draft[timePickerField],
                    periods.find(
                      (p) =>
                        p.index ===
                        (timePickerField === "startTime"
                          ? draft.startPeriod
                          : draft.endPeriod),
                    )?.[timePickerField],
                  )
                : "08:00"
            }
            onConfirm={(clock) => {
              if (timePickerField) set(timePickerField, clock);
            }}
            onClose={() => setTimePickerField(null)}
          />

          {scope === "record" ? (
            <View style={styles.weeksSection}>
              <Text
                style={[
                  styles.sectionLabel,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                上课周次（已选 {draft.weeks.length} 周）
              </Text>
              <View style={styles.presetsWrap}>
                {(
                  [
                    ["all", "全选"],
                    ["odd", "单周"],
                    ["even", "双周"],
                    ["firstHalf", "前半学期"],
                    ["secondHalf", "后半学期"],
                    ["clear", "清空"],
                  ] as const
                ).map(([preset, title]) => (
                  <PrismChip
                    key={preset}
                    label={title}
                    size="sm"
                    selected={false}
                    onPress={() => applyWeekPreset(weekOptions, preset, setWeeks)}
                  />
                ))}
              </View>
              <CourseSelectionGrid
                options={weekOptions}
                selected={draft.weeks}
                onChange={setWeeks}
                scrollGesture={scrollGesture}
                columns={8}
              />
            </View>
          ) : null}

          <Text
            style={[styles.sectionLabel, { color: colorScheme.onSurfaceVariant }]}
          >
            课程色标
          </Text>
          <View style={styles.colorsRow}>
            {courseColorNames.map((name) => (
              <PrismColorSwatch
                key={name}
                hex={coursePalette[name].solid}
                label={`课程色标 ${COURSE_COLOR_LABELS[name]}`}
                selected={draft.color === name}
                onPress={() => set("color", name)}
                wide
              />
            ))}
          </View>

          {draftConflicts.length > 0 ? (
            <PrismCard
              radius={AppCorner.md}
              padding={12}
              fill={colorScheme.warningContainer}
              style={styles.conflictCard}
              contentStyle={styles.conflictInner}
            >
              <Ionicons
                name="warning"
                size={15}
                color={colorScheme.onWarningContainer}
              />
              <Text
                style={[
                  styles.conflictText,
                  { color: colorScheme.onWarningContainer },
                ]}
              >
                与「{draftConflicts.slice(0, 3).join("、")}
                」在部分周次存在时间冲突（仍可保存）
              </Text>
            </PrismCard>
          ) : null}

          <View style={styles.footerActions}>
            <PrismButton
              label={course ? "保存修改" : "添加课程"}
              variant="filled"
              size="md"
              fullWidth
              onPress={handleSavePress}
            />
            {course && hasDeleteHandler && exceptionSchedule ? (
              <PrismButton
                label="删除课程"
                variant="destructive"
                size="md"
                fullWidth
                onPress={openDeleteConfirmation}
              />
            ) : null}
          </View>
        </>
      )}
    </ScrollView>
  );
  return <GestureDetector gesture={scrollGesture}>{scrollBody}</GestureDetector>;
}

const styles = StyleSheet.create({
  scrollBody: {
    flex: 1,
    paddingHorizontal: 20,
  },
  scrollContent: {
    paddingBottom: 24,
  },
  flexOne: {
    flex: 1,
  },
  exceptionBar: {
    marginBottom: 14,
    flexDirection: "row",
  },
  fieldWrap: {
    marginBottom: 12,
  },
  fieldLabel: {
    marginBottom: 6,
    fontSize: 11.5,
    fontWeight: "600",
  },
  fieldRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  textInput: {
    flex: 1,
    borderRadius: AppCorner.md,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
  },
  multilineInput: {
    minHeight: 72,
  },
  twoCols: {
    flexDirection: "row",
    gap: 10,
  },
  creditCol: {
    width: 96,
  },
  scopeSection: {
    marginBottom: 14,
    gap: 8,
  },
  sectionLabel: {
    marginBottom: 6,
    fontSize: 11.5,
    fontWeight: "600",
  },
  scopeHint: {
    fontSize: 12,
  },
  presetsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  periodCols: {
    marginBottom: 14,
    flexDirection: "row",
    gap: 12,
  },
  periodScroll: {
    gap: 6,
  },
  clockIconBtn: {
    width: 42,
    height: 42,
    borderRadius: AppCorner.md,
    alignItems: "center",
    justifyContent: "center",
  },
  iosBox: {
    marginBottom: 12,
  },
  weeksSection: {
    marginBottom: 14,
    gap: 8,
  },
  colorsRow: {
    marginBottom: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  conflictCard: {
    marginBottom: 12,
  },
  conflictInner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  conflictText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: "600",
  },
  footerActions: {
    marginTop: 4,
    gap: 10,
  },
  dialogBody: {
    marginTop: 10,
    gap: 10,
  },
  dialogScopeSeg: {
    marginBottom: 2,
  },
  deleteRowBox: {
    marginBottom: 8,
    borderRadius: AppCorner.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  deleteRowTitle: {
    fontSize: 13.5,
    fontWeight: "600",
  },
  deleteRowWeeks: {
    marginTop: 3,
    fontSize: 12,
  },
});
