import Ionicons from "@expo/vector-icons/Ionicons";
import DateTimePicker, {
  DateTimePickerAndroid,
} from "@react-native-community/datetimepicker";
import React, { useState } from "react";
import {
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Animated from "react-native-reanimated";

import { PeriodSettings } from "@/components/PeriodSettings";
import {
  PrismButton,
  PrismCard,
  PrismListGroup,
  PrismRow,
  PrismSheet,
  SelectionCheck,
} from "@/components/prism";
import { useForegroundClock } from "@/hooks/useForegroundClock";
import { useSettings } from "@/store/useSettings";
import { useActiveSchedule, useStore } from "@/store/useStore";
import { rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner, resolveSurfaceColor } from "@/theme/prismTokens";
import type { Schedule } from "@/types";
import {
  addDays,
  countDistinctCourses,
  formatDateLabel,
  getSemesterStatus,
  mondayOf,
  parseIsoDate,
  toIsoDate,
} from "@/utils/time";

import { DateRow, ToggleRow, useCardEnter } from "./SettingsShared";

export function ScheduleSemesterSettings() {
  const enter0 = useCardEnter(0);
  const enter1 = useCardEnter(50);
  const enter2 = useCardEnter(100);
  const { colorScheme } = usePrismTheme();
  const blockBg = resolveSurfaceColor(colorScheme, "block");
  const titleSize = useScaledFont(13);
  const bodySize = useScaledFont(13);
  const hintSize = useScaledFont(12);
  const chipSize = useScaledFont(12);
  const sheetInputSize = useScaledFont(15);

  const schedule = useActiveSchedule();
  const schedules = useStore((s) => s.schedules);
  const activeScheduleId = useStore((s) => s.activeScheduleId);
  const setActiveSchedule = useStore((s) => s.setActiveSchedule);
  const addSchedule = useStore((s) => s.addSchedule);
  const duplicateSchedule = useStore((s) => s.duplicateSchedule);
  const clearActiveCourses = useStore((s) => s.clearActiveCourses);
  const removeSchedule = useStore((s) => s.removeSchedule);
  const updateScheduleMeta = useStore((s) => s.updateScheduleMeta);
  const mergeSchedule = useStore((s) => s.mergeSchedule);

  const defaultScheduleView = useSettings((s) => s.defaultScheduleView);
  const setDefaultScheduleView = useSettings((s) => s.setDefaultScheduleView);
  const showWeekend = useSettings((s) => s.showWeekend);
  const setShowWeekend = useSettings((s) => s.setShowWeekend);
  const showOtherWeeks = useSettings((s) => s.showOtherWeeks);
  const setShowOtherWeeks = useSettings((s) => s.setShowOtherWeeks);
  const compactWeekGrid = useSettings((s) => s.compactWeekGrid);
  const setCompactWeekGrid = useSettings((s) => s.setCompactWeekGrid);

  const now = useForegroundClock();
  const status = getSemesterStatus(schedule, now);

  /* ---------------- 学期日期 & 总周数 & 校准当前周 ---------------- */
  const [iosPicker, setIosPicker] = useState<"start" | "end" | null>(null);

  const commitDate = (which: "start" | "end", d: Date) =>
    updateScheduleMeta(
      schedule.id,
      which === "start"
        ? { startDate: toIsoDate(d) }
        : { endDate: toIsoDate(d) },
    );

  const setTotalWeeksQuick = (weeks: number) => {
    const safe = Math.max(1, Math.min(30, weeks));
    const start = mondayOf(parseIsoDate(schedule.startDate));
    const end = addDays(start, safe * 7 - 1);
    updateScheduleMeta(schedule.id, { endDate: toIsoDate(end) });
  };

  /** 根据用户声明「本周是第 N 周」反推开学周一，同时保持当前总周数不变 */
  const calibrateCurrentWeek = (targetWeek: number) => {
    const clamped = Math.max(1, Math.min(status.totalWeeks, targetWeek));
    const thisMonday = mondayOf(now);
    const nextStart = addDays(thisMonday, -(clamped - 1) * 7);
    const nextEnd = addDays(nextStart, status.totalWeeks * 7 - 1);
    updateScheduleMeta(schedule.id, {
      startDate: toIsoDate(nextStart),
      endDate: toIsoDate(nextEnd),
    });
  };

  const openDate = (which: "start" | "end") => {
    if (Platform.OS === "web") {
      Alert.alert(
        "请在移动端修改日期",
        "网页预览不支持系统日期弹窗，可用下方「学期总周数」或「校准当前周次」快捷调整。",
      );
      return;
    }
    const current = parseIsoDate(
      which === "start" ? schedule.startDate : schedule.endDate,
    );
    if (Platform.OS === "android") {
      DateTimePickerAndroid.open({
        value: current,
        mode: "date",
        onValueChange: (_e, d) => {
          if (d) commitDate(which, d);
        },
      });
    } else {
      setIosPicker(which);
    }
  };

  /* ---------------- 课表命名（新建 / 重命名） ---------------- */
  const [nameModal, setNameModal] = useState<{
    mode: "create" | "rename";
    id?: string;
  } | null>(null);
  const [nameInput, setNameInput] = useState("");

  const openCreate = () => {
    setNameInput("");
    setNameModal({ mode: "create" });
  };
  const openRename = (item: Schedule) => {
    setNameInput(item.name);
    setNameModal({ mode: "rename", id: item.id });
  };
  const submitName = () => {
    const name = nameInput.trim();
    if (!name || !nameModal) return;
    if (nameModal.mode === "create") {
      addSchedule(name);
    } else if (nameModal.id) {
      updateScheduleMeta(nameModal.id, { name });
    }
    setNameModal(null);
  };

  const confirmDelete = (item: Schedule) => {
    const distinct = countDistinctCourses(item.courses);
    Alert.alert(
      "删除课表",
      `确定删除「${item.name}」及其 ${distinct} 门课程？此操作不可撤销。`,
      [
        { text: "取消", style: "cancel" },
        {
          text: "删除",
          style: "destructive",
          onPress: () => removeSchedule(item.id),
        },
      ],
    );
  };

  const confirmClearCurrentCourses = () => {
    if (!schedule.courses.length) {
      Alert.alert("当前课表已为空");
      return;
    }
    const distinct = countDistinctCourses(schedule.courses);
    Alert.alert(
      "清空当前课表课程？",
      `将清空「${schedule.name}」中的 ${distinct} 门课程（共 ${schedule.courses.length} 条记录），保留作息时间、学期日期以及其他课表和成绩。此操作不可撤销。`,
      [
        { text: "取消", style: "cancel" },
        {
          text: "确认清空",
          style: "destructive",
          onPress: () => clearActiveCourses(),
        },
      ],
    );
  };

  const confirmMerge = (item: Schedule) => {
    const target = schedules.find((s) => s.id === activeScheduleId);
    const distinct = countDistinctCourses(item.courses);
    Alert.alert(
      "合并课程表",
      `把「${item.name}」的 ${distinct} 门课并入当前课表「${target?.name ?? ""}」？\n\n时间节次与周数会按两份课表的作息和开学日期自动换算，时间冲突的课程会在课表中以琥珀色标出。`,
      [
        { text: "取消", style: "cancel" },
        {
          text: "合并",
          onPress: () => {
            const report = mergeSchedule(item.id);
            const lines = [
              `已并入 ${report.added} 条课程记录` +
                (report.skipped
                  ? `，跳过 ${report.skipped} 条（时间或周数无法对应）`
                  : ""),
            ];
            if (report.conflicts.length) {
              lines.push(`⚠ 时间冲突：\n${report.conflicts.join("\n")}`);
              lines.push("冲突课程已在课表中以琥珀色标出");
            } else {
              lines.push("无时间冲突");
            }
            Alert.alert("合并完成", lines.join("\n\n"));
          },
        },
      ],
    );
  };

  const statusText =
    status.phase === "before"
      ? `尚未开学（距开学还有 ${status.daysUntilStart} 天）· 共 ${status.totalWeeks} 周`
      : status.phase === "after"
        ? `本学期已放假 · 共 ${status.totalWeeks} 周`
        : `当前第 ${status.clampedWeek} 周 · 本学期共 ${status.totalWeeks} 周`;

  return (
    <View style={styles.root}>
      {/* 课表显示偏好 */}
      <Animated.View entering={enter0}>
        <PrismListGroup
          header="课表显示偏好"
          caption="实时作用于首页日视图与周视图"
          atTop
        >
          <View style={styles.groupBlock}>
            <Text
              style={{
                marginBottom: 8,
                fontSize: titleSize,
                fontWeight: "600",
                color: colorScheme.onSurfaceVariant,
              }}
            >
              默认视图（首页切换也会自动记住）
            </Text>
            <View style={styles.rowGap}>
              {(
                [
                  ["day", "日视图 · 专注今日"],
                  ["week", "周视图 · 全局网格"],
                ] as const
              ).map(([key, label]) => {
                const on = defaultScheduleView === key;
                return (
                  <PrismCard
                    key={key}
                    radius={AppCorner.md}
                    padding={11}
                    isSelected={on}
                    fillsSelection
                    fill={on ? undefined : blockBg}
                    haptic
                    onPress={() => setDefaultScheduleView(key)}
                    style={styles.flexItem}
                    contentStyle={styles.centerItem}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                  >
                    <Text
                      style={{
                        fontSize: chipSize,
                        fontWeight: "600",
                        color: on
                          ? colorScheme.onPrimary
                          : colorScheme.onSurface,
                      }}
                    >
                      {label}
                    </Text>
                  </PrismCard>
                );
              })}
            </View>
          </View>

          <ToggleRow
            label="周视图显示周末"
            hint="关闭后仅显示周一至周五（5 列更宽敞）"
            value={showWeekend}
            onValueChange={setShowWeekend}
          />
          <ToggleRow
            label="周视图显示非本周课程"
            hint="以半透明虚线标出其他周次的课，方便排课避重"
            value={showOtherWeeks}
            onValueChange={setShowOtherWeeks}
          />
          <ToggleRow
            label="紧凑周视图网格"
            hint="每节等高排布并折叠午休/晚饭大段空白，一屏看全天"
            value={compactWeekGrid}
            onValueChange={setCompactWeekGrid}
          />
        </PrismListGroup>
      </Animated.View>

      {/* 折叠式作息时间表 */}
      <PeriodSettings />

      {/* 学期时间 */}
      <Animated.View entering={enter1}>
        <PrismListGroup
          header="学期时间"
          caption={`作用于「${schedule.name}」：开学日期决定当前第几周，放假日期决定总周数`}
          footer={statusText}
        >
          <DateRow
            label="开学日期"
            hint="第 1 周自动从所选日期所在周的周一开始"
            value={formatDateLabel(schedule.startDate)}
            onPress={() => openDate("start")}
          />
          <DateRow
            label="放假日期"
            hint="课程结束（课表到此为止）"
            value={formatDateLabel(schedule.endDate)}
            onPress={() => openDate("end")}
          />

          <View style={styles.groupBlock}>
            <View style={styles.rowBetween}>
              <Text
                style={{
                  fontSize: bodySize,
                  fontWeight: "600",
                  color: colorScheme.onSurface,
                }}
              >
                学期总周数
              </Text>
              <View style={styles.inlineControls}>
                {[16, 18, 20].map((w) => {
                  const on = schedule.totalWeeks === w;
                  return (
                    <PrismCard
                      key={w}
                      radius={AppCorner.sm}
                      padding={6}
                      isSelected={on}
                      fillsSelection
                      fill={on ? undefined : blockBg}
                      haptic
                      onPress={() => setTotalWeeksQuick(w)}
                      contentStyle={{ paddingHorizontal: 4 }}
                    >
                      <Text
                        style={{
                          fontSize: hintSize,
                          fontWeight: "600",
                          color: on
                            ? colorScheme.onPrimary
                            : colorScheme.onSurface,
                        }}
                      >
                        {w}周
                      </Text>
                    </PrismCard>
                  );
                })}
                <PrismButton
                  icon="remove"
                  variant="tonal"
                  size="compact"
                  accessibilityLabel="减少1周"
                  onPress={() => setTotalWeeksQuick(schedule.totalWeeks - 1)}
                />
                <PrismButton
                  icon="add"
                  variant="tonal"
                  size="compact"
                  accessibilityLabel="增加1周"
                  onPress={() => setTotalWeeksQuick(schedule.totalWeeks + 1)}
                />
              </View>
            </View>

            <View style={[styles.rowBetween, { marginTop: 14 }]}>
              <Text
                style={{
                  fontSize: bodySize,
                  fontWeight: "600",
                  color: colorScheme.onSurface,
                }}
              >
                校准「本周是第几周」
              </Text>
              {status.phase === "active" ? (
                <View style={styles.inlineControls}>
                  <PrismButton
                    icon="remove"
                    variant="tonal"
                    size="compact"
                    accessibilityLabel="当前周次减1"
                    disabled={status.clampedWeek <= 1}
                    onPress={() => calibrateCurrentWeek(status.clampedWeek - 1)}
                  />
                  <Text
                    style={{
                      minWidth: 56,
                      textAlign: "center",
                      fontSize: bodySize,
                      fontWeight: "700",
                      color: colorScheme.primary,
                    }}
                  >
                    第 {status.clampedWeek} 周
                  </Text>
                  <PrismButton
                    icon="add"
                    variant="tonal"
                    size="compact"
                    accessibilityLabel="当前周次加1"
                    disabled={status.clampedWeek >= status.totalWeeks}
                    onPress={() => calibrateCurrentWeek(status.clampedWeek + 1)}
                  />
                </View>
              ) : (
                <PrismButton
                  label="设本周为第 1 周"
                  variant="tonal"
                  size="compact"
                  onPress={() => calibrateCurrentWeek(1)}
                />
              )}
            </View>
          </View>
        </PrismListGroup>
      </Animated.View>

      {/* 课程表管理 */}
      <Animated.View entering={enter2}>
        <PrismListGroup
          header="课程表管理"
          caption="点按切换课表；支持复制、合并、重命名或删除"
        >
          {schedules.map((item) => {
            const isActive = item.id === activeScheduleId;
            const distinct = countDistinctCourses(item.courses);
            return (
              <PrismRow
                key={item.id}
                title={item.name}
                subtitle={`${distinct} 门课 · ${formatDateLabel(item.startDate)} 起 · 共 ${item.totalWeeks} 周`}
                onPress={() => setActiveSchedule(item.id)}
                trailing={
                  <View style={styles.scheduleActions}>
                    {!isActive ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`合并课表 ${item.name}`}
                        onPress={(e) => {
                          e.stopPropagation();
                          confirmMerge(item);
                        }}
                        style={[
                          styles.miniActionBtn,
                          { backgroundColor: blockBg },
                        ]}
                      >
                        <Ionicons
                          name="git-merge-outline"
                          size={14}
                          color={colorScheme.primary}
                        />
                      </Pressable>
                    ) : null}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`复制课表 ${item.name}`}
                      onPress={(e) => {
                        e.stopPropagation();
                        duplicateSchedule(item.id);
                      }}
                      style={[
                        styles.miniActionBtn,
                        { backgroundColor: blockBg },
                      ]}
                    >
                      <Ionicons
                        name="copy-outline"
                        size={14}
                        color={colorScheme.onSurfaceVariant}
                      />
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`重命名课表 ${item.name}`}
                      onPress={(e) => {
                        e.stopPropagation();
                        openRename(item);
                      }}
                      style={[
                        styles.miniActionBtn,
                        { backgroundColor: blockBg },
                      ]}
                    >
                      <Ionicons
                        name="pencil"
                        size={14}
                        color={colorScheme.onSurfaceVariant}
                      />
                    </Pressable>
                    {schedules.length > 1 ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`删除课表 ${item.name}`}
                        onPress={(e) => {
                          e.stopPropagation();
                          confirmDelete(item);
                        }}
                        style={[
                          styles.miniActionBtn,
                          { backgroundColor: rgba(colorScheme.destructive, 0.12) },
                        ]}
                      >
                        <Ionicons
                          name="trash-outline"
                          size={14}
                          color={colorScheme.destructive}
                        />
                      </Pressable>
                    ) : null}
                    {isActive ? <SelectionCheck size={19} /> : null}
                  </View>
                }
              />
            );
          })}

          <View style={styles.groupActionsBlock}>
            <PrismButton
              label="新建课程表"
              icon="add"
              variant="tonal"
              fullWidth
              onPress={openCreate}
            />
            <PrismButton
              label="清空当前课表课程（保留作息与成绩）"
              variant="destructive"
              fullWidth
              onPress={confirmClearCurrentCourses}
            />
          </View>
        </PrismListGroup>
      </Animated.View>

      {/* iOS 日期选择：显式点完成关闭 */}
      {iosPicker ? (
        <PrismCard radius={AppCorner.listGroup} padding={16}>
          <DateTimePicker
            value={parseIsoDate(
              iosPicker === "start" ? schedule.startDate : schedule.endDate,
            )}
            mode="date"
            onValueChange={(_e, d) => {
              if (d) commitDate(iosPicker, d);
            }}
            onDismiss={() => setIosPicker(null)}
          />
          <PrismButton
            label="完成"
            variant="tonal"
            fullWidth
            onPress={() => setIosPicker(null)}
            style={{ marginTop: 10 }}
          />
        </PrismCard>
      ) : null}

      {/* 课表命名（新建 / 重命名） */}
      <PrismSheet
        visible={nameModal !== null}
        onClose={() => setNameModal(null)}
        title={nameModal?.mode === "create" ? "新建课程表" : "重命名"}
      >
        <View style={styles.sheetBody}>
          <Text
            style={{
              fontSize: hintSize,
              fontWeight: "600",
              color: colorScheme.onSurfaceVariant,
            }}
          >
            课表名称
          </Text>
          <TextInput
            value={nameInput}
            onChangeText={setNameInput}
            placeholder="如：大二下"
            placeholderTextColor={colorScheme.onSurfaceVariant}
            autoFocus
            style={[
              styles.sheetInput,
              {
                backgroundColor: resolveSurfaceColor(colorScheme, "block"),
                color: colorScheme.onSurface,
                fontSize: sheetInputSize,
              },
            ]}
          />
          <PrismButton
            label={nameModal?.mode === "create" ? "创建" : "保存"}
            onPress={submitName}
            fullWidth
          />
          <Text
            style={{
              fontSize: hintSize,
              color: colorScheme.onSurfaceVariant,
            }}
          >
            新课表会沿用当前作息时间，开学 / 放假日期可在「学期时间」中调整
          </Text>
        </View>
      </PrismSheet>
    </View>
  );
}

export default ScheduleSemesterSettings;

const styles = StyleSheet.create({
  root: {
    gap: 14,
  },
  groupBlock: {
    padding: 16,
  },
  groupActionsBlock: {
    padding: 16,
    gap: 10,
  },
  rowGap: {
    flexDirection: "row",
    gap: 8,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  inlineControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  flexItem: {
    flex: 1,
  },
  centerItem: {
    alignItems: "center",
    justifyContent: "center",
  },
  scheduleActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  miniActionBtn: {
    width: 30,
    height: 30,
    borderRadius: AppCorner.full,
    alignItems: "center",
    justifyContent: "center",
  },
  sheetBody: {
    paddingHorizontal: 20,
    paddingBottom: 20,
    paddingTop: 6,
    gap: 12,
  },
  sheetInput: {
    height: 46,
    borderRadius: AppCorner.md,
    borderCurve: "continuous",
    paddingHorizontal: 14,
  },
});
