import { router } from "expo-router";
import React, { Suspense, useCallback, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, View, useWindowDimensions, type ListRenderItemInfo } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Backdrop } from "@/components/Backdrop";
import { GradeRowCard } from "@/components/grades/GradeRowCard";
import {
  GradeBatchActionBar,
  GradeListEmptyCard,
  GradesHeaderSection,
  GraduationCollapsedCard,
  type FilterKey,
  type GradeOverviewRow,
  type SemTab,
  type SortKey,
} from "@/components/grades/GradesHeaderSection";
import { getDockBottomClearance, prismAlert, PrismCard } from "@/components/prism";
import { useSheetPresence } from "@/components/prism/PrismSheet";
import {
  runTextImportTask,
  startMediaImport,
  type ImportFrom,
} from "@/services/importRunner";
import { useSettings } from "@/store/useSettings";
import { useActiveSchedule, useStore } from "@/store/useStore";
import { beginOverlayRouteHandoff } from "@/theme/navigationMotion";
import { usePrismTheme } from "@/theme/PrismThemeProvider";
import { AppCorner, getListInsets, PrismSpacing } from "@/theme/prismTokens";
import type {
  CustomGpaScaleConfig,
  GpaScaleId,
  GradeRecord,
  GradeRetakePolicy,
  GradeRule,
  GradeYear,
  SemesterKind,
} from "@/types";
import {
  calcGradeStats,
  computeGraduationProgress,
  GRADE_SEMESTERS,
  isGradeIncluded,
  resolveEffectiveGrades,
  resolveGradeGpa,
  resolveRuleGpaScale,
  semesterLabel,
} from "@/utils/grades";
import { selectHaptic } from "@/utils/haptics";

const LazyGradeEditorPanel = React.lazy(() => import("@/components/GradeEditorPanel").then((m) => ({ default: m.GradeEditorPanel })));
const LazyGradeRuleEditor = React.lazy(() => import("@/components/GradeEditorPanel").then((m) => ({ default: m.GradeRuleEditor })));
const LazyGradeYearEditor = React.lazy(() => import("@/components/GradeEditorPanel").then((m) => ({ default: m.GradeYearEditor })));
const LazyGradeAnalyticsCard = React.lazy(() => import("@/components/GradeAnalyticsCard").then((m) => ({ default: m.GradeAnalyticsCard })));
const LazyGradeProjection = React.lazy(() => import("@/components/GradeProjection").then((m) => ({ default: m.GradeProjection })));
const LazyPasteImportModal = React.lazy(() => import("@/components/PasteImportModal").then((m) => ({ default: m.PasteImportModal })));
const LazyGraduationProgressCard = React.lazy(() => import("@/components/GraduationProgressCard").then((m) => ({ default: m.GraduationProgressCard })));
const LazyScheduleGradeImportModal = React.lazy(() => import("@/components/grades/ScheduleGradeImportModal"));
const LazyGradeImportSheetModal = React.lazy(() => import("@/components/grades/GradePickersModal").then((m) => ({ default: m.GradeImportSheetModal })));

function CardSuspenseFallback() {
  const { colorScheme } = usePrismTheme();
  return (
    <PrismCard radius={AppCorner.listGroup} padding={24} contentStyle={{ alignItems: "center", justifyContent: "center" }}>
      <ActivityIndicator size="small" color={colorScheme.primary} />
    </PrismCard>
  );
}

export function GradesScreen({ inTabBar = false }: { inTabBar?: boolean } = {}) {
  const { floatingNavBar } = usePrismTheme();
  const { width } = useWindowDimensions();
  const { margin } = getListInsets(width);
  const { bottom } = useSafeAreaInsets();
  const bottomClearance = inTabBar ? getDockBottomClearance(floatingNavBar, bottom) : bottom;
  const grades = useStore((s) => s.grades);
  const gradeYears = useStore((s) => s.gradeYears);
  const activeGradeYearId = useStore((s) => s.activeGradeYearId);
  const gradeTypes = useStore((s) => s.gradeTypes);
  const gradeRules = useStore((s) => s.gradeRules);
  const activeGradeRuleId = useStore((s) => s.activeGradeRuleId);
  const activeGradeSemester = useStore((s) => s.activeGradeSemester);
  const setActiveGradeRule = useStore((s) => s.setActiveGradeRule);
  const setActiveGradeSemester = useStore((s) => s.setActiveGradeSemester);
  const setActiveGradeYear = useStore((s) => s.setActiveGradeYear);
  const addGradeYear = useStore((s) => s.addGradeYear);
  const updateGradeYear = useStore((s) => s.updateGradeYear);
  const removeGradeYear = useStore((s) => s.removeGradeYear);
  const addGrade = useStore((s) => s.addGrade);
  const updateGrade = useStore((s) => s.updateGrade);
  const removeGrade = useStore((s) => s.removeGrade);
  const removeGrades = useStore((s) => s.removeGrades);
  const addGradeRule = useStore((s) => s.addGradeRule);
  const updateGradeRule = useStore((s) => s.updateGradeRule);
  const removeGradeRule = useStore((s) => s.removeGradeRule);
  const gpaScale = useSettings((s) => s.gpaScale);
  const graduationCreditTargets = useSettings(
    (s) => s.graduationCreditTargets,
  );
  const activeSchedule = useActiveSchedule();

  const [yearScope, setYearScope] = useState<string>("all");
  const [semTab, setSemTab] = useState<SemTab>("all");
  const [editorVisible, setEditorVisible] = useState(false);
  const editorVisibleSheet = useSheetPresence(editorVisible);
  const [editingGrade, setEditingGrade] = useState<GradeRecord | undefined>();
  const [editorOpenToken, setEditorOpenToken] = useState(0);
  const [ruleVisible, setRuleVisible] = useState(false);
  const ruleVisibleSheet = useSheetPresence(ruleVisible);
  const [editingRule, setEditingRule] = useState<GradeRule | undefined>();
  const [ruleOpenToken, setRuleOpenToken] = useState(0);
  const [ruleDeleteMode, setRuleDeleteMode] = useState(false);
  const [yearVisible, setYearVisible] = useState(false);
  const yearVisibleSheet = useSheetPresence(yearVisible);
  const [editingYear, setEditingYear] = useState<GradeYear | undefined>();
  const [yearOpenToken, setYearOpenToken] = useState(0);
  const [importSheet, setImportSheet] = useState(false);
  const importSheetSheet = useSheetPresence(importSheet);
  const [pasteOpen, setPasteOpen] = useState(false);
  const pasteOpenSheet = useSheetPresence(pasteOpen);
  const [projectionOpen, setProjectionOpen] = useState(false);
  const projectionOpenSheet = useSheetPresence(projectionOpen);
  const [analyticsOpen, setAnalyticsOpen] = useState(false);
  const [graduationOpen, setGraduationOpen] = useState(false);
  const [scheduleImportOpen, setScheduleImportOpen] = useState(false);
  const scheduleImportOpenSheet = useSheetPresence(scheduleImportOpen);

  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortKey>("default");
  const [filterKey, setFilterKey] = useState<FilterKey>("all");

  const [importYearOverride, setImportYearOverride] = useState<string | null>(
    null,
  );
  const [importSemOverride, setImportSemOverride] =
    useState<SemesterKind | null>(null);

  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const activeRule =
    gradeRules.find((r) => r.id === activeGradeRuleId) ?? gradeRules[0];
  const resolvedScale = useMemo(
    () => resolveRuleGpaScale(activeRule, gpaScale),
    [activeRule, gpaScale],
  );

  const currentYear = gradeYears.find((y) => y.id === yearScope);
  const semScope: SemTab = currentYear ? semTab : "all";

  const yearNameById = useMemo(
    () => new Map(gradeYears.map((y) => [y.id, y.name])),
    [gradeYears],
  );
  const typeNameById = useMemo(
    () => new Map(gradeTypes.map((t) => [t.id, t.name])),
    [gradeTypes],
  );

  const yearName = (id: string) => yearNameById.get(id) ?? "未分学年";

  const scopedGrades = useMemo(
    () =>
      grades.filter(
        (g) =>
          (!currentYear || g.yearId === currentYear.id) &&
          (semScope === "all" || g.semester === semScope),
      ),
    [grades, currentYear, semScope],
  );

  const effectiveScope = useMemo(
    () => resolveEffectiveGrades(activeRule, scopedGrades, gradeYears, gpaScale),
    [activeRule, scopedGrades, gradeYears, gpaScale],
  );

  const stats = useMemo(
    () => calcGradeStats(activeRule, scopedGrades, gradeYears, gpaScale),
    [activeRule, scopedGrades, gradeYears, gpaScale],
  );

  const missingFilterEmpty =
    (filterKey === "missingCredit" && stats.missingCredit === 0) ||
    (filterKey === "missingGpa" && stats.missing === 0);
  const effectiveFilterKey: FilterKey = missingFilterEmpty ? "all" : filterKey;
  if (missingFilterEmpty) {
    setFilterKey("all");
  }

  const graduationSummary = useMemo(() => {
    if (graduationOpen) return null;
    const baseRule = activeRule
      ? { ...activeRule, excludedTypes: [], excludedCourseIds: [] }
      : undefined;
    return computeGraduationProgress(
      grades,
      gradeTypes,
      graduationCreditTargets,
      baseRule,
      gradeYears,
    );
  }, [
    graduationOpen,
    grades,
    gradeTypes,
    graduationCreditTargets,
    activeRule,
    gradeYears,
  ]);

  const visibleGrades = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = scopedGrades.filter((g) => {
      if (q && !g.name.toLowerCase().includes(q)) return false;
      if (effectiveFilterKey === "all") return true;
      if (effectiveFilterKey === "missingCredit") {
        return g.credit == null || g.credit <= 0;
      }
      if (effectiveFilterKey === "missingGpa") {
        const effGpa = resolveGradeGpa(g, resolvedScale.scale, resolvedScale.custom);
        return effGpa == null || !Number.isFinite(effGpa);
      }
      if (effectiveFilterKey === "excluded") {
        return (
          (activeRule != null && !isGradeIncluded(activeRule, g)) ||
          effectiveScope.overriddenIds.has(g.id)
        );
      }
      return g.type === effectiveFilterKey;
    });

    if (sortBy === "default") return filtered;
    const copy = [...filtered];
    copy.sort((a, b) => {
      const gpaA =
        resolveGradeGpa(a, resolvedScale.scale, resolvedScale.custom) ?? -1;
      const gpaB =
        resolveGradeGpa(b, resolvedScale.scale, resolvedScale.custom) ?? -1;
      if (sortBy === "gpa") return gpaB - gpaA;
      if (sortBy === "credit") return (b.credit ?? -1) - (a.credit ?? -1);
      const sa =
        a.scoreType === "numeric" && a.score.trim() ? Number(a.score) : -1;
      const sb =
        b.scoreType === "numeric" && b.score.trim() ? Number(b.score) : -1;
      if (sb !== sa) return sb - sa;
      return gpaB - gpaA;
    });
    return copy;
  }, [
    scopedGrades,
    searchQuery,
    effectiveFilterKey,
    sortBy,
    activeRule,
    effectiveScope,
    resolvedScale,
  ]);

  const defaultTargetYearId =
    currentYear?.id ??
    (gradeYears.some((y) => y.id === activeGradeYearId)
      ? activeGradeYearId
      : (gradeYears[0]?.id ?? ""));
  const defaultSemester: SemesterKind =
    semScope === "all" ? activeGradeSemester : semScope;
  const scheduleImportDefaultSemester: SemesterKind =
    semScope === "all" ? (activeSchedule.kind ?? defaultSemester) : semScope;

  const importYearId =
    importYearOverride && gradeYears.some((y) => y.id === importYearOverride)
      ? importYearOverride
      : defaultTargetYearId;
  const importSemester = importSemOverride ?? defaultSemester;
  const importYearName = yearName(importYearId);

  const switchYear = (id: string) => {
    setYearScope(id);
    setSemTab("all");
    setSelectMode(false);
    setSelectedIds([]);
    if (id !== "all") {
      setActiveGradeYear(id);
      setAnalyticsOpen(false);
    }
  };

  const switchSem = (next: SemTab) => {
    setSemTab(next);
    setSelectMode(false);
    setSelectedIds([]);
    if (next !== "all") setActiveGradeSemester(next);
  };

  const openImportSheet = () => {
    setImportYearOverride(defaultTargetYearId);
    setImportSemOverride(defaultSemester);
    setImportSheet(true);
  };

  const openScheduleImport = () => {
    beginOverlayRouteHandoff();
    setImportSheet(false);
    setScheduleImportOpen(true);
  };

  const openCreate = () => {
    setEditingGrade(undefined);
    setEditorOpenToken((n) => n + 1);
    setEditorVisible(true);
  };

  const openEdit = useCallback((grade: GradeRecord) => {
    setEditingGrade(grade);
    setEditorOpenToken((n) => n + 1);
    setEditorVisible(true);
  }, []);

  const openYear = (year?: GradeYear) => {
    setEditingYear(year);
    setYearOpenToken((n) => n + 1);
    setYearVisible(true);
  };

  const openRuleEditor = (rule?: GradeRule) => {
    setEditingRule(rule);
    setRuleOpenToken((n) => n + 1);
    setRuleVisible(true);
  };

  const submitGrade = (data: Omit<GradeRecord, "id"> & { id?: string }) => {
    if (data.id) {
      const { id, ...rest } = data;
      updateGrade(id, rest);
    } else {
      addGrade(data);
    }
    setEditorVisible(false);
  };

  const saveYear = (name: string) => {
    if (editingYear) {
      updateGradeYear(editingYear.id, name);
    } else {
      switchYear(addGradeYear(name));
    }
    setYearVisible(false);
  };

  const deleteYear = () => {
    if (!editingYear) return;
    removeGradeYear(editingYear.id);
    if (yearScope === editingYear.id) setYearScope("all");
  };

  const handleDeleteRule = (rule: GradeRule) => {
    if (gradeRules.length <= 1) {
      prismAlert("至少保留一条规则", "无法删除最后一条计算规则");
      setRuleDeleteMode(false);
      return;
    }
    prismAlert(
      "删除计算规则",
      `确定删除规则「${rule.name}」？不会删除你的成绩数据。`,
      [
        { text: "取消", style: "cancel" },
        {
          text: "删除",
          style: "destructive",
          onPress: () => {
            const nextCount = gradeRules.length - 1;
            removeGradeRule(rule.id);
            if (nextCount <= 1) setRuleDeleteMode(false);
          },
        },
      ],
    );
  };

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const allSelected =
    visibleGrades.length > 0 &&
    visibleGrades.every((g) => selectedSet.has(g.id));
  const selectedGrades = useMemo(
    () => scopedGrades.filter((g) => selectedSet.has(g.id)),
    [scopedGrades, selectedSet],
  );
  const adjustableSelected = useMemo(
    () =>
      activeRule
        ? selectedGrades.filter(
            (g) => !activeRule.excludedTypes.includes(g.type),
          )
        : [],
    [activeRule, selectedGrades],
  );
  // 与 toggleSelectedInclusion 严格对齐，避免按钮文案与实际操作相反
  const selectedAllExcluded =
    activeRule != null &&
    adjustableSelected.length > 0 &&
    adjustableSelected.every((g) =>
      activeRule.excludedCourseIds.includes(g.id),
    );

  const toggleSelectMode = () => {
    setSelectedIds([]);
    setSelectMode((v) => !v);
  };

  const toggleSelect = useCallback(
    (id: string) =>
      setSelectedIds((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
      ),
    [],
  );

  const handleLongPressSelect = useCallback((id: string) => {
    setSelectMode(true);
    setSelectedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  }, []);

  const toggleSelectAll = () =>
    setSelectedIds(allSelected ? [] : visibleGrades.map((g) => g.id));

  const toggleSelectedInclusion = () => {
    if (!activeRule || !selectedGrades.length) return;
    if (!adjustableSelected.length) {
      prismAlert(
        "这些课程已按类型排除",
        "可在「编辑规则」里调整不计入的课程类型",
      );
      return;
    }
    const adjustableIds = new Set(adjustableSelected.map((g) => g.id));
    updateGradeRule(activeRule.id, {
      excludedCourseIds: selectedAllExcluded
        ? activeRule.excludedCourseIds.filter((id) => !adjustableIds.has(id))
        : [...new Set([...activeRule.excludedCourseIds, ...adjustableIds])],
    });
  };

  const deleteSelected = () => {
    if (!selectedIds.length) return;
    prismAlert(
      "删除所选成绩",
      `将删除 ${selectedIds.length} 门成绩，删除后不可恢复。`,
      [
        { text: "取消", style: "cancel" },
        {
          text: "删除",
          style: "destructive",
          onPress: () => {
            removeGrades(selectedIds);
            setSelectedIds([]);
            setSelectMode(false);
          },
        },
      ],
    );
  };

  const clearSemester = () => {
    if (!currentYear || semScope === "all") return;
    const ids = scopedGrades.map((g) => g.id);
    if (!ids.length) return;
    prismAlert(
      "清空本学期成绩",
      `将删除「${currentYear.name} · ${semesterLabel(semScope)}」的全部 ${ids.length} 门成绩，此操作不可恢复。`,
      [
        { text: "取消", style: "cancel" },
        {
          text: "清空",
          style: "destructive",
          onPress: () => {
            removeGrades(ids);
            setSelectedIds([]);
            setSelectMode(false);
          },
        },
      ],
    );
  };

  const saveRule = (data: {
    name: string;
    excludedTypes: string[];
    retakePolicy: GradeRetakePolicy;
    gpaScale: GpaScaleId;
    customGpaScale?: CustomGpaScaleConfig;
    clearManual: boolean;
  }) => {
    if (editingRule) {
      updateGradeRule(editingRule.id, {
        name: data.name,
        excludedTypes: data.excludedTypes,
        retakePolicy: data.retakePolicy,
        gpaScale: data.gpaScale,
        customGpaScale: data.customGpaScale,
        ...(data.clearManual ? { excludedCourseIds: [] } : {}),
      });
    } else {
      const id = addGradeRule(data.name);
      updateGradeRule(id, {
        excludedTypes: data.excludedTypes,
        retakePolicy: data.retakePolicy,
        gpaScale: data.gpaScale,
        customGpaScale: data.customGpaScale,
      });
    }
    setRuleVisible(false);
  };

  const startGradeImport = (from: ImportFrom) => {
    beginOverlayRouteHandoff();
    setImportSheet(false);
    setActiveGradeYear(importYearId);
    setActiveGradeSemester(importSemester);
    if (from === "paste") {
      setPasteOpen(true);
      return;
    }
    void startMediaImport("grades", from, {
      yearId: importYearId,
      yearName: importYearName,
      semester: importSemester,
    });
  };

  const cycleSort = () => {
    const order: SortKey[] = ["default", "gpa", "score", "credit"];
    setSortBy(order[(order.indexOf(sortBy) + 1) % order.length]);
  };

  const scopeLabel = currentYear
    ? semScope === "all"
      ? `${currentYear.name} · 学年总成绩`
      : `${currentYear.name} · ${semesterLabel(semScope)}`
    : "全部学年总成绩";

  const overviewRows: GradeOverviewRow[] = currentYear
    ? GRADE_SEMESTERS.map((s) => ({
        key: s.kind,
        label: s.label,
        stats: calcGradeStats(
          activeRule,
          grades.filter(
            (g) => g.yearId === currentYear.id && g.semester === s.kind,
          ),
          gradeYears,
          gpaScale,
        ),
        onPress: () => switchSem(s.kind),
      }))
    : gradeYears.map((y) => ({
        key: y.id,
        label: y.name,
        stats: calcGradeStats(
          activeRule,
          grades.filter((g) => g.yearId === y.id),
          gradeYears,
          gpaScale,
        ),
        onPress: () => switchYear(y.id),
      }));

  const overviewTitle = currentYear ? "各学期绩点" : "各学年绩点";

  const keyExtractor = useCallback((item: GradeRecord) => item.id, []);

  const renderGradeItem = useCallback(
    ({ item: g, index }: ListRenderItemInfo<GradeRecord>) => {
      const ruleIncluded =
        activeRule != null ? isGradeIncluded(activeRule, g) : true;
      const isOverridden =
        ruleIncluded && effectiveScope.overriddenIds.has(g.id);
      const included = ruleIncluded && !isOverridden;
      const termLabel = !currentYear
        ? `${yearNameById.get(g.yearId) ?? "未分学年"} · ${semesterLabel(g.semester)}`
        : semScope === "all"
          ? semesterLabel(g.semester)
          : null;
      const displayGpa = resolveGradeGpa(
        g,
        resolvedScale.scale,
        resolvedScale.custom,
      );

      return (
        <GradeRowCard
          grade={g}
          displayGpa={displayGpa}
          typeLabel={typeNameById.get(g.type) ?? "未分类"}
          termLabel={termLabel}
          included={included}
          isOverridden={isOverridden}
          selectMode={selectMode}
          selected={selectedSet.has(g.id)}
          isFirst={index === 0}
          isLast={index === visibleGrades.length - 1}
          onPressEdit={openEdit}
          onToggleSelect={toggleSelect}
          onLongPressSelect={handleLongPressSelect}
        />
      );
    },
    [
      activeRule,
      effectiveScope,
      currentYear,
      semScope,
      yearNameById,
      typeNameById,
      resolvedScale,
      selectMode,
      selectedSet,
      visibleGrades.length,
      openEdit,
      toggleSelect,
      handleLongPressSelect,
    ],
  );

  const analyticsSlot = (
    <Suspense fallback={<CardSuspenseFallback />}>
      <LazyGradeAnalyticsCard
        grades={grades}
        gradeYears={gradeYears}
        rule={activeRule}
        scale={gpaScale}
        onCollapse={() => setAnalyticsOpen(false)}
      />
    </Suspense>
  );

  const graduationSlot = graduationOpen ? (
    <Suspense fallback={<CardSuspenseFallback />}>
      <LazyGraduationProgressCard
        grades={grades}
        gradeTypes={gradeTypes}
        rule={activeRule}
        gradeYears={gradeYears}
        defaultExpanded
      />
    </Suspense>
  ) : (
    <GraduationCollapsedCard
      summary={graduationSummary}
      onExpand={() => setGraduationOpen(true)}
    />
  );

  const listHeader = (
    <GradesHeaderSection
      scaleMaxGpa={resolvedScale.maxGpa}
      canGoBack={inTabBar ? false : undefined}
      onBack={() => (router.canGoBack() ? router.back() : router.replace("/"))}
      gradeYears={gradeYears}
      yearScope={yearScope}
      currentYear={currentYear}
      semTab={semTab}
      semScope={semScope}
      scopeLabel={scopeLabel}
      onSwitchYear={switchYear}
      onSwitchSem={switchSem}
      onOpenYear={openYear}
      stats={stats}
      gradeRules={gradeRules}
      activeRule={activeRule}
      ruleDeleteMode={ruleDeleteMode}
      analyticsOpen={analyticsOpen}
      onSelectRule={setActiveGradeRule}
      onEditRule={openRuleEditor}
      onEnterRuleDeleteMode={() => {
        selectHaptic();
        setRuleDeleteMode(true);
      }}
      onExitRuleDeleteMode={() => setRuleDeleteMode(false)}
      onDeleteRule={handleDeleteRule}
      onOpenProjection={() => setProjectionOpen(true)}
      onOpenImportSheet={openImportSheet}
      onToggleAnalytics={() => setAnalyticsOpen((v) => !v)}
      analyticsSlot={analyticsSlot}
      graduationSlot={graduationSlot}
      overviewTitle={overviewTitle}
      overviewRows={overviewRows}
      scopedCount={scopedGrades.length}
      gradeTypes={gradeTypes}
      sortBy={sortBy}
      onCycleSort={cycleSort}
      selectMode={selectMode}
      onToggleSelectMode={toggleSelectMode}
      selectedCount={selectedIds.length}
      allSelected={allSelected}
      onToggleSelectAll={toggleSelectAll}
      searchQuery={searchQuery}
      onChangeSearchQuery={setSearchQuery}
      filterKey={effectiveFilterKey}
      onChangeFilterKey={setFilterKey}
    />
  );

  const listEmpty = (
    <GradeListEmptyCard
      hasScopedGrades={scopedGrades.length > 0}
      hasActiveFilter={effectiveFilterKey !== "all" || Boolean(searchQuery)}
      onClearFilter={() => {
        setFilterKey("all");
        setSearchQuery("");
      }}
    />
  );

  const listFooter = <View className="h-2" />;
  const ScreenBackground = inTabBar ? View : Backdrop;

  return (
    <View className="flex-1">
      <ScreenBackground style={{ flex: 1 }}>
        <FlatList
          style={{ flex: 1 }}
          data={visibleGrades}
          keyExtractor={keyExtractor}
          renderItem={renderGradeItem}
          ListHeaderComponent={listHeader}
          ListHeaderComponentStyle={{ marginBottom: PrismSpacing.mainTabSectionGap }}
          ListEmptyComponent={listEmpty}
          ListFooterComponent={listFooter}
          initialNumToRender={12}
          maxToRenderPerBatch={10}
          windowSize={5}
          // Android can drop rows when the tab or variable-height header is laid out again.
          removeClippedSubviews={false}
          overScrollMode="never"
          contentContainerStyle={{
            paddingHorizontal: margin,
            paddingBottom: bottomClearance + (selectMode ? 88 : 20),
          }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        />

        {/* 勾选模式底部悬浮操作条：课程很多时无需滑到底 */}
        {selectMode ? (
          <GradeBatchActionBar
            canClearSemester={semScope !== "all"}
            selectedCount={selectedIds.length}
            selectedAllExcluded={selectedAllExcluded}
            onClearSemester={clearSemester}
            onToggleInclusion={toggleSelectedInclusion}
            onDeleteSelected={deleteSelected}
          />
        ) : null}
      </ScreenBackground>

      {editorVisibleSheet.present ? (
        <Suspense fallback={null}>
          <LazyGradeEditorPanel
            key={`${editingGrade?.id ?? "new"}-${editorOpenToken}`}
            visible={editorVisible}
            grade={editingGrade}
            defaultYearId={defaultTargetYearId}
            defaultSemester={defaultSemester}
            activeRule={activeRule}
            onClose={() => setEditorVisible(false)}
            onExited={editorVisibleSheet.onExited}
            onSave={submitGrade}
            onDelete={removeGrade}
          />
        </Suspense>
      ) : null}

      {yearVisibleSheet.present ? (
        <Suspense fallback={null}>
          <LazyGradeYearEditor
            key={`${editingYear?.id ?? "new"}-${yearOpenToken}`}
            visible={yearVisible}
            year={editingYear}
            canDelete={gradeYears.length > 1}
            gradeCount={
              editingYear
                ? grades.filter((g) => g.yearId === editingYear.id).length
                : 0
            }
            onClose={() => setYearVisible(false)}
            onExited={yearVisibleSheet.onExited}
            onSave={saveYear}
            onDelete={deleteYear}
          />
        </Suspense>
      ) : null}

      {ruleVisibleSheet.present ? (
        <Suspense fallback={null}>
          <LazyGradeRuleEditor
            key={`${editingRule?.id ?? "new-rule"}-${ruleOpenToken}`}
            visible={ruleVisible}
            rule={editingRule}
            canDelete={gradeRules.length > 1}
            fallbackScale={gpaScale}
            onClose={() => setRuleVisible(false)}
            onExited={ruleVisibleSheet.onExited}
            onSave={saveRule}
            onDelete={() => {
              if (editingRule) removeGradeRule(editingRule.id);
            }}
          />
        </Suspense>
      ) : null}

      {importSheetSheet.present ? (
        <Suspense fallback={null}>
          <LazyGradeImportSheetModal
            visible={importSheet}
            gradeYears={gradeYears}
            importYearId={importYearId}
            importSemester={importSemester}
            onSelectYear={setImportYearOverride}
            onSelectSemester={setImportSemOverride}
            onStartImport={startGradeImport}
            onOpenScheduleImport={openScheduleImport}
            onOpenCreate={() => {
              beginOverlayRouteHandoff();
              setImportSheet(false);
              openCreate();
            }}
            onClose={() => setImportSheet(false)}
            onExited={importSheetSheet.onExited}
          />
        </Suspense>
      ) : null}

      {pasteOpenSheet.present ? (
        <Suspense fallback={null}>
          <LazyPasteImportModal
            visible={pasteOpen}
            kind="grades"
            subtitle={`将归入「${importYearName} · ${semesterLabel(importSemester)}」（若文本自带学期会优先使用）`}
            onClose={() => setPasteOpen(false)}
            onExited={pasteOpenSheet.onExited}
            onSubmit={(text) =>
              void runTextImportTask("grades", text, {
                sourceLabel: "粘贴文本",
                yearId: importYearId,
                yearName: importYearName,
                semester: importSemester,
              })
            }
          />
        </Suspense>
      ) : null}

      {projectionOpenSheet.present ? (
        <Suspense fallback={null}>
          <LazyGradeProjection
            visible={projectionOpen}
            grades={scopedGrades}
            types={gradeTypes}
            rule={activeRule}
            scope={scopeLabel}
            onClose={() => setProjectionOpen(false)}
            onExited={projectionOpenSheet.onExited}
          />
        </Suspense>
      ) : null}

      {scheduleImportOpenSheet.present ? (
        <Suspense fallback={null}>
          <LazyScheduleGradeImportModal
            visible={scheduleImportOpen}
            defaultYearId={defaultTargetYearId}
            defaultSemester={scheduleImportDefaultSemester}
            onClose={() => setScheduleImportOpen(false)}
            onExited={scheduleImportOpenSheet.onExited}
          />
        </Suspense>
      ) : null}
    </View>
  );
}
