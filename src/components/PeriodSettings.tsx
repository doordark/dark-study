import Ionicons from "@expo/vector-icons/Ionicons";
import React, { useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, {
  FadeIn,
  LinearTransition,
  useReducedMotion,
} from "react-native-reanimated";

import { PasteImportModal } from "@/components/PasteImportModal";
import { PeriodPresetNameSheet } from "@/components/PeriodPresetNameSheet";
import {
  prismAlert,
  PrismButton,
  PrismCard,
  PrismChip,
  PrismListGroup,
  PrismRow,
  PrismSheet,
  PrismTextField,
  PrismTimePickerSheet,
  SelectionCheck,
  usePrismNestedFill,
} from "@/components/prism";
import { UNIFIED_SHEET_HEIGHT_RATIO } from "@/components/prism/PrismSheet";
import { DEFAULT_PERIODS } from "@/constants/sample";
import {
  runTextImportTask,
  startMediaImport,
  type ImportFrom,
} from "@/services/importRunner";
import { useStore } from "@/store/useStore";
import { rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import type { Period, PeriodPreset } from "@/types";
import { selectHaptic, successHaptic, tapHaptic } from "@/utils/haptics";
import { normalizeClockInput, timeToMinutes } from "@/utils/time";

function minsToClock(total: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, total));
  return `${String(Math.floor(clamped / 60)).padStart(2, "0")}:${String(
    clamped % 60,
  ).padStart(2, "0")}`;
}

function buildReindexed(list: Period[]): Period[] {
  return list.map((p, idx) => ({
    ...p,
    index: idx + 1,
    label: /^第\d+节$/.test(p.label.trim()) ? `第${idx + 1}节` : p.label,
  }));
}

/** 常见高校作息一键模板，避免手工逐条填起止时间 */
const BUILTIN_PERIOD_TEMPLATES: { label: string; periods: Period[] }[] = [
  { label: "标准 12 节 (08:00起)", periods: DEFAULT_PERIODS },
  {
    label: "12 节 (08:30起)",
    periods: DEFAULT_PERIODS.map((p) => {
      const shift = p.index <= 4 ? 30 : 0;
      return {
        ...p,
        startTime: minsToClock(timeToMinutes(p.startTime) + shift),
        endTime: minsToClock(timeToMinutes(p.endTime) + shift),
      };
    }),
  },
  {
    label: "50分制 10 节",
    periods: [
      { index: 1, label: "第1节", startTime: "08:00", endTime: "08:50" },
      { index: 2, label: "第2节", startTime: "09:00", endTime: "09:50" },
      { index: 3, label: "第3节", startTime: "10:10", endTime: "11:00" },
      { index: 4, label: "第4节", startTime: "11:10", endTime: "12:00" },
      { index: 5, label: "第5节", startTime: "14:00", endTime: "14:50" },
      { index: 6, label: "第6节", startTime: "15:00", endTime: "15:50" },
      { index: 7, label: "第7节", startTime: "16:10", endTime: "17:00" },
      { index: 8, label: "第8节", startTime: "17:10", endTime: "18:00" },
      { index: 9, label: "第9节", startTime: "19:00", endTime: "19:50" },
      { index: 10, label: "第10节", startTime: "20:00", endTime: "20:50" },
    ],
  },
  {
    label: "11 节 (08:00起)",
    periods: DEFAULT_PERIODS.slice(0, 11),
  },
  {
    label: "13 节 (含午间课)",
    periods: [
      ...DEFAULT_PERIODS.slice(0, 4),
      { index: 5, label: "午间节", startTime: "12:30", endTime: "13:15" },
      ...DEFAULT_PERIODS.slice(4).map((p, idx) => ({
        ...p,
        index: idx + 6,
        label: `第${idx + 6}节`,
      })),
    ],
  },
  {
    label: "14 节 (长作息)",
    periods: [
      ...DEFAULT_PERIODS.slice(0, 4),
      { index: 5, label: "第5节", startTime: "12:10", endTime: "12:55" },
      { index: 6, label: "第6节", startTime: "13:05", endTime: "13:50" },
      ...DEFAULT_PERIODS.slice(4).map((p, idx) => ({
        ...p,
        index: idx + 7,
        label: `第${idx + 7}节`,
      })),
    ],
  },
];

const IMPORT_METHODS = [
  { key: "image" as const, icon: "image-outline" as const, label: "相册识图" },
  { key: "camera" as const, icon: "camera-outline" as const, label: "拍照识别" },
  { key: "text" as const, icon: "document-text-outline" as const, label: "文档导入" },
  { key: "paste" as const, icon: "clipboard-outline" as const, label: "粘贴文本" },
];

function summarizePeriods(periods: readonly Period[]): string {
  if (!periods.length) return "未配置节次";
  return `共 ${periods.length} 节 · ${periods[0].startTime} – ${periods[periods.length - 1].endTime}`;
}

/**
 * 模块三 · 作息时间表（独立功能模块）：
 * - 支持「所有学期」默认或指定单个学期的同款学期选择器
 * - 支持多套命名作息方案（切换、新建、重命名、删除）
 * - 二级液态玻璃弹窗展示完整作息表与点击时间选择编辑
 * - 内置作息表识别导入（相册 / 拍照 / 文档 / 粘贴）
 */
export function PeriodSettings() {
  const { colorScheme } = usePrismTheme();
  const blockFill = usePrismNestedFill("block");
  const insetFill = usePrismNestedFill("inset");
  const reducedMotion = useReducedMotion();

  const sectionLabelSize = useScaledFont(12.5);
  const hintSize = useScaledFont(11.5);

  const schedules = useStore((s) => s.schedules);
  const periodPresets = useStore((s) => s.periodPresets);
  const defaultPeriodPresetId = useStore((s) => s.defaultPeriodPresetId);
  const addPeriodPreset = useStore((s) => s.addPeriodPreset);
  const renamePeriodPreset = useStore((s) => s.renamePeriodPreset);
  const removePeriodPreset = useStore((s) => s.removePeriodPreset);
  const updatePeriodPreset = useStore((s) => s.updatePeriodPreset);
  const applyPeriodPreset = useStore((s) => s.applyPeriodPreset);

  // "all" = 所有学期（默认），或具体课表 id
  const [scope, setScope] = useState<"all" | string>("all");
  const effectiveScope =
    scope === "all" || schedules.some((s) => s.id === scope) ? scope : "all";

  const scopedSchedule = useMemo(
    () =>
      effectiveScope === "all"
        ? undefined
        : schedules.find((s) => s.id === effectiveScope),
    [effectiveScope, schedules],
  );

  const activePresetId = useMemo(() => {
    if (effectiveScope === "all") {
      return (
        periodPresets.find((p) => p.id === defaultPeriodPresetId)?.id ??
        periodPresets[0]?.id ??
        ""
      );
    }
    const matched =
      scopedSchedule?.periodPresetId
        ? periodPresets.find((p) => p.id === scopedSchedule.periodPresetId)
        : undefined;
    return matched?.id ?? defaultPeriodPresetId ?? periodPresets[0]?.id ?? "";
  }, [defaultPeriodPresetId, effectiveScope, periodPresets, scopedSchedule]);

  const activePreset = useMemo(
    () => periodPresets.find((p) => p.id === activePresetId) ?? periodPresets[0],
    [activePresetId, periodPresets],
  );

  // 二级详情与编辑弹窗
  const [detailPresetId, setDetailPresetId] = useState<string | null>(null);
  const [retainedPresetId, setRetainedPresetId] = useState<string | null>(null);
  if (detailPresetId !== null && detailPresetId !== retainedPresetId) setRetainedPresetId(detailPresetId);
  const activeDetailPresetId = detailPresetId ?? retainedPresetId;
  const detailPreset = useMemo(
    () => periodPresets.find((p) => p.id === activeDetailPresetId) ?? null,
    [activeDetailPresetId, periodPresets],
  );
  const [draft, setDraft] = useState<Period[]>([]);
  const [editing, setEditing] = useState(false);
  const [timeTarget, setTimeTarget] = useState<{
    index: number;
    field: "startTime" | "endTime";
  } | null>(null);

  // 作息方案命名弹窗（新建 / 重命名）
  const [nameModal, setNameModal] = useState<{
    mode: "create" | "rename";
    id?: string;
  } | null>(null);
  const [nameInput, setNameInput] = useState("");
  const [pasteOpen, setPasteOpen] = useState(false);

  const scopeLabel =
    effectiveScope === "all"
      ? "所有学期"
      : (scopedSchedule?.name ?? "当前学期");

  const openDetailSheet = (preset: PeriodPreset, startInEdit = false) => {
    tapHaptic();
    setDraft(preset.periods.map((p) => ({ ...p })));
    setEditing(startInEdit);
    setTimeTarget(null);
    setDetailPresetId(preset.id);
  };

  const handleSelectPreset = (preset: PeriodPreset) => {
    selectHaptic();
    const res = applyPeriodPreset(preset.id, effectiveScope);
    if (res.skipped.length) {
      prismAlert(
        "部分课表未应用新作息",
        `已跳过课程节次超出 ${preset.periods.length} 节的课表：\n${res.skipped.join("\n")}`,
      );
    }
  };

  const openCreatePreset = () => {
    selectHaptic();
    setNameInput("");
    setNameModal({ mode: "create" });
  };

  const openRenamePreset = (preset: PeriodPreset) => {
    selectHaptic();
    setNameInput(preset.name);
    setNameModal({ mode: "rename", id: preset.id });
  };

  const submitPresetName = () => {
    const clean = nameInput.trim();
    if (!clean || !nameModal) return;
    if (nameModal.mode === "create") {
      const basePeriods = activePreset?.periods ?? DEFAULT_PERIODS;
      const newId = addPeriodPreset(clean, basePeriods);
      applyPeriodPreset(newId, effectiveScope);
    } else if (nameModal.id) {
      renamePeriodPreset(nameModal.id, clean);
    }
    setNameModal(null);
  };

  const confirmDeletePreset = (preset: PeriodPreset) => {
    prismAlert(
      "删除作息方案",
      `确定删除「${preset.name}」？已使用该作息的课表会保留当前节次时间不受影响。`,
      [
        { text: "取消", style: "cancel" },
        {
          text: "删除",
          style: "destructive",
          onPress: () => removePeriodPreset(preset.id),
        },
      ],
    );
  };

  const handlePickImport = (from: ImportFrom) => {
    selectHaptic();
    if (from === "paste") {
      setPasteOpen(true);
      return;
    }
    void startMediaImport("periods", from, {
      periodScope: effectiveScope,
      periodPresetId: activePreset?.id,
    });
  };

  const updateDraftField = (
    i: number,
    key: "label" | "startTime" | "endTime",
    value: string,
  ) => {
    setDraft((prev) =>
      prev.map((p, j) => (j === i ? { ...p, [key]: value } : p)),
    );
  };

  const insertAfter = (afterIndex: number) => {
    selectHaptic();
    setDraft((prev) => {
      const ref = prev[afterIndex];
      const next = prev[afterIndex + 1];
      let startTime = "08:00";
      let endTime = "08:45";
      if (
        ref &&
        /^\d{1,2}:\d{2}$/.test(normalizeClockInput(ref.startTime)) &&
        /^\d{1,2}:\d{2}$/.test(normalizeClockInput(ref.endTime))
      ) {
        const s = timeToMinutes(normalizeClockInput(ref.startTime));
        const e = timeToMinutes(normalizeClockInput(ref.endTime));
        const duration = Math.max(30, Math.min(90, e - s || 45));
        let candidateStart = Math.min(23 * 60, e + 10);
        let candidateEnd = Math.min(23 * 60 + 55, candidateStart + duration);
        if (
          next &&
          /^\d{1,2}:\d{2}$/.test(normalizeClockInput(next.startTime))
        ) {
          const nextStart = timeToMinutes(normalizeClockInput(next.startTime));
          if (nextStart - e >= 20) {
            candidateStart = e + 5;
            candidateEnd = Math.min(candidateStart + duration, nextStart - 5);
          }
        }
        startTime = minsToClock(candidateStart);
        endTime = minsToClock(Math.max(candidateStart + 5, candidateEnd));
      }
      const copy = [...prev];
      copy.splice(afterIndex + 1, 0, {
        index: afterIndex + 2,
        label: `第${afterIndex + 2}节`,
        startTime,
        endTime,
      });
      return buildReindexed(copy);
    });
  };

  const removeAt = (index: number) => {
    if (draft.length <= 1) return;
    selectHaptic();
    setDraft((prev) => buildReindexed(prev.filter((_, i) => i !== index)));
  };

  const shiftAll = (deltaMinutes: number) => {
    selectHaptic();
    setDraft((prev) =>
      prev.map((p) => {
        const sNorm = normalizeClockInput(p.startTime);
        const eNorm = normalizeClockInput(p.endTime);
        if (!/^\d{2}:\d{2}$/.test(sNorm) || !/^\d{2}:\d{2}$/.test(eNorm)) {
          return p;
        }
        const s = timeToMinutes(sNorm) + deltaMinutes;
        const e = timeToMinutes(eNorm) + deltaMinutes;
        if (s < 0 || e > 23 * 60 + 59) return p;
        return {
          ...p,
          startTime: minsToClock(s),
          endTime: minsToClock(e),
        };
      }),
    );
  };

  const saveDetailDraft = () => {
    if (!detailPreset) return;
    try {
      const normalized = draft.map((p, idx) => ({
        ...p,
        index: idx + 1,
        label: p.label.trim() || `第${idx + 1}节`,
        startTime: normalizeClockInput(p.startTime),
        endTime: normalizeClockInput(p.endTime),
      }));
      const res = updatePeriodPreset(detailPreset.id, normalized, effectiveScope);
      successHaptic();
      setEditing(false);
      if (res.skipped.length) {
        prismAlert(
          "已保存作息（部分课表跳过）",
          `已跳过课程节次超出新节数的课表：\n${res.skipped.join("\n")}`,
        );
      } else {
        prismAlert("作息保存成功啦~~~", `已作用于「${scopeLabel}」`, [
          { text: "好的" },
        ]);
      }
    } catch (error) {
      prismAlert(
        "无法保存作息",
        error instanceof Error ? error.message : "作息时间无效",
      );
    }
  };

  return (
    <PrismListGroup header="作息时间表">
      {/* 学期作用域选择器（默认「所有学期」） */}
      <View style={styles.scopeWrap}>
        <Text
          style={[
            styles.subSectionLabel,
            { fontSize: sectionLabelSize, color: colorScheme.onSurfaceVariant },
          ]}
        >
          适用学期
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.scopeChips}
        >
          <PrismChip
            label="所有学期"
            size="sm"
            selected={effectiveScope === "all"}
            onPress={() => {
              selectHaptic();
              setScope("all");
            }}
          />
          {schedules.map((sched) => (
            <PrismChip
              key={sched.id}
              label={sched.name}
              size="sm"
              selected={effectiveScope === sched.id}
              onPress={() => {
                selectHaptic();
                setScope(sched.id);
              }}
            />
          ))}
        </ScrollView>
      </View>

      {/* 多套命名作息方案 */}
      {periodPresets.map((preset) => {
        const isActive = preset.id === activePreset?.id;
        return (
          <PrismRow
            key={preset.id}
            title={preset.name}
            subtitle={summarizePeriods(preset.periods)}
            onPress={() => handleSelectPreset(preset)}
            trailing={
              <View style={styles.presetActions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`查看或编辑作息 ${preset.name}`}
                  onPress={(e) => {
                    e.stopPropagation();
                    openDetailSheet(preset, false);
                  }}
                  style={[styles.miniBtn, { backgroundColor: blockFill }]}
                >
                  <Ionicons
                    name="time-outline"
                    size={14}
                    color={colorScheme.primary}
                  />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`重命名作息 ${preset.name}`}
                  onPress={(e) => {
                    e.stopPropagation();
                    openRenamePreset(preset);
                  }}
                  style={[styles.miniBtn, { backgroundColor: blockFill }]}
                >
                  <Ionicons
                    name="pencil"
                    size={14}
                    color={colorScheme.onSurfaceVariant}
                  />
                </Pressable>
                {periodPresets.length > 1 ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`删除作息 ${preset.name}`}
                    onPress={(e) => {
                      e.stopPropagation();
                      confirmDeletePreset(preset);
                    }}
                    style={[
                      styles.miniBtn,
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

      {/* 快捷操作：打开完整作息窗口 / 新建作息方案 */}
      <View style={styles.actionButtonsWrap}>
        <View style={styles.actionRow}>
          <PrismButton
            label="查看 / 编辑完整作息表"
            icon="calendar-number-outline"
            variant="tonal"
            size="section"
            onPress={() => {
              if (activePreset) openDetailSheet(activePreset, false);
            }}
            style={styles.flexOne}
          />
          <PrismButton
            label="新建方案"
            icon="add"
            variant="tonal"
            size="section"
            onPress={openCreatePreset}
          />
        </View>

        {/* 整合进作息模块的「作息表识别导入」 */}
        <View style={styles.importBlock}>
          <Text
            style={[
              styles.subSectionLabel,
              { fontSize: sectionLabelSize, color: colorScheme.onSurfaceVariant },
            ]}
          >
            识别导入作息表
          </Text>
          <View style={styles.importGrid}>
            {IMPORT_METHODS.map((item) => (
              <PrismCard
                key={item.key}
                radius={AppCorner.md}
                padding={10}
                haptic
                onPress={() => handlePickImport(item.key)}
                style={styles.importTile}
                contentStyle={styles.importTileContent}
              >
                <Ionicons
                  name={item.icon}
                  size={18}
                  color={colorScheme.primary}
                />
                <Text
                  numberOfLines={1}
                  style={[styles.importTileLabel, { color: colorScheme.onSurface }]}
                >
                  {item.label}
                </Text>
              </PrismCard>
            ))}
          </View>
        </View>
      </View>

      {/* 二级窗口：完整作息时间表展示与编辑（含动效与主题时间选择器） */}
      <PrismSheet
        fillHeight
        maxHeightRatio={UNIFIED_SHEET_HEIGHT_RATIO}
        visible={detailPresetId !== null}
        onClose={() => {
          setDetailPresetId(null);
          setEditing(false);
          setTimeTarget(null);
        }}
        onExited={() => setRetainedPresetId(null)}
        title={detailPreset ? `${detailPreset.name} · 作息时间表` : "作息时间表"}
        headerRight={
          detailPreset ? (
            <PrismButton
              label={editing ? "完成" : "编辑"}
              variant={editing ? "filled" : "tonal"}
              size="compact"
              onPress={() => {
                if (editing) {
                  saveDetailDraft();
                } else {
                  selectHaptic();
                  setDraft(detailPreset.periods.map((p) => ({ ...p })));
                  setEditing(true);
                }
              }}
            />
          ) : undefined
        }
      >
        {detailPreset ? (
          <View style={styles.detailRoot}>
            <View
              style={[
                styles.detailScopeBanner,
                { backgroundColor: rgba(colorScheme.primary, 0.1) },
              ]}
            >
              <Ionicons
                name="layers-outline"
                size={15}
                color={colorScheme.primary}
              />
              <Text
                style={[styles.detailScopeText, { color: colorScheme.primary }]}
              >
                当前作用域：{scopeLabel} · 共{" "}
                {(editing ? draft : detailPreset.periods).length} 节
              </Text>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.detailScrollContent}
            >
              {editing ? (
                <Animated.View
                  entering={reducedMotion ? undefined : FadeIn.duration(180)}
                  style={styles.editToolsBox}
                >
                  <Text
                    style={[
                      styles.toolLabel,
                      { fontSize: hintSize, color: colorScheme.onSurfaceVariant },
                    ]}
                  >
                    一键套用高校模板
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.scopeChips}
                  >
                    {BUILTIN_PERIOD_TEMPLATES.map((preset) => (
                      <PrismChip
                        key={preset.label}
                        size="sm"
                        label={preset.label}
                        onPress={() => {
                          selectHaptic();
                          setDraft(preset.periods.map((p) => ({ ...p })));
                        }}
                      />
                    ))}
                  </ScrollView>

                  <Text
                    style={[
                      styles.toolLabel,
                      {
                        marginTop: 10,
                        fontSize: hintSize,
                        color: colorScheme.onSurfaceVariant,
                      },
                    ]}
                  >
                    整表时间快速平移
                  </Text>
                  <View style={styles.shiftWrap}>
                    {[-30, -10, -5, 5, 10, 30].map((delta) => (
                      <PrismChip
                        key={delta}
                        size="sm"
                        label={`${delta > 0 ? "+" : ""}${delta}分`}
                        onPress={() => shiftAll(delta)}
                      />
                    ))}
                  </View>
                </Animated.View>
              ) : null}

              {(editing ? draft : detailPreset.periods).map((p, i) => (
                <Animated.View
                  key={`${p.index}-${i}`}
                  layout={
                    reducedMotion
                      ? undefined
                      : LinearTransition.springify().damping(18).stiffness(220)
                  }
                  style={[styles.periodRowCard, { backgroundColor: insetFill }]}
                >
                  <View
                    style={[
                      styles.periodIndexBadge,
                      { backgroundColor: rgba(colorScheme.primary, 0.14) },
                    ]}
                  >
                    <Text
                      style={[
                        styles.periodIndexText,
                        { color: colorScheme.primary },
                      ]}
                    >
                      {p.index}
                    </Text>
                  </View>

                  {editing ? (
                    <View style={styles.periodEditRow}>
                      <PrismTextField
                        compact
                        accessibilityLabel={`第${p.index}节名称`}
                        value={p.label}
                        onChangeText={(v) => updateDraftField(i, "label", v)}
                        style={styles.periodLabelField}
                      />

                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`选择第${p.index}节开始时间`}
                        onPress={() => {
                          selectHaptic();
                          setTimeTarget({ index: i, field: "startTime" });
                        }}
                        style={[
                          styles.timePillBtn,
                          { backgroundColor: blockFill },
                        ]}
                      >
                        <Text
                          style={[
                            styles.timePillText,
                            { color: colorScheme.primary },
                          ]}
                        >
                          {p.startTime}
                        </Text>
                      </Pressable>

                      <Text style={{ color: colorScheme.onSurfaceVariant }}>
                        –
                      </Text>

                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`选择第${p.index}节结束时间`}
                        onPress={() => {
                          selectHaptic();
                          setTimeTarget({ index: i, field: "endTime" });
                        }}
                        style={[
                          styles.timePillBtn,
                          { backgroundColor: blockFill },
                        ]}
                      >
                        <Text
                          style={[
                            styles.timePillText,
                            { color: colorScheme.primary },
                          ]}
                        >
                          {p.endTime}
                        </Text>
                      </Pressable>

                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`在第${p.index}节后插入一节`}
                        onPress={() => insertAfter(i)}
                        style={[styles.miniBtn, { backgroundColor: blockFill }]}
                      >
                        <Ionicons
                          name="add"
                          size={15}
                          color={colorScheme.primary}
                        />
                      </Pressable>

                      {draft.length > 1 ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`删除第${p.index}节`}
                          onPress={() => removeAt(i)}
                          style={[
                            styles.miniBtn,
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
                    </View>
                  ) : (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        selectHaptic();
                        setDraft(detailPreset.periods.map((item) => ({ ...item })));
                        setEditing(true);
                      }}
                      style={styles.periodViewRow}
                    >
                      <Text
                        style={[
                          styles.periodViewLabel,
                          { color: colorScheme.onSurface },
                        ]}
                      >
                        {p.label}
                      </Text>
                      <View style={styles.periodViewRight}>
                        <Text
                          style={[
                            styles.periodViewTime,
                            { color: colorScheme.primary },
                          ]}
                        >
                          {p.startTime} – {p.endTime}
                        </Text>
                        <Ionicons
                          name="create-outline"
                          size={14}
                          color={colorScheme.onSurfaceVariant}
                        />
                      </View>
                    </Pressable>
                  )}
                </Animated.View>
              ))}

              {editing ? (
                <PrismButton
                  label="末尾添加节次（自动顺延）"
                  icon="add-circle-outline"
                  variant="tonal"
                  size="section"
                  fullWidth
                  onPress={() => insertAfter(draft.length - 1)}
                />
              ) : null}
            </ScrollView>

            <View style={styles.detailFooter}>
              {editing ? (
                <View style={styles.actionRow}>
                  <PrismButton
                    label="取消"
                    variant="tonal"
                    size="md"
                    onPress={() => {
                      setDraft(detailPreset.periods.map((p) => ({ ...p })));
                      setEditing(false);
                    }}
                    style={styles.flexOne}
                  />
                  <PrismButton
                    label="保存并应用"
                    variant="filled"
                    size="md"
                    onPress={saveDetailDraft}
                    style={styles.flexOne}
                  />
                </View>
              ) : (
                <PrismButton
                  label="编辑作息节次"
                  icon="create-outline"
                  variant="filled"
                  size="md"
                  fullWidth
                  onPress={() => {
                    selectHaptic();
                    setDraft(detailPreset.periods.map((p) => ({ ...p })));
                    setEditing(true);
                  }}
                />
              )}
            </View>
          </View>
        ) : null}
      </PrismSheet>

      {/* 主题同款时间选择器 */}
      <PrismTimePickerSheet
        visible={timeTarget !== null}
        title={
          timeTarget
            ? `第 ${draft[timeTarget.index]?.index ?? timeTarget.index + 1} 节${timeTarget.field === "startTime" ? "开始时间" : "结束时间"}`
            : "选择时间"
        }
        value={
          timeTarget
            ? (draft[timeTarget.index]?.[timeTarget.field] ?? "08:00")
            : "08:00"
        }
        onConfirm={(clock) => {
          if (timeTarget) {
            updateDraftField(timeTarget.index, timeTarget.field, clock);
          }
        }}
        onClose={() => setTimeTarget(null)}
      />

      {/* 新建 / 重命名作息方案弹窗 */}
      <PeriodPresetNameSheet
        visible={nameModal !== null}
        mode={nameModal?.mode ?? "create"}
        value={nameInput}
        onChangeText={setNameInput}
        onSubmit={submitPresetName}
        onClose={() => setNameModal(null)}
      />

      {pasteOpen ? (
        <PasteImportModal
          visible
          kind="periods"
          onClose={() => setPasteOpen(false)}
          onSubmit={(text) => {
            setPasteOpen(false);
            void runTextImportTask("periods", text, {
              sourceLabel: "粘贴文本",
              periodScope: effectiveScope,
              periodPresetId: activePreset?.id,
            });
          }}
        />
      ) : null}
    </PrismListGroup>
  );
}

const styles = StyleSheet.create({
  scopeWrap: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
    gap: 8,
  },
  subSectionLabel: {
    fontWeight: "600",
  },
  scopeChips: {
    gap: 6,
  },
  presetActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  miniBtn: {
    width: 30,
    height: 30,
    borderRadius: AppCorner.full,
    alignItems: "center",
    justifyContent: "center",
  },
  actionButtonsWrap: {
    padding: 16,
    gap: 14,
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  flexOne: {
    flex: 1,
  },
  importBlock: {
    gap: 8,
  },
  importGrid: {
    flexDirection: "row",
    gap: 8,
  },
  importTile: {
    flex: 1,
  },
  importTileContent: {
    alignItems: "center",
    justifyContent: "center",
  },
  importTileLabel: {
    marginTop: 5,
    fontSize: 11,
    fontWeight: "600",
  },
  detailRoot: {
    flex: 1,
    paddingHorizontal: 16,
  },
  detailScopeBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: AppCorner.md,
    marginBottom: 10,
  },
  detailScopeText: {
    fontSize: 12,
    fontWeight: "600",
  },
  detailScrollContent: {
    gap: 8,
    paddingBottom: 14,
  },
  editToolsBox: {
    marginBottom: 4,
  },
  toolLabel: {
    fontWeight: "600",
    marginBottom: 6,
  },
  shiftWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  periodRowCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: AppCorner.md,
    borderCurve: "continuous",
  },
  periodIndexBadge: {
    width: 26,
    height: 26,
    borderRadius: AppCorner.full,
    alignItems: "center",
    justifyContent: "center",
  },
  periodIndexText: {
    fontSize: 12,
    fontWeight: "800",
  },
  periodEditRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  periodLabelField: {
    flex: 1,
    minWidth: 60,
  },
  timePillBtn: {
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: AppCorner.sm,
  },
  timePillText: {
    fontSize: 12.5,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  periodViewRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 4,
  },
  periodViewLabel: {
    fontSize: 13.5,
    fontWeight: "600",
  },
  periodViewRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  periodViewTime: {
    fontSize: 13,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  detailFooter: {
    paddingTop: 10,
    paddingBottom: 6,
  },
});
