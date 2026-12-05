import { rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { Collapse, COLLAPSE_CLOSE_DURATION, COLLAPSE_EASING, COLLAPSE_OPEN_DURATION } from "@/components/Collapse";
import { prismAlert, PrismButton, PrismCard, PrismChip, PrismListGroup, PrismRow } from "@/components/prism";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import { useForegroundClock } from "@/hooks/useForegroundClock";
import {
  canImportAlarm,
  clearCourseCalendar,
  importCourseAlarms,
  importCourseCalendar,
} from "@/services/systemCourseReminders";
import { useSettings } from "@/store/useSettings";
import { useActiveSchedule } from "@/store/useStore";
import { upcomingWidgetCourses } from "@/utils/courseWidget";
import { addDays, toIsoDate } from "@/utils/time";

type FilterKind = "all" | "today" | "week" | "alarm";

export function SystemCourseReminders() {
  const schedule = useActiveSchedule();
  const minutes = useSettings((s) => s.reminderMinutes);
  return (
    <CourseSelection
      key={schedule?.id ?? "empty"}
      schedule={schedule}
      minutes={minutes}
    />
  );
}

function CourseSelection({
  schedule,
  minutes,
}: {
  schedule: ReturnType<typeof useActiveSchedule>;
  minutes: number;
}) {
  const { colorScheme } = usePrismTheme();
  const hintSize = useScaledFont(12);
  const reducedMotion = useReducedMotion();
  const [expanded, setExpanded] = useState(false);
  const [everExpanded, setEverExpanded] = useState(false);
  if (expanded && !everExpanded) setEverExpanded(true);
  const [filter, setFilter] = useState<FilterKind>("week");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [selected, setSelected] = useState<string[]>([]);
  const now = useForegroundClock(30000);
  const rotation = useSharedValue(0);

  useEffect(() => {
    const target = expanded ? 90 : 0;
    rotation.set(reducedMotion ? target : withTiming(target, {
      duration: expanded ? COLLAPSE_OPEN_DURATION : COLLAPSE_CLOSE_DURATION,
      easing: COLLAPSE_EASING,
    }));
  }, [expanded, reducedMotion, rotation]);

  const chevronStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.get()}deg` }],
  }));

  const allCourses = useMemo(
    () =>
      everExpanded
        ? upcomingWidgetCourses(schedule, now).filter(
            (c) => c.start > now.getTime(),
          )
        : [],
    [everExpanded, schedule, now],
  );

  const todayIso = toIsoDate(now);
  const weekCutoff = addDays(now, 7).getTime();

  const courses = useMemo(() => {
    if (filter === "all") return allCourses;
    if (filter === "today") {
      return allCourses.filter((c) => toIsoDate(new Date(c.start)) === todayIso);
    }
    if (filter === "week") {
      return allCourses.filter((c) => c.start <= weekCutoff);
    }
    return allCourses.filter((c) => canImportAlarm(c, minutes, now.getTime()));
  }, [allCourses, filter, minutes, now, todayIso, weekCutoff]);

  const distinctNames = useMemo(
    () => [...new Set(allCourses.map((c) => c.name))],
    [allCourses],
  );

  const selectedIds = useMemo(() => new Set(selected), [selected]);
  const picked = allCourses.filter((c) => selectedIds.has(c.id));
  const alarmCount = picked.filter((c) =>
    canImportAlarm(c, minutes, now.getTime()),
  ).length;

  const toggleCourseName = (name: string) => {
    const ids = allCourses.filter((c) => c.name === name).map((c) => c.id);
    const allIn = ids.every((id) => selectedIds.has(id));
    setSelected((prev) =>
      allIn
        ? prev.filter((id) => !ids.includes(id))
        : [...new Set([...prev, ...ids])],
    );
  };

  const run = async (kind: "alarm" | "calendar" | "both") => {
    if (lock.current || !picked.length || !schedule) return;
    lock.current = true;
    setBusy(true);
    try {
      const messages: string[] = [];
      const kinds: ("alarm" | "calendar")[] =
        kind === "both" ? ["calendar", "alarm"] : [kind];
      for (const target of kinds) {
        try {
          const result = await (target === "alarm"
            ? importCourseAlarms(picked, minutes)
            : importCourseCalendar(picked, minutes, schedule.id));
          messages.push(
            `${target === "alarm" ? "闹钟已提交" : "日程已写入或更新"} ${result.completed} 项，跳过 ${result.skipped} 项，失败 ${result.failures.length} 项。${result.failures.length ? `\n${result.failures.slice(0, 3).join("\n")}` : ""}`,
          );
        } catch (error) {
          messages.push(
            `${target === "alarm" ? "闹钟" : "日程"}导入失败：${error instanceof Error ? error.message : "无法访问系统提醒"}`,
          );
        }
      }
      messages.push(
        "日程保存在系统日历「Dark Study 课程」中，同天调课重新导入会自动原地更新；请在系统时钟核对闹钟开关。",
      );
      prismAlert("课程导入结果", messages.join("\n\n"));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const confirmClearCalendar = () => {
    if (lock.current || !schedule) return;
    prismAlert(
      "清空系统日历中的当前课表？",
      `将删除系统日历「Dark Study 课程」中由「${schedule.name}」导入的全部历史日程，不影响其他日历或系统闹钟。`,
      [
        { text: "取消", style: "cancel" },
        {
          text: "确认清空",
          style: "destructive",
          onPress: () => {
            lock.current = true;
            setBusy(true);
            void clearCourseCalendar(schedule.id)
              .then((removed) => {
                prismAlert(
                  "清理完成",
                  removed > 0
                    ? `已移除 ${removed} 条旧课程日程。`
                    : "系统日历中没有找到当前课表的导入记录。",
                );
              })
              .catch((error) => {
                prismAlert(
                  "清理失败",
                  error instanceof Error ? error.message : "无法访问系统日历",
                );
              })
              .finally(() => {
                lock.current = false;
                setBusy(false);
              });
          },
        },
      ],
    );
  };

  const hintStyle = {
    fontSize: hintSize,
    lineHeight: Math.round(hintSize * 1.4),
    color: colorScheme.onSurfaceVariant,
  };

  return (
    <PrismListGroup header="手机闹钟与日历">
      <View>
        <PrismRow
          title="导入课程到闹钟 / 日历"
          disabled={busy}
          onPress={() => setExpanded((value) => !value)}
          trailing={
            <Animated.View style={chevronStyle}>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={rgba(colorScheme.onSurfaceVariant, 0.72)}
              />
            </Animated.View>
          }
        />

        <Collapse open={expanded}>
          <View
            style={{
              height: StyleSheet.hairlineWidth,
              marginLeft: 16,
              backgroundColor: colorScheme.divider,
            }}
          />
          <View style={{ padding: 16, gap: 10 }}>
            <Text style={hintStyle}>
              按提前 {minutes} 分钟导入；闹钟仅支持未来 24 小时内的课程。
            </Text>

            {/* 范围筛选胶囊 */}
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {(
                [
                  ["today", "今天"],
                  ["week", "未来7天"],
                  ["alarm", "可设闹钟"],
                  ["all", `全部 (${allCourses.length})`],
                ] as const
              ).map(([key, label]) => {
                const on = filter === key;
                return (
                  <PrismChip
                    key={key}
                    label={label}
                    selected={on}
                    disabled={busy}
                    size="sm"
                    accessibilityRole="radio"
                    onPress={() => setFilter(key)}
                  />
                );
              })}
            </View>

            {/* 按课程名快捷勾选整门课 */}
            {distinctNames.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6 }}
              >
                {distinctNames.map((name) => {
                  const ids = allCourses
                    .filter((c) => c.name === name)
                    .map((c) => c.id);
                  const allIn = ids.length > 0 && ids.every((id) => selectedIds.has(id));
                  return (
                    <PrismChip
                      key={name}
                      label={name}
                      selected={allIn}
                      icon={allIn ? "checkmark" : "add"}
                      size="sm"
                      accessibilityRole="checkbox"
                      disabled={busy}
                      onPress={() => toggleCourseName(name)}
                    />
                  );
                })}
              </ScrollView>
            ) : null}

            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 16 }}>
              <PrismButton
                label={courses.length > 0 &&
                  courses.every((c) => selectedIds.has(c.id))
                    ? "取消勾选当前列表"
                    : "全选当前列表"}
                size="section"
                variant="text"
                disabled={busy}
                onPress={() => {
                  const visibleIds = courses.map((c) => c.id);
                  const allVisibleSelected =
                    visibleIds.length > 0 &&
                    visibleIds.every((id) => selectedIds.has(id));
                  setSelected((prev) =>
                    allVisibleSelected
                      ? prev.filter((id) => !visibleIds.includes(id))
                      : [...new Set([...prev, ...visibleIds])],
                  );
                }}
              />
              {selected.length > 0 ? (
                <PrismButton label="清空已选" size="section" variant="text" disabled={busy} onPress={() => setSelected([])} />
              ) : null}
            </View>

            <Text style={hintStyle}>
              总已选 {picked.length} / {allCourses.length} 次上课 · 可设闹钟{" "}
              {alarmCount} 次
            </Text>

            {!courses.length ? (
              <Text style={[hintStyle, { paddingVertical: 8 }]}>
                当前筛选条件下没有待上课程
              </Text>
            ) : null}

            <ScrollView style={{ maxHeight: 280 }} nestedScrollEnabled>
              {courses.map((c) => (
                <PrismCard key={c.id} style={{ marginBottom: 8 }}>
                  <PrismRow
                    title={c.name}
                    subtitle={`${new Date(c.start).toLocaleDateString()} · ${c.time}${c.classroom ? ` · ${c.classroom}` : ""}\n${canImportAlarm(c, minutes, now.getTime()) ? "可导入闹钟与日程" : "仅可导入日程"}`}
                    selected={selectedIds.has(c.id)}
                    accessibilityRole="checkbox"
                    disabled={busy}
                    onPress={() =>
                      setSelected((prev) => prev.includes(c.id) ? prev.filter((id) => id !== c.id) : [...prev, c.id])
                    }
                  />
                </PrismCard>
              ))}
            </ScrollView>

            <View style={{ gap: 8 }}>
              <PrismButton
                label="导入闹钟 + 日程"
                fullWidth
                loading={busy}
                disabled={busy || !picked.length}
                onPress={() => void run("both")}
              />
              <View style={{ flexDirection: "row", gap: 8 }}>
                <PrismButton
                  label={`仅闹钟（${alarmCount}）`}
                  size="section"
                  variant="tonal"
                  disabled={busy || !alarmCount}
                  style={{ flex: 1 }}
                  onPress={() => void run("alarm")}
                />
                <PrismButton
                  label={`仅日程（${picked.length}）`}
                  size="section"
                  variant="tonal"
                  disabled={busy || !picked.length}
                  style={{ flex: 1 }}
                  onPress={() => void run("calendar")}
                />
              </View>
              <PrismButton
                label="清空日历快照"
                size="section"
                variant="destructive"
                fullWidth
                disabled={busy}
                onPress={confirmClearCalendar}
              />
            </View>
          </View>
        </Collapse>
      </View>
    </PrismListGroup>
  );
}
