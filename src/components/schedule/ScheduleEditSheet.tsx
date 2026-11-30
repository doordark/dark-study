import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import React, { Suspense, useCallback, useMemo, useState } from "react";
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";

import {
  PrismButton,
  PrismListGroup,
  PrismRow,
  PrismSheet,
} from "@/components/prism";
import {
  LazyCourseEditorPanel,
  LazyHolidayShiftModal,
} from "@/components/schedule/lazyScheduleModals";
import { useForegroundClock } from "@/hooks/useForegroundClock";
import { useScheduleTools } from "@/store/useScheduleTools";
import { useActiveSchedule, useStore } from "@/store/useStore";
import { rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import type { Course } from "@/types";
import { selectHaptic } from "@/utils/haptics";
import { countDistinctCourses, getSemesterStatus } from "@/utils/time";

export interface ScheduleEditSheetProps {
  visible: boolean;
  onClose: () => void;
}

/**
 * 底部导航「编辑」拦截半屏面板：
 * 整合添加课程、导入课表、节假日调休及切换/管理课表与学期入口，不离开当前页面即可完成操作。
 */
export function ScheduleEditSheet({ visible, onClose }: ScheduleEditSheetProps) {
  const { colorScheme, isDark } = usePrismTheme();
  const { height: winH } = useWindowDimensions();
  const sectionLabelSize = useScaledFont(13);

  const schedule = useActiveSchedule();
  const schedules = useStore((s) => s.schedules);
  const activeScheduleId = useStore((s) => s.activeScheduleId);
  const setActiveSchedule = useStore((s) => s.setActiveSchedule);
  const addCourse = useStore((s) => s.addCourse);
  const replaceActiveCourses = useStore((s) => s.replaceActiveCourses);
  const setHolidayUndo = useScheduleTools((s) => s.setHolidayUndo);

  const now = useForegroundClock();
  const semesterStatus = useMemo(
    () => getSemesterStatus(schedule, now),
    [schedule, now],
  );
  const currentWeek = semesterStatus.clampedWeek;
  const totalWeeks = semesterStatus.totalWeeks;

  const [editorOpen, setEditorOpen] = useState(false);
  const [editorToken, setEditorToken] = useState(0);
  const [holidayOpen, setHolidayOpen] = useState(false);

  const handleSaveCourse = useCallback(
    (draft: Omit<Course, "id"> & { id?: string }) => {
      try {
        addCourse(draft);
        setEditorOpen(false);
      } catch (error) {
        Alert.alert(
          "保存失败",
          error instanceof Error ? error.message : "课程数据无效",
        );
      }
    },
    [addCourse],
  );

  const handleApplyHolidayShift = useCallback(
    (nextCourses: Course[], summary: string) => {
      const prevCourses = schedule.courses.map((c) => ({
        ...c,
        weeks: [...c.weeks],
      }));
      replaceActiveCourses(nextCourses);
      setHolidayUndo({
        scheduleId: schedule.id,
        prevCourses,
        summary,
      });
      setHolidayOpen(false);
    },
    [replaceActiveCourses, schedule.courses, schedule.id, setHolidayUndo],
  );

  const makeLeadingIcon = (
    name: keyof typeof Ionicons.glyphMap,
    tint: string,
  ) => (
    <View
      style={[
        styles.iconChip,
        { backgroundColor: rgba(tint, isDark ? 0.2 : 0.12) },
      ]}
    >
      <Ionicons name={name} size={18} color={tint} />
    </View>
  );

  return (
    <>
      <PrismSheet visible={visible} onClose={onClose} title="编辑与管理">
        <View style={styles.content}>
          <PrismListGroup atTop>
            <PrismRow
              leading={makeLeadingIcon("add-circle-outline", colorScheme.primary)}
              title="添加课程"
              subtitle={`向「${schedule.name}」新增一门课程`}
              chevron
              onPress={() => {
                selectHaptic();
                onClose();
                setEditorToken((t) => t + 1);
                setEditorOpen(true);
              }}
            />
            <PrismRow
              leading={makeLeadingIcon("sparkles-outline", colorScheme.tertiary)}
              title="导入课表 / 课程"
              subtitle="AI 识图、教务文件或文本粘贴快速导入"
              chevron
              onPress={() => {
                selectHaptic();
                onClose();
                router.push("/import");
              }}
            />
            <PrismRow
              leading={makeLeadingIcon(
                "swap-horizontal-outline",
                colorScheme.warning,
              )}
              title="节假日调休"
              subtitle="整日放假停课、调休补课或两日课程互换"
              chevron
              onPress={() => {
                selectHaptic();
                onClose();
                setHolidayOpen(true);
              }}
            />
          </PrismListGroup>

          <Text
            style={[
              styles.sectionLabel,
              {
                fontSize: sectionLabelSize,
                color: colorScheme.onSurfaceVariant,
              },
            ]}
          >
            切换当前课表
          </Text>

          <ScrollView
            style={{ maxHeight: winH * 0.26 }}
            showsVerticalScrollIndicator={false}
          >
            <PrismListGroup atTop>
              {schedules.map((item) => {
                const isActive = item.id === activeScheduleId;
                const distinctCount = countDistinctCourses(item.courses);
                return (
                  <PrismRow
                    key={item.id}
                    title={item.name}
                    subtitle={`${distinctCount} 门课${
                      item.courses.length !== distinctCount
                        ? `（${item.courses.length} 条安排）`
                        : ""
                    } · 共 ${item.totalWeeks} 周`}
                    selected={isActive}
                    onPress={() => {
                      setActiveSchedule(item.id);
                      onClose();
                    }}
                  />
                );
              })}
            </PrismListGroup>
          </ScrollView>

          <View style={styles.footer}>
            <PrismButton
              label="管理课表与学期"
              icon="calendar-outline"
              variant="tonal"
              size="md"
              fullWidth
              onPress={() => {
                onClose();
                router.push("/settings/schedule");
              }}
            />
          </View>
        </View>
      </PrismSheet>

      {editorOpen ? (
        <Suspense fallback={null}>
          <LazyCourseEditorPanel
            key={editorToken}
            visible
            periods={schedule.periods}
            currentWeek={currentWeek}
            totalWeeks={totalWeeks}
            onClose={() => setEditorOpen(false)}
            onSave={handleSaveCourse}
          />
        </Suspense>
      ) : null}

      {holidayOpen ? (
        <Suspense fallback={null}>
          <LazyHolidayShiftModal
            visible
            schedule={schedule}
            onClose={() => setHolidayOpen(false)}
            onApplyCourses={handleApplyHolidayShift}
          />
        </Suspense>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 16,
    paddingBottom: 6,
  },
  iconChip: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionLabel: {
    marginTop: 14,
    marginBottom: 6,
    marginLeft: 4,
    fontWeight: "600",
  },
  footer: {
    marginTop: 12,
  },
});
