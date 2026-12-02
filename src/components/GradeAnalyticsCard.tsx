import Ionicons from "@expo/vector-icons/Ionicons";
import React, { useId, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Path,
  Polyline,
  Rect,
  Stop,
  Text as SvgText,
} from "react-native-svg";

import {
  PrismCard,
  PrismSegmentedControl,
  usePrismNestedFill,
} from "@/components/prism";
import { rgba } from "@/theme/hct";
import { usePrismTheme } from "@/theme/PrismThemeProvider";
import { AppCorner, resolveSurfaceColor } from "@/theme/prismTokens";
import type { GpaScaleId, GradeRecord, GradeRule, GradeYear } from "@/types";
import {
  buildGradeChartSeries,
  formatGpa,
  formatWeightedScore,
  resolveRuleGpaScale,
} from "@/utils/grades";
import { selectHaptic } from "@/utils/haptics";

export interface GradeAnalyticsCardProps {
  grades: GradeRecord[];
  gradeYears: GradeYear[];
  rule?: GradeRule;
  scale: GpaScaleId;
  onCollapse?: () => void;
}

type GranularityMode = "year" | "semester";
type MetricMode = "gpa" | "credits";
type ChartMode = "line" | "bar";

function shortenAxisLabel(label: string): string {
  return label.length > 7 ? `${label.slice(0, 6)}…` : label;
}

function buildGpaTicks(maxGpa: number): number[] {
  if (Math.abs(maxGpa - 4.0) < 1e-6) return [0, 1, 2, 3, 4];
  if (Math.abs(maxGpa - 4.3) < 1e-6) return [0, 1.5, 3, 4.3];
  if (Math.abs(maxGpa - 5.0) < 1e-6) return [0, 1.5, 3, 4, 5];
  const step = Math.round((maxGpa / 4) * 10) / 10;
  return [0, step, Math.round(step * 2 * 10) / 10, Math.round(step * 3 * 10) / 10, maxGpa];
}

function buildCreditTicks(rawMax: number): { maxVal: number; ticks: number[] } {
  const safeMax = Math.max(10, rawMax);
  const rawStep = safeMax / 4;
  const niceSteps = [2, 5, 10, 15, 20, 25, 30, 40, 50];
  const step = niceSteps.find((s) => s >= rawStep) ?? Math.ceil(rawStep / 10) * 10;
  const maxVal = step * 4;
  return { maxVal, ticks: [0, step, step * 2, step * 3, maxVal] };
}

function formatCreditValue(val: number): string {
  return Number.isInteger(val) ? String(val) : val.toFixed(1);
}

export function GradeAnalyticsCard({
  grades,
  gradeYears,
  rule,
  scale,
  onCollapse,
}: GradeAnalyticsCardProps) {
  const { isDark, colorScheme } = usePrismTheme();
  const gradId = `grade-area-${useId().replace(/[^\w-]/g, "")}`;

  const [granularity, setGranularity] = useState<GranularityMode>("year");
  const [metric, setMetric] = useState<MetricMode>("gpa");
  const [chartMode, setChartMode] = useState<ChartMode>("bar");
  const [chartWidth, setChartWidth] = useState(280);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const resolvedScale = useMemo(
    () => resolveRuleGpaScale(rule, scale),
    [rule, scale],
  );
  const maxGpa = resolvedScale.maxGpa || 5;

  const rawSeries = useMemo(
    () => buildGradeChartSeries(grades, gradeYears, rule, granularity, scale),
    [grades, gradeYears, rule, granularity, scale],
  );

  const series = useMemo(
    () =>
      metric === "gpa"
        ? rawSeries.filter((pt) => pt.gpa !== null && pt.credits > 0)
        : rawSeries.filter((pt) => pt.earnedCredits > 0),
    [rawSeries, metric],
  );

  const selectedIndex = useMemo(() => {
    if (!series.length) return -1;
    if (selectedKey) {
      const idx = series.findIndex((item) => item.key === selectedKey);
      if (idx >= 0) return idx;
    }
    return series.length - 1;
  }, [series, selectedKey]);

  const selectedPoint = selectedIndex >= 0 ? series[selectedIndex] : null;
  const previousPoint = selectedIndex > 0 ? series[selectedIndex - 1] : null;
  const deltaValue = useMemo(() => {
    if (!selectedPoint || !previousPoint) return null;
    if (metric === "gpa") {
      if (selectedPoint.gpa === null || previousPoint.gpa === null) return null;
      return selectedPoint.gpa - previousPoint.gpa;
    }
    return selectedPoint.earnedCredits - previousPoint.earnedCredits;
  }, [selectedPoint, previousPoint, metric]);

  const creditAxis = useMemo(() => {
    const maxCredits = series.reduce(
      (max, pt) => Math.max(max, pt.earnedCredits),
      0,
    );
    return buildCreditTicks(maxCredits * 1.12);
  }, [series]);

  const yMax = metric === "gpa" ? maxGpa : creditAxis.maxVal;
  const yTicks = metric === "gpa" ? buildGpaTicks(maxGpa) : creditAxis.ticks;

  const valueOf = (pt: (typeof series)[number]) =>
    metric === "gpa" ? (pt.gpa ?? 0) : pt.earnedCredits;

  const formatValue = (val: number) =>
    metric === "gpa" ? formatGpa(val) : formatCreditValue(val);

  // SVG 布局参数
  const chartHeight = 166;
  const padLeft = 34;
  const padRight = 18;
  const padTop = 22;
  const padBottom = 28;
  const plotW = Math.max(80, chartWidth - padLeft - padRight);
  const plotH = chartHeight - padTop - padBottom;
  const baselineY = padTop + plotH;

  const yOf = (val: number) => {
    const clamped = Math.max(0, Math.min(yMax, val));
    return padTop + plotH * (1 - clamped / (yMax || 1));
  };

  const count = series.length;
  const slotWidth = count > 0 ? plotW / count : plotW;
  const barWidth = Math.min(34, Math.max(14, slotWidth * 0.54));

  const coords = series.map((pt, idx) => {
    const val = valueOf(pt);
    const x =
      chartMode === "bar"
        ? padLeft + slotWidth * (idx + 0.5)
        : count <= 1
          ? padLeft + plotW / 2
          : padLeft + (plotW * idx) / (count - 1);
    return {
      point: pt,
      val,
      x,
      y: yOf(val),
    };
  });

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

  const labelStep = count > 5 ? Math.ceil(count / 4) : 1;

  const blockSurface = usePrismNestedFill("block");
  const accentStroke = colorScheme.primary;
  const gridStroke = colorScheme.divider;
  const axisLabelColor = colorScheme.onSurfaceVariant;
  const dotInnerBg = resolveSurfaceColor(colorScheme, "card");

  return (
    <PrismCard radius={AppCorner.listGroup} padding={16}>
      {/* 顶部标题与收起按钮 */}
      <View style={styles.topRow}>
        <View style={styles.topTitleWrap}>
          <Ionicons name="stats-chart" size={15} color={colorScheme.primary} />
          <Text style={[styles.topTitle, { color: colorScheme.onSurface }]}>
            成绩图表
          </Text>
          <Text style={[styles.topMeta, { color: colorScheme.onSurfaceVariant }]}>
            {metric === "gpa" ? `满绩 ${maxGpa}` : "已获学分"}
          </Text>
        </View>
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

      {/* 维度切换栏：按学年 / 按学期 + 绩点 / 学分 + 直方图 / 折线图 */}
      <View style={styles.controlsWrap}>
        <PrismSegmentedControl
          size="sm"
          value={granularity}
          onChange={(next) => {
            selectHaptic();
            setGranularity(next);
            setSelectedKey(null);
          }}
          options={[
            { key: "year" as GranularityMode, label: "按学年" },
            { key: "semester" as GranularityMode, label: "按学期" },
          ]}
        />

        <View style={styles.subControlRow}>
          <PrismSegmentedControl
            size="sm"
            value={metric}
            onChange={(next) => {
              selectHaptic();
              setMetric(next);
            }}
            style={styles.flexOne}
            options={[
              { key: "gpa" as MetricMode, label: "绩点" },
              { key: "credits" as MetricMode, label: "学分" },
            ]}
          />

          <View
            style={[styles.chartModeGroup, { backgroundColor: blockSurface }]}
          >
            {(
              [
                { key: "bar" as const, icon: "bar-chart-outline" as const, label: "直方图" },
                { key: "line" as const, icon: "trending-up-outline" as const, label: "折线图" },
              ] as const
            ).map((opt) => {
              const active = chartMode === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  accessibilityRole="button"
                  accessibilityLabel={opt.label}
                  onPress={() => {
                    selectHaptic();
                    setChartMode(opt.key);
                  }}
                  style={[
                    styles.chartModeBtn,
                    active
                      ? { backgroundColor: colorScheme.primary }
                      : undefined,
                  ]}
                >
                  <Ionicons
                    name={opt.icon}
                    size={15}
                    color={
                      active
                        ? colorScheme.onPrimary
                        : colorScheme.onSurfaceVariant
                    }
                  />
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>

      {/* 图表主画布 */}
      {series.length === 0 ? (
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
            {metric === "gpa"
              ? "暂无可绘制的绩点数据，录入含学分与有效绩点的成绩后自动生成"
              : "暂无可绘制的学分数据，录入含学分的已通过成绩后自动生成"}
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

              {/* 水平刻度线与纵轴文字 */}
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
                      {metric === "gpa"
                        ? tick.toFixed(1)
                        : formatCreditValue(tick)}
                    </SvgText>
                  </React.Fragment>
                );
              })}

              {chartMode === "bar" ? (
                coords.map((c, idx) => {
                  const active = idx === selectedIndex;
                  const h = Math.max(2, baselineY - c.y);
                  const barX = c.x - barWidth / 2;
                  const showLabel =
                    count <= 5 ||
                    idx === 0 ||
                    idx === count - 1 ||
                    (idx % labelStep === 0 &&
                      count - 1 - idx >= Math.max(1, Math.floor(labelStep / 2)));

                  return (
                    <React.Fragment key={c.point.key}>
                      <Rect
                        x={barX}
                        y={c.y}
                        width={barWidth}
                        height={h}
                        rx={6}
                        ry={6}
                        fill={
                          active
                            ? accentStroke
                            : rgba(accentStroke, isDark ? 0.34 : 0.25)
                        }
                      />
                      {active ? (
                        <SvgText
                          x={c.x}
                          y={Math.max(12, c.y - 6)}
                          fontSize={10}
                          fontWeight="700"
                          fill={accentStroke}
                          textAnchor="middle"
                        >
                          {formatValue(c.val)}
                        </SvgText>
                      ) : null}
                      <Rect
                        x={padLeft + slotWidth * idx}
                        y={padTop}
                        width={slotWidth}
                        height={plotH + padBottom}
                        fill="transparent"
                        onPress={() => setSelectedKey(c.point.key)}
                      />
                      {showLabel ? (
                        <SvgText
                          x={c.x}
                          y={chartHeight - 8}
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
                })
              ) : (
                <>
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

                  {coords.map((c, idx) => {
                    const active = idx === selectedIndex;
                    const showLabel =
                      count <= 5 ||
                      idx === 0 ||
                      idx === count - 1 ||
                      (idx % labelStep === 0 &&
                        count - 1 - idx >= Math.max(1, Math.floor(labelStep / 2)));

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
                              y={Math.max(12, c.y - 10)}
                              fontSize={10}
                              fontWeight="700"
                              fill={accentStroke}
                              textAnchor="middle"
                            >
                              {formatValue(c.val)}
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
                            y={chartHeight - 8}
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
                </>
              )}
            </Svg>
          </View>

          {/* 节点切换 Chips */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.termChipsScroll}
            contentContainerStyle={styles.termChipsContent}
          >
            {series.map((pt, idx) => {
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
                    {pt.label} · {formatValue(valueOf(pt))}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* 选中项详情栏 */}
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
                    {selectedPoint.fullLabel}
                  </Text>
                  {deltaValue !== null ? (
                    <Text
                      style={[
                        styles.deltaText,
                        {
                          color:
                            deltaValue >= 0
                              ? colorScheme.success
                              : colorScheme.warning,
                        },
                      ]}
                    >
                      {deltaValue >= 0 ? "+" : ""}
                      {metric === "gpa"
                        ? deltaValue.toFixed(2)
                        : formatCreditValue(deltaValue)}
                    </Text>
                  ) : null}
                </View>
                <Text
                  style={[
                    styles.selectedMeta,
                    { color: colorScheme.onSurfaceVariant },
                  ]}
                >
                  均分 {formatWeightedScore(selectedPoint.weightedScore)} · 已获{" "}
                  {selectedPoint.earnedCredits} 学分 · {selectedPoint.courseCount}{" "}
                  门
                </Text>
              </View>
              <View style={styles.selectedRight}>
                <Text
                  style={[styles.selectedMainVal, { color: colorScheme.primary }]}
                >
                  {formatValue(valueOf(selectedPoint))}
                </Text>
                <Text
                  style={[
                    styles.selectedSubLabel,
                    { color: colorScheme.onSurfaceVariant },
                  ]}
                >
                  {metric === "gpa"
                    ? granularity === "year"
                      ? "学年绩点"
                      : "学期绩点"
                    : "已获学分"}
                </Text>
              </View>
            </View>
          ) : null}
        </View>
      )}
    </PrismCard>
  );
}

const styles = StyleSheet.create({
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  topTitleWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  topTitle: {
    fontSize: 15,
    fontWeight: "700",
  },
  topMeta: {
    fontSize: 11,
  },
  collapsePill: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: AppCorner.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  collapseText: {
    fontSize: 11,
    fontWeight: "600",
  },
  controlsWrap: {
    gap: 8,
    marginBottom: 12,
  },
  subControlRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  flexOne: {
    flex: 1,
  },
  chartModeGroup: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: AppCorner.full,
    padding: 3,
    gap: 2,
  },
  chartModeBtn: {
    width: 32,
    height: 26,
    borderRadius: AppCorner.full,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyChart: {
    borderRadius: AppCorner.md,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 22,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  emptyChartText: {
    fontSize: 12,
    textAlign: "center",
    lineHeight: 17,
  },
  chartOuter: {
    gap: 10,
  },
  chartSurface: {
    borderRadius: AppCorner.md,
    overflow: "hidden",
    paddingTop: 4,
  },
  termChipsScroll: {
    marginTop: 2,
  },
  termChipsContent: {
    gap: 6,
    paddingRight: 8,
  },
  termChip: {
    borderRadius: AppCorner.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  termChipText: {
    fontSize: 11,
    fontWeight: "600",
  },
  selectedBanner: {
    borderRadius: AppCorner.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  selectedLeft: {
    flex: 1,
  },
  selectedTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  selectedTitle: {
    fontSize: 13,
    fontWeight: "700",
    flexShrink: 1,
  },
  deltaText: {
    fontSize: 11.5,
    fontWeight: "700",
  },
  selectedMeta: {
    marginTop: 3,
    fontSize: 11.5,
  },
  selectedRight: {
    alignItems: "flex-end",
  },
  selectedMainVal: {
    fontSize: 18,
    fontWeight: "800",
  },
  selectedSubLabel: {
    fontSize: 10.5,
    marginTop: 1,
  },
});
