import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import React, { Suspense, useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Backdrop } from "@/components/Backdrop";
import {
  PrismCard,
  PrismLiquidGlass,
  getDockBottomClearance,
} from "@/components/prism";
import {
  LazyCourseSearchStatsModal,
  LazyCourseStudyModal,
  LazyCourseTaskSheet,
  LazyPeerCompareModal,
  LazyScheduleExportModal,
} from "@/components/schedule/lazyScheduleModals";
import { useForegroundClock } from "@/hooks/useForegroundClock";
import { usePeerSchedules } from "@/store/usePeerSchedules";
import { useActiveSchedule, useStore } from "@/store/useStore";
import { useStudyProgress } from "@/store/useStudyProgress";
import { rgba } from "@/theme/hct";
import {
  SurfaceScope,
  usePrismTheme,
  useScaledFont,
} from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import type { Course } from "@/types";
import { formatTaskCountdown, getUpcomingTasks } from "@/utils/courseTasks";
import { selectHaptic } from "@/utils/haptics";
import {
  getAttendanceRiskCourses,
  getTodayFocusMinutes,
} from "@/utils/studyProgress";
import { countDistinctCourses, getSemesterStatus } from "@/utils/time";

interface ToolTileDef {
  id: string;
  title: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
  tint: string;
  badgeText?: string;
  badgeTone?: "danger" | "primary" | "success";
  dotColor?: string;
  onPress: () => void;
}

function ToolTileCard({
  item,
  width,
  useGlass,
  isDark,
  titleSize,
  subSize,
}: {
  item: ToolTileDef;
  width: number;
  useGlass: boolean;
  isDark: boolean;
  titleSize: number;
  subSize: number;
}) {
  const { colorScheme } = usePrismTheme();
  const [pressed, setPressed] = useState(false);

  const badgeBg =
    item.badgeTone === "danger"
      ? colorScheme.destructive
      : item.badgeTone === "success"
        ? colorScheme.success
        : colorScheme.primary;
  const badgeFg =
    item.badgeTone === "danger"
      ? "#FFFFFF"
      : item.badgeTone === "success"
        ? colorScheme.onSuccess
        : colorScheme.onPrimary;

  const inner = (
    <View style={styles.tileInner}>
      <View style={styles.tileTopRow}>
        <View
          style={[
            styles.tileIconWrap,
            { backgroundColor: rgba(item.tint, isDark ? 0.22 : 0.14) },
          ]}
        >
          <Ionicons name={item.icon} size={20} color={item.tint} />
        </View>

        <View style={styles.tileRightMeta}>
          {item.dotColor ? (
            <View style={[styles.liveDot, { backgroundColor: item.dotColor }]} />
          ) : null}
          {item.badgeText ? (
            <View style={[styles.badgePill, { backgroundColor: badgeBg }]}>
              <Text style={[styles.badgeText, { color: badgeFg }]}>
                {item.badgeText}
              </Text>
            </View>
          ) : (
            <Ionicons
              name="chevron-forward"
              size={15}
              color={rgba(colorScheme.onSurfaceVariant, 0.72)}
            />
          )}
        </View>
      </View>

      <Text
        numberOfLines={1}
        style={[
          styles.tileTitle,
          { fontSize: titleSize, color: colorScheme.onSurface },
        ]}
      >
        {item.title}
      </Text>
      <Text
        numberOfLines={2}
        style={[
          styles.tileSub,
          { fontSize: subSize, color: colorScheme.onSurfaceVariant },
        ]}
      >
        {item.subtitle}
      </Text>
    </View>
  );

  if (useGlass) {
    return (
      <Pressable
        onPress={item.onPress}
        onPressIn={() => setPressed(true)}
        onPressOut={() => setPressed(false)}
        accessibilityRole="button"
        accessibilityLabel={item.title}
        style={[
          { width },
          pressed ? styles.tilePressed : null,
        ]}
      >
        <PrismLiquidGlass
          preset="regular"
          radius={AppCorner.listGroup}
          shadow="card"
          pressed={pressed}
          style={styles.tileGlass}
        >
          <SurfaceScope level="card">{inner}</SurfaceScope>
        </PrismLiquidGlass>
      </Pressable>
    );
  }

  return (
    <PrismCard
      radius={AppCorner.listGroup}
      shadow
      onPress={item.onPress}
      style={{ width }}
      contentStyle={styles.tileCardContent}
    >
      {inner}
    </PrismCard>
  );
}

/**
 * 「更多」工具页：
 * 以自适应矩形小卡片承载从课表主页迁移出的待办/考试、专注/考勤、空课对比、搜索与统计、导出与分享。
 */
export function MoreToolsScreen() {
  const { isDark, colorScheme, floatingNavBar, liquidGlassMode } =
    usePrismTheme();
  const useGlass = liquidGlassMode !== "none";
  const insets = useSafeAreaInsets();
  const { width: winW } = useWindowDimensions();
  const dockClearance = getDockBottomClearance(floatingNavBar, insets.bottom);

  const headerTitleSize = useScaledFont(26);
  const headerSubSize = useScaledFont(13);
  const tileTitleSize = useScaledFont(15.5);
  const tileSubSize = useScaledFont(12);

  const schedule = useActiveSchedule();
  const courseTasks = useStore((s) => s.courseTasks);
  const attendanceByCourse = useStudyProgress((s) => s.attendanceByCourse);
  const customAbsenceLimits = useStudyProgress((s) => s.customAbsenceLimits);
  const activeFocusSession = useStudyProgress((s) => s.activeFocusSession);
  const focusLogs = useStudyProgress((s) => s.focusLogs);
  const peerCount = usePeerSchedules((s) => s.peers.length);

  const now = useForegroundClock();
  const nowMs = Math.floor(now.getTime() / 60_000) * 60_000;
  const semesterStatus = useMemo(
    () => getSemesterStatus(schedule, now),
    [schedule, now],
  );
  const activeWeek = semesterStatus.clampedWeek;
  const totalWeeks = semesterStatus.totalWeeks;

  const [taskSheetOpen, setTaskSheetOpen] = useState(false);
  const [studyModalOpen, setStudyModalOpen] = useState(false);
  const [peerCompareOpen, setPeerCompareOpen] = useState(false);
  const [searchStatsOpen, setSearchStatsOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  const pendingTaskCount = useMemo(
    () => courseTasks.reduce((n, t) => n + (t.completedAt ? 0 : 1), 0),
    [courseTasks],
  );
  const topTask = useMemo(() => {
    const list = getUpcomingTasks(courseTasks, nowMs, 1);
    return list[0] ?? null;
  }, [courseTasks, nowMs]);

  const attendanceRiskCount = useMemo(
    () =>
      getAttendanceRiskCourses(
        schedule,
        attendanceByCourse,
        customAbsenceLimits,
      ).length,
    [schedule, attendanceByCourse, customAbsenceLimits],
  );
  const todayFocusMin = useMemo(
    () => getTodayFocusMinutes(focusLogs),
    [focusLogs],
  );
  const distinctCourseCount = useMemo(
    () => countDistinctCourses(schedule.courses),
    [schedule.courses],
  );

  const cardWidth = Math.max(140, Math.floor((winW - 32 - 12) / 2));

  const tools = useMemo<ToolTileDef[]>(() => {
    const taskSubtitle = topTask
      ? `${topTask.title} · ${formatTaskCountdown(topTask.dueAt, nowMs).label}`
      : pendingTaskCount > 0
        ? `共 ${pendingTaskCount} 项未完成任务`
        : "记录作业、复习计划与考试倒计时";

    const studySubtitle = activeFocusSession
      ? activeFocusSession.mode === "break"
        ? "短休计时进行中，点此继续"
        : "番茄专注进行中，点此查看"
      : todayFocusMin > 0
        ? `今日已专注 ${todayFocusMin} 分钟 · 考勤统计`
        : "课程番茄钟计时与出勤预警";

    return [
      {
        id: "tasks",
        title: "待办 / 考试",
        subtitle: taskSubtitle,
        icon: "checkbox-outline",
        tint: colorScheme.destructive,
        badgeText: pendingTaskCount > 0 ? String(pendingTaskCount) : undefined,
        badgeTone: "danger",
        onPress: () => {
          selectHaptic();
          setTaskSheetOpen(true);
        },
      },
      {
        id: "study",
        title: "专注 / 考勤",
        subtitle: studySubtitle,
        icon: "timer-outline",
        tint: colorScheme.success,
        dotColor: activeFocusSession
          ? activeFocusSession.running
            ? activeFocusSession.mode === "break"
              ? colorScheme.success
              : colorScheme.primary
            : colorScheme.warning
          : undefined,
        badgeText:
          attendanceRiskCount > 0 ? `${attendanceRiskCount} 预警` : undefined,
        badgeTone: "danger",
        onPress: () => {
          selectHaptic();
          setStudyModalOpen(true);
        },
      },
      {
        id: "peer",
        title: "空课对比",
        subtitle:
          peerCount > 0
            ? `已导入 ${peerCount} 位好友课表 · 一键找共同空闲`
            : "导入好友分享码，发现共同空课时间",
        icon: "people-outline",
        tint: colorScheme.primary,
        badgeText: peerCount > 0 ? `${peerCount}` : undefined,
        badgeTone: "primary",
        onPress: () => {
          selectHaptic();
          setPeerCompareOpen(true);
        },
      },
      {
        id: "search",
        title: "搜索与统计",
        subtitle: `共 ${distinctCourseCount} 门课程 · 学分分布与复盘`,
        icon: "search-outline",
        tint: colorScheme.primary,
        onPress: () => {
          selectHaptic();
          setSearchStatsOpen(true);
        },
      },
      {
        id: "export",
        title: "导出与分享",
        subtitle: "生成精美课表壁纸、ICS 日历或文本",
        icon: "share-outline",
        tint: colorScheme.tertiary,
        onPress: () => {
          selectHaptic();
          setExportOpen(true);
        },
      },
    ];
  }, [
    activeFocusSession,
    attendanceRiskCount,
    colorScheme.destructive,
    colorScheme.primary,
    colorScheme.success,
    colorScheme.tertiary,
    colorScheme.warning,
    distinctCourseCount,
    nowMs,
    peerCount,
    pendingTaskCount,
    todayFocusMin,
    topTask,
  ]);

  const handleSelectSearchCourse = (course: Course, targetWeek?: number) => {
    setSearchStatsOpen(false);
    const week =
      targetWeek && targetWeek >= 1 && targetWeek <= totalWeeks
        ? targetWeek
        : course.weeks[0]
          ? Math.min(Math.max(course.weeks[0], 1), totalWeeks)
          : activeWeek;
    router.navigate({
      pathname: "/",
      params: { courseId: course.id, week: String(week) },
    });
  };

  return (
    <View style={styles.root}>
      <Backdrop>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: dockClearance + 16 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.headerBlock}>
            <Text
              style={[
                styles.headerTitle,
                { fontSize: headerTitleSize, color: colorScheme.onSurface },
              ]}
            >
              更多
            </Text>
            <Text
              numberOfLines={1}
              style={[
                styles.headerSub,
                {
                  fontSize: headerSubSize,
                  color: colorScheme.onSurfaceVariant,
                },
              ]}
            >
              {schedule.name} · 第 {activeWeek} 周
            </Text>
          </View>

          <View style={styles.grid}>
            {tools.map((item) => (
              <ToolTileCard
                key={item.id}
                item={item}
                width={cardWidth}
                useGlass={useGlass}
                isDark={isDark}
                titleSize={tileTitleSize}
                subSize={tileSubSize}
              />
            ))}
          </View>
        </ScrollView>
      </Backdrop>

      {taskSheetOpen ? (
        <Suspense fallback={null}>
          <LazyCourseTaskSheet
            visible
            schedule={schedule}
            onClose={() => setTaskSheetOpen(false)}
          />
        </Suspense>
      ) : null}

      {studyModalOpen ? (
        <Suspense fallback={null}>
          <LazyCourseStudyModal
            visible
            course={null}
            schedule={schedule}
            isDark={isDark}
            initialTab="focus"
            onVisitFarm={() => router.push("/farm")}
            onClose={() => setStudyModalOpen(false)}
          />
        </Suspense>
      ) : null}

      {peerCompareOpen ? (
        <Suspense fallback={null}>
          <LazyPeerCompareModal
            visible
            schedule={schedule}
            currentWeek={activeWeek}
            isDark={isDark}
            onClose={() => setPeerCompareOpen(false)}
          />
        </Suspense>
      ) : null}

      {searchStatsOpen ? (
        <Suspense fallback={null}>
          <LazyCourseSearchStatsModal
            visible
            schedule={schedule}
            currentWeek={activeWeek}
            onClose={() => setSearchStatsOpen(false)}
            onSelectCourse={handleSelectSearchCourse}
          />
        </Suspense>
      ) : null}

      {exportOpen ? (
        <Suspense fallback={null}>
          <LazyScheduleExportModal
            visible
            schedule={schedule}
            currentWeek={activeWeek}
            isDark={isDark}
            onClose={() => setExportOpen(false)}
          />
        </Suspense>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  headerBlock: {
    marginBottom: 16,
  },
  headerTitle: {
    fontWeight: "800",
    lineHeight: 32,
  },
  headerSub: {
    marginTop: 4,
    fontWeight: "500",
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  tilePressed: {
    opacity: 0.86,
    transform: [{ scale: 0.98 }],
  },
  tileGlass: {
    padding: 14,
    minHeight: 122,
  },
  tileCardContent: {
    padding: 14,
    minHeight: 122,
  },
  tileInner: {
    flex: 1,
    justifyContent: "space-between",
  },
  tileTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  tileIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  tileRightMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  badgePill: {
    borderRadius: AppCorner.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  badgeText: {
    fontSize: 10.5,
    fontWeight: "700",
  },
  tileTitle: {
    fontWeight: "700",
    marginBottom: 4,
  },
  tileSub: {
    lineHeight: 17,
  },
});
