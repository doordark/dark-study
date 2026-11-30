import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import React, { type ReactNode } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GlassContainer } from "@/components/GlassContainer";
import {
  PrismButton,
  PrismCard,
  PrismListGroup,
  PrismRow,
  getDockBottomClearance,
} from "@/components/prism";
import { useSettings } from "@/store/useSettings";
import { rgba } from "@/theme/hct";
import {
  ElevatedSurfaceTheme,
  SurfaceScope,
  usePrismTheme,
  useScaledFont,
} from "@/theme/PrismThemeProvider";
import { AppCorner, resolveSurfaceColor } from "@/theme/prismTokens";
import type { GradeRule, GradeType, GradeYear, SemesterKind } from "@/types";
import {
  calcGradeStats,
  computeGraduationProgress,
  formatGpa,
  formatWeightedScore,
  GRADE_SEMESTERS,
} from "@/utils/grades";

/** "all" = 该范围下的汇总页，SemesterKind = 单个学期 */
export type SemTab = "all" | SemesterKind;
export type SortKey = "default" | "gpa" | "score" | "credit";
export type FilterKey =
  | "all"
  | "missingCredit"
  | "missingGpa"
  | "excluded"
  | string;

const SORT_LABELS: Record<SortKey, string> = {
  default: "默认排序",
  gpa: "按绩点↓",
  score: "按分数↓",
  credit: "按学分↓",
};

export interface GradeOverviewRow {
  key: string;
  label: string;
  stats: ReturnType<typeof calcGradeStats>;
  onPress: () => void;
}

export interface GradesHeaderSectionProps {
  scaleShortLabel: string;
  scaleMaxGpa: number;
  canGoBack?: boolean;
  onBack: () => void;
  onOpenScalePicker: () => void;
  gradeYears: GradeYear[];
  yearScope: string;
  currentYear?: GradeYear;
  semTab: SemTab;
  semScope: SemTab;
  scopeLabel: string;
  onSwitchYear: (id: string) => void;
  onSwitchSem: (next: SemTab) => void;
  onOpenYear: (year?: GradeYear) => void;
  stats: ReturnType<typeof calcGradeStats>;
  gradeRules: GradeRule[];
  activeRule?: GradeRule;
  ruleName: string;
  ruleHint: string;
  analyticsOpen: boolean;
  onSelectRule: (id: string) => void;
  onEditRule: (rule?: GradeRule) => void;
  onOpenProjection: () => void;
  onOpenImportSheet: () => void;
  onToggleAnalytics: () => void;
  onOpenScheduleImport: () => void;
  analyticsSlot: ReactNode;
  graduationSlot: ReactNode;
  overviewTitle: string;
  overviewRows: GradeOverviewRow[];
  scopedCount: number;
  gradeTypes: GradeType[];
  sortBy: SortKey;
  onCycleSort: () => void;
  selectMode: boolean;
  onToggleSelectMode: () => void;
  selectedCount: number;
  allSelected: boolean;
  onToggleSelectAll: () => void;
  searchQuery: string;
  onChangeSearchQuery: (q: string) => void;
  filterKey: FilterKey;
  onChangeFilterKey: (key: FilterKey) => void;
}

export function GradesHeaderSection({
  scaleShortLabel,
  scaleMaxGpa,
  canGoBack,
  onBack,
  onOpenScalePicker,
  gradeYears,
  yearScope,
  currentYear,
  semTab,
  semScope,
  scopeLabel,
  onSwitchYear,
  onSwitchSem,
  onOpenYear,
  stats,
  gradeRules,
  activeRule,
  ruleName,
  ruleHint,
  analyticsOpen,
  onSelectRule,
  onEditRule,
  onOpenProjection,
  onOpenImportSheet,
  onToggleAnalytics,
  onOpenScheduleImport,
  analyticsSlot,
  graduationSlot,
  overviewTitle,
  overviewRows,
  scopedCount,
  gradeTypes,
  sortBy,
  onCycleSort,
  selectMode,
  onToggleSelectMode,
  selectedCount,
  allSelected,
  onToggleSelectAll,
  searchQuery,
  onChangeSearchQuery,
  filterKey,
  onChangeFilterKey,
}: GradesHeaderSectionProps) {
  const { isDark, colorScheme, useLegacyBackdrop } = usePrismTheme();
  const material = useSettings((s) => s.material);
  const useGlassSurface =
    useLegacyBackdrop ||
    material === "glass" ||
    material === "frosted" ||
    material === "clear";
  const showBack = canGoBack ?? router.canGoBack();

  const titleSize = useScaledFont(showBack ? 26 : 30);
  const subSize = useScaledFont(12.5);
  const cardSurface = resolveSurfaceColor(colorScheme, "card");
  const blockSurface = resolveSurfaceColor(colorScheme, "block");

  const summaryInner = (
    <View style={styles.summaryInner}>
      <View style={styles.summaryTopRow}>
        <Text
          numberOfLines={1}
          style={[styles.scopeTitle, { color: colorScheme.onSurfaceVariant }]}
        >
          {scopeLabel}
        </Text>
        <View style={styles.summaryTopActions}>
          <Pressable
            accessibilityRole="button"
            onPress={onOpenProjection}
            style={[
              styles.miniPill,
              {
                backgroundColor: rgba(
                  colorScheme.primary,
                  isDark ? 0.18 : 0.11,
                ),
              },
            ]}
          >
            <Text style={[styles.miniPillText, { color: colorScheme.primary }]}>
              绩点试算
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => onEditRule(activeRule)}
            style={[styles.miniPillRow, { backgroundColor: blockSurface }]}
          >
            <Ionicons
              name="options-outline"
              size={12}
              color={colorScheme.primary}
            />
            <Text
              style={[
                styles.miniPillText,
                { marginLeft: 4, color: colorScheme.primary },
              ]}
            >
              编辑规则
            </Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.kpiRow}>
        <View style={styles.kpiNumbers}>
          <View>
            <Text
              style={[
                styles.gpaValue,
                { color: colorScheme.onSurface },
              ]}
            >
              {formatGpa(stats.value)}
            </Text>
            <Text
              style={[
                styles.gpaCaption,
                { color: colorScheme.onSurfaceVariant },
              ]}
            >
              加权绩点（满绩 {scaleMaxGpa}）
            </Text>
          </View>
          <View style={styles.avgCol}>
            <Text
              style={[
                styles.avgValue,
                { color: colorScheme.onSurface },
              ]}
            >
              {formatWeightedScore(stats.weightedScore)}
            </Text>
            <Text
              style={[
                styles.avgCaption,
                { color: colorScheme.onSurfaceVariant },
              ]}
            >
              加权均分
            </Text>
          </View>
        </View>
        <PrismButton
          label="导入成绩"
          icon="cloud-upload-outline"
          variant="filled"
          size="section"
          onPress={onOpenImportSheet}
        />
      </View>

      <View style={styles.statsMetaRow}>
        <Text
          style={[styles.statsMetaText, { color: colorScheme.onSurfaceVariant }]}
        >
          计入 {stats.count} 门
        </Text>
        <Text
          style={[styles.statsMetaText, { color: colorScheme.onSurfaceVariant }]}
        >
          计入学分 {stats.credits}
        </Text>
        {stats.earnedCredits > stats.credits ? (
          <Text
            style={[
              styles.statsMetaText,
              { color: colorScheme.onSurfaceVariant },
            ]}
          >
            已获总学分 {stats.earnedCredits}
          </Text>
        ) : null}
        {stats.overriddenCount > 0 ? (
          <Text
            style={[styles.statsMetaWarn, { color: colorScheme.warning }]}
          >
            重修覆盖 {stats.overriddenCount} 条
          </Text>
        ) : null}
        <Text
          style={[styles.statsMetaText, { color: colorScheme.onSurfaceVariant }]}
        >
          共 {stats.total} 门
        </Text>
      </View>

      {stats.missing > 0 ? (
        <Pressable
          onPress={() =>
            onChangeFilterKey(filterKey === "missingGpa" ? "all" : "missingGpa")
          }
          style={[
            styles.alertPill,
            { backgroundColor: colorScheme.warningContainer },
          ]}
        >
          <Text
            style={[
              styles.alertPillText,
              { color: colorScheme.onWarningContainer },
            ]}
          >
            有 {stats.missing} 门缺少有效绩点，点击筛选查看 →
          </Text>
        </Pressable>
      ) : null}
      {stats.missingCredit > 0 ? (
        <Pressable
          onPress={() =>
            onChangeFilterKey(
              filterKey === "missingCredit" ? "all" : "missingCredit",
            )
          }
          style={[
            styles.alertPill,
            { backgroundColor: colorScheme.warningContainer },
          ]}
        >
          <Text
            style={[
              styles.alertPillText,
              { color: colorScheme.onWarningContainer },
            ]}
          >
            有 {stats.missingCredit} 门缺学分待补，点击一键筛选 →
          </Text>
        </Pressable>
      ) : null}

      {/* 计算规则切换 */}
      <View style={styles.ruleRow}>
        <Text
          style={[styles.ruleLabel, { color: colorScheme.onSurfaceVariant }]}
        >
          规则
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.ruleChipsScroll}
          style={styles.flexOne}
        >
          {gradeRules.map((r) => {
            const on = r.id === activeRule?.id;
            return (
              <Pressable
                key={r.id}
                onPress={() => onSelectRule(r.id)}
                style={[
                  styles.ruleChip,
                  {
                    backgroundColor: on ? colorScheme.tertiary : blockSurface,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.ruleChipText,
                    {
                      color: on
                        ? colorScheme.onTertiary
                        : colorScheme.onSurfaceVariant,
                    },
                  ]}
                >
                  {r.name}
                </Text>
              </Pressable>
            );
          })}
          <Pressable
            onPress={() => onEditRule(undefined)}
            style={[
              styles.addRuleChip,
              { borderColor: rgba(colorScheme.primary, 0.55) },
            ]}
          >
            <Text style={[styles.ruleChipText, { color: colorScheme.primary }]}>
              + 新建
            </Text>
          </Pressable>
        </ScrollView>
      </View>
      <Text
        style={[styles.ruleHintText, { color: colorScheme.onSurfaceVariant }]}
      >
        当前：{ruleName} · {ruleHint}
      </Text>

      {/* 快捷分析与课表结课导入入口 */}
      <View style={styles.summaryBottomActions}>
        <PrismButton
          label="趋势与学分统计"
          icon="stats-chart-outline"
          variant={analyticsOpen ? "filled" : "tonal"}
          size="section"
          onPress={onToggleAnalytics}
          style={styles.flexOne}
        />
        <PrismButton
          label="从课表结课导入"
          icon="calendar-outline"
          variant="tonal"
          size="section"
          tintColor={colorScheme.primary}
          onPress={onOpenScheduleImport}
          style={styles.flexOne}
        />
      </View>
    </View>
  );

  const filterCardInner = (
    <View style={styles.filterInner}>
      <View style={styles.filterHeaderRow}>
        <Text
          numberOfLines={1}
          style={[styles.filterScopeTitle, { color: colorScheme.onSurface }]}
        >
          {scopeLabel}
        </Text>
        <View style={styles.filterHeaderBtns}>
          <Pressable
            onPress={onCycleSort}
            style={[styles.toolChip, { backgroundColor: blockSurface }]}
          >
            <Text
              style={[
                styles.toolChipText,
                { color: colorScheme.onSurfaceVariant },
              ]}
            >
              {SORT_LABELS[sortBy]}
            </Text>
          </Pressable>
          <Pressable
            onPress={onToggleSelectMode}
            style={[
              styles.toolChip,
              {
                backgroundColor: selectMode
                  ? colorScheme.primary
                  : blockSurface,
              },
            ]}
          >
            <Text
              style={[
                styles.toolChipText,
                {
                  color: selectMode
                    ? colorScheme.onPrimary
                    : colorScheme.primary,
                },
              ]}
            >
              {selectMode ? "完成" : "勾选"}
            </Text>
          </Pressable>
        </View>
      </View>

      {/* 搜索与快捷筛选（有成绩时展示） */}
      {scopedCount > 0 ? (
        <View style={styles.searchSection}>
          <View
            style={[styles.searchBox, { backgroundColor: blockSurface }]}
          >
            <Ionicons
              name="search"
              size={14}
              color={colorScheme.onSurfaceVariant}
            />
            <TextInput
              value={searchQuery}
              onChangeText={onChangeSearchQuery}
              placeholder="搜索课程名…"
              placeholderTextColor={colorScheme.onSurfaceVariant}
              style={[styles.searchInput, { color: colorScheme.onSurface }]}
            />
            {searchQuery ? (
              <Pressable onPress={() => onChangeSearchQuery("")} hitSlop={8}>
                <Ionicons
                  name="close-circle"
                  size={15}
                  color={colorScheme.onSurfaceVariant}
                />
              </Pressable>
            ) : null}
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.filterChipsScroll}
            contentContainerStyle={styles.filterChipsContent}
          >
            {[
              { key: "all", label: `全部 (${scopedCount})` },
              ...(stats.missingCredit > 0
                ? [
                    {
                      key: "missingCredit",
                      label: `缺学分 (${stats.missingCredit})`,
                    },
                  ]
                : []),
              ...(stats.missing > 0
                ? [
                    {
                      key: "missingGpa",
                      label: `缺绩点 (${stats.missing})`,
                    },
                  ]
                : []),
              { key: "excluded", label: "未计入" },
              ...gradeTypes.map((t) => ({
                key: t.id,
                label: t.name,
              })),
            ].map((chip) => {
              const on = filterKey === chip.key;
              return (
                <Pressable
                  key={chip.key}
                  onPress={() => onChangeFilterKey(chip.key)}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: on ? colorScheme.primary : blockSurface,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      {
                        color: on
                          ? colorScheme.onPrimary
                          : colorScheme.onSurfaceVariant,
                      },
                    ]}
                  >
                    {chip.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {selectMode ? (
        <View style={styles.selectHelperRow}>
          <Text
            style={[
              styles.selectHelperText,
              { color: colorScheme.onSurfaceVariant },
            ]}
          >
            已选 {selectedCount} 门 · 底部悬浮栏可批量操作
          </Text>
          <Pressable onPress={onToggleSelectAll} hitSlop={8}>
            <Text
              style={[styles.selectAllBtnText, { color: colorScheme.primary }]}
            >
              {allSelected ? "取消全选" : "全选当前列表"}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );

  return (
    <View>
      {/* 头部：Tab 根页自动省去返回占位，直接呈现大标题 + 绩点制式胶囊 */}
      <Animated.View
        entering={FadeInDown.springify()}
        style={showBack ? styles.headerSubpage : styles.headerTabRoot}
      >
        {showBack ? (
          <Pressable
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel="返回"
            style={[styles.backBtn, { backgroundColor: cardSurface }]}
          >
            <Ionicons
              name="chevron-back"
              size={18}
              color={colorScheme.onSurfaceVariant}
            />
          </Pressable>
        ) : null}

        <View style={styles.titleRow}>
          <Text
            style={[
              styles.pageTitle,
              { fontSize: titleSize, color: colorScheme.onSurface },
            ]}
          >
            成绩
          </Text>
          <Pressable
            onPress={onOpenScalePicker}
            accessibilityRole="button"
            accessibilityLabel="切换绩点制式"
            style={[
              styles.scalePill,
              {
                backgroundColor: rgba(
                  colorScheme.primary,
                  isDark ? 0.18 : 0.12,
                ),
              },
            ]}
          >
            <Ionicons
              name="swap-horizontal-outline"
              size={13}
              color={colorScheme.primary}
            />
            <Text
              style={[styles.scalePillText, { color: colorScheme.primary }]}
            >
              {scaleShortLabel}
            </Text>
          </Pressable>
        </View>
        <Text
          style={[
            styles.pageSubtitle,
            { fontSize: subSize, color: colorScheme.onSurfaceVariant },
          ]}
        >
          学年分组 · 上 / 下 / 短学期 · 学分加权绩点与均分统计
        </Text>
      </Animated.View>

      {/* 学年切换 */}
      <Animated.View entering={FadeInDown.delay(50).springify()}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.yearScroll}
          contentContainerStyle={styles.yearScrollContent}
        >
          <Pressable
            onPress={() => onSwitchYear("all")}
            style={[
              styles.yearPill,
              {
                backgroundColor:
                  yearScope === "all" ? colorScheme.primary : cardSurface,
              },
            ]}
          >
            <Text
              style={[
                styles.yearPillText,
                {
                  color:
                    yearScope === "all"
                      ? colorScheme.onPrimary
                      : colorScheme.onSurfaceVariant,
                },
              ]}
            >
              全部学年
            </Text>
          </Pressable>

          {gradeYears.map((y) => {
            const on = yearScope === y.id;
            return (
              <Pressable
                key={y.id}
                onPress={() => onSwitchYear(y.id)}
                onLongPress={() => onOpenYear(y)}
                delayLongPress={320}
                style={[
                  styles.yearPill,
                  {
                    backgroundColor: on ? colorScheme.primary : cardSurface,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.yearPillText,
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

          <Pressable
            onPress={() => onOpenYear(undefined)}
            style={[
              styles.addYearPill,
              { borderColor: rgba(colorScheme.primary, 0.55) },
            ]}
          >
            <Ionicons name="add" size={14} color={colorScheme.primary} />
            <Text
              style={[styles.addYearText, { color: colorScheme.primary }]}
            >
              学年
            </Text>
          </Pressable>
        </ScrollView>
        <Text
          style={[styles.yearHint, { color: colorScheme.onSurfaceVariant }]}
        >
          长按学年可重命名或删除（删除会一并移除该学年的成绩）
        </Text>
      </Animated.View>

      {/* 学期切换 */}
      {currentYear ? (
        <Animated.View
          entering={FadeInDown.delay(70).springify()}
          style={styles.semOuter}
        >
          <PrismCard radius={AppCorner.md} padding={4}>
            <View style={styles.semRow}>
              {[
                { key: "all" as SemTab, label: "学年总成绩" },
                ...GRADE_SEMESTERS.map((s) => ({
                  key: s.kind as SemTab,
                  label: s.label,
                })),
              ].map((item) => {
                const on = semTab === item.key;
                return (
                  <Pressable
                    key={item.key}
                    onPress={() => onSwitchSem(item.key)}
                    style={[
                      styles.semItem,
                      on ? { backgroundColor: colorScheme.primary } : null,
                    ]}
                  >
                    <Text
                      style={[
                        styles.semItemText,
                        {
                          color: on
                            ? colorScheme.onPrimary
                            : colorScheme.onSurfaceVariant,
                        },
                      ]}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </PrismCard>
        </Animated.View>
      ) : null}

      {/* 统计卡 */}
      <Animated.View
        entering={FadeInDown.delay(90).springify()}
        style={styles.summaryOuter}
      >
        {useGlassSurface ? (
          <GlassContainer
            radius={AppCorner.listGroup}
            intensity={48}
            borderOpacity={0.24}
          >
            <SurfaceScope level="card">{summaryInner}</SurfaceScope>
          </GlassContainer>
        ) : (
          <PrismCard radius={AppCorner.listGroup}>{summaryInner}</PrismCard>
        )}
      </Animated.View>

      {analyticsSlot}
      {graduationSlot}

      {/* 总览（PrismListGroup + PrismRow 分组列表） */}
      {semScope === "all" ? (
        <Animated.View
          entering={FadeInDown.delay(120).springify()}
          style={styles.overviewOuter}
        >
          <PrismListGroup header={overviewTitle} atTop>
            {overviewRows.length === 0 ? (
              <PrismRow
                title="还没有学年"
                subtitle="点上方「+ 学年」新建一个"
              />
            ) : (
              overviewRows.map((row) => (
                <PrismRow
                  key={row.key}
                  title={row.label}
                  subtitle={
                    row.stats.total === 0
                      ? "暂无成绩"
                      : row.stats.credits > 0
                        ? `${row.stats.count} 门 · ${row.stats.credits} 学分`
                        : `${row.stats.total} 门 · 学分待补`
                  }
                  trailing={
                    <Text
                      style={[
                        styles.overviewGpa,
                        { color: colorScheme.primary },
                      ]}
                    >
                      {formatGpa(row.stats.value)}
                    </Text>
                  }
                  chevron
                  onPress={row.onPress}
                />
              ))
            )}
          </PrismListGroup>
        </Animated.View>
      ) : null}

      {/* 成绩列表头与搜索筛选工具栏 */}
      <Animated.View
        entering={FadeInDown.delay(190).springify()}
        style={styles.filterOuter}
      >
        {useGlassSurface ? (
          <GlassContainer
            radius={AppCorner.listGroup}
            intensity={42}
            borderOpacity={0.22}
          >
            <SurfaceScope level="card">{filterCardInner}</SurfaceScope>
          </GlassContainer>
        ) : (
          <PrismCard radius={AppCorner.listGroup}>{filterCardInner}</PrismCard>
        )}
      </Animated.View>
    </View>
  );
}

export function GraduationCollapsedCard({
  summary,
  onExpand,
}: {
  summary: ReturnType<typeof computeGraduationProgress> | null;
  onExpand: () => void;
}) {
  const { isDark, colorScheme, useLegacyBackdrop } = usePrismTheme();
  const material = useSettings((s) => s.material);
  const useGlassSurface =
    useLegacyBackdrop ||
    material === "glass" ||
    material === "frosted" ||
    material === "clear";
  const blockSurface = resolveSurfaceColor(colorScheme, "block");

  const pct =
    summary && summary.totalTargetCredits > 0
      ? (summary.totalEarnedCredits / summary.totalTargetCredits) * 100
      : 0;
  const reached = Boolean(
    summary &&
      summary.totalTargetCredits > 0 &&
      summary.totalEarnedCredits >= summary.totalTargetCredits,
  );
  const subtitle = summary
    ? summary.totalTargetCredits > 0
      ? reached
        ? `已修 ${summary.totalEarnedCredits} / ${summary.totalTargetCredits} 学分 · 已达标`
        : `已修 ${summary.totalEarnedCredits} / ${summary.totalTargetCredits} 学分 · ${pct.toFixed(1)}%`
      : `已获 ${summary.totalEarnedCredits} 学分 · 尚未配置毕业目标`
    : "";

  const content = (
    <View style={styles.gradInner}>
      <View style={styles.gradTopRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: false }}
          onPress={onExpand}
          style={styles.gradLeftPress}
        >
          <View
            style={[
              styles.gradIconBox,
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
            <View style={styles.gradTitleRow}>
              <Text
                style={[styles.gradTitle, { color: colorScheme.onSurface }]}
              >
                毕业学分进度
              </Text>
              {reached ? (
                <View
                  style={[
                    styles.gradReachedPill,
                    { backgroundColor: colorScheme.successContainer },
                  ]}
                >
                  <Text
                    style={[
                      styles.gradReachedText,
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
              style={[styles.gradSub, { color: colorScheme.onSurfaceVariant }]}
            >
              {subtitle}
            </Text>
          </View>
        </Pressable>

        <View style={styles.gradActions}>
          <Pressable
            accessibilityRole="button"
            onPress={onExpand}
            hitSlop={6}
            style={[
              styles.gradTargetBtn,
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
              style={[styles.gradTargetText, { color: colorScheme.primary }]}
            >
              {summary?.hasTargets ? "改目标" : "设目标"}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="展开毕业学分进度"
            onPress={onExpand}
            hitSlop={6}
            style={[styles.gradChevronBtn, { backgroundColor: blockSurface }]}
          >
            <Ionicons
              name="chevron-down"
              size={14}
              color={colorScheme.onSurfaceVariant}
            />
          </Pressable>
        </View>
      </View>

      {summary && summary.totalTargetCredits > 0 ? (
        <Pressable onPress={onExpand} style={styles.progressTouch}>
          <View
            style={[styles.progressTrack, { backgroundColor: blockSurface }]}
          >
            <View
              style={[
                styles.progressFill,
                {
                  width: `${Math.round(summary.overallRatio * 100)}%`,
                  backgroundColor: reached
                    ? colorScheme.success
                    : colorScheme.primary,
                },
              ]}
            />
          </View>
        </Pressable>
      ) : null}
    </View>
  );

  if (useGlassSurface) {
    return (
      <GlassContainer
        radius={AppCorner.listGroup}
        intensity={42}
        borderOpacity={0.22}
      >
        <SurfaceScope level="card">{content}</SurfaceScope>
      </GlassContainer>
    );
  }

  return <PrismCard radius={AppCorner.listGroup}>{content}</PrismCard>;
}

export function GradeListEmptyCard({
  hasScopedGrades,
  hasActiveFilter,
  onClearFilter,
}: {
  hasScopedGrades: boolean;
  hasActiveFilter: boolean;
  onClearFilter: () => void;
}) {
  const { colorScheme } = usePrismTheme();

  return (
    <PrismCard radius={AppCorner.listGroup} padding={28}>
      <View style={styles.emptyCardInner}>
        <Ionicons
          name="document-text-outline"
          size={28}
          color={colorScheme.onSurfaceVariant}
        />
        <Text
          style={[styles.emptyCardText, { color: colorScheme.onSurfaceVariant }]}
        >
          {!hasScopedGrades
            ? "还没有成绩，先导入或手动添加"
            : "当前筛选条件下没有匹配的成绩"}
        </Text>
        {hasScopedGrades && hasActiveFilter ? (
          <View style={styles.emptyClearBtn}>
            <PrismButton
              label="清除筛选"
              variant="tonal"
              size="section"
              onPress={onClearFilter}
            />
          </View>
        ) : null}
      </View>
    </PrismCard>
  );
}

function GradeBatchActionBarInner({
  canClearSemester,
  selectedCount,
  selectedAllExcluded,
  bottomOffset,
  onClearSemester,
  onToggleInclusion,
  onDeleteSelected,
}: {
  canClearSemester: boolean;
  selectedCount: number;
  selectedAllExcluded: boolean;
  bottomOffset: number;
  onClearSemester: () => void;
  onToggleInclusion: () => void;
  onDeleteSelected: () => void;
}) {
  const { colorScheme } = usePrismTheme();

  return (
    <View style={[styles.batchBarHost, { bottom: bottomOffset }]}>
      <PrismCard
        radius={AppCorner.xl}
        shadow
        padding={10}
        fill={resolveSurfaceColor(colorScheme, "block")}
      >
        <View style={styles.batchBarRow}>
          {canClearSemester ? (
            <PrismButton
              label="清空学期"
              variant="destructive"
              size="section"
              onPress={onClearSemester}
            />
          ) : null}
          <PrismButton
            label={selectedAllExcluded ? "恢复计入" : "不计入成绩"}
            variant="tonal"
            size="section"
            disabled={!selectedCount}
            tintColor={
              selectedAllExcluded ? colorScheme.tertiary : colorScheme.primary
            }
            onPress={onToggleInclusion}
            style={styles.flexOne}
          />
          <PrismButton
            label={`删除 (${selectedCount})`}
            variant="filled"
            size="section"
            disabled={!selectedCount}
            tintColor={colorScheme.destructive}
            onPress={onDeleteSelected}
            style={styles.flexOne}
          />
        </View>
      </PrismCard>
    </View>
  );
}

export function GradeBatchActionBar(props: {
  canClearSemester: boolean;
  selectedCount: number;
  selectedAllExcluded: boolean;
  onClearSemester: () => void;
  onToggleInclusion: () => void;
  onDeleteSelected: () => void;
}) {
  const { floatingNavBar } = usePrismTheme();
  const bottomOffset = getDockBottomClearance(
    floatingNavBar,
    useSafeAreaInsets().bottom,
  );

  return (
    <ElevatedSurfaceTheme>
      <GradeBatchActionBarInner {...props} bottomOffset={bottomOffset} />
    </ElevatedSurfaceTheme>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  headerTabRoot: {
    paddingTop: 14,
  },
  headerSubpage: {
    paddingTop: 10,
  },
  backBtn: {
    marginBottom: 10,
    width: 36,
    height: 36,
    borderRadius: AppCorner.full,
    alignItems: "center",
    justifyContent: "center",
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  pageTitle: {
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  scalePill: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: AppCorner.full,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  scalePillText: {
    marginLeft: 5,
    fontSize: 11.5,
    fontWeight: "600",
  },
  pageSubtitle: {
    marginTop: 4,
  },
  yearScroll: {
    marginTop: 14,
  },
  yearScrollContent: {
    gap: 8,
    paddingRight: 8,
  },
  yearPill: {
    borderRadius: AppCorner.full,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  yearPillText: {
    fontSize: 12,
    fontWeight: "700",
  },
  addYearPill: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: AppCorner.full,
    borderWidth: 1,
    borderStyle: "dashed",
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  addYearText: {
    marginLeft: 3,
    fontSize: 12,
    fontWeight: "700",
  },
  yearHint: {
    marginTop: 6,
    fontSize: 10,
  },
  semOuter: {
    marginTop: 12,
  },
  semRow: {
    flexDirection: "row",
    gap: 4,
  },
  semItem: {
    flex: 1,
    alignItems: "center",
    borderRadius: 12,
    paddingVertical: 8,
  },
  semItemText: {
    fontSize: 11.5,
    fontWeight: "700",
  },
  summaryOuter: {
    marginTop: 14,
  },
  summaryInner: {
    paddingHorizontal: 18,
    paddingVertical: 16,
  },
  summaryTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  scopeTitle: {
    flex: 1,
    fontSize: 12,
    fontWeight: "600",
  },
  summaryTopActions: {
    flexDirection: "row",
    gap: 6,
  },
  miniPill: {
    borderRadius: AppCorner.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  miniPillRow: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: AppCorner.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  miniPillText: {
    fontSize: 11,
    fontWeight: "600",
  },
  kpiRow: {
    marginTop: 8,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
  },
  kpiNumbers: {
    flexDirection: "row",
    alignItems: "flex-end",
    columnGap: 20,
  },
  gpaValue: {
    fontSize: 40,
    fontWeight: "800",
    lineHeight: 44,
    fontVariant: ["tabular-nums"],
  },
  gpaCaption: {
    marginTop: 2,
    fontSize: 10.5,
  },
  avgCol: {
    paddingBottom: 2,
  },
  avgValue: {
    fontSize: 22,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  avgCaption: {
    fontSize: 10,
  },
  statsMetaRow: {
    marginTop: 10,
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: 14,
    rowGap: 4,
  },
  statsMetaText: {
    fontSize: 11,
  },
  statsMetaWarn: {
    fontSize: 11,
    fontWeight: "600",
  },
  alertPill: {
    marginTop: 6,
    alignSelf: "flex-start",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  alertPillText: {
    fontSize: 10.5,
    fontWeight: "600",
  },
  ruleRow: {
    marginTop: 14,
    flexDirection: "row",
    alignItems: "center",
  },
  ruleLabel: {
    marginRight: 8,
    fontSize: 11,
    fontWeight: "600",
  },
  ruleChipsScroll: {
    gap: 6,
    paddingRight: 4,
  },
  ruleChip: {
    borderRadius: AppCorner.full,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  addRuleChip: {
    borderRadius: AppCorner.full,
    borderWidth: 1,
    borderStyle: "dashed",
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  ruleChipText: {
    fontSize: 11,
    fontWeight: "600",
  },
  ruleHintText: {
    marginTop: 8,
    fontSize: 10,
  },
  summaryBottomActions: {
    marginTop: 12,
    flexDirection: "row",
    gap: 8,
  },
  overviewOuter: {
    marginTop: 14,
  },
  overviewGpa: {
    fontSize: 14,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  filterOuter: {
    marginTop: 14,
    marginBottom: 12,
  },
  filterInner: {
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  filterHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  filterScopeTitle: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: "700",
  },
  filterHeaderBtns: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  toolChip: {
    borderRadius: AppCorner.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  toolChipText: {
    fontSize: 10.5,
    fontWeight: "600",
  },
  searchSection: {
    marginTop: 10,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  searchInput: {
    marginLeft: 6,
    flex: 1,
    paddingVertical: 0,
    fontSize: 12.5,
  },
  filterChipsScroll: {
    marginTop: 8,
  },
  filterChipsContent: {
    gap: 6,
  },
  filterChip: {
    borderRadius: AppCorner.full,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  filterChipText: {
    fontSize: 10.5,
    fontWeight: "600",
  },
  selectHelperRow: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
  },
  selectHelperText: {
    flex: 1,
    fontSize: 10.5,
  },
  selectAllBtnText: {
    fontSize: 10.5,
    fontWeight: "600",
  },
  gradInner: {
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  gradTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  gradLeftPress: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  gradIconBox: {
    marginRight: 10,
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  gradTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  gradTitle: {
    fontSize: 13.5,
    fontWeight: "700",
  },
  gradReachedPill: {
    borderRadius: AppCorner.full,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  gradReachedText: {
    fontSize: 9.5,
    fontWeight: "700",
  },
  gradSub: {
    marginTop: 2,
    fontSize: 11,
  },
  gradActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  gradTargetBtn: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: AppCorner.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  gradTargetText: {
    marginLeft: 4,
    fontSize: 10.5,
    fontWeight: "600",
  },
  gradChevronBtn: {
    width: 28,
    height: 28,
    borderRadius: AppCorner.full,
    alignItems: "center",
    justifyContent: "center",
  },
  progressTouch: {
    marginTop: 10,
  },
  progressTrack: {
    height: 6,
    overflow: "hidden",
    borderRadius: AppCorner.full,
  },
  progressFill: {
    height: "100%",
    borderRadius: AppCorner.full,
  },
  emptyCardInner: {
    alignItems: "center",
  },
  emptyCardText: {
    marginTop: 8,
    fontSize: 12.5,
  },
  emptyClearBtn: {
    marginTop: 10,
  },
  batchBarHost: {
    position: "absolute",
    left: 16,
    right: 16,
  },
  batchBarRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
});
