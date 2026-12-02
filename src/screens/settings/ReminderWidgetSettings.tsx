import React, { Suspense } from "react";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";

import { CourseReminderSettings } from "@/components/CourseReminderSettings";

import { SettingsCategoryFallback, useCardEnter } from "./SettingsShared";

const LazyCourseWidgetSettings = React.lazy(() =>
  import("@/components/CourseWidgetSettings").then((m) => ({
    default: m.CourseWidgetSettings,
  })),
);

export function ReminderWidgetSettings() {
  const enter0 = useCardEnter(0);
  const enter1 = useCardEnter(50);

  return (
    <View style={styles.root}>
      <Animated.View entering={enter0}>
        <CourseReminderSettings />
      </Animated.View>
      <Animated.View entering={enter1}>
        <Suspense
          fallback={<SettingsCategoryFallback label="加载桌面小组件设置…" />}
        >
          <LazyCourseWidgetSettings />
        </Suspense>
      </Animated.View>
    </View>
  );
}

export default ReminderWidgetSettings;

const styles = StyleSheet.create({
  root: {
    gap: 14,
  },
});
