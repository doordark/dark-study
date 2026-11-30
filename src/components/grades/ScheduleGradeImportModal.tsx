import Ionicons from "@expo/vector-icons/Ionicons";
import React, { useMemo, useState } from "react";
import {
  Alert,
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
  PrismSheet,
  SelectionBadge,
} from "@/components/prism";
import { useSettings } from "@/store/useSettings";
import { useActiveSchedule, useStore } from "@/store/useStore";
import { rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner, resolveSurfaceColor } from "@/theme/prismTokens";
import type { GradeRecord, SemesterKind } from "@/types";
import {
  buildScheduleGradeCandidates,
  deriveGpa,
  detectScoreType,
  GRADE_SEMESTERS,
  gradeDuplicateKey,
  normalizeGradeCourseName,
  semesterLabel,
} from "@/utils/grades";

export interface ScheduleGradeImportModalProps {
  defaultYearId: string;
  defaultSemester: SemesterKind;
  onClose: () => void;
}

export function ScheduleGradeImportModal({
  defaultYearId,
  defaultSemester,
  onClose,
}: ScheduleGradeImportModalProps) {
  const { isDark, colorScheme } = usePrismTheme();
  const subSize = useScaledFont(12);
  const labelSize = useScaledFont(11);

  const activeSchedule = useActiveSchedule();
  const grades = useStore((s) => s.grades);
  const gradeYears = useStore((s) => s.gradeYears);
  const gradeTypes = useStore((s) => s.gradeTypes);
  const setActiveGradeYear = useStore((s) => s.setActiveGradeYear);
  const setActiveGradeSemester = useStore((s) => s.setActiveGradeSemester);
  const gpaScale = useSettings((s) => s.gpaScale);

  const [scheduleYearId, setScheduleYearId] = useState<string>(defaultYearId);
  const [scheduleSemester, setScheduleSemester] =
    useState<SemesterKind>(defaultSemester);
  const [scheduleTypeId, setScheduleTypeId] = useState<string>(
    () => gradeTypes[0]?.id ?? "required",
  );
  const [scheduleOverwrite, setScheduleOverwrite] = useState(false);
  const [scheduleSelection, setScheduleSelection] = useState<
    Record<string, boolean>
  >({});
  const [scheduleScores, setScheduleScores] = useState<Record<string, string>>(
    {},
  );
  const [scheduleRowTypes, setScheduleRowTypes] = useState<
    Record<string, string>
  >({});

  const yearName = (id: string) =>
    gradeYears.find((y) => y.id === id)?.name ?? "未分学年";
  const typeName = (id: string) =>
    gradeTypes.find((t) => t.id === id)?.name ?? "未分类";

  const effectiveScheduleYearId =
    scheduleYearId && gradeYears.some((y) => y.id === scheduleYearId)
      ? scheduleYearId
      : defaultYearId;
  const effectiveScheduleTypeId =
    scheduleTypeId && gradeTypes.some((t) => t.id === scheduleTypeId)
      ? scheduleTypeId
      : (gradeTypes[0]?.id ?? "required");

  const scheduleCandidates = useMemo(
    () =>
      buildScheduleGradeCandidates(
        activeSchedule,
        grades,
        effectiveScheduleYearId,
        scheduleSemester,
        effectiveScheduleTypeId,
      ),
    [
      activeSchedule,
      grades,
      effectiveScheduleYearId,
      scheduleSemester,
      effectiveScheduleTypeId,
    ],
  );

  const isCandidateSelected = (name: string, alreadyExists: boolean) => {
    const key = normalizeGradeCourseName(name);
    return scheduleSelection[key] ?? !alreadyExists;
  };

  const selectedScheduleCandidates = scheduleCandidates.filter((c) =>
    isCandidateSelected(c.name, c.alreadyExists),
  );
  const selectedExistingCount = selectedScheduleCandidates.filter(
    (c) => c.alreadyExists,
  ).length;
  const allCandidatesSelected =
    scheduleCandidates.length > 0 &&
    selectedScheduleCandidates.length === scheduleCandidates.length;

  const toggleScheduleCandidate = (name: string, alreadyExists: boolean) => {
    const key = normalizeGradeCourseName(name);
    setScheduleSelection((prev) => {
      const current = prev[key] ?? !alreadyExists;
      return { ...prev, [key]: !current };
    });
  };

  const toggleAllScheduleCandidates = () => {
    const nextValue = !allCandidatesSelected;
    const nextMap: Record<string, boolean> = {};
    for (const c of scheduleCandidates) {
      nextMap[normalizeGradeCourseName(c.name)] = nextValue;
    }
    setScheduleSelection(nextMap);
  };

  const cycleCandidateType = (name: string) => {
    if (gradeTypes.length <= 1) return;
    const key = normalizeGradeCourseName(name);
    setScheduleRowTypes((prev) => {
      const current = prev[key] ?? effectiveScheduleTypeId;
      const idx = gradeTypes.findIndex((t) => t.id === current);
      const next = gradeTypes[(idx + 1) % gradeTypes.length];
      return { ...prev, [key]: next.id };
    });
  };

  const submitScheduleImport = () => {
    if (!effectiveScheduleYearId) {
      Alert.alert("请先创建学年", "先点击上方「+ 学年」创建归属学年。");
      return;
    }
    if (!selectedScheduleCandidates.length) {
      Alert.alert("请选择课程", "至少勾选一门课表课程后再导入。");
      return;
    }

    const existingByKey = new Map(
      grades.map((g) => [gradeDuplicateKey(g.yearId, g.semester, g.name), g]),
    );

    const items: Omit<GradeRecord, "id">[] = [];
    for (const candidate of selectedScheduleCandidates) {
      const key = normalizeGradeCourseName(candidate.name);
      const rawScore = (scheduleScores[key] ?? "").trim();
      const rowType = scheduleRowTypes[key] ?? effectiveScheduleTypeId;

      if (!rawScore) {
        const existing =
          candidate.alreadyExists && scheduleOverwrite
            ? existingByKey.get(
                gradeDuplicateKey(
                  effectiveScheduleYearId,
                  scheduleSemester,
                  candidate.name,
                ),
              )
            : undefined;
        items.push({
          name: candidate.name,
          credit: candidate.credit,
          scoreType: existing?.scoreType ?? "numeric",
          score: existing?.score ?? "",
          gpa: existing?.gpa ?? null,
          yearId: effectiveScheduleYearId,
          semester: scheduleSemester,
          type: rowType,
        });
        continue;
      }

      const scoreType = detectScoreType(rawScore);
      if (scoreType === "numeric") {
        const num = Number(rawScore);
        if (!Number.isFinite(num) || num < 0 || num > 100) {
          Alert.alert(
            "分数格式不正确",
            `「${candidate.name}」的百分制分数需在 0 ~ 100 之间，或留空待填。`,
          );
          return;
        }
      }
      const gpa = deriveGpa(scoreType, rawScore, gpaScale);
      items.push({
        name: candidate.name,
        credit: candidate.credit,
        scoreType,
        score: rawScore,
        gpa,
        yearId: effectiveScheduleYearId,
        semester: scheduleSemester,
        type: rowType,
      });
    }

    const mode = scheduleOverwrite ? "overwriteDuplicates" : "skipDuplicates";
    const result = useStore.getState().upsertGrades(items, mode);
    onClose();
    setActiveGradeYear(effectiveScheduleYearId);
    setActiveGradeSemester(scheduleSemester);
    const summaryParts = [
      result.added > 0 ? `新增 ${result.added} 门` : null,
      result.updated > 0 ? `更新 ${result.updated} 门` : null,
      result.skipped > 0 ? `跳过已有 ${result.skipped} 门` : null,
    ].filter(Boolean);
    Alert.alert(
      "课表结课导入完成",
      `已归入「${yearName(effectiveScheduleYearId)} · ${semesterLabel(scheduleSemester)}」${
        summaryParts.length ? `（${summaryParts.join("，")}）` : ""
      }。留空分数的课程可随时点击补录。`,
    );
  };

  const cardSurface = resolveSurfaceColor(colorScheme, "card");
  const blockSurface = resolveSurfaceColor(colorScheme, "block");

  return (
    <PrismSheet
      visible
      onClose={onClose}
      title="从课表一键结课导入"
      maxHeightRatio={0.9}
    >
      <View style={styles.body}>
        <Text
          style={[
            styles.subtitle,
            { fontSize: subSize, color: colorScheme.onSurfaceVariant },
          ]}
        >
          来源课表：{activeSchedule.name} · 自动合并多时段同名课程
        </Text>

        {/* 目标学年 / 学期 / 默认类型 */}
        <View style={styles.filtersCol}>
          <View style={styles.filterRow}>
            <Text
              style={[
                styles.filterLabel,
                { fontSize: labelSize, color: colorScheme.onSurfaceVariant },
              ]}
            >
              归入学年
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsScroll}
              style={styles.flexOne}
            >
              {gradeYears.map((y) => {
                const on = y.id === effectiveScheduleYearId;
                return (
                  <Pressable
                    key={y.id}
                    onPress={() => setScheduleYearId(y.id)}
                    style={[
                      styles.pillChip,
                      {
                        backgroundColor: on ? colorScheme.primary : cardSurface,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        {
                          color: on
                            ? colorScheme.onPrimary
                            : colorScheme.onSurfaceVariant,
                        },
                      ]}
                    >
                      {y.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          <View style={styles.filterRow}>
            <Text
              style={[
                styles.filterLabel,
                { fontSize: labelSize, color: colorScheme.onSurfaceVariant },
              ]}
            >
              归入学期
            </Text>
            <View style={styles.semRow}>
              {GRADE_SEMESTERS.map((s) => {
                const on = s.kind === scheduleSemester;
                return (
                  <Pressable
                    key={s.kind}
                    onPress={() => setScheduleSemester(s.kind)}
                    style={[
                      styles.semBtn,
                      {
                        backgroundColor: on ? colorScheme.primary : cardSurface,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        {
                          color: on
                            ? colorScheme.onPrimary
                            : colorScheme.onSurfaceVariant,
                        },
                      ]}
                    >
                      {s.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.filterRow}>
            <Text
              style={[
                styles.filterLabel,
                { fontSize: labelSize, color: colorScheme.onSurfaceVariant },
              ]}
            >
              默认类型
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsScroll}
              style={styles.flexOne}
            >
              {gradeTypes.map((t) => {
                const on = t.id === effectiveScheduleTypeId;
                return (
                  <Pressable
                    key={t.id}
                    onPress={() => setScheduleTypeId(t.id)}
                    style={[
                      styles.pillChip,
                      {
                        backgroundColor: on
                          ? colorScheme.tertiary
                          : cardSurface,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        {
                          color: on
                            ? colorScheme.onTertiary
                            : colorScheme.onSurfaceVariant,
                        },
                      ]}
                    >
                      {t.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>

        {/* 全选 / 去重模式栏 */}
        {scheduleCandidates.length > 0 ? (
          <View style={styles.toolbarRow}>
            <Text
              style={[styles.countText, { color: colorScheme.onSurfaceVariant }]}
            >
              共 {scheduleCandidates.length} 门课 · 已选{" "}
              {selectedScheduleCandidates.length} 门
            </Text>
            <View style={styles.toolbarRight}>
              {selectedExistingCount > 0 ? (
                <Pressable
                  onPress={() => setScheduleOverwrite((v) => !v)}
                  style={[
                    styles.modePill,
                    {
                      backgroundColor: scheduleOverwrite
                        ? colorScheme.warningContainer
                        : cardSurface,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.modePillText,
                      {
                        color: scheduleOverwrite
                          ? colorScheme.onWarningContainer
                          : colorScheme.onSurfaceVariant,
                      },
                    ]}
                  >
                    已有：{scheduleOverwrite ? "覆盖更新" : "自动跳过"}
                  </Text>
                </Pressable>
              ) : null}
              <Pressable onPress={toggleAllScheduleCandidates} hitSlop={6}>
                <Text
                  style={[styles.selectAllText, { color: colorScheme.primary }]}
                >
                  {allCandidatesSelected ? "取消全选" : "全选"}
                </Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {/* 候选课程列表 */}
        {scheduleCandidates.length === 0 ? (
          <View
            style={[
              styles.emptyBox,
              {
                borderColor: colorScheme.outlineVariant,
                backgroundColor: cardSurface,
              },
            ]}
          >
            <Ionicons
              name="calendar-clear-outline"
              size={24}
              color={colorScheme.onSurfaceVariant}
            />
            <Text
              style={[
                styles.emptyText,
                { color: colorScheme.onSurfaceVariant },
              ]}
            >
              当前课表「{activeSchedule.name}」暂无课程，先在首页导入或添加课程即可一键结课
            </Text>
          </View>
        ) : (
          <ScrollView
            style={styles.candidateList}
            contentContainerStyle={styles.candidateListContent}
            keyboardShouldPersistTaps="handled"
          >
            {scheduleCandidates.map((candidate) => {
              const key = normalizeGradeCourseName(candidate.name);
              const checked = isCandidateSelected(
                candidate.name,
                candidate.alreadyExists,
              );
              const scoreVal = scheduleScores[key] ?? "";
              const rowTypeId =
                scheduleRowTypes[key] ?? effectiveScheduleTypeId;

              return (
                <PrismCard
                  key={key}
                  radius={AppCorner.md}
                  padding={12}
                  fill={
                    checked
                      ? rgba(colorScheme.primary, isDark ? 0.16 : 0.1)
                      : undefined
                  }
                >
                  <View style={styles.candidateRow}>
                    <Pressable
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked }}
                      accessibilityLabel={`勾选 ${candidate.name}`}
                      onPress={() =>
                        toggleScheduleCandidate(
                          candidate.name,
                          candidate.alreadyExists,
                        )
                      }
                      hitSlop={6}
                      style={styles.checkBtn}
                    >
                      {checked ? (
                        <SelectionBadge size={20} />
                      ) : (
                        <View
                          style={[
                            styles.uncheckedBox,
                            { borderColor: colorScheme.outlineVariant },
                          ]}
                        />
                      )}
                    </Pressable>
                    <View style={styles.flexOne}>
                      <Pressable
                        onPress={() =>
                          toggleScheduleCandidate(
                            candidate.name,
                            candidate.alreadyExists,
                          )
                        }
                        style={styles.candidateTitleRow}
                      >
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.candidateTitle,
                            { color: colorScheme.onSurface },
                          ]}
                        >
                          {candidate.name}
                        </Text>
                        {candidate.alreadyExists ? (
                          <View
                            style={[
                              styles.existsBadge,
                              { backgroundColor: colorScheme.warningContainer },
                            ]}
                          >
                            <Text
                              style={[
                                styles.existsText,
                                { color: colorScheme.onWarningContainer },
                              ]}
                            >
                              本学期已有
                            </Text>
                          </View>
                        ) : null}
                      </Pressable>
                      <View style={styles.candidateMetaRow}>
                        <Text
                          style={[
                            styles.creditText,
                            { color: colorScheme.onSurfaceVariant },
                          ]}
                        >
                          {candidate.credit != null
                            ? `${candidate.credit} 学分`
                            : "学分待补"}
                        </Text>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`切换 ${candidate.name} 课程类型`}
                          onPress={() => cycleCandidateType(candidate.name)}
                          hitSlop={6}
                          style={[
                            styles.typePill,
                            { backgroundColor: colorScheme.tertiaryContainer },
                          ]}
                        >
                          <Text
                            style={[
                              styles.typePillText,
                              { color: colorScheme.onTertiaryContainer },
                            ]}
                          >
                            {typeName(rowTypeId)}
                          </Text>
                        </Pressable>
                      </View>
                    </View>

                    <TextInput
                      accessibilityLabel={`${candidate.name} 快捷分数`}
                      value={scoreVal}
                      onChangeText={(text) =>
                        setScheduleScores((prev) => ({
                          ...prev,
                          [key]: text,
                        }))
                      }
                      placeholder="待填/85/A"
                      placeholderTextColor={colorScheme.onSurfaceVariant}
                      maxLength={12}
                      style={[
                        styles.scoreInput,
                        {
                          backgroundColor: blockSurface,
                          color: colorScheme.onSurface,
                        },
                      ]}
                    />
                  </View>
                </PrismCard>
              );
            })}
          </ScrollView>
        )}

        <Text style={[styles.hintText, { color: colorScheme.onSurfaceVariant }]}>
          留空分数会以「待填」导入，不计入绩点与已获学分；点击类型标签可切换单科类型
        </Text>

        <View style={styles.actionsRow}>
          <PrismButton
            label="取消"
            variant="tonal"
            size="md"
            onPress={onClose}
            style={styles.cancelBtn}
          />
          <PrismButton
            label={`导入 ${selectedScheduleCandidates.length} 门课程`}
            variant="filled"
            size="md"
            disabled={!selectedScheduleCandidates.length}
            onPress={submitScheduleImport}
            style={styles.submitBtn}
          />
        </View>
      </View>
    </PrismSheet>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  subtitle: {
    marginBottom: 10,
    paddingHorizontal: 2,
  },
  filtersCol: {
    gap: 8,
  },
  filterRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  filterLabel: {
    marginRight: 10,
    fontWeight: "600",
  },
  flexOne: {
    flex: 1,
  },
  chipsScroll: {
    gap: 6,
  },
  pillChip: {
    borderRadius: AppCorner.full,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  semRow: {
    flex: 1,
    flexDirection: "row",
    gap: 6,
  },
  semBtn: {
    flex: 1,
    alignItems: "center",
    borderRadius: 12,
    paddingVertical: 6,
  },
  chipText: {
    fontSize: 11,
    fontWeight: "600",
  },
  toolbarRow: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  countText: {
    fontSize: 11,
  },
  toolbarRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  modePill: {
    borderRadius: AppCorner.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  modePillText: {
    fontSize: 10.5,
    fontWeight: "600",
  },
  selectAllText: {
    fontSize: 11,
    fontWeight: "600",
  },
  emptyBox: {
    marginVertical: 20,
    alignItems: "center",
    borderRadius: AppCorner.md,
    borderWidth: 1,
    borderStyle: "dashed",
    paddingHorizontal: 16,
    paddingVertical: 24,
  },
  emptyText: {
    marginTop: 8,
    textAlign: "center",
    fontSize: 12,
  },
  candidateList: {
    marginTop: 8,
    maxHeight: 290,
  },
  candidateListContent: {
    gap: 8,
    paddingBottom: 4,
  },
  candidateRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  checkBtn: {
    paddingVertical: 4,
    paddingRight: 2,
  },
  uncheckedBox: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
  },
  candidateTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  candidateTitle: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: "600",
  },
  existsBadge: {
    borderRadius: AppCorner.full,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  existsText: {
    fontSize: 9.5,
    fontWeight: "700",
  },
  candidateMetaRow: {
    marginTop: 3,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  creditText: {
    fontSize: 10.5,
  },
  typePill: {
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  typePillText: {
    fontSize: 10,
    fontWeight: "600",
  },
  scoreInput: {
    width: 92,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
    textAlign: "right",
    fontSize: 12,
    fontWeight: "600",
  },
  hintText: {
    marginTop: 8,
    fontSize: 10.5,
  },
  actionsRow: {
    marginTop: 12,
    flexDirection: "row",
    gap: 10,
  },
  cancelBtn: {
    flex: 1,
  },
  submitBtn: {
    flex: 2,
  },
});

export default ScheduleGradeImportModal;
