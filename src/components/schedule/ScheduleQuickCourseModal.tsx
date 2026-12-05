import Ionicons from "@expo/vector-icons/Ionicons";
import React, { useMemo } from "react";
import { Platform, ScrollView, StyleSheet, Text, View } from "react-native";

import {
  prismAlert,
  PrismButton,
  PrismListGroup,
  PrismRow,
  PrismSheet,
} from "@/components/prism";
import { WEEKDAY_LABELS } from "@/constants/palette";
import {
  openCourseAlarm,
  openCourseCalendar,
} from "@/services/systemCourseReminders";
import { useSettings } from "@/store/useSettings";
import { useStudyProgress } from "@/store/useStudyProgress";
import { rgba } from "@/theme/hct";
import { beginOverlayRouteHandoff } from "@/theme/navigationMotion";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import type { Course, Schedule } from "@/types";
import { upcomingWidgetCourses } from "@/utils/courseWidget";
import {
  computeAttendanceSummary,
  courseIdentityKey,
  getCourseSlotsByKey,
} from "@/utils/studyProgress";

export interface ScheduleQuickCourseModalProps {
  visible?: boolean;
  course: Course;
  schedule: Schedule;
  onClose: () => void;
  onExited?: () => void;
  onOpenStudy: (course: Course, tab: "focus" | "attendance") => void;
  onOpenExceptionEdit: (course: Course) => void;
  onDuplicateCourse: (draft: Partial<Omit<Course, "id">>) => void;
  onOpenAddTask: (course: Course) => void;
  onOpenFullEdit: (course: Course) => void;
}

export function ScheduleQuickCourseModal({
  visible = true,
  course,
  schedule,
  onClose,
  onExited,
  onOpenStudy,
  onOpenExceptionEdit,
  onDuplicateCourse,
  onOpenAddTask,
  onOpenFullEdit,
}: ScheduleQuickCourseModalProps) {
  const { colorScheme } = usePrismTheme();
  const metaSize = useScaledFont(13);
  const badgeSize = useScaledFont(11);
  const attendanceByCourse = useStudyProgress((s) => s.attendanceByCourse);
  const customAbsenceLimits = useStudyProgress((s) => s.customAbsenceLimits);

  const attendance = useMemo(() => {
    const key = courseIdentityKey(course);
    const slots = getCourseSlotsByKey(schedule, key);
    return computeAttendanceSummary(
      slots.length ? slots : course,
      attendanceByCourse[key],
      customAbsenceLimits[key],
    );
  }, [course, schedule, attendanceByCourse, customAbsenceLimits]);

  /** 快速将某门课的下一次上课推送到系统闹钟或系统日历（Android） */
  const pushSystemReminder = async (kind: "alarm" | "calendar") => {
    beginOverlayRouteHandoff();
    onClose();
    const nextOcc = upcomingWidgetCourses(
      { ...schedule, courses: [course] },
      new Date(),
    ).find((occ) => occ.start > Date.now());
    if (!nextOcc) {
      prismAlert("暂无待上课时", "这门课本学期已没有后续上课安排。");
      return;
    }
    const reminderMinutes = useSettings.getState().reminderMinutes;
    try {
      if (kind === "alarm") {
        await openCourseAlarm(nextOcc, reminderMinutes);
      } else {
        await openCourseCalendar(nextOcc, reminderMinutes);
      }
    } catch (error) {
      prismAlert(
        kind === "alarm" ? "无法设置系统闹钟" : "无法打开系统日历",
        error instanceof Error ? error.message : "请检查系统应用与权限后重试",
      );
    }
  };

  const periodText =
    course.endPeriod !== course.startPeriod
      ? `第${course.startPeriod}–${course.endPeriod}节`
      : `第${course.startPeriod}节`;

  const riskIsDanger = attendance.riskLevel === "danger";
  const riskBadgeBg = riskIsDanger
    ? colorScheme.errorContainer
    : colorScheme.warningContainer;
  const riskBadgeFg = riskIsDanger
    ? colorScheme.onErrorContainer
    : colorScheme.onWarningContainer;

  const renderIcon = (
    name: keyof typeof Ionicons.glyphMap,
    tint: string,
  ) => (
    <View
      style={[
        styles.iconBadge,
        { backgroundColor: rgba(tint, 0.14) },
      ]}
    >
      <Ionicons name={name} size={18} color={tint} />
    </View>
  );

  return (
    <PrismSheet visible={visible} onClose={onClose} onExited={onExited} title={course.name}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        <View style={styles.metaRow}>
          <Text
            numberOfLines={1}
            style={[
              styles.metaText,
              { fontSize: metaSize, color: colorScheme.onSurfaceVariant },
            ]}
          >
            {WEEKDAY_LABELS[course.weekday - 1]} · {periodText}
            {course.classroom ? ` · ${course.classroom}` : ""}
          </Text>
          {attendance.riskLevel !== "safe" ? (
            <View
              style={[
                styles.riskBadge,
                { backgroundColor: riskBadgeBg },
              ]}
            >
              <Text
                style={[
                  styles.riskBadgeText,
                  { fontSize: badgeSize, color: riskBadgeFg },
                ]}
              >
                {riskIsDanger
                  ? `缺勤红线 ${attendance.absent}/${attendance.redline}`
                  : "缺勤预警 · 剩1次"}
              </Text>
            </View>
          ) : null}
        </View>

        <PrismListGroup atTop separatorInset={56}>
          <PrismRow
            leading={renderIcon("timer-outline", colorScheme.success)}
            title="学科专注 / 考勤打卡"
            value={
              attendance.riskLevel !== "safe"
                ? riskIsDanger
                  ? "已触红线"
                  : "注意考勤"
                : undefined
            }
            chevron
            onPress={() => {
              const preferAttendance = attendance.riskLevel !== "safe";
              beginOverlayRouteHandoff();
              onClose();
              onOpenStudy(
                course,
                preferAttendance ? "attendance" : "focus",
              );
            }}
          />
          <PrismRow
            leading={renderIcon("swap-horizontal", colorScheme.primary)}
            title="临时调课 / 停课 / 补课"
            chevron
            onPress={() => {
              beginOverlayRouteHandoff();
              onClose();
              onOpenExceptionEdit(course);
            }}
          />
          <PrismRow
            leading={renderIcon("copy-outline", colorScheme.tertiary)}
            title="复制到其他时段"
            chevron
            onPress={() => {
              beginOverlayRouteHandoff();
              onClose();
              onDuplicateCourse({
                name: course.name,
                teacher: course.teacher,
                classroom: course.classroom,
                color: course.color,
                weeks: [...course.weeks],
                credits: course.credits,
                note: course.note,
                weekday: course.weekday,
                startPeriod: course.startPeriod,
                endPeriod: course.endPeriod,
                startTime: course.startTime,
                endTime: course.endTime,
              });
            }}
          />
          <PrismRow
            leading={renderIcon("checkbox-outline", colorScheme.destructive)}
            title="添加作业 / 考试"
            chevron
            onPress={() => {
              beginOverlayRouteHandoff();
              onClose();
              onOpenAddTask(course);
            }}
          />
          <PrismRow
            leading={renderIcon("create-outline", colorScheme.onSurfaceVariant)}
            title="编辑完整信息 / 删除"
            chevron
            onPress={() => {
              beginOverlayRouteHandoff();
              onClose();
              onOpenFullEdit(course);
            }}
          />
        </PrismListGroup>

        {Platform.OS === "android" ? (
          <View style={styles.systemRow}>
            <PrismButton
              label="加手机闹钟"
              icon="alarm-outline"
              variant="tonal"
              size="md"
              tintColor={colorScheme.warning}
              onPress={() => void pushSystemReminder("alarm")}
              style={styles.systemBtn}
            />
            <PrismButton
              label="加系统日历"
              icon="calendar-outline"
              variant="tonal"
              size="md"
              tintColor={colorScheme.success}
              onPress={() => void pushSystemReminder("calendar")}
              style={styles.systemBtn}
            />
          </View>
        ) : null}
      </ScrollView>
    </PrismSheet>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: 4,
    marginBottom: 12,
  },
  metaText: {
    flex: 1,
  },
  riskBadge: {
    borderRadius: AppCorner.full,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  riskBadgeText: {
    fontWeight: "700",
  },
  iconBadge: {
    width: 32,
    height: 32,
    borderRadius: AppCorner.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  systemRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 12,
  },
  systemBtn: {
    flex: 1,
  },
});
