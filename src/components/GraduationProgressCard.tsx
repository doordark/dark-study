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

import { GlassContainer } from "@/components/GlassContainer";
import { PrismButton, PrismCard, PrismSheet } from "@/components/prism";
import { useSettings } from "@/store/useSettings";
import { rgba } from "@/theme/hct";
import {
  SurfaceScope,
  usePrismTheme,
  useScaledFont,
} from "@/theme/PrismThemeProvider";
import { AppCorner, resolveSurfaceColor } from "@/theme/prismTokens";
import type { GradeRecord, GradeRule, GradeType, GradeYear } from "@/types";
import {
  buildGraduationPresetTargets,
  computeGraduationProgress,
  GRADUATION_TOTAL_TARGET_KEY,
} from "@/utils/grades";

const CATEGORY_COLORS = [
  "#38BDF8",
  "#A78BFA",
  "#34D399",
  "#FBBF24",
  "#FB7185",
  "#22D3EE",
] as const;

const TOTAL_PRESETS = [120, 140, 150, 160, 180] as const;

export interface GraduationProgressCardProps {
  grades: GradeRecord[];
  gradeTypes: GradeType[];
  rule?: GradeRule;
  gradeYears?: GradeYear[];
  defaultExpanded?: boolean;
}

export function GraduationProgressCard({
  grades,
  gradeTypes,
  rule,
  gradeYears,
  defaultExpanded = false,
}: GraduationProgressCardProps) {
  const { isDark, colorScheme, useLegacyBackdrop } = usePrismTheme();
  const material = useSettings((s) => s.material);
  const useGlassSurface =
    useLegacyBackdrop ||
    material === "glass" ||
    material === "frosted" ||
    material === "clear";
  const subSize = useScaledFont(11.5);

  const targets = useSettings((s) => s.graduationCreditTargets);
  const setGraduationCreditTargets = useSettings(
    (s) => s.setGraduationCreditTargets,
  );

  const [expanded, setExpanded] = useState(defaultExpanded);
  const [applyRuleExclusions, setApplyRuleExclusions] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [draftInputs, setDraftInputs] = useState<Record<string, string>>({});
  const [draftTotalInput, setDraftTotalInput] = useState("");

  const ruleHasExclusions = Boolean(
    rule &&
      (rule.excludedTypes.length > 0 || rule.excludedCourseIds.length > 0),
  );

  const effectiveRule = useMemo<GradeRule | undefined>(() => {
    if (!rule) return undefined;
    if (ruleHasExclusions && applyRuleExclusions) return rule;
    return {
      ...rule,
      excludedTypes: [],
      excludedCourseIds: [],
    };
  }, [rule, ruleHasExclusions, applyRuleExclusions]);

  const progress = useMemo(
    () =>
      computeGraduationProgress(
        grades,
        gradeTypes,
        targets,
        effectiveRule,
        gradeYears,
      ),
    [grades, gradeTypes, targets, effectiveRule, gradeYears],
  );

  const overallPct =
    progress.totalTargetCredits > 0
      ? (progress.totalEarnedCredits / progress.totalTargetCredits) * 100
      : 0;
  const overallReached =
    progress.totalTargetCredits > 0 &&
    progress.totalEarnedCredits >= progress.totalTargetCredits;

  const openEditor = () => {
    const nextInputs: Record<string, string> = {};
    for (const t of gradeTypes) {
      const val = targets[t.id];
      nextInputs[t.id] = val != null && val > 0 ? String(val) : "";
    }
    const totalOverride = targets[GRADUATION_TOTAL_TARGET_KEY];
    setDraftInputs(nextInputs);
    setDraftTotalInput(
      totalOverride != null && totalOverride > 0 ? String(totalOverride) : "",
    );
    setEditorOpen(true);
  };

  const applyPresetToDraft = (presetTotal: number) => {
    const presetMap = buildGraduationPresetTargets(presetTotal, gradeTypes);
    const nextInputs: Record<string, string> = {};
    for (const t of gradeTypes) {
      const val = presetMap[t.id];
      nextInputs[t.id] = val != null && val > 0 ? String(val) : "";
    }
    setDraftInputs(nextInputs);
    setDraftTotalInput("");
  };

  const applyPresetImmediately = (presetTotal: number) => {
    const presetMap = buildGraduationPresetTargets(presetTotal, gradeTypes);
    setGraduationCreditTargets(presetMap);
    setExpanded(true);
  };

  const draftCategorySum = useMemo(() => {
    let sum = 0;
    for (const t of gradeTypes) {
      const raw = (draftInputs[t.id] ?? "").trim();
      if (!raw) continue;
      const n = Number(raw);
      if (Number.isFinite(n) && n > 0) sum += n;
    }
    return Math.round(sum * 100) / 100;
  }, [draftInputs, gradeTypes]);

  const saveTargets = () => {
    const nextTargets: Record<string, number> = {};
    for (const t of gradeTypes) {
      const raw = (draftInputs[t.id] ?? "").trim();
      if (!raw) continue;
      const parsed = Number(raw);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 500) {
        Alert.alert(
          "目标学分格式不正确",
          `「${t.name}」目标学分需为 0 ~ 500 之间的数字，或留空。`,
        );
        return;
      }
      if (parsed > 0) {
        nextTargets[t.id] = Math.round(parsed * 100) / 100;
      }
    }

    const totalRaw = draftTotalInput.trim();
    if (totalRaw) {
      const parsedTotal = Number(totalRaw);
      if (
        !Number.isFinite(parsedTotal) ||
        parsedTotal < 0 ||
        parsedTotal > 500
      ) {
        Alert.alert(
          "总目标学分格式不正确",
          "总毕业学分目标需为 0 ~ 500 之间的数字，或留空自动按各类求和。",
        );
        return;
      }
      if (parsedTotal > 0) {
        nextTargets[GRADUATION_TOTAL_TARGET_KEY] =
          Math.round(parsedTotal * 100) / 100;
      }
    }

    setGraduationCreditTargets(nextTargets);
    setEditorOpen(false);
    if (Object.keys(nextTargets).length > 0) {
      setExpanded(true);
    }
  };

  const clearAllTargets = () => {
    setGraduationCreditTargets({});
    setDraftInputs({});
    setDraftTotalInput("");
    setEditorOpen(false);
  };

  const headerSubtitle =
    progress.totalTargetCredits > 0
      ? overallReached
        ? `已修 ${progress.totalEarnedCredits} / ${progress.totalTargetCredits} 学分 · 已达标`
        : `已修 ${progress.totalEarnedCredits} / ${progress.totalTargetCredits} 学分 · ${overallPct.toFixed(1)}%`
      : `已获 ${progress.totalEarnedCredits} 学分 · 尚未配置毕业目标`;

  const blockSurface = resolveSurfaceColor(colorScheme, "block");
  const insetSurface = resolveSurfaceColor(colorScheme, "inset");

  const cardBody = (
    <View style={styles.cardInner}>
      {/* 顶栏（可点击展开/收起） */}
      <View style={styles.topRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          onPress={() => setExpanded((v) => !v)}
          style={styles.topLeftPress}
        >
          <View
            style={[
              styles.iconBox,
              {
                backgroundColor: rgba(
                  colorScheme.success,
                  isDark ? 0.2 : 0.14,
                ),
              },
            ]}
          >
            <Ionicons
              name="school-outline"
              size={17}
              color={colorScheme.success}
            />
          </View>
          <View style={styles.flexOne}>
            <View style={styles.titleRow}>
              <Text
                style={[styles.cardTitle, { color: colorScheme.onSurface }]}
              >
                毕业学分进度
              </Text>
              {overallReached ? (
                <View
                  style={[
                    styles.reachedBadge,
                    { backgroundColor: colorScheme.successContainer },
                  ]}
                >
                  <Text
                    style={[
                      styles.reachedText,
                      { color: colorScheme.onSuccessContainer },
                    ]}
                  >
                    已达标
                  </Text>
                </View>
              ) : null}
            </View>
            <Text
              numberOfLines={1}
              style={[
                styles.subtitleText,
                { color: colorScheme.onSurfaceVariant },
              ]}
            >
              {headerSubtitle}
            </Text>
          </View>
        </Pressable>

        <View style={styles.topActions}>
          <Pressable
            accessibilityRole="button"
            onPress={openEditor}
            hitSlop={6}
            style={[
              styles.targetPill,
              {
                backgroundColor: rgba(
                  colorScheme.primary,
                  isDark ? 0.18 : 0.12,
                ),
              },
            ]}
          >
            <Ionicons
              name="flag-outline"
              size={11}
              color={colorScheme.primary}
            />
            <Text
              style={[styles.targetPillText, { color: colorScheme.primary }]}
            >
              {progress.hasTargets ? "改目标" : "设目标"}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              expanded ? "收起毕业学分进度" : "展开毕业学分进度"
            }
            onPress={() => setExpanded((v) => !v)}
            hitSlop={6}
            style={[styles.chevronBtn, { backgroundColor: blockSurface }]}
          >
            <Ionicons
              name={expanded ? "chevron-up" : "chevron-down"}
              size={14}
              color={colorScheme.onSurfaceVariant}
            />
          </Pressable>
        </View>
      </View>

      {/* 折叠态迷你总进度条 */}
      {!expanded && progress.totalTargetCredits > 0 ? (
        <Pressable
          onPress={() => setExpanded(true)}
          style={styles.miniProgressWrap}
        >
          <View
            style={[styles.miniTrack, { backgroundColor: blockSurface }]}
          >
            <View
              style={[
                styles.trackFill,
                {
                  width: `${Math.round(progress.overallRatio * 100)}%`,
                  backgroundColor: overallReached
                    ? colorScheme.success
                    : colorScheme.primary,
                },
              ]}
            />
          </View>
        </Pressable>
      ) : null}

      {/* 展开态详情 */}
      {expanded ? (
        <View style={styles.expandedSection}>
          {ruleHasExclusions ? (
            <View style={styles.ruleToggleRow}>
              <Text
                style={[
                  styles.ruleScopeHint,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                按全学年已通过课程统计（重修自动去重）
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => setApplyRuleExclusions((v) => !v)}
                style={[
                  styles.ruleTogglePill,
                  { backgroundColor: blockSurface },
                ]}
              >
                <Text
                  style={[
                    styles.ruleToggleText,
                    { color: colorScheme.primary },
                  ]}
                >
                  {applyRuleExclusions ? "仅规则计入" : "含全部类型"}
                </Text>
              </Pressable>
            </View>
          ) : null}

          {!progress.hasTargets ? (
            <View
              style={[
                styles.guideBox,
                {
                  borderColor: rgba(colorScheme.primary, 0.4),
                  backgroundColor: rgba(
                    colorScheme.primary,
                    isDark ? 0.14 : 0.08,
                  ),
                },
              ]}
            >
              <Text
                style={[styles.guideTitle, { color: colorScheme.onSurface }]}
              >
                快速启用毕业学分目标
              </Text>
              <Text
                style={[
                  styles.guideSub,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                选择常见总学分方案自动拆分各课程类型，或点击「设目标」按培养方案自由填写
              </Text>
              <View style={styles.presetRow}>
                {TOTAL_PRESETS.map((preset) => (
                  <Pressable
                    key={preset}
                    accessibilityRole="button"
                    onPress={() => applyPresetImmediately(preset)}
                    style={[
                      styles.presetPill,
                      {
                        backgroundColor: rgba(
                          colorScheme.primary,
                          isDark ? 0.22 : 0.14,
                        ),
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.presetPillText,
                        { color: colorScheme.primary },
                      ]}
                    >
                      {preset} 学分
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : (
            <View
              style={[styles.overallCard, { backgroundColor: blockSurface }]}
            >
              <View style={styles.overallTopRow}>
                <View style={styles.overallNumbers}>
                  <Text
                    style={[
                      styles.overallEarned,
                      { color: colorScheme.onSurface },
                    ]}
                  >
                    {progress.totalEarnedCredits}
                  </Text>
                  <Text
                    style={[
                      styles.overallTarget,
                      { color: colorScheme.onSurfaceVariant },
                    ]}
                  >
                    / {progress.totalTargetCredits} 总学分
                  </Text>
                </View>
                <Text
                  style={[
                    styles.overallPct,
                    {
                      color: overallReached
                        ? colorScheme.success
                        : colorScheme.primary,
                    },
                  ]}
                >
                  {overallPct.toFixed(1)}%
                </Text>
              </View>

              <View
                style={[styles.overallTrack, { backgroundColor: insetSurface }]}
              >
                <View
                  style={[
                    styles.trackFill,
                    {
                      width: `${Math.round(progress.overallRatio * 100)}%`,
                      backgroundColor: overallReached
                        ? colorScheme.success
                        : colorScheme.primary,
                    },
                  ]}
                />
              </View>

              <Text
                style={[
                  styles.overallFoot,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                {overallReached
                  ? progress.totalEarnedCredits > progress.totalTargetCredits
                    ? `已超出毕业目标 ${(progress.totalEarnedCredits - progress.totalTargetCredits).toFixed(1)} 学分 · 共通过 ${progress.passedCourseCount} 门`
                    : `已达成毕业目标 · 共通过 ${progress.passedCourseCount} 门`
                  : `距离毕业还差 ${progress.overallRemainingCredits} 学分 · 共通过 ${progress.passedCourseCount} 门`}
                {progress.dedupedRetakeCount > 0
                  ? ` · 已去重 ${progress.dedupedRetakeCount} 条重修`
                  : ""}
              </Text>
            </View>
          )}

          {/* 各课程类型分类进度条 */}
          <View style={styles.categoriesList}>
            {progress.categories.map((cat, idx) => {
              const color = CATEGORY_COLORS[idx % CATEGORY_COLORS.length];
              const hasTarget = cat.targetCredits > 0;
              const reached = hasTarget && cat.earnedCredits >= cat.targetCredits;
              const pct = hasTarget ? Math.round(cat.ratio * 100) : 0;
              const barWidth = hasTarget
                ? cat.earnedCredits > 0
                  ? Math.max(4, pct)
                  : 0
                : 0;

              return (
                <View key={cat.typeId}>
                  <View style={styles.catHeader}>
                    <View style={styles.catLeft}>
                      <View
                        style={[styles.catDot, { backgroundColor: color }]}
                      />
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.catName,
                          { color: colorScheme.onSurface },
                        ]}
                      >
                        {cat.typeName}
                      </Text>
                      <Text
                        style={[
                          styles.catCount,
                          { color: colorScheme.onSurfaceVariant },
                        ]}
                      >
                        {cat.passedCourseCount} 门
                      </Text>
                    </View>

                    {hasTarget ? (
                      <View style={styles.catRight}>
                        <Text
                          style={[
                            styles.catCredits,
                            { color: colorScheme.onSurface },
                          ]}
                        >
                          {cat.earnedCredits} / {cat.targetCredits}
                        </Text>
                        <Text
                          style={[
                            styles.catStatus,
                            {
                              color: reached
                                ? colorScheme.success
                                : colorScheme.onSurfaceVariant,
                            },
                          ]}
                        >
                          {reached ? "已达标" : `差 ${cat.remainingCredits}`}
                        </Text>
                      </View>
                    ) : (
                      <Pressable onPress={openEditor} hitSlop={6}>
                        <Text
                          style={[
                            styles.catUnset,
                            { color: colorScheme.onSurfaceVariant },
                          ]}
                        >
                          已获 {cat.earnedCredits} 学分 · 未设目标
                        </Text>
                      </Pressable>
                    )}
                  </View>

                  <View
                    style={[styles.catTrack, { backgroundColor: blockSurface }]}
                  >
                    {hasTarget ? (
                      <View
                        style={[
                          styles.trackFill,
                          {
                            width: `${barWidth}%`,
                            backgroundColor: reached
                              ? colorScheme.success
                              : color,
                          },
                        ]}
                      />
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      ) : null}
    </View>
  );

  return (
    <>
      {useGlassSurface ? (
        <GlassContainer
          radius={AppCorner.listGroup}
          intensity={42}
          borderOpacity={0.22}
        >
          <SurfaceScope level="card">{cardBody}</SurfaceScope>
        </GlassContainer>
      ) : (
        <PrismCard radius={AppCorner.listGroup}>{cardBody}</PrismCard>
      )}

      {/* 配置毕业学分目标弹窗 */}
      <PrismSheet
        visible={editorOpen}
        onClose={() => setEditorOpen(false)}
        title="配置毕业学分目标"
        maxHeightRatio={0.88}
      >
        <ScrollView
          contentContainerStyle={styles.sheetScrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Text
            style={[
              styles.sheetSubtitle,
              { fontSize: subSize, color: colorScheme.onSurfaceVariant },
            ]}
          >
            按培养方案设置各课程类型要求，已自动去重重修学分
          </Text>

          <Text
            style={[
              styles.sheetLabel,
              { color: colorScheme.onSurfaceVariant },
            ]}
          >
            快捷总学分方案（一键填充分类参考值，可再微调）
          </Text>
          <View style={styles.sheetPresetsRow}>
            {TOTAL_PRESETS.map((preset) => (
              <Pressable
                key={preset}
                accessibilityRole="button"
                onPress={() => applyPresetToDraft(preset)}
                style={[
                  styles.sheetPresetChip,
                  {
                    backgroundColor: rgba(
                      colorScheme.primary,
                      isDark ? 0.2 : 0.12,
                    ),
                  },
                ]}
              >
                <Text
                  style={[
                    styles.sheetPresetText,
                    { color: colorScheme.primary },
                  ]}
                >
                  {preset} 学分
                </Text>
              </Pressable>
            ))}
          </View>

          <Text
            style={[
              styles.sheetLabel,
              { color: colorScheme.onSurfaceVariant },
            ]}
          >
            各课程类型目标学分
          </Text>
          <View style={styles.draftRowsList}>
            {gradeTypes.map((t, idx) => {
              const color = CATEGORY_COLORS[idx % CATEGORY_COLORS.length];
              const cat = progress.categories.find((c) => c.typeId === t.id);
              const val = draftInputs[t.id] ?? "";
              return (
                <PrismCard
                  key={t.id}
                  radius={AppCorner.md}
                  padding={12}
                  contentStyle={styles.draftRowInner}
                >
                  <View
                    style={[styles.draftDot, { backgroundColor: color }]}
                  />
                  <View style={styles.draftTextCol}>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.draftTypeName,
                        { color: colorScheme.onSurface },
                      ]}
                    >
                      {t.name}
                    </Text>
                    <Text
                      style={[
                        styles.draftEarned,
                        { color: colorScheme.onSurfaceVariant },
                      ]}
                    >
                      当前已获 {cat?.earnedCredits ?? 0} 学分
                    </Text>
                  </View>
                  <TextInput
                    accessibilityLabel={`${t.name} 目标学分`}
                    value={val}
                    onChangeText={(text) =>
                      setDraftInputs((prev) => ({
                        ...prev,
                        [t.id]: text,
                      }))
                    }
                    keyboardType="decimal-pad"
                    maxLength={6}
                    placeholder="未设"
                    placeholderTextColor={colorScheme.onSurfaceVariant}
                    style={[
                      styles.draftInput,
                      {
                        backgroundColor: blockSurface,
                        color: colorScheme.onSurface,
                      },
                    ]}
                  />
                  <Text
                    style={[
                      styles.draftUnit,
                      { color: colorScheme.onSurfaceVariant },
                    ]}
                  >
                    学分
                  </Text>
                </PrismCard>
              );
            })}
          </View>

          <View style={styles.totalSection}>
            <Text
              style={[
                styles.sheetLabel,
                { color: colorScheme.onSurfaceVariant },
              ]}
            >
              总毕业学分目标（可选，留空自动按各类之和计算）
            </Text>
            <TextInput
              accessibilityLabel="总毕业学分目标"
              value={draftTotalInput}
              onChangeText={setDraftTotalInput}
              keyboardType="decimal-pad"
              maxLength={6}
              placeholder={
                draftCategorySum > 0
                  ? `自动求和：${draftCategorySum} 学分`
                  : "如 160（也可仅填总目标）"
              }
              placeholderTextColor={colorScheme.onSurfaceVariant}
              style={[
                styles.totalInput,
                {
                  backgroundColor: blockSurface,
                  color: colorScheme.onSurface,
                },
              ]}
            />
          </View>

          <View style={styles.sheetActions}>
            {progress.hasTargets ? (
              <PrismButton
                label="清空"
                variant="destructive"
                size="md"
                onPress={clearAllTargets}
              />
            ) : null}
            <PrismButton
              label="取消"
              variant="tonal"
              size="md"
              onPress={() => setEditorOpen(false)}
              style={styles.flexOne}
            />
            <PrismButton
              label="保存毕业目标"
              variant="filled"
              size="md"
              onPress={saveTargets}
              style={styles.saveBtn}
            />
          </View>
        </ScrollView>
      </PrismSheet>
    </>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  cardInner: {
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  topLeftPress: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  iconBox: {
    marginRight: 10,
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  cardTitle: {
    fontSize: 13.5,
    fontWeight: "700",
  },
  reachedBadge: {
    borderRadius: AppCorner.full,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  reachedText: {
    fontSize: 9.5,
    fontWeight: "700",
  },
  subtitleText: {
    marginTop: 2,
    fontSize: 11,
  },
  topActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  targetPill: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: AppCorner.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  targetPillText: {
    marginLeft: 4,
    fontSize: 10.5,
    fontWeight: "600",
  },
  chevronBtn: {
    width: 28,
    height: 28,
    borderRadius: AppCorner.full,
    alignItems: "center",
    justifyContent: "center",
  },
  miniProgressWrap: {
    marginTop: 10,
  },
  miniTrack: {
    height: 6,
    overflow: "hidden",
    borderRadius: AppCorner.full,
  },
  trackFill: {
    height: "100%",
    borderRadius: AppCorner.full,
  },
  expandedSection: {
    marginTop: 12,
  },
  ruleToggleRow: {
    marginBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  ruleScopeHint: {
    fontSize: 10.5,
  },
  ruleTogglePill: {
    borderRadius: AppCorner.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  ruleToggleText: {
    fontSize: 10,
    fontWeight: "600",
  },
  guideBox: {
    borderRadius: AppCorner.md,
    borderWidth: 1,
    borderStyle: "dashed",
    padding: 12,
  },
  guideTitle: {
    fontSize: 12,
    fontWeight: "600",
  },
  guideSub: {
    marginTop: 2,
    fontSize: 10.5,
    lineHeight: 16,
  },
  presetRow: {
    marginTop: 10,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  presetPill: {
    borderRadius: AppCorner.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  presetPillText: {
    fontSize: 11,
    fontWeight: "600",
  },
  overallCard: {
    borderRadius: AppCorner.md,
    padding: 12,
  },
  overallTopRow: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
  },
  overallNumbers: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 4,
  },
  overallEarned: {
    fontSize: 20,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  overallTarget: {
    fontSize: 11.5,
  },
  overallPct: {
    fontSize: 13,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  overallTrack: {
    marginTop: 8,
    height: 10,
    overflow: "hidden",
    borderRadius: AppCorner.full,
  },
  overallFoot: {
    marginTop: 6,
    fontSize: 10.5,
  },
  categoriesList: {
    marginTop: 12,
    gap: 10,
  },
  catHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  catLeft: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  catDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  catName: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: "600",
  },
  catCount: {
    fontSize: 10.5,
  },
  catRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  catCredits: {
    fontSize: 11.5,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  catStatus: {
    fontSize: 10.5,
    fontWeight: "700",
  },
  catUnset: {
    fontSize: 10.5,
  },
  catTrack: {
    marginTop: 4,
    height: 8,
    overflow: "hidden",
    borderRadius: AppCorner.full,
  },
  sheetScrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  sheetSubtitle: {
    marginBottom: 12,
  },
  sheetLabel: {
    marginBottom: 6,
    fontSize: 11.5,
    fontWeight: "600",
  },
  sheetPresetsRow: {
    marginBottom: 14,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  sheetPresetChip: {
    borderRadius: AppCorner.full,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  sheetPresetText: {
    fontSize: 11.5,
    fontWeight: "600",
  },
  draftRowsList: {
    gap: 8,
  },
  draftRowInner: {
    flexDirection: "row",
    alignItems: "center",
  },
  draftDot: {
    marginRight: 10,
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  draftTextCol: {
    flex: 1,
    paddingRight: 8,
  },
  draftTypeName: {
    fontSize: 13.5,
    fontWeight: "600",
  },
  draftEarned: {
    marginTop: 2,
    fontSize: 10.5,
  },
  draftInput: {
    width: 80,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
    textAlign: "right",
    fontSize: 13.5,
    fontWeight: "700",
  },
  draftUnit: {
    marginLeft: 6,
    fontSize: 11,
  },
  totalSection: {
    marginTop: 14,
  },
  totalInput: {
    borderRadius: AppCorner.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: "600",
  },
  sheetActions: {
    marginTop: 16,
    flexDirection: "row",
    gap: 8,
  },
  saveBtn: {
    flex: 2,
  },
});
