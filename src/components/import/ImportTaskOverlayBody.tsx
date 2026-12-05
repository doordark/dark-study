import Ionicons from "@expo/vector-icons/Ionicons";
import { router, usePathname } from "expo-router";
import React from "react";
import {
  BackHandler,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  cancelAnimation,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import Svg, { Circle, Defs, LinearGradient, Stop } from "react-native-svg";

import { ImportRowEditor, type ImportRowEditorProps } from "@/components/ImportRowEditor";
import {
  PrismButton,
  PrismChip,
  PrismLiquidGlass,
  prismAlert,
  usePrismNestedFill,
} from "@/components/prism";
import { useSheetPresence } from "@/components/prism/PrismSheet";
import { useImportTask, type TaskStatus } from "@/store/useImportTask";
import { extendPeriodsToCount, useStore } from "@/store/useStore";
import { rgba, shiftColorTone, type PrismColorScheme } from "@/theme/hct";
import { beginOverlayRouteHandoff } from "@/theme/navigationMotion";
import {
  ElevatedSurfaceTheme,
  SheetScope,
  usePrismTheme,
  useScaledFont,
} from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import type { MergeReport, Period, Schedule } from "@/types";
import {
  formatCourseGpa,
  gradeDuplicateKey,
  semesterLabel,
} from "@/utils/grades";
import { tapHaptic } from "@/utils/haptics";

const BALL_SIZE = 52;
const EDGE_PAD = 10;
const PRESS_SPRING = { damping: 15, stiffness: 150, mass: 0.6 };

/** 进度环尺寸 */
const RING_R = (BALL_SIZE - 7) / 2;
const RING_C = 2 * Math.PI * RING_R;

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** [1,2,3,5] → "1-3,5"，用于预览每门课实际的上课周次 */
function weeksLabel(weeks: number[]): string {
  const sorted = [...weeks].sort((a, b) => a - b);
  if (!sorted.length) return "-";
  const parts: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];
  const flush = () => {
    parts.push(start === prev ? `${start}` : `${start}-${prev}`);
  };
  for (const w of sorted.slice(1)) {
    if (w === prev + 1) {
      prev = w;
      continue;
    }
    flush();
    start = w;
    prev = w;
  }
  flush();
  return parts.join(",");
}

function resolveStatusMeta(
  status: Exclude<TaskStatus, "idle">,
  colorScheme: PrismColorScheme,
  isDark: boolean,
): {
  icon: "sparkles" | "checkmark" | "alert";
  tint: string;
  tint2: string;
  label: string;
} {
  const toneShift = isDark ? -8 : 8;
  switch (status) {
    case "done":
      return {
        icon: "checkmark",
        tint: colorScheme.success,
        tint2: shiftColorTone(colorScheme.success, toneShift),
        label: "完成",
      };
    case "error":
      return {
        icon: "alert",
        tint: colorScheme.error,
        tint2: shiftColorTone(colorScheme.error, toneShift),
        label: "失败",
      };
    case "analyzing":
    default:
      return {
        icon: "sparkles",
        tint: colorScheme.primary,
        tint2: shiftColorTone(colorScheme.primary, toneShift),
        label: "分析中",
      };
  }
}

/**
 * 全局导入任务悬浮层：
 * - 弹窗形态：进度条 + 阶段文案，可「收起」为进度球，也可随时取消
 * - 进度球形态：吸附屏幕边框、可拖动、点按还原弹窗
 * - 挂载于根布局，退出导入页后任务继续后台分析
 */
export function ImportTaskOverlayBody() {
  const status = useImportTask((s) => s.status);
  const expanded = useImportTask((s) => s.expanded);
  const seq = useImportTask((s) => s.seq);

  if (status === "idle") return null;

  return (
    <View pointerEvents="box-none" style={styles.rootHost}>
      {expanded ? <TaskDialog key={seq} /> : <ProgressBall />}
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/*  弹窗形态                                                                   */
/* -------------------------------------------------------------------------- */

function TaskDialog() {
  return (
    <ElevatedSurfaceTheme>
      <SheetScope inSheet>
        <TaskDialogContent />
      </SheetScope>
    </ElevatedSurfaceTheme>
  );
}

interface RetainedEditorState {
  target: NonNullable<ImportRowEditorProps["target"]>;
  pages?: number[];
}

function TaskDialogContent() {
  const { colorScheme, isDark } = usePrismTheme();
  const blockFill = usePrismNestedFill("block");
  const reducedMotion = useReducedMotion();

  const titleSize = useScaledFont(15);
  const subtitleSize = useScaledFont(11);
  const bodySize = useScaledFont(11.5);
  const rowTextSize = useScaledFont(11);
  const captionSize = useScaledFont(10);

  const status = useImportTask((s) => s.status);
  const label = useImportTask((s) => s.label);
  const sourceLabel = useImportTask((s) => s.sourceLabel);
  const phase = useImportTask((s) => s.phase);
  const progress = useImportTask((s) => s.progress);
  const message = useImportTask((s) => s.message);
  const result = useImportTask((s) => s.result);
  const [editing, setEditing] = React.useState<number | null>(null);
  const retry = useImportTask((s) => s.retry);
  const setExpanded = useImportTask((s) => s.setExpanded);
  const clear = useImportTask((s) => s.clear);
  const cancel = useImportTask((s) => s.cancel);
  const ack = useImportTask((s) => s.ack);

  const importSchedule = useStore((s) => s.importSchedule);
  const setPeriods = useStore((s) => s.setPeriods);
  const addPeriodPreset = useStore((s) => s.addPeriodPreset);
  const updatePeriodPreset = useStore((s) => s.updatePeriodPreset);
  const applyPeriodPreset = useStore((s) => s.applyPeriodPreset);
  const addScheduleWithData = useStore((s) => s.addScheduleWithData);
  const mergeIncoming = useStore((s) => s.mergeIncoming);
  const upsertGrades = useStore((s) => s.upsertGrades);
  const existingGrades = useStore((s) => s.grades);
  const gradeYears = useStore((s) => s.gradeYears);
  const gradeTypes = useStore((s) => s.gradeTypes);
  const activeGradeYearId = useStore((s) => s.activeGradeYearId);
  const activeSchedule = useStore(
    (s) =>
      s.schedules.find((x) => x.id === s.activeScheduleId) ?? s.schedules[0],
  );
  const currentCourseCount = activeSchedule?.courses.length ?? 0;
  const hasCourses = currentCourseCount > 0;
  const pathname = usePathname();

  const [pick, setPick] = React.useState<
    "none" | "choose" | "mergeConfirm" | "replaceConfirm" | "gradeDupConfirm"
  >("none");

  React.useEffect(() => {
    if (Platform.OS !== "android" || editing !== null) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (status === "analyzing" || result) {
        setExpanded(false);
      } else {
        clear();
      }
      return true;
    });
    return () => sub.remove();
  }, [clear, editing, result, setExpanded, status]);

  /* ---------------- 课表适用周数：默认沿用识别出的每门课周次 ---------------- */
  const scheduleResult =
    result?.type === "schedule" ? result.schedule : undefined;
  const scheduleKey = scheduleResult?.id ?? "none";
  const [weekSelState, setWeekSelState] = React.useState<{
    key: string;
    value: number[] | null;
  }>({ key: scheduleKey, value: null });
  const weekSel = weekSelState.key === scheduleKey ? weekSelState.value : null;
  const setWeekSel: React.Dispatch<React.SetStateAction<number[] | null>> = (
    next,
  ) =>
    setWeekSelState((prev) => {
      const current = prev.key === scheduleKey ? prev.value : null;
      const value = typeof next === "function" ? next(current) : next;
      return { key: scheduleKey, value };
    });
  const totalWeeks = Math.max(
    1,
    activeSchedule?.totalWeeks ?? scheduleResult?.totalWeeks ?? 18,
  );
  const allWeeks = React.useMemo(
    () => Array.from({ length: totalWeeks }, (_, i) => i + 1),
    [totalWeeks],
  );
  const applyWeeks = weekSel?.length ? weekSel : allWeeks;
  const withWeeks = React.useCallback(
    (s: Schedule): Schedule =>
      weekSel?.length
        ? { ...s, courses: s.courses.map((c) => ({ ...c, weeks: weekSel })) }
        : s,
    [weekSel],
  );

  /**
   * 修复反选 Bug：未手动覆盖（null）时点选某周 w，直接开始选中 [w]；
   * 若取消最后一周，自动回到「沿用识别周次（null）」。
   */
  const toggleWeek = (w: number) =>
    setWeekSel((prev) => {
      if (prev === null) return [w];
      const next = prev.includes(w)
        ? prev.filter((x) => x !== w)
        : [...prev, w].sort((a, b) => a - b);
      return next.length ? next : null;
    });

  /** 融合：先 dryRun 预检冲突，有冲突则先进确认页 */
  const applyMerge = () => {
    if (!result || result.type !== "schedule" || !result.schedule.courses.length) return;
    const preview = mergeIncoming(withWeeks(result.schedule), { dryRun: true });
    if (preview.conflicts.length) {
      setPick("mergeConfirm");
      return;
    }
    doMerge();
  };

  const doMerge = () => {
    if (!result || result.type !== "schedule" || !result.schedule.courses.length) return;
    const r = mergeIncoming(withWeeks(result.schedule));
    ack(
      `已融合 ${r.added} 门课程到当前课表${
        r.skipped ? `，${r.skipped} 门无法映射已跳过` : ""
      }${r.conflicts.length ? `；⚠ ${r.conflicts.length} 处时间冲突已标注` : ""}`,
    );
  };

  const applyNew = () => {
    if (!result || result.type !== "schedule" || !result.schedule.courses.length) return;
    addScheduleWithData(withWeeks(result.schedule));
    ack(
      `已新建课表「${result.schedule.name?.trim() || "导入课表"}」，导入 ${result.schedule.courses.length} 门课程`,
    );
  };

  const applyReplace = () => {
    if (!result || result.type !== "schedule" || !result.schedule.courses.length) return;
    importSchedule(withWeeks(result.schedule));
    ack(
      `已覆盖当前课表，导入 ${result.schedule.courses.length} 门课程（已保留当前作息设置）`,
    );
  };

  /* ---------------- 成绩重复项检测 ---------------- */
  const gradeTargetYearId =
    result?.type === "grades"
      ? (result.yearId && gradeYears.some((y) => y.id === result.yearId)
          ? result.yearId
          : activeGradeYearId)
      : activeGradeYearId;

  const existingGradeKeys = React.useMemo(
    () =>
      new Set(
        existingGrades.map((g) =>
          gradeDuplicateKey(g.yearId, g.semester, g.name),
        ),
      ),
    [existingGrades],
  );

  const duplicateGradeCount = React.useMemo(() => {
    if (result?.type !== "grades") return 0;
    return result.grades.filter((g) =>
      existingGradeKeys.has(
        gradeDuplicateKey(gradeTargetYearId, g.semester, g.name),
      ),
    ).length;
  }, [result, existingGradeKeys, gradeTargetYearId]);

  const scheduleCourseCount =
    result?.type === "schedule" ? result.schedule.courses.length : 0;
  const gradeCount = result?.type === "grades" ? result.grades.length : 0;

  // 在确认态中若用户删空课程/成绩或消除了全部重复项，立即退出确认态，避免用空列表误覆盖现有数据
  const effectivePick =
    result?.type === "schedule" && scheduleCourseCount === 0
      ? "none"
      : result?.type === "grades" &&
          pick === "gradeDupConfirm" &&
          (gradeCount === 0 || duplicateGradeCount === 0)
        ? "none"
        : pick;

  if (effectivePick !== pick) {
    setPick("none");
  }

  // 确认融合时实时根据当前课程列表、周次覆盖与当前课表重算冲突，避免删改行后预览陈旧
  const mergePreview = React.useMemo<MergeReport | null>(() => {
    if (
      effectivePick !== "mergeConfirm" ||
      result?.type !== "schedule" ||
      !result.schedule.courses.length ||
      !activeSchedule
    ) {
      return null;
    }
    return mergeIncoming(withWeeks(result.schedule), { dryRun: true });
  }, [effectivePick, result, activeSchedule, mergeIncoming, withWeeks]);

  const commitGrades = (
    mode: "skipDuplicates" | "overwriteDuplicates" | "append",
  ) => {
    if (!result || result.type !== "grades" || !result.grades.length) return;
    const rows = result.grades.map((g) => ({ ...g, yearId: gradeTargetYearId }));
    const summary = upsertGrades(rows, mode);
    const parts = [
      summary.added ? `新增 ${summary.added} 条` : null,
      summary.updated ? `更新 ${summary.updated} 条` : null,
      summary.skipped ? `跳过重复 ${summary.skipped} 条` : null,
    ].filter(Boolean);
    const yearName =
      gradeYears.find((y) => y.id === gradeTargetYearId)?.name ?? "当前学年";
    ack(`成绩导入完成（${yearName}）：${parts.join("，") || "无变更"}`);
  };

  const handleImportGradesPress = () => {
    if (!result || result.type !== "grades" || !result.grades.length) return;
    if (duplicateGradeCount > 0) {
      setPick("gradeDupConfirm");
      return;
    }
    commitGrades("append");
  };

  const commitPeriods = (mode: "overwrite" | "create", rawPeriods: Period[]) => {
    const state = useStore.getState();
    const scope =
      result?.type === "periods" ? (result.periodScope ?? "all") : "all";
    const targetPresetId =
      (result?.type === "periods" ? result.periodPresetId : undefined) ||
      state.defaultPeriodPresetId ||
      state.periodPresets[0]?.id;

    try {
      if (mode === "create") {
        const newId = addPeriodPreset(
          `识别作息 ${state.periodPresets.length + 1}`,
          rawPeriods,
        );
        const res = applyPeriodPreset(newId, scope);
        const skipNote = res.skipped.length
          ? `（已跳过节次不兼容的课表：${res.skipped.join("、")}）`
          : "";
        ack(`已存为新命名作息表并应用${skipNote}`);
        return;
      }

      if (targetPresetId) {
        const res = updatePeriodPreset(targetPresetId, rawPeriods, scope);
        const skipNote = res.skipped.length
          ? `（已跳过节次不兼容的课表：${res.skipped.join("、")}）`
          : "";
        ack(`作息时间表已更新并应用${skipNote}`);
      } else {
        setPeriods(rawPeriods);
        ack("作息表已应用，可在设置 → 课表与学期 → 作息时间表查看和编辑");
      }
    } catch (error) {
      prismAlert(
        "无法应用作息",
        error instanceof Error ? error.message : "作息时间无效",
      );
    }
  };

  const handleApplyPeriods = (mode: "overwrite" | "create" = "overwrite") => {
    if (!result || result.type !== "periods" || !result.periods.length) return;
    const state = useStore.getState();
    const scope = result.periodScope ?? "all";
    const scopedSchedules =
      scope === "all"
        ? state.schedules
        : state.schedules.filter((x) => x.id === scope);
    const targetSched =
      scopedSchedules[0] ??
      state.schedules.find((x) => x.id === state.activeScheduleId) ??
      state.schedules[0];
    const maxUsed = Math.max(
      0,
      ...(scope === "all"
        ? state.schedules.flatMap((s) => s.courses.map((c) => c.endPeriod))
        : (targetSched?.courses.map((c) => c.endPeriod) ?? [])),
    );
    if (maxUsed > result.periods.length) {
      prismAlert(
        "课表包含更高节次的课程",
        `识别出 ${result.periods.length} 节作息，但适用课表中有排到第 ${maxUsed} 节的课程。是否按末节时长自动顺延补齐至 ${maxUsed} 节后应用？`,
        [
          { text: "取消", style: "cancel" },
          {
            text: `补齐至 ${maxUsed} 节并应用`,
            onPress: () => {
              const extended = extendPeriodsToCount(result.periods, maxUsed);
              commitPeriods(mode, extended);
            },
          },
        ],
      );
      return;
    }
    commitPeriods(mode, result.periods);
  };

  const typeName = (id: string) =>
    gradeTypes.find((t) => t.id === id)?.name ?? "未分类";

  const meta = resolveStatusMeta(
    status === "idle" ? "analyzing" : status,
    colorScheme,
    isDark,
  );
  const titleLabel = label || "AI 智能导入";

  const goto = (path: "/import" | "/grades") => {
    beginOverlayRouteHandoff();
    clear();
    if (pathname !== path) {
      if (path === "/grades") router.navigate(path);
      else router.push(path);
    }
  };

  // 给课表行编辑器提供安全的作息与总周数上下文
  const editorSchedule = React.useMemo(() => {
    if (result?.type !== "schedule") return undefined;
    const base = activeSchedule ?? result.schedule;
    const maxCoursePeriod = Math.max(
      base.periods.length,
      ...result.schedule.courses.map((c) => c.endPeriod),
    );
    return {
      ...base,
      totalWeeks,
      periods: extendPeriodsToCount(base.periods, maxCoursePeriod),
    };
  }, [result, activeSchedule, totalWeeks]);

  const currentEditingState = React.useMemo<RetainedEditorState | null>(() => {
    if (editing == null) return null;
    if (
      result?.type === "schedule" &&
      editorSchedule &&
      result.schedule.courses[editing]
    ) {
      return {
        pages: result.sources?.[editing]?.pages,
        target: {
          type: "course",
          schedule: editorSchedule,
          course: result.schedule.courses[editing],
          save: (course) =>
            useImportTask.getState().editCourse(result, editing, course),
        },
      };
    }
    if (result?.type === "grades" && result.grades[editing]) {
      return {
        pages: result.sources?.[editing]?.pages,
        target: {
          type: "grade",
          grade: result.grades[editing],
          save: (grade) =>
            useImportTask.getState().editGrade(result, editing, grade),
        },
      };
    }
    if (result?.type === "periods" && result.periods[editing]) {
      return {
        target: {
          type: "period",
          period: result.periods[editing],
          save: (period) =>
            useImportTask.getState().editPeriod(result, editing, period),
        },
      };
    }
    return null;
  }, [editing, editorSchedule, result]);

  const editingVisible = Boolean(currentEditingState);
  const editingPresence = useSheetPresence(editingVisible);
  const [retainedEditor, setRetainedEditor] =
    React.useState<RetainedEditorState | null>(currentEditingState);
  if (currentEditingState && currentEditingState !== retainedEditor) {
    setRetainedEditor(currentEditingState);
  }
  const activeEditor = currentEditingState ?? retainedEditor;

  return (
    <View style={styles.dialogBackdropHost}>
      <Pressable
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: colorScheme.modalScrim },
        ]}
        onPress={() => {
          if (status === "analyzing") return;
          if (result) setExpanded(false);
          else clear();
        }}
      />

      <Animated.View
        entering={
          reducedMotion
            ? undefined
            : FadeInDown.duration(200).easing(Easing.out(Easing.cubic))
        }
        style={styles.dialogWrap}
      >
        <PrismLiquidGlass
          preset="alert"
          radius={AppCorner.alert}
          shadow="menu"
          contentStyle={styles.dialogInner}
        >
          {/* 头部 */}
          <View style={styles.headerRow}>
            <View
              style={[
                styles.headerIconBox,
                { backgroundColor: rgba(meta.tint, isDark ? 0.22 : 0.14) },
              ]}
            >
              <Ionicons name={meta.icon} size={20} color={meta.tint} />
            </View>
            <View style={styles.headerTextCol}>
              <Text
                style={{
                  fontSize: titleSize,
                  fontWeight: "700",
                  color: colorScheme.onSurface,
                }}
              >
                {status === "analyzing"
                  ? `${sourceLabel}已导入 · 正在分析`
                  : status === "done"
                    ? `${titleLabel}完成`
                    : `${titleLabel}失败`}
              </Text>
              <Text
                style={{
                  marginTop: 2,
                  fontSize: subtitleSize,
                  color: colorScheme.onSurfaceVariant,
                }}
              >
                {titleLabel}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                status === "analyzing" ? "收起为悬浮球" : "关闭弹窗"
              }
              hitSlop={8}
              onPress={() => {
                tapHaptic();
                if (status === "analyzing") setExpanded(false);
                else clear();
              }}
              style={({ pressed }) => [
                styles.topIconBtn,
                {
                  backgroundColor: blockFill,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
            >
              <Ionicons
                name={status === "analyzing" ? "remove" : "close"}
                size={16}
                color={colorScheme.onSurfaceVariant}
              />
            </Pressable>
          </View>

          {/* 进度区（仅分析中） */}
          {status === "analyzing" ? (
            <View style={styles.progressWrap}>
              <View
                style={[
                  styles.progressTrack,
                  { backgroundColor: rgba(colorScheme.onSurface, 0.12) },
                ]}
              >
                <Animated.View
                  style={[
                    styles.progressFill,
                    {
                      width: `${progress}%`,
                      backgroundColor: meta.tint,
                    },
                  ]}
                />
              </View>
              <View style={styles.progressMetaRow}>
                <Text
                  style={[
                    styles.progressPhaseText,
                    { fontSize: subtitleSize, color: colorScheme.onSurfaceVariant },
                  ]}
                >
                  {phase}
                </Text>
                <Text
                  style={[
                    styles.progressPctText,
                    { fontSize: subtitleSize, color: meta.tint },
                  ]}
                >
                  {Math.round(progress)}%
                </Text>
              </View>
            </View>
          ) : (
            <View style={[styles.blockBox, { backgroundColor: blockFill }]}>
              <Text
                style={{
                  fontSize: bodySize,
                  lineHeight: Math.round(bodySize * 1.42),
                  color: colorScheme.onSurfaceVariant,
                }}
              >
                {message}
              </Text>
            </View>
          )}

          {/* 失败页重试条 */}
          {retry ? (
            <View
              style={[
                styles.retryBox,
                { backgroundColor: colorScheme.warningContainer },
              ]}
            >
              <Text
                style={{
                  fontSize: bodySize,
                  lineHeight: Math.round(bodySize * 1.4),
                  color: colorScheme.onWarningContainer,
                }}
              >
                原批次第 {retry.pages.join("、")} 张未识别成功。
                {result ? "已识别的结果会保留。" : ""}
              </Text>
              <PrismButton
                label="只重试失败图片"
                variant="filled"
                size="compact"
                onPress={() => void retry.run()}
              />
            </View>
          ) : null}

          {/* 课表预览 */}
          {result?.type === "schedule" ? (
            <View style={[styles.sectionBox, { backgroundColor: blockFill }]}>
              <View style={styles.sectionHeaderRow}>
                <Text
                  style={{
                    fontSize: subtitleSize,
                    fontWeight: "600",
                    color: colorScheme.onSurface,
                  }}
                >
                  课表适用周数
                </Text>
                <View style={styles.weekQuickActions}>
                  <Pressable hitSlop={4} onPress={() => setWeekSel(allWeeks)}>
                    <Text
                      style={{
                        fontSize: captionSize,
                        fontWeight: "600",
                        color: colorScheme.onSurfaceVariant,
                      }}
                    >
                      全选
                    </Text>
                  </Pressable>
                  <Pressable
                    hitSlop={4}
                    onPress={() =>
                      setWeekSel(allWeeks.filter((w) => w % 2 === 1))
                    }
                  >
                    <Text
                      style={{
                        fontSize: captionSize,
                        fontWeight: "600",
                        color: colorScheme.onSurfaceVariant,
                      }}
                    >
                      单周
                    </Text>
                  </Pressable>
                  <Pressable
                    hitSlop={4}
                    onPress={() =>
                      setWeekSel(allWeeks.filter((w) => w % 2 === 0))
                    }
                  >
                    <Text
                      style={{
                        fontSize: captionSize,
                        fontWeight: "600",
                        color: colorScheme.onSurfaceVariant,
                      }}
                    >
                      双周
                    </Text>
                  </Pressable>
                  <Pressable hitSlop={4} onPress={() => setWeekSel(null)}>
                    <Text
                      style={{
                        fontSize: captionSize,
                        fontWeight: "600",
                        color: colorScheme.primary,
                      }}
                    >
                      沿用识别
                    </Text>
                  </Pressable>
                </View>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.weekScroll}
                contentContainerStyle={styles.weekScrollContent}
              >
                {allWeeks.map((w) => (
                  <PrismChip
                    key={w}
                    label={String(w)}
                    size="sm"
                    selected={weekSel?.includes(w) ?? false}
                    accessibilityRole="checkbox"
                    accessibilityLabel={`第 ${w} 周`}
                    onPress={() => toggleWeek(w)}
                    style={styles.weekChip}
                  />
                ))}
              </ScrollView>

              <Text
                style={{
                  marginTop: 4,
                  fontSize: captionSize,
                  color: colorScheme.onSurfaceVariant,
                }}
              >
                {weekSel == null
                  ? "默认保留每门课识别出的周次；点选上方周次可统一覆盖全部课程"
                  : `已选 ${applyWeeks.length} 周（第 ${weeksLabel(applyWeeks)} 周），将统一覆盖全部课程`}
              </Text>

              <ScrollView
                style={styles.previewListTall}
                nestedScrollEnabled
                showsVerticalScrollIndicator={false}
              >
                {result.schedule.courses.map((c, i) => (
                  <View
                    key={`${c.id || c.name}-${i}`}
                    style={[
                      styles.previewRow,
                      { borderBottomColor: colorScheme.divider },
                    ]}
                  >
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`修正课程 ${c.name}`}
                      onPress={() => setEditing(i)}
                      style={({ pressed }) => [
                        styles.previewRowMain,
                        { opacity: pressed ? 0.72 : 1 },
                      ]}
                    >
                      <Text
                        style={[
                          styles.previewRowText,
                          {
                            fontSize: rowTextSize,
                            lineHeight: Math.round(rowTextSize * 1.45),
                            color: colorScheme.onSurface,
                          },
                        ]}
                      >
                        {c.name}
                        {c.teacher ? `（${c.teacher}）` : ""} · 周{c.weekday}{" "}
                        第{c.startPeriod}–{c.endPeriod}节 · 第
                        {weeksLabel(c.weeks)}周
                        {result.sources?.[i]?.pages.length
                          ? ` · 图 ${result.sources[i].pages.join("、")}`
                          : ""}
                      </Text>
                      <Text
                        style={{
                          fontSize: rowTextSize,
                          fontWeight: "600",
                          color: colorScheme.primary,
                        }}
                      >
                        修正
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`移除识别课程 ${c.name}`}
                      hitSlop={6}
                      onPress={() =>
                        useImportTask.getState().removeCourse(result, i)
                      }
                      style={({ pressed }) => [
                        styles.rowDeleteBtn,
                        {
                          backgroundColor: rgba(colorScheme.error, 0.12),
                          opacity: pressed ? 0.7 : 1,
                        },
                      ]}
                    >
                      <Ionicons
                        name="trash-outline"
                        size={13}
                        color={colorScheme.error}
                      />
                    </Pressable>
                  </View>
                ))}
                {!result.schedule.courses.length ? (
                  <Text
                    style={[
                      styles.emptyHint,
                      {
                        fontSize: rowTextSize,
                        color: colorScheme.onSurfaceVariant,
                      },
                    ]}
                  >
                    已移除全部识别课程，可点击下方放弃并重新识别
                  </Text>
                ) : null}
              </ScrollView>
              <Text
                style={{
                  marginTop: 4,
                  fontSize: captionSize,
                  color: colorScheme.onSurfaceVariant,
                }}
              >
                共 {result.schedule.courses.length} 条上课记录
              </Text>
            </View>
          ) : null}

          {/* 作息表预览（支持逐行修正与删除误识别行） */}
          {result?.type === "periods" ? (
            <View style={[styles.sectionBox, { backgroundColor: blockFill }]}>
              <ScrollView
                style={styles.previewList}
                nestedScrollEnabled
                showsVerticalScrollIndicator={false}
              >
                {result.periods.map((p, i) => (
                  <View
                    key={`${p.index}-${p.startTime}-${i}`}
                    style={[
                      styles.previewRow,
                      { borderBottomColor: colorScheme.divider },
                    ]}
                  >
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`修正第 ${p.index} 节`}
                      onPress={() => setEditing(i)}
                      style={({ pressed }) => [
                        styles.previewRowMainBetween,
                        { opacity: pressed ? 0.72 : 1 },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: rowTextSize,
                          color: colorScheme.onSurface,
                        }}
                      >
                        {p.index}. {p.label} · {p.startTime}–{p.endTime}
                      </Text>
                      <Text
                        style={{
                          fontSize: rowTextSize,
                          fontWeight: "600",
                          color: colorScheme.primary,
                        }}
                      >
                        修正
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`移除第 ${p.index} 节`}
                      hitSlop={6}
                      onPress={() =>
                        useImportTask.getState().removePeriod(result, i)
                      }
                      style={({ pressed }) => [
                        styles.rowDeleteBtn,
                        {
                          backgroundColor: rgba(colorScheme.error, 0.12),
                          opacity: pressed ? 0.7 : 1,
                        },
                      ]}
                    >
                      <Ionicons
                        name="trash-outline"
                        size={13}
                        color={colorScheme.error}
                      />
                    </Pressable>
                  </View>
                ))}
                {!result.periods.length ? (
                  <Text
                    style={[
                      styles.emptyHint,
                      {
                        fontSize: rowTextSize,
                        color: colorScheme.onSurfaceVariant,
                      },
                    ]}
                  >
                    已移除全部节次，请放弃后重新识别
                  </Text>
                ) : null}
              </ScrollView>
              <Text
                style={{
                  marginTop: 4,
                  fontSize: captionSize,
                  color: colorScheme.onSurfaceVariant,
                }}
              >
                共 {result.periods.length} 节 · 点击行可修正时间，右侧可删多余行
              </Text>
            </View>
          ) : null}

          {/* 成绩预览（支持切换归属学年、逐行改学期/类型、单条删除与重复提醒） */}
          {result?.type === "grades" ? (
            <View style={[styles.sectionBox, { backgroundColor: blockFill }]}>
              {/* 归属学年快速切换 */}
              <View style={styles.yearRow}>
                <Text
                  style={{
                    marginRight: 8,
                    fontSize: captionSize,
                    fontWeight: "600",
                    color: colorScheme.onSurfaceVariant,
                  }}
                >
                  归入学年
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.yearChipsContent}
                  style={styles.yearScroll}
                >
                  {gradeYears.map((y) => (
                    <PrismChip
                      key={y.id}
                      label={y.name}
                      size="sm"
                      selected={y.id === gradeTargetYearId}
                      accessibilityRole="radio"
                      onPress={() =>
                        useImportTask
                          .getState()
                          .setGradeTargetYear(result, y.id)
                      }
                    />
                  ))}
                </ScrollView>
              </View>

              {duplicateGradeCount > 0 ? (
                <View
                  style={[
                    styles.dupBanner,
                    { backgroundColor: colorScheme.warningContainer },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: captionSize,
                      fontWeight: "600",
                      color: colorScheme.onWarningContainer,
                    }}
                  >
                    检测到 {duplicateGradeCount} 条与该学年已有成绩同名，点导入时可选择跳过或覆盖
                  </Text>
                </View>
              ) : null}

              <View style={styles.gradeHeaderRow}>
                <Text
                  style={[
                    styles.gradeColCourse,
                    {
                      fontSize: captionSize,
                      color: colorScheme.onSurfaceVariant,
                    },
                  ]}
                >
                  课程
                </Text>
                <Text
                  style={[
                    styles.gradeColCredit,
                    {
                      fontSize: captionSize,
                      color: colorScheme.onSurfaceVariant,
                    },
                  ]}
                >
                  学分
                </Text>
                <Text
                  style={[
                    styles.gradeColScore,
                    {
                      fontSize: captionSize,
                      color: colorScheme.onSurfaceVariant,
                    },
                  ]}
                >
                  分数
                </Text>
                <Text
                  style={[
                    styles.gradeColGpa,
                    {
                      fontSize: captionSize,
                      color: colorScheme.onSurfaceVariant,
                    },
                  ]}
                >
                  绩点
                </Text>
                <View style={styles.gradeColActionSpacer} />
              </View>

              <ScrollView
                style={styles.previewList}
                nestedScrollEnabled
                showsVerticalScrollIndicator={false}
              >
                {result.grades.map((g, i) => {
                  const isDup = existingGradeKeys.has(
                    gradeDuplicateKey(gradeTargetYearId, g.semester, g.name),
                  );
                  return (
                    <View
                      key={`${g.name}-${i}`}
                      style={[
                        styles.previewRow,
                        { borderBottomColor: colorScheme.divider },
                      ]}
                    >
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`修正成绩 ${g.name}`}
                        onPress={() => setEditing(i)}
                        style={({ pressed }) => [
                          styles.gradeRowBtn,
                          { opacity: pressed ? 0.72 : 1 },
                        ]}
                      >
                        <View style={styles.gradeColCourse}>
                          <Text
                            numberOfLines={1}
                            style={{
                              fontSize: rowTextSize,
                              fontWeight: "600",
                              color: colorScheme.onSurface,
                            }}
                          >
                            {g.name}
                            {isDup ? " [已存在]" : ""}
                          </Text>
                          <Text
                            numberOfLines={1}
                            style={{
                              fontSize: captionSize,
                              color: colorScheme.onSurfaceVariant,
                            }}
                          >
                            {semesterLabel(g.semester)} · {typeName(g.type)}
                            {result.sources?.[i]?.pages.length
                              ? ` · 图 ${result.sources[i].pages.join("、")}`
                              : ""}
                          </Text>
                        </View>
                        <Text
                          style={[
                            styles.gradeColCredit,
                            {
                              fontSize: rowTextSize,
                              color: colorScheme.onSurfaceVariant,
                            },
                          ]}
                        >
                          {g.credit != null ? g.credit : "待补"}
                        </Text>
                        <Text
                          style={[
                            styles.gradeColScore,
                            {
                              fontSize: rowTextSize,
                              color: colorScheme.onSurfaceVariant,
                            },
                          ]}
                        >
                          {g.score || "--"}
                        </Text>
                        <Text
                          style={[
                            styles.gradeColGpa,
                            {
                              fontSize: rowTextSize,
                              fontWeight: "600",
                              color: colorScheme.primary,
                            },
                          ]}
                        >
                          {formatCourseGpa(g.gpa)}
                        </Text>
                        <Text
                          style={{
                            marginLeft: 6,
                            fontSize: rowTextSize,
                            fontWeight: "600",
                            color: colorScheme.primary,
                          }}
                        >
                          改
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`移除识别成绩 ${g.name}`}
                        hitSlop={6}
                        onPress={() =>
                          useImportTask.getState().removeGrade(result, i)
                        }
                        style={({ pressed }) => [
                          styles.gradeDeleteBtn,
                          {
                            backgroundColor: rgba(colorScheme.error, 0.12),
                            opacity: pressed ? 0.7 : 1,
                          },
                        ]}
                      >
                        <Ionicons
                          name="trash-outline"
                          size={12}
                          color={colorScheme.error}
                        />
                      </Pressable>
                    </View>
                  );
                })}
                {!result.grades.length ? (
                  <Text
                    style={[
                      styles.emptyHint,
                      {
                        fontSize: rowTextSize,
                        color: colorScheme.onSurfaceVariant,
                      },
                    ]}
                  >
                    已移除全部识别成绩，可点击下方放弃
                  </Text>
                ) : null}
              </ScrollView>
              <Text
                style={{
                  marginTop: 4,
                  fontSize: captionSize,
                  color: colorScheme.onSurfaceVariant,
                }}
              >
                共 {result.grades.length} 条成绩 · 点行可改分数、学期与类型
              </Text>
            </View>
          ) : null}

          {/* 底部操作 */}
          <View style={styles.footerRow}>
            {status === "analyzing" ? (
              <>
                <PrismButton
                  label="取消识别"
                  variant="destructive"
                  size="section"
                  onPress={cancel}
                />
                <PrismButton
                  label="收起，后台分析"
                  variant="tonal"
                  size="section"
                  style={styles.flexOne}
                  onPress={() => setExpanded(false)}
                />
              </>
            ) : result?.type === "schedule" ? (
              effectivePick === "choose" ? (
                <View style={styles.colStack}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      tapHaptic();
                      applyMerge();
                    }}
                    style={({ pressed }) => [
                      styles.choiceCard,
                      {
                        backgroundColor: blockFill,
                        opacity: pressed ? 0.78 : 1,
                      },
                    ]}
                  >
                    <Ionicons
                      name="git-merge-outline"
                      size={16}
                      color={colorScheme.primary}
                    />
                    <View style={styles.choiceTextCol}>
                      <Text
                        style={{
                          fontSize: bodySize,
                          fontWeight: "600",
                          color: colorScheme.onSurface,
                        }}
                      >
                        融合到当前课表
                      </Text>
                      <Text
                        style={{
                          marginTop: 2,
                          fontSize: captionSize,
                          color: colorScheme.onSurfaceVariant,
                        }}
                      >
                        时间、周数自动对齐，保留现有课程与作息
                      </Text>
                    </View>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      tapHaptic();
                      applyNew();
                    }}
                    style={({ pressed }) => [
                      styles.choiceCard,
                      {
                        backgroundColor: blockFill,
                        opacity: pressed ? 0.78 : 1,
                      },
                    ]}
                  >
                    <Ionicons
                      name="duplicate-outline"
                      size={16}
                      color={colorScheme.success}
                    />
                    <View style={styles.choiceTextCol}>
                      <Text
                        style={{
                          fontSize: bodySize,
                          fontWeight: "600",
                          color: colorScheme.onSurface,
                        }}
                      >
                        新建课表
                      </Text>
                      <Text
                        style={{
                          marginTop: 2,
                          fontSize: captionSize,
                          color: colorScheme.onSurfaceVariant,
                        }}
                      >
                        存为独立课表并切换，当前课表不变
                      </Text>
                    </View>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      tapHaptic();
                      setPick("replaceConfirm");
                    }}
                    style={({ pressed }) => [
                      styles.choiceCard,
                      {
                        backgroundColor: blockFill,
                        opacity: pressed ? 0.78 : 1,
                      },
                    ]}
                  >
                    <Ionicons
                      name="refresh-outline"
                      size={16}
                      color={colorScheme.error}
                    />
                    <View style={styles.choiceTextCol}>
                      <Text
                        style={{
                          fontSize: bodySize,
                          fontWeight: "600",
                          color: colorScheme.onSurface,
                        }}
                      >
                        覆盖当前课表
                      </Text>
                      <Text
                        style={{
                          marginTop: 2,
                          fontSize: captionSize,
                          color: colorScheme.onSurfaceVariant,
                        }}
                      >
                        清空现有课程后导入（保留自定义作息）
                      </Text>
                    </View>
                  </Pressable>
                  <PrismButton
                    label="取消"
                    variant="text"
                    size="compact"
                    fullWidth
                    tintColor={colorScheme.onSurfaceVariant}
                    onPress={() => setPick("none")}
                  />
                </View>
              ) : effectivePick === "replaceConfirm" ? (
                <View style={styles.colStack}>
                  <View
                    style={[
                      styles.confirmBox,
                      {
                        backgroundColor: colorScheme.errorContainer,
                        borderColor: rgba(colorScheme.error, 0.35),
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: bodySize,
                        fontWeight: "700",
                        color: colorScheme.onErrorContainer,
                      }}
                    >
                      确认覆盖当前课表？
                    </Text>
                    <Text
                      style={{
                        marginTop: 4,
                        fontSize: rowTextSize,
                        lineHeight: Math.round(rowTextSize * 1.45),
                        color: colorScheme.onErrorContainer,
                      }}
                    >
                      将清空当前课表现有的 {currentCourseCount}{" "}
                      条课程记录（含手动调课记录），并用本次识别的{" "}
                      {result.schedule.courses.length}{" "}
                      条记录替换。当前作息时间表会保留。
                    </Text>
                  </View>
                  <View style={styles.rowActions}>
                    <PrismButton
                      label="返回"
                      variant="tonal"
                      size="section"
                      style={styles.flexOne}
                      onPress={() => setPick("choose")}
                    />
                    <PrismButton
                      label="确认覆盖"
                      variant="filled"
                      tintColor={colorScheme.error}
                      size="section"
                      style={styles.flexOne}
                      disabled={!result.schedule.courses.length}
                      onPress={applyReplace}
                    />
                  </View>
                </View>
              ) : effectivePick === "mergeConfirm" && mergePreview ? (
                <View style={styles.colStack}>
                  {mergePreview.conflicts.length > 0 ? (
                    <View
                      style={[
                        styles.confirmBox,
                        {
                          backgroundColor: colorScheme.warningContainer,
                          borderColor: rgba(colorScheme.warning, 0.4),
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: bodySize,
                          fontWeight: "600",
                          color: colorScheme.onWarningContainer,
                        }}
                      >
                        ⚠ 检测到 {mergePreview.conflicts.length} 处时间冲突
                      </Text>
                      {mergePreview.conflicts.slice(0, 4).map((c) => (
                        <Text
                          key={c}
                          numberOfLines={1}
                          style={{
                            marginTop: 4,
                            fontSize: rowTextSize,
                            color: colorScheme.onWarningContainer,
                          }}
                        >
                          · {c}
                        </Text>
                      ))}
                      {mergePreview.conflicts.length > 4 ? (
                        <Text
                          style={{
                            marginTop: 4,
                            fontSize: captionSize,
                            color: colorScheme.onWarningContainer,
                          }}
                        >
                          等共 {mergePreview.conflicts.length} 处…
                        </Text>
                      ) : null}
                      <Text
                        style={{
                          marginTop: 6,
                          fontSize: rowTextSize,
                          lineHeight: Math.round(rowTextSize * 1.45),
                          color: colorScheme.onWarningContainer,
                        }}
                      >
                        仍要融合吗？冲突课程会在日/周视图中用琥珀色标注
                      </Text>
                    </View>
                  ) : (
                    <View
                      style={[
                        styles.confirmBox,
                        {
                          backgroundColor: rgba(colorScheme.success, isDark ? 0.18 : 0.12),
                          borderColor: rgba(colorScheme.success, 0.35),
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: bodySize,
                          fontWeight: "600",
                          color: colorScheme.success,
                        }}
                      >
                        时间冲突已消除
                      </Text>
                      <Text
                        style={{
                          marginTop: 4,
                          fontSize: rowTextSize,
                          lineHeight: Math.round(rowTextSize * 1.45),
                          color: colorScheme.onSurfaceVariant,
                        }}
                      >
                        当前剩余 {result.schedule.courses.length} 条课程记录已无时间冲突，可直接确认融合。
                      </Text>
                    </View>
                  )}
                  <View style={styles.rowActions}>
                    <PrismButton
                      label="返回"
                      variant="tonal"
                      size="section"
                      style={styles.flexOne}
                      onPress={() => setPick("choose")}
                    />
                    <PrismButton
                      label="确认融合"
                      variant="filled"
                      tintColor={
                        mergePreview.conflicts.length > 0
                          ? colorScheme.warning
                          : colorScheme.primary
                      }
                      size="section"
                      style={styles.flexOne}
                      disabled={!result.schedule.courses.length}
                      onPress={doMerge}
                    />
                  </View>
                </View>
              ) : (
                <>
                  <PrismButton
                    label="放弃"
                    variant="tonal"
                    size="section"
                    style={styles.flexOne}
                    onPress={clear}
                  />
                  <PrismButton
                    label="导入课表"
                    variant="filled"
                    size="section"
                    style={styles.flexOne}
                    disabled={!result.schedule.courses.length}
                    onPress={() => {
                      if (!result.schedule.courses.length) return;
                      if (hasCourses) {
                        setPick("choose");
                        return;
                      }
                      importSchedule(withWeeks(result.schedule));
                      ack(
                        "已导入当前课表（保留现有作息），可在首页查看；开学/放假日期可在「设置」中调整",
                      );
                    }}
                  />
                </>
              )
            ) : result?.type === "periods" ? (
              <>
                <PrismButton
                  label="放弃"
                  variant="tonal"
                  size="section"
                  onPress={clear}
                />
                <PrismButton
                  label="存为新方案"
                  variant="tonal"
                  tintColor={colorScheme.tertiary}
                  size="section"
                  style={styles.flexOne}
                  disabled={!result.periods.length}
                  onPress={() => handleApplyPeriods("create")}
                />
                <PrismButton
                  label="覆盖当前"
                  variant="filled"
                  size="section"
                  style={styles.flexOne}
                  disabled={!result.periods.length}
                  onPress={() => handleApplyPeriods("overwrite")}
                />
              </>
            ) : result?.type === "grades" ? (
              effectivePick === "gradeDupConfirm" ? (
                <View style={styles.colStack}>
                  <Text
                    style={{
                      fontSize: rowTextSize,
                      fontWeight: "600",
                      color: colorScheme.warning,
                    }}
                  >
                    目标学年已有 {duplicateGradeCount} 门同名同期的成绩，请选择处理方式：
                  </Text>
                  <PrismButton
                    label="跳过重复（仅导入新增）"
                    variant="filled"
                    size="section"
                    fullWidth
                    onPress={() => commitGrades("skipDuplicates")}
                  />
                  <PrismButton
                    label="覆盖更新已有记录"
                    variant="tonal"
                    tintColor={colorScheme.warning}
                    size="section"
                    fullWidth
                    onPress={() => commitGrades("overwriteDuplicates")}
                  />
                  <View style={styles.rowActions}>
                    <PrismButton
                      label="全部保留（含重修）"
                      variant="tonal"
                      size="compact"
                      style={styles.flexOne}
                      onPress={() => commitGrades("append")}
                    />
                    <PrismButton
                      label="返回"
                      variant="text"
                      size="compact"
                      tintColor={colorScheme.onSurfaceVariant}
                      onPress={() => setPick("none")}
                    />
                  </View>
                </View>
              ) : (
                <>
                  <PrismButton
                    label="放弃"
                    variant="tonal"
                    size="section"
                    style={styles.flexOne}
                    onPress={clear}
                  />
                  <PrismButton
                    label={`导入 ${result.grades.length} 条成绩`}
                    variant="filled"
                    size="section"
                    style={styles.flexOne}
                    disabled={!result.grades.length}
                    onPress={handleImportGradesPress}
                  />
                </>
              )
            ) : result?.type === "count" ? (
              <>
                <PrismButton
                  label="关闭"
                  variant="tonal"
                  size="section"
                  style={styles.flexOne}
                  onPress={clear}
                />
                <PrismButton
                  label="去「成绩」查看"
                  variant="filled"
                  size="section"
                  style={styles.flexOne}
                  onPress={() => goto("/grades")}
                />
              </>
            ) : status === "error" ? (
              <>
                <PrismButton
                  label="关闭"
                  variant="tonal"
                  size="section"
                  style={styles.flexOne}
                  onPress={clear}
                />
                <PrismButton
                  label="重新识别"
                  variant="filled"
                  size="section"
                  style={styles.flexOne}
                  onPress={() => goto("/import")}
                />
              </>
            ) : (
              <PrismButton
                label="完成"
                variant="filled"
                size="section"
                style={styles.flexOne}
                onPress={clear}
              />
            )}
          </View>

          {status === "analyzing" ? (
            <Text
              style={{
                marginTop: 10,
                textAlign: "center",
                fontSize: captionSize,
                color: colorScheme.onSurfaceVariant,
              }}
            >
              可收起为悬浮球后台继续，或随时点击左侧取消识别
            </Text>
          ) : null}
        </PrismLiquidGlass>
      </Animated.View>

      {editingPresence.present && activeEditor ? (
        <ImportRowEditor
          visible={editingVisible}
          pages={activeEditor.pages}
          target={activeEditor.target}
          onClose={() => setEditing(null)}
          onExited={() => {
            editingPresence.onExited();
            setRetainedEditor(null);
          }}
        />
      ) : null}
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/*  进度球形态：吸附边框 + 拖动 + 点按还原                                      */
/* -------------------------------------------------------------------------- */

function ProgressBall() {
  const { width, height } = useWindowDimensions();
  const { colorScheme, isDark } = usePrismTheme();
  const reducedMotion = useReducedMotion();
  const status = useImportTask((s) => s.status);
  const progress = useImportTask((s) => s.progress);
  const setExpanded = useImportTask((s) => s.setExpanded);

  const meta = resolveStatusMeta(
    status === "idle" ? "analyzing" : status,
    colorScheme,
    isDark,
  );

  const edgeX = width - BALL_SIZE - EDGE_PAD;
  const edgeY = Math.round(height * 0.32);

  const x = useSharedValue(edgeX);
  const y = useSharedValue(edgeY);
  const scale = useSharedValue(1);
  const entryX = useSharedValue(reducedMotion ? 0 : (width - BALL_SIZE) / 2 - edgeX);
  const entryY = useSharedValue(reducedMotion ? 0 : (height - BALL_SIZE) / 2 - edgeY);

  React.useEffect(() => {
    if (reducedMotion) {
      entryX.value = 0;
      entryY.value = 0;
    } else {
      entryX.value = withSpring(0, PRESS_SPRING);
      entryY.value = withSpring(0, PRESS_SPRING);
    }
    return () => {
      cancelAnimation(x);
      cancelAnimation(y);
      cancelAnimation(scale);
      cancelAnimation(entryX);
      cancelAnimation(entryY);
    };
  }, [entryX, entryY, reducedMotion, scale, x, y]);

  const ring = useSharedValue(progress);
  React.useEffect(() => {
    ring.value = reducedMotion ? progress : withTiming(progress, { duration: 450 });
    return () => {
      cancelAnimation(ring);
    };
  }, [progress, reducedMotion, ring]);

  const openDialog = React.useCallback(() => {
    tapHaptic();
    setExpanded(true);
  }, [setExpanded]);

  const pan = Gesture.Pan()
    .activeOffsetX([-12, 12])
    .activeOffsetY([-12, 12])
    .onBegin(() => {
      scale.set(withSpring(1.12, PRESS_SPRING));
    })
    .onUpdate((e) => {
      x.set(
        Math.min(
          Math.max(e.absoluteX - BALL_SIZE / 2, EDGE_PAD),
          width - BALL_SIZE - EDGE_PAD,
        ),
      );
      y.set(
        Math.min(
          Math.max(e.absoluteY - BALL_SIZE / 2, 64),
          height - BALL_SIZE - 120,
        ),
      );
    })
    .onEnd(() => {
      x.set(
        withSpring(
          x.get() + BALL_SIZE / 2 < width / 2
            ? EDGE_PAD
            : width - BALL_SIZE - EDGE_PAD,
          PRESS_SPRING,
        ),
      );
    })
    .onFinalize(() => {
      scale.set(withSpring(1, PRESS_SPRING));
    });

  const tap = Gesture.Tap()
    .maxDuration(500)
    .onEnd(() => {
      scheduleOnRN(openDialog);
    });

  const gesture = Gesture.Race(pan, tap);

  const ballStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.value + entryX.value },
      { translateY: y.value + entryY.value },
      { scale: scale.value },
    ],
  }));

  const ringProps = useAnimatedProps(() => ({
    strokeDashoffset: RING_C * (1 - ring.value / 100),
  }));

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        entering={reducedMotion ? undefined : FadeIn.duration(200)}
        style={styles.ballRoot}
      >
        <Animated.View style={ballStyle}>
          <PrismLiquidGlass
            preset="pill"
            radius={BALL_SIZE / 2}
            shadow="menu"
            style={styles.ballShell}
          >
            <View style={styles.ballInner}>
              <Svg width={BALL_SIZE} height={BALL_SIZE} style={styles.ballSvg}>
                <Defs>
                  <LinearGradient id="ballRingGrad" x1="0" y1="0" x2="1" y2="1">
                    <Stop offset="0" stopColor={meta.tint} stopOpacity={0.65} />
                    <Stop
                      offset="1"
                      stopColor={meta.tint2}
                      stopOpacity={0.65}
                    />
                  </LinearGradient>
                </Defs>
                <Circle
                  cx={BALL_SIZE / 2}
                  cy={BALL_SIZE / 2}
                  r={RING_R}
                  stroke={rgba(colorScheme.onSurface, 0.16)}
                  strokeWidth={3}
                  fill="none"
                />
                <AnimatedCircle
                  cx={BALL_SIZE / 2}
                  cy={BALL_SIZE / 2}
                  r={RING_R}
                  rotation={-90}
                  originX={BALL_SIZE / 2}
                  originY={BALL_SIZE / 2}
                  stroke="url(#ballRingGrad)"
                  strokeWidth={3}
                  strokeLinecap="round"
                  fill="none"
                  strokeDasharray={`${RING_C} ${RING_C}`}
                  animatedProps={ringProps}
                />
              </Svg>

              {status === "analyzing" ? (
                <Text style={{ color: meta.tint }}>
                  <Text style={styles.ballPctValue}>{Math.round(progress)}</Text>
                  <Text style={styles.ballPctSymbol}>%</Text>
                </Text>
              ) : (
                <Ionicons
                  name={status === "done" ? "checkmark-circle" : "alert-circle"}
                  size={20}
                  color={meta.tint}
                />
              )}
            </View>
          </PrismLiquidGlass>
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  rootHost: {
    ...StyleSheet.absoluteFill,
    zIndex: 999,
  },
  dialogBackdropHost: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  dialogWrap: {
    width: "100%",
    maxWidth: 390,
  },
  dialogInner: {
    paddingHorizontal: 20,
    paddingVertical: 20,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  headerIconBox: {
    width: 44,
    height: 44,
    borderRadius: AppCorner.md,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTextCol: {
    marginLeft: 12,
    flex: 1,
    minWidth: 0,
  },
  topIconBtn: {
    width: 32,
    height: 32,
    borderRadius: AppCorner.full,
    alignItems: "center",
    justifyContent: "center",
  },
  progressWrap: {
    marginTop: 16,
  },
  progressTrack: {
    height: 6,
    overflow: "hidden",
    borderRadius: AppCorner.full,
  },
  progressFill: {
    height: "100%",
    borderRadius: AppCorner.full,
  },
  progressMetaRow: {
    marginTop: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  progressPhaseText: {
    flex: 1,
  },
  progressPctText: {
    marginLeft: 8,
    fontWeight: "700",
  },
  blockBox: {
    marginTop: 14,
    borderRadius: AppCorner.md,
    borderCurve: "continuous",
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  retryBox: {
    marginTop: 10,
    gap: 8,
    borderRadius: AppCorner.md,
    borderCurve: "continuous",
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  sectionBox: {
    marginTop: 10,
    borderRadius: AppCorner.md,
    borderCurve: "continuous",
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  weekQuickActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  weekScroll: {
    marginTop: 6,
  },
  weekScrollContent: {
    gap: 6,
    paddingRight: 6,
  },
  weekChip: {
    minWidth: 32,
    paddingHorizontal: 8,
  },
  previewListTall: {
    marginTop: 8,
    maxHeight: 240,
  },
  previewList: {
    maxHeight: 220,
  },
  previewRow: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: 4,
  },
  previewRowMain: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 2,
  },
  previewRowMainBetween: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 2,
  },
  previewRowText: {
    flex: 1,
  },
  rowDeleteBtn: {
    width: 28,
    height: 28,
    borderRadius: AppCorner.full,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyHint: {
    paddingVertical: 12,
    textAlign: "center",
  },
  yearRow: {
    marginBottom: 8,
    flexDirection: "row",
    alignItems: "center",
  },
  yearScroll: {
    flex: 1,
  },
  yearChipsContent: {
    gap: 6,
  },
  dupBanner: {
    marginBottom: 8,
    borderRadius: AppCorner.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  gradeHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingBottom: 4,
  },
  gradeRowBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  gradeColCourse: {
    flex: 1,
    paddingRight: 4,
    fontWeight: "600",
  },
  gradeColCredit: {
    width: 40,
    textAlign: "right",
    fontWeight: "600",
  },
  gradeColScore: {
    width: 44,
    textAlign: "right",
    fontWeight: "600",
  },
  gradeColGpa: {
    width: 44,
    textAlign: "right",
    fontWeight: "600",
  },
  gradeColActionSpacer: {
    width: 56,
  },
  gradeDeleteBtn: {
    marginLeft: 6,
    width: 24,
    height: 24,
    borderRadius: AppCorner.full,
    alignItems: "center",
    justifyContent: "center",
  },
  footerRow: {
    marginTop: 16,
    flexDirection: "row",
    gap: 10,
  },
  flexOne: {
    flex: 1,
  },
  colStack: {
    flex: 1,
    gap: 8,
  },
  rowActions: {
    flexDirection: "row",
    gap: 10,
  },
  choiceCard: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: AppCorner.md,
    borderCurve: "continuous",
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  choiceTextCol: {
    marginLeft: 10,
    flex: 1,
  },
  confirmBox: {
    borderRadius: AppCorner.md,
    borderCurve: "continuous",
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  ballRoot: {
    position: "absolute",
    width: BALL_SIZE,
    height: BALL_SIZE,
  },
  ballShell: {
    width: BALL_SIZE,
    height: BALL_SIZE,
  },
  ballInner: {
    width: BALL_SIZE,
    height: BALL_SIZE,
    alignItems: "center",
    justifyContent: "center",
  },
  ballSvg: {
    ...StyleSheet.absoluteFill,
  },
  ballPctValue: {
    fontSize: 13,
    fontWeight: "700",
  },
  ballPctSymbol: {
    fontSize: 8,
    fontWeight: "500",
  },
});
