import Ionicons from "@expo/vector-icons/Ionicons";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { Gesture, GestureDetector } from "react-native-gesture-handler";

import { PeriodSettings } from "@/components/PeriodSettings";
import {
  prismAlert,
  PrismButton,
  PrismChip,
  PrismDatePickerSheet,
  PrismListGroup,
  PrismRow,
  PrismSheet,
  PrismTextField,
  SelectionCheck,
} from "@/components/prism";
import { PrismPill } from "@/components/prism/PrismPill";
import { PrismSelectionTrack } from "@/components/prism/PrismSelectionTrack";
import { PrismSegmentedControl } from "@/components/prism/PrismSegmentedControl";
import { usePrismNestedFill } from "@/components/prism/PrismLiquidGlass";
import { useForegroundClock } from "@/hooks/useForegroundClock";
import { useSettings } from "@/store/useSettings";
import { useStore } from "@/store/useStore";
import { rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import type { Schedule } from "@/types";
import { selectHaptic, tapHaptic } from "@/utils/haptics";
import {
  addDays,
  countDistinctCourses,
  formatDateLabel,
  getSemesterStatus,
  mondayOf,
  parseIsoDate,
  semesterEndForWeeks,
  toIsoDate,
} from "@/utils/time";

import { DateRow, ToggleRow, useCardEnter } from "./SettingsShared";
import { ScheduleOrderList } from "./ScheduleOrderList";

export function ScheduleSemesterSettings() {
  const enter0 = useCardEnter(0);
  const enter1 = useCardEnter(50);
  const enter2 = useCardEnter(100);
  const { colorScheme } = usePrismTheme();
  const blockBg = usePrismNestedFill("block");
  const titleSize = useScaledFont(13);
  const bodySize = useScaledFont(13);
  const hintSize = useScaledFont(12);

  const schedules = useStore((s) => s.schedules);
  const activeScheduleId = useStore((s) => s.activeScheduleId);
  const setActiveSchedule = useStore((s) => s.setActiveSchedule);
  const addSchedule = useStore((s) => s.addSchedule);
  const duplicateSchedule = useStore((s) => s.duplicateSchedule);
  const removeSchedule = useStore((s) => s.removeSchedule);
  const moveSchedule = useStore((s) => s.moveSchedule);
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

  // 模块二默认选中首页当前学期；仅在设置页内部切换，不影响首页当前课表
  const [selectedScheduleId, setSelectedScheduleId] = useState(
    () => activeScheduleId,
  );
  const targetSchedule = useMemo(
    () =>
      schedules.find((x) => x.id === selectedScheduleId) ??
      schedules.find((x) => x.id === activeScheduleId) ??
      schedules[0],
    [activeScheduleId, schedules, selectedScheduleId],
  );

  const now = useForegroundClock();
  const status = getSemesterStatus(targetSchedule, now);

  /* ---------------- 学期日期 & 总周数 & 校准当前周 ---------------- */
  const [datePickerKind, setDatePickerKind] = useState<"start" | "end" | null>(
    null,
  );

  const commitDate = (which: "start" | "end", d: Date) =>
    updateScheduleMeta(
      targetSchedule.id,
      which === "start"
        ? { startDate: toIsoDate(d) }
        : { endDate: toIsoDate(d) },
    );

  const setTotalWeeksQuick = (weeks: number) => {
    updateScheduleMeta(targetSchedule.id, {
      endDate: semesterEndForWeeks(targetSchedule.startDate, weeks),
    });
  };

  /** 根据用户声明「本周是第 N 周」反推开学周一，同时保持当前总周数不变 */
  const calibrateCurrentWeek = (targetWeek: number) => {
    const clamped = Math.max(1, Math.min(status.totalWeeks, targetWeek));
    const thisMonday = mondayOf(now);
    const nextStart = addDays(thisMonday, -(clamped - 1) * 7);
    const nextEnd = addDays(nextStart, status.totalWeeks * 7 - 1);
    updateScheduleMeta(targetSchedule.id, {
      startDate: toIsoDate(nextStart),
      endDate: toIsoDate(nextEnd),
    });
  };

  /* ---------------- 二级弹窗：课程表管理（新建 / 重命名 / 删除 / 复制 / 合并） ---------------- */
  const [manageOpen, setManageOpen] = useState(false);
  const [nameModal, setNameModal] = useState<{
    mode: "create" | "rename";
    id?: string;
  } | null>(null);
  const [retainedNameModal, setRetainedNameModal] = useState<{
    mode: "create" | "rename";
    id?: string;
  } | null>(null);
  if (nameModal !== null && nameModal !== retainedNameModal) setRetainedNameModal(nameModal);
  const activeNameModal = nameModal ?? retainedNameModal;
  const [nameInput, setNameInput] = useState("");

  const openCreate = () => {
    selectHaptic();
    setNameInput("");
    setNameModal({ mode: "create" });
  };
  const openRename = (item: Schedule) => {
    selectHaptic();
    setNameInput(item.name);
    setNameModal({ mode: "rename", id: item.id });
  };
  const submitName = () => {
    const name = nameInput.trim();
    if (!name || !nameModal) return;
    if (nameModal.mode === "create") {
      addSchedule(name);
      const latest = useStore.getState().activeScheduleId;
      setSelectedScheduleId(latest);
    } else if (nameModal.id) {
      updateScheduleMeta(nameModal.id, { name });
    }
    setNameModal(null);
  };

  const confirmDelete = (item: Schedule) => {
    const distinct = countDistinctCourses(item.courses);
    prismAlert(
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

  const confirmMerge = (item: Schedule) => {
    const target = schedules.find((s) => s.id === activeScheduleId);
    const distinct = countDistinctCourses(item.courses);
    prismAlert(
      "合并课程表",
      `把「${item.name}」的 ${distinct} 门课并入首页当前课表「${target?.name ?? ""}」？\n\n时间节次与周数会按两份课表的作息和开学日期自动换算，时间冲突的课程会在课表中以琥珀色标出。`,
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
            prismAlert("合并完成", lines.join("\n\n"));
          },
        },
      ],
    );
  };

  const statusText =
    status.phase === "before"
      ? `「${targetSchedule.name}」尚未开学（距开学还有 ${status.daysUntilStart} 天）· 共 ${status.totalWeeks} 周`
      : status.phase === "after"
        ? `「${targetSchedule.name}」本学期已放假 · 共 ${status.totalWeeks} 周`
        : `「${targetSchedule.name}」当前第 ${status.clampedWeek} 周 · 共 ${status.totalWeeks} 周`;

  return (
    <View style={styles.root}>
      {/* 模块一：课表显示偏好 */}
      <Animated.View entering={enter0}>
        <PrismListGroup header="课表显示偏好" atTop>
          <View style={styles.groupBlock}>
            <Text
              style={{
                marginBottom: 8,
                fontSize: titleSize,
                fontWeight: "600",
                color: colorScheme.onSurfaceVariant,
              }}
            >
              默认视图
            </Text>
            <PrismSegmentedControl
              options={[
                { key: "day", label: "日视图 · 专注今日" },
                { key: "week", label: "周视图 · 总览大局" },
              ]}
              value={defaultScheduleView}
              onChange={setDefaultScheduleView}
            />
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

      {/* 模块二：学期时间（含课表选择与二级课程表管理入口） */}
      <Animated.View entering={enter1}>
        <PrismListGroup header="学期时间" footer={statusText}>
          <View style={styles.selectorHeader}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.scheduleChipsRow}
              style={styles.flexOne}
            >
              {schedules.map((item) => (
                <PrismChip
                  key={item.id}
                  label={item.name}
                  size="sm"
                  selected={item.id === targetSchedule.id}
                  onPress={() => {
                    selectHaptic();
                    setSelectedScheduleId(item.id);
                  }}
                />
              ))}
            </ScrollView>
            <PrismButton
              label="管理课表"
              icon="albums-outline"
              variant="tonal"
              size="compact"
              onPress={() => {
                tapHaptic();
                setManageOpen(true);
              }}
            />
          </View>

          <DateRow
            label="开学日期"
            hint="第 1 周自动从所选日期所在周的周一开始"
            value={formatDateLabel(targetSchedule.startDate)}
            onPress={() => {
              selectHaptic();
              setDatePickerKind("start");
            }}
          />
          <DateRow
            label="放假日期"
            hint="课程结束（课表到此为止）"
            value={formatDateLabel(targetSchedule.endDate)}
            onPress={() => {
              selectHaptic();
              setDatePickerKind("end");
            }}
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
              <View style={[styles.inlineControls, { flexShrink: 1 }]}>
                <Text style={{ fontSize: hintSize, color: colorScheme.primary }}>
                  共 {targetSchedule.totalWeeks} 周
                </Text>
                <PrismButton
                  icon="remove"
                  variant="tonal"
                  size="compact"
                  accessibilityLabel="减少1周"
                  disabled={targetSchedule.totalWeeks <= 1}
                  onPress={() =>
                    setTotalWeeksQuick(targetSchedule.totalWeeks - 1)
                  }
                />
                <PrismButton
                  icon="add"
                  variant="tonal"
                  size="compact"
                  accessibilityLabel="增加1周"
                  disabled={targetSchedule.totalWeeks >= 30}
                  onPress={() =>
                    setTotalWeeksQuick(targetSchedule.totalWeeks + 1)
                  }
                />
              </View>
            </View>

            <SemesterWeekTrack
              totalWeeks={targetSchedule.totalWeeks}
              onSelect={setTotalWeeksQuick}
            />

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

      {/* 模块三：作息时间表（独立功能模块） */}
      <Animated.View entering={enter2}>
        <PeriodSettings />
      </Animated.View>

      {/* 主题同款日期选择器 */}
      <PrismDatePickerSheet
        visible={datePickerKind !== null}
        title={datePickerKind === "end" ? "选择放假日期" : "选择开学日期"}
        value={parseIsoDate(
          datePickerKind === "end"
            ? targetSchedule.endDate
            : targetSchedule.startDate,
        )}
        onConfirm={(d) => {
          if (datePickerKind) commitDate(datePickerKind, d);
        }}
        onClose={() => setDatePickerKind(null)}
      />

      {/* 二级窗口：课程表管理（新建 / 改名 / 删除 + 复制 / 合并） */}
      <PrismSheet
        visible={manageOpen}
        onClose={() => setManageOpen(false)}
        title="课程表管理"
      >
        <ScheduleOrderList
          schedules={schedules}
          onMove={moveSchedule}
          footer={
            <PrismButton
              label="新建课程表"
              icon="add"
              variant="filled"
              fullWidth
              onPress={openCreate}
            />
          }
          renderRow={(item) => {
            const isHomeActive = item.id === activeScheduleId;
            const distinct = countDistinctCourses(item.courses);
            return (
              <PrismRow
                title={item.name}
                subtitle={`${distinct} 门课 · ${formatDateLabel(item.startDate)} 起 · 共 ${item.totalWeeks} 周${isHomeActive ? " · 首页当前" : ""}`}
                onPress={() => {
                  selectHaptic();
                  setActiveSchedule(item.id);
                  setSelectedScheduleId(item.id);
                }}
                  trailing={
                    <View style={styles.scheduleActions}>
                      {!isHomeActive ? (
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
                          const latest = useStore.getState().activeScheduleId;
                          setSelectedScheduleId(latest);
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
                      {isHomeActive ? <SelectionCheck size={19} /> : null}
                    </View>
                  }
                />
              );
          }}
        />
      </PrismSheet>

      {/* 课表命名（新建 / 重命名） */}
      <PrismSheet
        visible={nameModal !== null}
        onClose={() => setNameModal(null)}
        onExited={() => setRetainedNameModal(null)}
        title={activeNameModal?.mode === "create" ? "新建课程表" : "重命名"}
      >
        <View style={styles.sheetBody}>
          <PrismTextField
            label="课表名称"
            value={nameInput}
            onChangeText={setNameInput}
            autoFocus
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
            新课表会沿用当前默认作息时间，开学 / 放假日期可在「学期时间」中调整
          </Text>
        </View>
      </PrismSheet>
    </View>
  );
}

export default ScheduleSemesterSettings;

const WEEK_WIDTH = 44;
const WEEK_GAP = 4;
const WEEK_EDGE_PADDING = 4;
const WEEK_OPTIONS = Array.from({ length: 30 }, (_, index) => index + 1);

function computeWeekScrollX(selected: number, viewportWidth: number): number {
  const pitch = WEEK_WIDTH + WEEK_GAP;
  const contentWidth = WEEK_EDGE_PADDING * 2 + WEEK_OPTIONS.length * pitch - WEEK_GAP;
  const center = WEEK_EDGE_PADDING + (selected - 1) * pitch + WEEK_WIDTH / 2;
  const maxOffset = Math.max(0, contentWidth - viewportWidth);
  return Math.max(0, Math.min(maxOffset, center - viewportWidth / 2));
}

export function SemesterWeekTrack({
  totalWeeks,
  onSelect,
}: {
  totalWeeks: number;
  onSelect: (weeks: number) => void;
}) {
  const scroll = useRef<ScrollViewInstance>(null);
  const [width, setWidth] = useState(0);
  const widthRef = useRef(0);
  const contentWidthRef = useRef(0);
  const initialContentSnapDoneRef = useRef(false);
  const hasInitialLayoutRef = useRef(false);
  const prevWidthRef = useRef(0);
  const nativeScroll = useMemo(() => Gesture.Native(), []);
  const reducedMotion = useReducedMotion();
  const { colorScheme } = usePrismTheme();
  const selected = Number.isFinite(totalWeeks)
    ? Math.max(1, Math.min(30, Math.round(totalWeeks)))
    : 20;
  const prevSelectedRef = useRef(selected);

  useEffect(() => {
    if (!width) {
      prevSelectedRef.current = selected;
      return;
    }
    if (prevWidthRef.current === width && prevSelectedRef.current === selected) {
      return;
    }
    const targetX = computeWeekScrollX(selected, width);
    const shouldAnimate =
      hasInitialLayoutRef.current &&
      prevSelectedRef.current !== selected &&
      !reducedMotion;
    hasInitialLayoutRef.current = true;
    prevWidthRef.current = width;
    prevSelectedRef.current = selected;
    if (!shouldAnimate) {
      scroll.current?.scrollTo({ x: targetX, animated: false });
    }
    const frame = requestAnimationFrame(() => {
      scroll.current?.scrollTo({
        x: targetX,
        animated: shouldAnimate,
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [reducedMotion, selected, width]);

  const weekOptions = useMemo(
    () =>
      WEEK_OPTIONS.map((week) => ({
        label: "第 " + week + " 周",
        content: (
          <Text
            numberOfLines={1}
            style={{
              color:
                week === selected
                  ? colorScheme.primary
                  : colorScheme.onSurfaceVariant,
              fontWeight: week === selected ? "700" : "500",
              fontSize: 12,
            }}
          >
            {week}周
          </Text>
        ),
      })),
    [colorScheme.onSurfaceVariant, colorScheme.primary, selected],
  );

  return (
    <PrismPill style={styles.weekPill}>
      <GestureDetector gesture={nativeScroll}>
        <ScrollView
          horizontal
          ref={scroll}
          showsHorizontalScrollIndicator={false}
          bounces={false}
          overScrollMode="never"
          onLayout={({ nativeEvent }) => {
            const nextWidth = nativeEvent.layout.width;
            if (nextWidth <= 0) return;
            widthRef.current = nextWidth;
            if (!hasInitialLayoutRef.current || !initialContentSnapDoneRef.current) {
              if (contentWidthRef.current > 0) {
                initialContentSnapDoneRef.current = true;
              }
              scroll.current?.scrollTo({
                x: computeWeekScrollX(selected, nextWidth),
                animated: false,
              });
            }
            setWidth((prev) => (prev === nextWidth ? prev : nextWidth));
          }}
          onContentSizeChange={(contentWidth) => {
            if (contentWidth <= 0) return;
            contentWidthRef.current = contentWidth;
            if (!initialContentSnapDoneRef.current && widthRef.current > 0) {
              initialContentSnapDoneRef.current = true;
              scroll.current?.scrollTo({
                x: computeWeekScrollX(selected, widthRef.current),
                animated: false,
              });
            }
          }}
          contentContainerStyle={styles.weekScrollContent}
        >
          <PrismSelectionTrack
            selectedIndex={selected - 1}
            itemWidth={WEEK_WIDTH}
            gap={WEEK_GAP}
            style={styles.weekTrack}
            draggable
            scrollGesture={nativeScroll}
            onSelect={(index) => onSelect(index + 1)}
            options={weekOptions}
          />
        </ScrollView>
      </GestureDetector>
    </PrismPill>
  );
}

const styles = StyleSheet.create({
  weekPill: { marginTop: 8, borderRadius: AppCorner.full, overflow: "hidden" },
  weekScrollContent: { paddingHorizontal: WEEK_EDGE_PADDING, paddingVertical: 2 },
  weekTrack: { height: 36 },
  root: {
    gap: 14,
  },
  groupBlock: {
    padding: 16,
  },
  selectorHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 8,
    gap: 10,
  },
  scheduleChipsRow: {
    gap: 6,
  },
  flexOne: {
    flex: 1,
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
});
