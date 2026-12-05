import { useSheetPresence } from "@/components/prism/PrismSheet";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import React, { Suspense, useState } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";

import {
  prismAlert,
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
import {
  commitHolidayShift,
  recordManualCourseChange,
} from "@/services/assistantSchedule";
import { useActiveSchedule, useStore } from "@/store/useStore";
import { rgba } from "@/theme/hct";
import { beginOverlayRouteHandoff, handoffOverlayToRoute } from "@/theme/navigationMotion";
import { usePrismTheme, useScaledFont, type PrismThemeValue } from "@/theme/PrismThemeProvider";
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
  const [editorOpen, setEditorOpen] = useState(false);
  const editorOpenSheet = useSheetPresence(editorOpen);
  const [editorToken, setEditorToken] = useState(0);
  const [holidayOpen, setHolidayOpen] = useState(false);
  const holidayOpenSheet = useSheetPresence(holidayOpen);

  return (
    <>
      <PrismSheet inline visible={visible} onClose={onClose} title="编辑与管理">
        <ScheduleEditSheetContent
          colorScheme={colorScheme}
          isDark={isDark}
          onClose={onClose}
          onOpenEditor={() => {
            setEditorToken((token) => token + 1);
            setEditorOpen(true);
          }}
          onOpenHoliday={() => setHolidayOpen(true)}
        />
      </PrismSheet>
      {editorOpenSheet.present || holidayOpenSheet.present ? (
        <ScheduleEditDialogs
          editorOpen={editorOpen}
          editorOpenSheet={editorOpenSheet}
          editorToken={editorToken}
          holidayOpen={holidayOpen}
          holidayOpenSheet={holidayOpenSheet}
          onCloseEditor={() => setEditorOpen(false)}
          onCloseHoliday={() => setHolidayOpen(false)}
        />
      ) : null}
    </>
  );
}

interface ScheduleEditSheetContentProps extends Pick<PrismThemeValue, "colorScheme" | "isDark"> {
  onClose: () => void;
  onOpenEditor: () => void;
  onOpenHoliday: () => void;
}

function ScheduleEditSheetContent({
  colorScheme,
  isDark,
  onClose,
  onOpenEditor,
  onOpenHoliday,
}: ScheduleEditSheetContentProps) {
  const { height: winH } = useWindowDimensions();
  const sectionLabelSize = useScaledFont(13);

  const schedules = useStore((s) => s.schedules);
  const activeScheduleId = useStore((s) => s.activeScheduleId);
  const setActiveSchedule = useStore((s) => s.setActiveSchedule);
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
    <View style={styles.content}>
      <PrismListGroup atTop>
        <PrismRow
          leading={makeLeadingIcon("add-circle-outline", colorScheme.primary)}
          title="添加课程"
          chevron
          onPress={() => {
            selectHaptic();
            beginOverlayRouteHandoff();
            onClose();
            onOpenEditor();
          }}
        />
        <PrismRow
          leading={makeLeadingIcon("sparkles-outline", colorScheme.tertiary)}
          title="导入课表"
          chevron
          onPress={() => {
            selectHaptic();
            handoffOverlayToRoute(onClose, () => router.push("/import"));
          }}
        />
        <PrismRow
          leading={makeLeadingIcon(
            "swap-horizontal-outline",
            colorScheme.warning,
          )}
          title="节假日调休"
          chevron
          onPress={() => {
            selectHaptic();
            beginOverlayRouteHandoff();
            onClose();
            onOpenHoliday();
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
            handoffOverlayToRoute(onClose, () => router.push("/settings/schedule"));
          }}
        />
      </View>
    </View>
  );
}

function ScheduleEditDialogs({
  editorOpen,
  editorOpenSheet,
  editorToken,
  holidayOpen,
  holidayOpenSheet,
  onCloseEditor,
  onCloseHoliday,
}: {
  editorOpen: boolean;
  editorOpenSheet: ReturnType<typeof useSheetPresence>;
  editorToken: number;
  holidayOpen: boolean;
  holidayOpenSheet: ReturnType<typeof useSheetPresence>;
  onCloseEditor: () => void;
  onCloseHoliday: () => void;
}) {
  const schedule = useActiveSchedule();
  const addCourse = useStore((s) => s.addCourse);
  const now = useForegroundClock(30_000, editorOpen);
  const { clampedWeek, totalWeeks } = getSemesterStatus(schedule, now);

  const handleSaveCourse = (draft: Omit<Course, "id"> & { id?: string }, _targetWeeks?: number[], additionalWeekdays?: number[]) => {
    try {
      const scheduleBefore = schedule;
      addCourse(draft, additionalWeekdays);
      recordManualCourseChange(scheduleBefore, `添加课程 · ${draft.name}`);
      onCloseEditor();
    } catch (error) {
      prismAlert(
        "保存失败",
        error instanceof Error ? error.message : "课程数据无效",
      );
    }
  };

  const handleApplyHolidayShift = (nextCourses: Course[], summary: string) => {
    commitHolidayShift(schedule, nextCourses, summary);
    onCloseHoliday();
  };

  return (
    <>
      {editorOpenSheet.present ? (
        <Suspense fallback={null}>
          <LazyCourseEditorPanel
            key={editorToken}
            visible={editorOpen}
            onExited={editorOpenSheet.onExited}
            periods={schedule.periods}
            currentWeek={clampedWeek}
            totalWeeks={totalWeeks}
            exceptionSchedule={schedule}
            onClose={onCloseEditor}
            onSave={handleSaveCourse}
          />
        </Suspense>
      ) : null}

      {holidayOpenSheet.present ? (
        <Suspense fallback={null}>
          <LazyHolidayShiftModal
            visible={holidayOpen}
            onExited={holidayOpenSheet.onExited}
            schedule={schedule}
            onClose={onCloseHoliday}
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
