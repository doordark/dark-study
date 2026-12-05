import { router } from "expo-router";
import React from "react";
import { ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";

import {
  PrismButton,
  PrismListGroup,
  PrismRow,
  PrismSheet,
} from "@/components/prism";
import { useStore } from "@/store/useStore";
import { handoffOverlayToRoute } from "@/theme/navigationMotion";
import { countDistinctCourses } from "@/utils/time";

export interface ScheduleSwitcherModalProps {
  visible?: boolean;
  onClose: () => void;
  onExited?: () => void;
}

export function ScheduleSwitcherModal({
  visible = true,
  onClose,
  onExited,
}: ScheduleSwitcherModalProps) {
  const schedules = useStore((s) => s.schedules);
  const activeScheduleId = useStore((s) => s.activeScheduleId);
  const setActiveSchedule = useStore((s) => s.setActiveSchedule);
  const { height: winH } = useWindowDimensions();

  return (
    <PrismSheet visible={visible} onClose={onClose} onExited={onExited} title="切换课程表">
      <View style={styles.content}>
        <ScrollView
          style={{ maxHeight: winH * 0.48 }}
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
            label="管理课程表"
            variant="tonal"
            size="md"
            fullWidth
            onPress={() => {
              handoffOverlayToRoute(onClose, () => router.push("/settings/schedule"));
            }}
          />
        </View>
      </View>
    </PrismSheet>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 16,
    paddingBottom: 6,
  },
  footer: {
    marginTop: 14,
  },
});
