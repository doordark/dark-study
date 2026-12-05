import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import {
  PrismButton,
  PrismChip,
  PrismSheet,
  PrismTextField,
} from "@/components/prism";
import { useSettings } from "@/store/useSettings";
import { useStore } from "@/store/useStore";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import type { Course, GradeDraft, Period, Schedule, SemesterKind } from "@/types";
import { normalizeCoursePatch, validClock } from "@/utils/courseEditing";
import {
  detectScoreType,
  GRADE_SEMESTERS,
  normalizeGradeInput,
} from "@/utils/grades";
import { normalizeClockInput, timeToMinutes } from "@/utils/time";

type Target =
  | {
      type: "course";
      course: Course;
      schedule: Schedule;
      save: (course: Course) => boolean;
    }
  | { type: "grade"; grade: GradeDraft; save: (grade: GradeDraft) => boolean }
  | {
      type: "period";
      period: Period;
      save: (period: Period) => boolean;
    };

/** 支持「1-8,10」「1-16单」「2-16双」等周次写法 */
function parseWeeks(input: string, maximum: number): number[] {
  const weeks = new Set<number>();
  const trimmed = input.trim();
  if (!trimmed) {
    throw new Error(
      `周次请输入 1–${maximum} 范围内的数字或区间，例如 1-8,10 或 1-16单。`,
    );
  }
  for (const rawPart of trimmed.split(/[,，、\s]+/)) {
    if (!rawPart) continue;
    const part = rawPart.replace(/[第周]/g, "");
    const match = /^(\d+)(?:[-–~至到](\d+))?(?:\(?([单双])\)?)?$/.exec(part);
    const start = Number(match?.[1]);
    const end = Number(match?.[2] ?? start);
    const parity = match?.[3];
    if (!match || start < 1 || start > end || end > maximum) {
      throw new Error(
        `周次请输入 1–${maximum} 范围内的数字或区间，例如 1-8,10 或 1-16单。`,
      );
    }
    for (let week = start; week <= end; week++) {
      if (parity === "单" && week % 2 === 0) continue;
      if (parity === "双" && week % 2 === 1) continue;
      weeks.add(week);
    }
  }
  if (!weeks.size) {
    throw new Error(`未解析出有效周次，请输入 1–${maximum} 内的周次。`);
  }
  return [...weeks].sort((a, b) => a - b);
}

function initialFields(target: Target) {
  if (target.type === "course") {
    const { course } = target;
    return [
      { label: "课程名称", value: course.name },
      { label: "授课教师", value: course.teacher },
      {
        label: "星期（1 到 7）",
        value: String(course.weekday),
        keyboard: "number-pad" as const,
      },
      {
        label: "起始节次",
        value: String(course.startPeriod),
        keyboard: "number-pad" as const,
      },
      {
        label: "结束节次",
        value: String(course.endPeriod),
        keyboard: "number-pad" as const,
      },
      {
        label: "上课周次（例如 1-8,10 或 1-16单）",
        value: course.weeks.join(","),
      },
      { label: "教室", value: course.classroom },
      {
        label: "学分",
        value: String(course.credits ?? ""),
        keyboard: "decimal-pad" as const,
      },
    ];
  }
  if (target.type === "period") {
    const { period } = target;
    return [
      { label: "节次名称", value: period.label },
      { label: "开始时间（24 小时制，如 08:00）", value: period.startTime },
      { label: "结束时间（24 小时制，如 08:45）", value: period.endTime },
    ];
  }
  const { grade } = target;
  return [
    { label: "课程名称", value: grade.name },
    {
      label: "学分",
      value: String(grade.credit ?? ""),
      keyboard: "decimal-pad" as const,
    },
    { label: "成绩（例如 87、A、优秀）", value: grade.score },
    {
      label: "绩点（0 到 5，留空则按当前绩点制换算）",
      value: String(grade.gpa ?? ""),
      keyboard: "decimal-pad" as const,
    },
  ];
}

function credits(text: string) {
  if (!text) return undefined;
  const value = Number(text);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error("学分应为大于 0 的数字，也可以留空。");
  }
  return value;
}

export interface ImportRowEditorProps {
  target: Target | null;
  pages?: number[];
  visible?: boolean;
  onClose: () => void;
  onExited?: () => void;
}

export function ImportRowEditor({
  target,
  pages,
  visible,
  onClose,
  onExited,
}: ImportRowEditorProps) {
  const { colorScheme } = usePrismTheme();
  const sourceSize = useScaledFont(12);
  const labelSize = useScaledFont(12);
  const errorSize = useScaledFont(12);
  const gradeTypes = useStore((s) => s.gradeTypes);
  const gpaScale = useSettings((s) => s.gpaScale);

  const resolvedVisible = visible ?? Boolean(target);
  const [lastTarget, setLastTarget] = useState<Target | null>(target);
  const [prevTarget, setPrevTarget] = useState<Target | null>(target);

  const initialTarget = target ?? lastTarget;
  const [values, setValues] = useState<string[]>(() =>
    initialTarget ? initialFields(initialTarget).map((f) => f.value) : [],
  );
  const [semester, setSemester] = useState<SemesterKind>(
    initialTarget?.type === "grade" ? initialTarget.grade.semester : "fall",
  );
  const [gradeType, setGradeType] = useState<string>(
    initialTarget?.type === "grade"
      ? initialTarget.grade.type
      : (gradeTypes[0]?.id ?? "required"),
  );
  const [error, setError] = useState("");

  if (target !== prevTarget) {
    setPrevTarget(target);
    if (target) {
      setLastTarget(target);
      setValues(initialFields(target).map((field) => field.value));
      setSemester(target.type === "grade" ? target.grade.semester : "fall");
      setGradeType(
        target.type === "grade"
          ? target.grade.type
          : (gradeTypes[0]?.id ?? "required"),
      );
      setError("");
    }
  }

  const activeTarget = target ?? lastTarget;
  const fields = activeTarget ? initialFields(activeTarget) : [];

  const save = () => {
    if (!activeTarget) return;
    try {
      const trimmed = values.map((value) => value.trim());
      let saved: boolean;
      if (activeTarget.type === "course") {
        const [name, teacher, weekday, start, end, weeks, classroom, credit] =
          trimmed;
        const { course, schedule } = activeTarget;
        const periodPatch =
          Number(start) === course.startPeriod &&
          Number(end) === course.endPeriod
            ? {}
            : { startPeriod: Number(start), endPeriod: Number(end) };
        const patch = normalizeCoursePatch(
          course,
          {
            name,
            teacher,
            weekday: Number(weekday),
            classroom,
            weeks: parseWeeks(weeks, schedule.totalWeeks),
            credits: credits(credit),
            ...periodPatch,
          },
          schedule,
        );
        saved = activeTarget.save({ ...course, ...patch });
      } else if (activeTarget.type === "period") {
        const [label, rawStart, rawEnd] = trimmed;
        const startTime = normalizeClockInput(rawStart);
        const endTime = normalizeClockInput(rawEnd);
        if (!validClock(startTime) || !validClock(endTime)) {
          throw new Error("请使用 24 小时制 HH:mm（例如 08:00）。");
        }
        if (timeToMinutes(endTime) <= timeToMinutes(startTime)) {
          throw new Error("结束时间必须晚于开始时间。");
        }
        saved = activeTarget.save({
          ...activeTarget.period,
          label: label || `第${activeTarget.period.index}节`,
          startTime,
          endTime,
        });
      } else {
        const [name, credit, score, gpa] = trimmed;
        const scoreType =
          score === activeTarget.grade.score
            ? activeTarget.grade.scoreType
            : detectScoreType(score);
        if (
          score &&
          scoreType === "numeric" &&
          (!Number.isFinite(Number(score)) ||
            Number(score) < 0 ||
            Number(score) > 100)
        ) {
          throw new Error("百分制成绩应在 0 到 100 之间。");
        }
        if (
          gpa &&
          (!Number.isFinite(Number(gpa)) || Number(gpa) < 0 || Number(gpa) > 5)
        ) {
          throw new Error("绩点应在 0 到 5 之间。");
        }
        const oldGpa = String(activeTarget.grade.gpa ?? "");
        const draft = normalizeGradeInput(
          {
            ...activeTarget.grade,
            name,
            credit: credits(credit),
            score,
            scoreType,
            semester,
            type: gradeType,
            gpa:
              score !== activeTarget.grade.score && gpa === oldGpa
                ? undefined
                : gpa,
          },
          { scale: gpaScale, types: gradeTypes },
        );
        if (!draft) throw new Error("请填写课程名称，以及成绩或绩点。");
        saved = activeTarget.save({
          ...activeTarget.grade,
          ...draft,
          semester,
          type: gradeType,
        });
      }
      if (saved) onClose();
      else setError("导入预览已更新，请关闭后重新打开这条记录。");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "请核对输入后再试。");
    }
  };

  return (
    <PrismSheet
      visible={resolvedVisible && Boolean(activeTarget)}
      onClose={onClose}
      onExited={onExited}
      title="修正识别结果"
    >
      {activeTarget ? (
        <View style={styles.container}>
          {pages?.length ? (
            <Text
              style={[
                styles.sourceText,
                { fontSize: sourceSize, color: colorScheme.onSurfaceVariant },
              ]}
            >
              来源：第 {pages.join("、")} 张图片
            </Text>
          ) : null}

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {fields.map((field, index) => (
              <PrismTextField
                key={field.label}
                label={field.label}
                value={values[index] ?? ""}
                keyboardType={
                  "keyboard" in field ? field.keyboard : "default"
                }
                onChangeText={(value) =>
                  setValues((previous) =>
                    previous.map((old, i) => (index === i ? value : old)),
                  )
                }
              />
            ))}

            {activeTarget.type === "grade" ? (
              <>
                <View style={styles.section}>
                  <Text
                    style={[
                      styles.sectionLabel,
                      {
                        fontSize: labelSize,
                        color: colorScheme.onSurfaceVariant,
                      },
                    ]}
                  >
                    所属学期
                  </Text>
                  <View style={styles.chipRow}>
                    {GRADE_SEMESTERS.map((s) => (
                      <PrismChip
                        key={s.kind}
                        label={s.label}
                        selected={semester === s.kind}
                        accessibilityRole="radio"
                        onPress={() => setSemester(s.kind)}
                      />
                    ))}
                  </View>
                </View>

                <View style={styles.section}>
                  <Text
                    style={[
                      styles.sectionLabel,
                      {
                        fontSize: labelSize,
                        color: colorScheme.onSurfaceVariant,
                      },
                    ]}
                  >
                    课程类型
                  </Text>
                  <View style={styles.chipRow}>
                    {gradeTypes.map((t) => (
                      <PrismChip
                        key={t.id}
                        label={t.name}
                        selected={gradeType === t.id}
                        accessibilityRole="radio"
                        onPress={() => setGradeType(t.id)}
                      />
                    ))}
                  </View>
                </View>
              </>
            ) : null}
          </ScrollView>

          {error ? (
            <Text
              accessibilityLiveRegion="polite"
              style={{
                fontSize: errorSize,
                lineHeight: Math.round(errorSize * 1.4),
                color: colorScheme.error,
              }}
            >
              {error}
            </Text>
          ) : null}

          <View style={styles.actionsRow}>
            <PrismButton
              label="取消"
              variant="tonal"
              size="section"
              onPress={onClose}
            />
            <PrismButton
              label="保存到预览"
              variant="filled"
              size="section"
              onPress={save}
            />
          </View>
        </View>
      ) : null}
    </PrismSheet>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 20,
    paddingTop: 4,
    gap: 12,
    flexShrink: 1,
  },
  sourceText: {
    fontWeight: "500",
  },
  scroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  scrollContent: {
    gap: 12,
    paddingBottom: 4,
  },
  section: {
    gap: 6,
  },
  sectionLabel: {
    fontWeight: "600",
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  actionsRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
    paddingTop: 4,
  },
});
