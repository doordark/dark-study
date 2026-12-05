import { useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import {
  PrismButton,
  PrismCard,
  PrismChip,
  PrismDatePickerSheet,
  PrismSegmentedControl,
  usePrismNestedFill,
} from "@/components/prism";
import { commitCourseException } from "@/services/assistantSchedule";
import { useSettings } from "@/store/useSettings";
import { useStore } from "@/store/useStore";
import { usePrismTheme } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import type { Course, Schedule } from "@/types";
import {
  occurrenceDate,
  planCourseException,
  type CourseException,
} from "@/utils/courseEditing";
import { uid } from "@/utils/id";
import { formatDateLabel, parseIsoDate, toIsoDate } from "@/utils/time";

const labels = {
  move: "只改这一次",
  cancel: "本次停课",
  extra: "加一节补课",
} as const;

export function CourseExceptionForm({
  course,
  schedule,
  currentWeek,
  onClose,
  onDone,
}: {
  course: Course;
  schedule: Schedule;
  currentWeek: number;
  onClose: () => void;
  onDone: () => void;
}) {
  const { colorScheme } = usePrismTheme();
  const insetSurface = usePrismNestedFill("inset");

  const [kind, setKind] = useState<CourseException["type"]>("move");
  const [week, setWeek] = useState(
    course.weeks.includes(currentWeek) ? currentWeek : course.weeks[0],
  );
  const [date, setDate] = useState(() =>
    occurrenceDate(schedule, week, course.weekday),
  );
  const [startPeriod, setStartPeriod] = useState(course.startPeriod);
  const [endPeriod, setEndPeriod] = useState(course.endPeriod);
  const [classroom, setClassroom] = useState(course.classroom);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [preview, setPreview] = useState<ReturnType<
    typeof planCourseException
  > | null>(null);
  const [error, setError] = useState("");
  const reminder = useSettings((s) => s.reminderEnabled);
  const minutes = useSettings((s) => s.reminderMinutes);
  const count = useSettings((s) => s.reminderCount);
  const periodOptions = schedule.periods.map((p) => p.index);

  function openDatePicker() {
    setDatePickerOpen(true);
  }

  function submit() {
    const state = useStore.getState();
    if (
      state.activeScheduleId !== schedule.id ||
      state.schedules.find((row) => row.id === schedule.id) !==
        (preview?.base ?? schedule)
    ) {
      setError("课表已更新，请退出并重新打开这门课。");
      return;
    }
    if (preview) {
      const action =
        kind === "move"
          ? "临时调课"
          : kind === "cancel"
            ? "本次停课"
            : "添加补课";
      const beforePart = `${preview.beforeDate} ${preview.beforeTime.startTime}–${preview.beforeTime.endTime}`;
      const afterPart = preview.after
        ? `${preview.after.date} ${preview.after.time.startTime}–${preview.after.time.endTime}${classroom.trim() ? ` ${classroom.trim()}` : ""}`
        : "";
      const detail =
        kind === "cancel"
          ? `停课：${course.name}（${beforePart}）`
          : kind === "extra"
            ? `补课：${course.name}（${afterPart}）`
            : `调课：${course.name}（${beforePart} → ${afterPart}）`;
      if (!commitCourseException(preview, `${action} · ${course.name}`, detail)) {
        setError("课表已更新，请退出并重新打开这门课。");
        return;
      }
      onDone();
      return;
    }
    try {
      const change =
        kind === "cancel"
          ? ({ type: kind, week } as const)
          : {
              type: kind,
              week,
              date: date.trim(),
              startPeriod,
              endPeriod,
              classroom,
            };
      setPreview(planCourseException(schedule, course, change, uid()));
      setError("");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "请核对课程日期和节次。",
      );
    }
  }

  return (
    <View style={styles.root}>
      <Text
        accessibilityRole="header"
        style={[styles.title, { color: colorScheme.onSurface }]}
      >
        临时课程调整
      </Text>
      <Text style={[styles.subtitle, { color: colorScheme.onSurfaceVariant }]}>
        {course.name}
      </Text>

      {preview ? (
        <PrismCard radius={AppCorner.listGroup} padding={14}>
          <View style={styles.previewBody}>
            {kind !== "extra" ? (
              <Text style={[styles.previewRowText, { color: colorScheme.onSurface }]}>
                {kind === "cancel" ? "停课" : "原安排"} · {preview.beforeDate}{" "}
                {preview.beforeTime.startTime}–{preview.beforeTime.endTime}
              </Text>
            ) : null}
            {preview.after ? (
              <Text
                style={[styles.previewAfterText, { color: colorScheme.primary }]}
              >
                新安排 · {preview.after.date} {preview.after.time.startTime}–
                {preview.after.time.endTime}
                {classroom.trim() ? ` · ${classroom.trim()}` : ""}
              </Text>
            ) : null}
            {preview.conflicts.length ? (
              <Text
                style={[styles.conflictText, { color: colorScheme.warning }]}
              >
                ⚠ 新时间与 {preview.conflicts.join("、")} 冲突
              </Text>
            ) : null}
            <Text
              style={[styles.helperText, { color: colorScheme.onSurfaceVariant }]}
            >
              {reminder
                ? `${kind === "extra" ? "" : "撤掉原上课提醒"}${kind === "move" ? "，" : ""}${preview.after ? `按新时间提前 ${minutes} 分钟开始提醒，共 ${Math.min(count, minutes)} 次` : ""}。已过去的时间不再提醒。`
                : "应用内上课提醒目前关闭。"}
            </Text>
          </View>
        </PrismCard>
      ) : (
        <>
          <PrismSegmentedControl
            size="sm"
            value={kind}
            onChange={(value) => {
              setKind(value);
              setError("");
            }}
            options={(Object.keys(labels) as CourseException["type"][]).map(
              (key) => ({
                key,
                label: labels[key],
              }),
            )}
          />

          {kind !== "extra" ? (
            <>
              <Text
                style={[
                  styles.sectionLabel,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                选中要调整的那一次
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.chipsScroll}
              >
                {course.weeks.map((value) => (
                  <PrismChip
                    key={value}
                    label={`第 ${value} 周 · ${occurrenceDate(schedule, value, course.weekday).slice(5)}`}
                    size="sm"
                    selected={value === week}
                    onPress={() => {
                      setWeek(value);
                      setDate(occurrenceDate(schedule, value, course.weekday));
                    }}
                  />
                ))}
              </ScrollView>
            </>
          ) : null}

          {kind !== "cancel" ? (
            <>
              <Text
                style={[
                  styles.sectionLabel,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                新上课日期
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="选择新上课日期"
                onPress={openDatePicker}
                style={[styles.dateBtn, { backgroundColor: insetSurface }]}
              >
                <Text
                  style={[
                    styles.dateBtnValue,
                    { color: colorScheme.onSurface },
                  ]}
                >
                  {/^\d{4}-\d{2}-\d{2}$/.test(date)
                    ? formatDateLabel(date)
                    : date || "选择日期"}
                </Text>
                <Text
                  style={[styles.dateBtnHint, { color: colorScheme.primary }]}
                >
                  修改日期
                </Text>
              </Pressable>

              <PrismDatePickerSheet
                visible={datePickerOpen}
                title="选择新上课日期"
                value={
                  Number.isFinite(parseIsoDate(date).getTime())
                    ? parseIsoDate(date)
                    : new Date()
                }
                onConfirm={(selected) => setDate(toIsoDate(selected))}
                onClose={() => setDatePickerOpen(false)}
              />

              <View style={styles.periodCols}>
                <View style={styles.flexOne}>
                  <Text
                    style={[
                      styles.sectionLabel,
                      styles.periodTitle,
                      { color: colorScheme.onSurfaceVariant },
                    ]}
                  >
                    开始节次 · 第{startPeriod}节
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                    contentContainerStyle={styles.periodScroll}
                  >
                    {periodOptions.map((p) => (
                      <PrismChip
                        key={p}
                        label={String(p)}
                        size="sm"
                        selected={startPeriod === p}
                        onPress={() => {
                          setStartPeriod(p);
                          if (endPeriod < p) setEndPeriod(p);
                        }}
                      />
                    ))}
                  </ScrollView>
                </View>
                <View style={styles.flexOne}>
                  <Text
                    style={[
                      styles.sectionLabel,
                      styles.periodTitle,
                      { color: colorScheme.onSurfaceVariant },
                    ]}
                  >
                    结束节次 · 第{endPeriod}节
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                    contentContainerStyle={styles.periodScroll}
                  >
                    {periodOptions.map((p) => (
                      <PrismChip
                        key={p}
                        label={String(p)}
                        size="sm"
                        selected={endPeriod === p}
                        disabled={p < startPeriod}
                        onPress={() => setEndPeriod(p)}
                      />
                    ))}
                  </ScrollView>
                </View>
              </View>

              <Text
                style={[
                  styles.sectionLabel,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                新教室（可留空）
              </Text>
              <TextInput
                accessibilityLabel="新教室"
                placeholder="教室（可留空）"
                placeholderTextColor={colorScheme.onSurfaceVariant}
                value={classroom}
                onChangeText={setClassroom}
                style={[
                  styles.textInput,
                  {
                    backgroundColor: insetSurface,
                    color: colorScheme.onSurface,
                  },
                ]}
              />
            </>
          ) : null}
        </>
      )}

      {error ? (
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.errorText, { color: colorScheme.destructive }]}
        >
          {error}
        </Text>
      ) : null}

      <View style={styles.actionsRow}>
        <PrismButton
          label={preview ? "返回修改" : "返回课程"}
          variant="tonal"
          size="md"
          onPress={
            preview
              ? () => {
                  setPreview(null);
                  setError("");
                }
              : onClose
          }
        />
        <PrismButton
          label={preview ? "确认调整" : "预览变更"}
          variant="filled"
          size="md"
          onPress={submit}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: 12,
    paddingBottom: 16,
  },
  flexOne: {
    flex: 1,
  },
  title: {
    fontSize: 17,
    fontWeight: "700",
  },
  subtitle: {
    fontSize: 12,
    fontWeight: "600",
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: "600",
  },
  periodTitle: {
    marginBottom: 6,
  },
  chipsScroll: {
    gap: 6,
  },
  periodCols: {
    flexDirection: "row",
    gap: 12,
  },
  periodScroll: {
    gap: 6,
  },
  textInput: {
    minHeight: 44,
    borderRadius: AppCorner.md,
    paddingHorizontal: 14,
    fontSize: 14,
  },
  dateBtn: {
    minHeight: 44,
    borderRadius: AppCorner.md,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  dateBtnValue: {
    fontSize: 14,
    fontWeight: "600",
  },
  dateBtnHint: {
    fontSize: 12,
    fontWeight: "600",
  },
  previewBody: {
    gap: 8,
  },
  previewRowText: {
    fontSize: 13.5,
  },
  previewAfterText: {
    fontSize: 13.5,
    fontWeight: "600",
  },
  conflictText: {
    fontSize: 12,
    fontWeight: "600",
  },
  helperText: {
    fontSize: 12,
  },
  errorText: {
    fontSize: 12,
    fontWeight: "600",
  },
  actionsRow: {
    marginTop: 4,
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 8,
  },
});
