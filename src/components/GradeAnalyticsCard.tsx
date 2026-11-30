import Ionicons from "@expo/vector-icons/Ionicons";
import React, { useId, useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Path,
  Polyline,
  Stop,
  Text as SvgText,
} from "react-native-svg";

import { AmbientCraftModal } from "@/components/AmbientCraft";
import { GlassContainer } from "@/components/GlassContainer";
import { PrismButton, PrismCard } from "@/components/prism";
import { playSfx } from "@/services/soundEffects";
import { useSettings } from "@/store/useSettings";
import { rgba } from "@/theme/hct";
import { SurfaceScope, usePrismTheme } from "@/theme/PrismThemeProvider";
import { AppCorner, resolveSurfaceColor } from "@/theme/prismTokens";
import type {
  GpaScaleId,
  GradeRecord,
  GradeRule,
  GradeType,
  GradeYear,
} from "@/types";
import {
  buildCreditDistribution,
  buildTermGpaTrend,
  formatGpa,
  formatWeightedScore,
  getGpaScaleMeta,
  semesterLabel,
} from "@/utils/grades";
import { thumpHaptic } from "@/utils/haptics";

const BUCKET_COLORS = [
  "#38BDF8",
  "#A78BFA",
  "#34D399",
  "#FBBF24",
  "#FB7185",
  "#22D3EE",
] as const;

const TARGET_PRESETS = [120, 140, 160, 180] as const;

export interface GradeAnalyticsCardProps {
  grades: GradeRecord[];
  gradeYears: GradeYear[];
  gradeTypes: GradeType[];
  rule?: GradeRule;
  scale: GpaScaleId;
  onCollapse?: () => void;
}

function shortenAxisLabel(label: string): string {
  return label.length > 7 ? `${label.slice(0, 6)}…` : label;
}

function buildYTicks(maxGpa: number): number[] {
  if (Math.abs(maxGpa - 4.0) < 1e-6) return [0, 1, 2, 3, 4];
  if (Math.abs(maxGpa - 4.3) < 1e-6) return [0, 1.5, 3, 4.3];
  return [0, 1.5, 3, 4, 5];
}

export function GradeAnalyticsCard({
  grades,
  gradeYears,
  gradeTypes,
  rule,
  scale,
  onCollapse,
}: GradeAnalyticsCardProps) {
  const { isDark, colorScheme, useLegacyBackdrop } = usePrismTheme();
  const material = useSettings((s) => s.material);
  const useGlassSurface =
    useLegacyBackdrop ||
    material === "glass" ||
    material === "frosted" ||
    material === "clear";
  const gradId = `gpa-area-${useId().replace(/[^\w-]/g, "")}`;

  const [chartWidth, setChartWidth] = useState(280);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [targetCredits, setTargetCredits] = useState(160);
  const [editingTarget, setEditingTarget] = useState(false);
  const [targetInput, setTargetInput] = useState("160");
  const [applyRuleToAudit, setApplyRuleToAudit] = useState(false);
  const [ambientOpen, setAmbientOpen] = useState(false);

  const scaleMeta = getGpaScaleMeta(scale);
  const maxGpa = scaleMeta.maxGpa || 5;

  const trend = useMemo(
    () => buildTermGpaTrend(grades, gradeYears, rule),
    [grades, gradeYears, rule],
  );

  const ruleHasExclusions = Boolean(
    rule &&
      (rule.excludedTypes.length > 0 || rule.excludedCourseIds.length > 0),
  );
  const effectiveAuditRule =
    ruleHasExclusions && applyRuleToAudit ? rule : undefined;

  const distribution = useMemo(
    () => buildCreditDistribution(grades, gradeTypes, effectiveAuditRule),
    [grades, gradeTypes, effectiveAuditRule],
  );

  const selectedIndex = useMemo(() => {
    if (!trend.length) return -1;
    if (selectedKey) {
      const idx = trend.findIndex((item) => item.key === selectedKey);
      if (idx >= 0) return idx;
    }
    return trend.length - 1;
  }, [trend, selectedKey]);

  const selectedPoint = selectedIndex >= 0 ? trend[selectedIndex] : null;
  const previousPoint = selectedIndex > 0 ? trend[selectedIndex - 1] : null;
  const termDelta =
    selectedPoint && previousPoint ? selectedPoint.gpa - previousPoint.gpa : null;

  // SVG 布局参数
  const chartHeight = 152;
  const padLeft = 32;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 26;
  const plotW = Math.max(80, chartWidth - padLeft - padRight);
  const plotH = chartHeight - padTop - padBottom;
  const baselineY = padTop + plotH;
  const yTicks = buildYTicks(maxGpa);

  const yOf = (gpa: number) => {
    const clamped = Math.max(0, Math.min(maxGpa, gpa));
    return padTop + plotH * (1 - clamped / maxGpa);
  };

  const coords = trend.map((pt, idx) => ({
    point: pt,
    x:
      trend.length <= 1
        ? padLeft + plotW / 2
        : padLeft + (plotW * idx) / (trend.length - 1),
    y: yOf(pt.gpa),
  }));

  const polylinePoints = coords
    .map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(" ");

  const areaPath =
    coords.length >= 2
      ? [
          `M ${coords[0].x.toFixed(1)} ${baselineY.toFixed(1)}`,
          ...coords.map((c) => `L ${c.x.toFixed(1)} ${c.y.toFixed(1)}`),
          `L ${coords[coords.length - 1].x.toFixed(1)} ${baselineY.toFixed(1)}`,
          "Z",
        ].join(" ")
      : "";

  const labelStep = trend.length > 5 ? Math.ceil(trend.length / 4) : 1;

  const cardSurface = resolveSurfaceColor(colorScheme, "card");
  const blockSurface = resolveSurfaceColor(colorScheme, "block");
  const insetSurface = resolveSurfaceColor(colorScheme, "inset");
  const accentStroke = colorScheme.primary;
  const gridStroke = colorScheme.divider;
  const axisLabelColor = colorScheme.onSurfaceVariant;
  const dotInnerBg = cardSurface;

  const completionRatio =
    targetCredits > 0
      ? Math.min(1, distribution.totalEarnedCredits / targetCredits)
      : 0;
  const completionPct =
    targetCredits > 0
      ? (distribution.totalEarnedCredits / targetCredits) * 100
      : 0;
  const targetReached =
    targetCredits > 0 && distribution.totalEarnedCredits >= targetCredits;

  const commitTargetCredits = (raw: string) => {
    const parsed = Number(raw.trim());
    if (Number.isFinite(parsed) && parsed > 0) {
      const clamped = Math.min(
        400,
        Math.max(10, Math.round(parsed * 10) / 10),
      );
      setTargetCredits(clamped);
      setTargetInput(String(clamped));
    } else {
      setTargetInput(String(targetCredits));
    }
    setEditingTarget(false);
  };

  const adjustTargetBy = (delta: number) => {
    const next = Math.min(
      400,
      Math.max(10, Math.round(targetCredits + delta)),
    );
    setTargetCredits(next);
    setTargetInput(String(next));
  };

  const body = (
    <View style={styles.cardInner}>
      {/* 顶栏 */}
      <View style={styles.topRow}>
        <Pressable
          delayLongPress={750}
          onLongPress={() => {
            thumpHaptic();
            playSfx("whale_popover_open", { volume: 0.54 });
            setAmbientOpen(true);
          }}
          style={styles.topTitlePress}
        >
          <Ionicons name="stats-chart" size={15} color={colorScheme.primary} />
          <Text style={[styles.topTitle, { color: colorScheme.onSurface }]}>
            趋势与学分统计
          </Text>
        </Pressable>
        {onCollapse ? (
          <Pressable
            accessibilityRole="button"
            onPress={onCollapse}
            hitSlop={8}
            style={[styles.collapsePill, { backgroundColor: blockSurface }]}
          >
            <Text
              style={[
                styles.collapseText,
                { color: colorScheme.onSurfaceVariant },
              ]}
            >
              收起
            </Text>
            <Ionicons
              name="chevron-up"
              size={12}
              color={colorScheme.onSurfaceVariant}
              style={{ marginLeft: 2 }}
            />
          </Pressable>
        ) : null}
      </View>

      {/* Section A: 各学期 GPA 趋势图 */}
      <View style={styles.sectionBlock}>
        <View style={styles.sectionHeader}>
          <Text
            style={[styles.sectionTitle, { color: colorScheme.onSurface }]}
          >
            各学期 GPA 趋势
          </Text>
          <Text
            style={[styles.sectionMeta, { color: colorScheme.onSurfaceVariant }]}
          >
            {rule?.name ?? "默认规则"} · 满绩 {scaleMeta.maxGpa}
          </Text>
        </View>

        {trend.length === 0 ? (
          <View
            style={[
              styles.emptyChart,
              {
                borderColor: colorScheme.outlineVariant,
                backgroundColor: blockSurface,
              },
            ]}
          >
            <Ionicons
              name="analytics-outline"
              size={22}
              color={colorScheme.onSurfaceVariant}
            />
            <Text
              style={[
                styles.emptyChartText,
                { color: colorScheme.onSurfaceVariant },
              ]}
            >
              暂无可绘制的学期绩点数据，录入含学分与有效绩点的成绩后自动生成趋势图
            </Text>
          </View>
        ) : (
          <View style={styles.chartOuter}>
            <View
              onLayout={(e) => {
                const w = Math.floor(e.nativeEvent.layout.width);
                if (w > 40 && Math.abs(w - chartWidth) >= 2) {
                  setChartWidth(w);
                }
              }}
              style={[styles.chartSurface, { backgroundColor: blockSurface }]}
            >
              <Svg width={chartWidth} height={chartHeight}>
                <Defs>
                  <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                    <Stop
                      offset="0"
                      stopColor={accentStroke}
                      stopOpacity={isDark ? 0.28 : 0.2}
                    />
                    <Stop
                      offset="1"
                      stopColor={accentStroke}
                      stopOpacity={0.01}
                    />
                  </LinearGradient>
                </Defs>

                {/* 水平刻度线 + 纵轴文字 */}
                {yTicks.map((tick) => {
                  const y = yOf(tick);
                  return (
                    <React.Fragment key={tick}>
                      <Line
                        x1={padLeft}
                        y1={y}
                        x2={padLeft + plotW}
                        y2={y}
                        stroke={gridStroke}
                        strokeWidth={1}
                        strokeDasharray={tick === 0 ? undefined : "3 3"}
                      />
                      <SvgText
                        x={padLeft - 6}
                        y={y + 3.5}
                        fontSize={9.5}
                        fill={axisLabelColor}
                        textAnchor="end"
                      >
                        {tick.toFixed(1)}
                      </SvgText>
                    </React.Fragment>
                  );
                })}

                {/* 单学期参考虚线 / 多学期面积与折线 */}
                {coords.length === 1 ? (
                  <Line
                    x1={padLeft}
                    y1={coords[0].y}
                    x2={padLeft + plotW}
                    y2={coords[0].y}
                    stroke={accentStroke}
                    strokeOpacity={0.35}
                    strokeWidth={1.5}
                    strokeDasharray="4 4"
                  />
                ) : (
                  <>
                    <Path d={areaPath} fill={`url(#${gradId})`} />
                    <Polyline
                      points={polylinePoints}
                      fill="none"
                      stroke={accentStroke}
                      strokeWidth={2.4}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </>
                )}

                {/* 选中点垂直指示线 */}
                {selectedIndex >= 0 && coords[selectedIndex] ? (
                  <Line
                    x1={coords[selectedIndex].x}
                    y1={coords[selectedIndex].y}
                    x2={coords[selectedIndex].x}
                    y2={baselineY}
                    stroke={accentStroke}
                    strokeOpacity={0.35}
                    strokeWidth={1}
                    strokeDasharray="2 3"
                  />
                ) : null}

                {/* 数据节点与 X 轴标签 */}
                {coords.map((c, idx) => {
                  const active = idx === selectedIndex;
                  const showLabel =
                    trend.length <= 5 ||
                    idx === 0 ||
                    idx === trend.length - 1 ||
                    (idx % labelStep === 0 &&
                      trend.length - 1 - idx >=
                        Math.max(1, Math.floor(labelStep / 2)));
                  return (
                    <React.Fragment key={c.point.key}>
                      {active ? (
                        <>
                          <Circle
                            cx={c.x}
                            cy={c.y}
                            r={9}
                            fill={accentStroke}
                            fillOpacity={0.18}
                          />
                          <SvgText
                            x={c.x}
                            y={Math.max(11, c.y - 10)}
                            fontSize={10}
                            fontWeight="700"
                            fill={accentStroke}
                            textAnchor="middle"
                          >
                            {formatGpa(c.point.gpa)}
                          </SvgText>
                        </>
                      ) : null}
                      <Circle
                        cx={c.x}
                        cy={c.y}
                        r={active ? 5 : 3.8}
                        fill={active ? accentStroke : dotInnerBg}
                        stroke={active ? dotInnerBg : accentStroke}
                        strokeWidth={2}
                      />
                      {/* 放大点击热区 */}
                      <Circle
                        cx={c.x}
                        cy={c.y}
                        r={14}
                        fill="transparent"
                        onPress={() => setSelectedKey(c.point.key)}
                      />
                      {showLabel ? (
                        <SvgText
                          x={c.x}
                          y={chartHeight - 7}
                          fontSize={9.5}
                          fontWeight={active ? "700" : "400"}
                          fill={active ? accentStroke : axisLabelColor}
                          textAnchor="middle"
                        >
                          {shortenAxisLabel(c.point.label)}
                        </SvgText>
                      ) : null}
                    </React.Fragment>
                  );
                })}
              </Svg>
            </View>

            {trend.length === 1 ? (
              <Text
                style={[
                  styles.singleTermHint,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                当前仅有 1 个有效学期，继续录入后续学期成绩即可形成变化曲线
              </Text>
            ) : null}

            {/* 学期切换 Chips */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.termChipsScroll}
              contentContainerStyle={styles.termChipsContent}
            >
              {trend.map((pt, idx) => {
                const active = idx === selectedIndex;
                return (
                  <Pressable
                    key={pt.key}
                    accessibilityRole="button"
                    onPress={() => setSelectedKey(pt.key)}
                    style={[
                      styles.termChip,
                      {
                        backgroundColor: active
                          ? colorScheme.primary
                          : blockSurface,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.termChipText,
                        {
                          color: active
                            ? colorScheme.onPrimary
                            : colorScheme.onSurfaceVariant,
                        },
                      ]}
                    >
                      {pt.label} · {formatGpa(pt.gpa)}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {/* 选中学期详情栏 */}
            {selectedPoint ? (
              <View
                style={[
                  styles.selectedBanner,
                  {
                    backgroundColor: rgba(
                      colorScheme.primary,
                      isDark ? 0.16 : 0.1,
                    ),
                  },
                ]}
              >
                <View style={styles.selectedLeft}>
                  <View style={styles.selectedTitleRow}>
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.selectedTitle,
                        { color: colorScheme.onSurface },
                      ]}
                    >
                      {selectedPoint.yearName} ·{" "}
                      {semesterLabel(selectedPoint.semester)}
                    </Text>
                    {termDelta !== null ? (
                      <Text
                        style={[
                          styles.deltaText,
                          {
                            color:
                              termDelta >= 0
                                ? colorScheme.success
                                : colorScheme.warning,
                          },
                        ]}
                      >
                        {termDelta >= 0 ? "+" : ""}
                        {termDelta.toFixed(2)}
                      </Text>
                    ) : null}
                  </View>
                  <Text
                    style={[
                      styles.selectedMeta,
                      { color: colorScheme.onSurfaceVariant },
                    ]}
                  >
                    均分 {formatWeightedScore(selectedPoint.weightedScore)} ·{" "}
                    {selectedPoint.credits} 学分 · {selectedPoint.courseCount}{" "}
                    门计入
                  </Text>
                </View>
                <View style={styles.selectedRight}>
                  <Text
                    style={[
                      styles.selectedGpa,
                      { color: colorScheme.primary },
                    ]}
                  >
                    {formatGpa(selectedPoint.gpa)}
                  </Text>
                  <Text
                    style={[
                      styles.selectedGpaLabel,
                      { color: colorScheme.onSurfaceVariant },
                    ]}
                  >
                    学期绩点
                  </Text>
                </View>
              </View>
            ) : null}
          </View>
        )}
      </View>

      {/* 分隔线 */}
      <View
        style={[styles.divider, { backgroundColor: colorScheme.divider }]}
      />

      {/* Section B: 学分结构与毕业审计 */}
      <View>
        <View style={styles.sectionHeader}>
          <View style={styles.auditTitleRow}>
            <Text
              style={[styles.sectionTitle, { color: colorScheme.onSurface }]}
            >
              学分结构与毕业审计
            </Text>
            {ruleHasExclusions ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setApplyRuleToAudit((v) => !v)}
                style={[styles.auditToggle, { backgroundColor: blockSurface }]}
              >
                <Text
                  style={[
                    styles.auditToggleText,
                    { color: colorScheme.primary },
                  ]}
                >
                  {applyRuleToAudit ? "仅规则计入" : "含全部类型"}
                </Text>
              </Pressable>
            ) : null}
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setTargetInput(String(targetCredits));
              setEditingTarget((v) => !v);
            }}
            style={[
              styles.targetBtn,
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
              style={[styles.targetBtnText, { color: colorScheme.primary }]}
            >
              目标 {targetCredits} 学分
            </Text>
          </Pressable>
        </View>

        {/* 快捷调整目标毕业学分 */}
        {editingTarget ? (
          <View
            style={[
              styles.targetEditorBox,
              {
                backgroundColor: rgba(
                  colorScheme.primary,
                  isDark ? 0.14 : 0.08,
                ),
              },
            ]}
          >
            <View style={styles.targetInputRow}>
              <Pressable
                accessibilityRole="button"
                onPress={() => adjustTargetBy(-10)}
                style={[styles.stepBtn, { backgroundColor: blockSurface }]}
              >
                <Text
                  style={[styles.stepBtnText, { color: colorScheme.onSurface }]}
                >
                  -10
                </Text>
              </Pressable>
              <TextInput
                accessibilityLabel="目标毕业学分"
                value={targetInput}
                onChangeText={setTargetInput}
                keyboardType="decimal-pad"
                maxLength={5}
                placeholder="160"
                placeholderTextColor={colorScheme.onSurfaceVariant}
                onSubmitEditing={() => commitTargetCredits(targetInput)}
                style={[
                  styles.targetTextInput,
                  {
                    backgroundColor: insetSurface,
                    color: colorScheme.onSurface,
                  },
                ]}
              />
              <Pressable
                accessibilityRole="button"
                onPress={() => adjustTargetBy(10)}
                style={[styles.stepBtn, { backgroundColor: blockSurface }]}
              >
                <Text
                  style={[styles.stepBtnText, { color: colorScheme.onSurface }]}
                >
                  +10
                </Text>
              </Pressable>
              <PrismButton
                label="确定"
                variant="filled"
                size="compact"
                onPress={() => commitTargetCredits(targetInput)}
              />
            </View>
            <View style={styles.presetRow}>
              <Text
                style={[
                  styles.presetLabel,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                常用：
              </Text>
              {TARGET_PRESETS.map((preset) => {
                const on = targetCredits === preset;
                return (
                  <Pressable
                    key={preset}
                    onPress={() => {
                      setTargetCredits(preset);
                      setTargetInput(String(preset));
                      setEditingTarget(false);
                    }}
                    style={[
                      styles.presetChip,
                      {
                        backgroundColor: on
                          ? colorScheme.primary
                          : blockSurface,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.presetChipText,
                        {
                          color: on
                            ? colorScheme.onPrimary
                            : colorScheme.onSurfaceVariant,
                        },
                      ]}
                    >
                      {preset}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* 总毕业进度条 */}
        <View style={[styles.progressCard, { backgroundColor: blockSurface }]}>
          <View style={styles.progressTopRow}>
            <View style={styles.progressNumbers}>
              <Text
                style={[
                  styles.earnedBig,
                  { color: colorScheme.onSurface },
                ]}
              >
                {distribution.totalEarnedCredits}
              </Text>
              <Text
                style={[
                  styles.targetSub,
                  { color: colorScheme.onSurfaceVariant },
                ]}
              >
                / {targetCredits} 已获学分
              </Text>
            </View>
            <View style={styles.progressRight}>
              {targetReached ? (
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
              <Text style={[styles.pctText, { color: colorScheme.primary }]}>
                {completionPct.toFixed(1)}%
              </Text>
            </View>
          </View>

          <View
            style={[styles.progressTrack, { backgroundColor: insetSurface }]}
          >
            <View
              style={[
                styles.progressFill,
                {
                  width: `${Math.round(completionRatio * 100)}%`,
                  backgroundColor: targetReached
                    ? colorScheme.success
                    : colorScheme.primary,
                },
              ]}
            />
          </View>

          <Text
            style={[styles.progressFoot, { color: colorScheme.onSurfaceVariant }]}
          >
            {targetReached
              ? distribution.totalEarnedCredits > targetCredits
                ? `已超出毕业目标 ${(distribution.totalEarnedCredits - targetCredits).toFixed(1)} 学分 · 含合格/通过制课程`
                : "已达成毕业目标学分 · 含合格/通过制课程"
              : `距离毕业目标还差 ${Math.max(0, Math.round((targetCredits - distribution.totalEarnedCredits) * 100) / 100)} 学分 · 含合格/通过制课程`}
          </Text>
        </View>

        {/* 各课程类型水平进度条 */}
        {distribution.courseCount === 0 ? (
          <Text
            style={[styles.emptyBuckets, { color: colorScheme.onSurfaceVariant }]}
          >
            暂无课程成绩，添加后自动统计各课程类型学分占比
          </Text>
        ) : (
          <View style={styles.bucketsList}>
            {distribution.buckets.map((bucket, idx) => {
              const color = BUCKET_COLORS[idx % BUCKET_COLORS.length];
              const pct = Math.round(bucket.share * 100);
              const barWidth =
                bucket.earnedCredits > 0 ? Math.max(4, pct) : 0;
              return (
                <View key={bucket.typeId}>
                  <View style={styles.bucketRow}>
                    <View style={styles.bucketLeft}>
                      <View
                        style={[styles.bucketDot, { backgroundColor: color }]}
                      />
                      <Text
                        style={[
                          styles.bucketName,
                          { color: colorScheme.onSurface },
                        ]}
                      >
                        {bucket.typeName}
                      </Text>
                      <Text
                        style={[
                          styles.bucketCount,
                          { color: colorScheme.onSurfaceVariant },
                        ]}
                      >
                        {bucket.courseCount} 门
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.bucketCredits,
                        { color: colorScheme.onSurfaceVariant },
                      ]}
                    >
                      {bucket.earnedCredits} 学分
                      {bucket.totalCredits > bucket.earnedCredits
                        ? ` / 修 ${bucket.totalCredits}`
                        : ""}{" "}
                      · {pct}%
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.bucketTrack,
                      { backgroundColor: blockSurface },
                    ]}
                  >
                    <View
                      style={[
                        styles.bucketFill,
                        { width: `${barWidth}%`, backgroundColor: color },
                      ]}
                    />
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </View>
    </View>
  );

  return (
    <>
      {useGlassSurface ? (
        <GlassContainer
          radius={AppCorner.listGroup}
          intensity={44}
          borderOpacity={0.22}
        >
          <SurfaceScope level="card">{body}</SurfaceScope>
        </GlassContainer>
      ) : (
        <PrismCard radius={AppCorner.listGroup}>{body}</PrismCard>
      )}
      {ambientOpen ? (
        <AmbientCraftModal
          visible
          kind="fortune"
          context={{
            earnedCredits: distribution.totalEarnedCredits,
            termCount: trend.length,
          }}
          onClose={() => setAmbientOpen(false)}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  cardInner: {
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  topTitlePress: {
    flexDirection: "row",
    alignItems: "center",
  },
  topTitle: {
    marginLeft: 6,
    fontSize: 14,
    fontWeight: "700",
  },
  collapsePill: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: AppCorner.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  collapseText: {
    fontSize: 10.5,
    fontWeight: "600",
  },
  sectionBlock: {
    marginTop: 12,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: "600",
  },
  sectionMeta: {
    fontSize: 10.5,
  },
  emptyChart: {
    marginTop: 10,
    alignItems: "center",
    borderRadius: AppCorner.md,
    borderWidth: 1,
    borderStyle: "dashed",
    paddingHorizontal: 16,
    paddingVertical: 24,
  },
  emptyChartText: {
    marginTop: 6,
    textAlign: "center",
    fontSize: 11.5,
  },
  chartOuter: {
    marginTop: 8,
  },
  chartSurface: {
    borderRadius: AppCorner.md,
    paddingVertical: 4,
  },
  singleTermHint: {
    marginTop: 6,
    fontSize: 10.5,
  },
  termChipsScroll: {
    marginTop: 8,
  },
  termChipsContent: {
    gap: 6,
  },
  termChip: {
    borderRadius: AppCorner.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  termChipText: {
    fontSize: 10.5,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  selectedBanner: {
    marginTop: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  selectedLeft: {
    flex: 1,
    paddingRight: 8,
  },
  selectedTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  selectedTitle: {
    fontSize: 12,
    fontWeight: "700",
  },
  deltaText: {
    fontSize: 10.5,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  selectedMeta: {
    marginTop: 2,
    fontSize: 10.5,
  },
  selectedRight: {
    alignItems: "flex-end",
  },
  selectedGpa: {
    fontSize: 16,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  selectedGpaLabel: {
    fontSize: 9.5,
  },
  divider: {
    marginVertical: 14,
    height: StyleSheet.hairlineWidth,
  },
  auditTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  auditToggle: {
    borderRadius: AppCorner.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  auditToggleText: {
    fontSize: 10,
    fontWeight: "600",
  },
  targetBtn: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: AppCorner.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  targetBtnText: {
    marginLeft: 4,
    fontSize: 10.5,
    fontWeight: "600",
  },
  targetEditorBox: {
    marginTop: 8,
    borderRadius: AppCorner.md,
    padding: 10,
  },
  targetInputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  stepBtn: {
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  stepBtnText: {
    fontSize: 11.5,
    fontWeight: "700",
  },
  targetTextInput: {
    flex: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    textAlign: "center",
    fontSize: 13,
    fontWeight: "700",
  },
  presetRow: {
    marginTop: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  presetLabel: {
    fontSize: 10.5,
  },
  presetChip: {
    borderRadius: AppCorner.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  presetChipText: {
    fontSize: 10.5,
    fontWeight: "600",
  },
  progressCard: {
    marginTop: 10,
    borderRadius: AppCorner.md,
    padding: 12,
  },
  progressTopRow: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
  },
  progressNumbers: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 4,
  },
  earnedBig: {
    fontSize: 18,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  targetSub: {
    fontSize: 11.5,
  },
  progressRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  reachedBadge: {
    borderRadius: AppCorner.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  reachedText: {
    fontSize: 10,
    fontWeight: "700",
  },
  pctText: {
    fontSize: 12.5,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  progressTrack: {
    marginTop: 8,
    height: 10,
    overflow: "hidden",
    borderRadius: AppCorner.full,
  },
  progressFill: {
    height: "100%",
    borderRadius: AppCorner.full,
  },
  progressFoot: {
    marginTop: 6,
    fontSize: 10.5,
  },
  emptyBuckets: {
    marginTop: 10,
    textAlign: "center",
    fontSize: 11.5,
  },
  bucketsList: {
    marginTop: 10,
    gap: 10,
  },
  bucketRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  bucketLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  bucketDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  bucketName: {
    fontSize: 12,
    fontWeight: "600",
  },
  bucketCount: {
    fontSize: 10.5,
  },
  bucketCredits: {
    fontSize: 11.5,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  bucketTrack: {
    marginTop: 4,
    height: 8,
    overflow: "hidden",
    borderRadius: AppCorner.full,
  },
  bucketFill: {
    height: "100%",
    borderRadius: AppCorner.full,
  },
});
