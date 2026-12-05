import { prismAlert, PrismButton, PrismListGroup, PrismRow, PrismSwitch } from "@/components/prism";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import * as Notifications from "expo-notifications";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking, Platform, StyleSheet, Text, View } from "react-native";

import { Collapse } from "@/components/Collapse";
import { PrismSegmentedControl } from "@/components/prism/PrismSegmentedControl";

import { SystemCourseReminders } from "@/components/SystemCourseReminders";
import {
  ensureReminderPermission,
  getCourseReminderSummary,
  prepareReminderChannel,
  sendTestCourseReminder,
  type CourseReminderSummary,
} from "@/services/courseReminders";
import { useSettings } from "@/store/useSettings";
import { useActiveSchedule } from "@/store/useStore";

let cachedSummary: CourseReminderSummary | null = null;
let cachedPermission: boolean | null = null;
let cachedExact: boolean | null = null;

export function CourseReminderSettings() {
  const { colorScheme } = usePrismTheme();
  const sectionLabelSize = useScaledFont(13);
  const schedule = useActiveSchedule();
  const enabled = useSettings((s) => s.reminderEnabled);
  const minutes = useSettings((s) => s.reminderMinutes);
  const count = useSettings((s) => s.reminderCount);
  const setReminder = useSettings((s) => s.setReminder);
  const liveClassNotification = useSettings((s) => s.liveClassNotification);
  const setLiveClassNotification = useSettings(
    (s) => s.setLiveClassNotification,
  );
  const [permission, setPermission] = useState<boolean | null>(() => cachedPermission);
  const [exact, setExact] = useState<boolean | null>(() => cachedExact);
  const [summary, setSummary] = useState<CourseReminderSummary | null>(() => cachedSummary);
  const [testing, setTesting] = useState(false);
  const requestingLivePermRef = useRef(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    if (Platform.OS === "web") return;
    try {
      const p = await Notifications.getPermissionsAsync();
      if (!mountedRef.current) return;
      cachedPermission = p.granted;
      setPermission(p.granted);
      if (Platform.OS === "android") {
        const ex = await Notifications.getExactAlarmPermissionsAsync();
        if (!mountedRef.current) return;
        cachedExact = ex.granted;
        setExact(ex.granted);
      }
      const nextSummary = await getCourseReminderSummary(schedule, minutes, count);
      if (!mountedRef.current) return;
      cachedSummary = nextSummary;
      setSummary(nextSummary);
    } catch (error) {
      console.warn("无法读取课程提醒权限", error);
    }
  }, [count, minutes, schedule]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void refresh();
    }, 350);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [refresh, enabled]);

  const enable = async () => {
    if (enabled) {
      setReminder({ reminderEnabled: false });
      return;
    }
    try {
      await prepareReminderChannel();
      let p = await Notifications.getPermissionsAsync();
      if (!p.granted && p.canAskAgain) p = await Notifications.requestPermissionsAsync();
      if (!p.granted) {
        prismAlert("需要通知权限", "请在系统设置中允许 Dark Study 发送通知。", [
          { text: "取消", style: "cancel" },
          {
            text: "打开设置",
            onPress: () => {
              void Linking.openSettings();
            },
          },
        ]);
        return;
      }
      setReminder({ reminderEnabled: true });
      await refresh();
    } catch {
      prismAlert("无法开启提醒", "请检查系统通知权限后重试。");
    }
  };

  const askExact = async () => {
    try {
      await Notifications.requestExactAlarmPermissionsAsync();
      await refresh();
    } catch {
      prismAlert("无法打开设置", "请在系统设置中允许闹钟和提醒。");
    }
  };

  const handleTest = async () => {
    if (testing) return;
    setTesting(true);
    try {
      await sendTestCourseReminder(minutes);
      prismAlert("测试提醒已发送", "约 2 秒后弹出系统通知，请检查横幅、铃声与振动。");
    } catch (error) {
      prismAlert(
        "发送失败",
        error instanceof Error ? error.message : "请检查系统通知权限后重试。",
      );
    } finally {
      setTesting(false);
    }
  };

  const toggleLiveClassNotification = async (next: boolean) => {
    if (!next) {
      setLiveClassNotification(false);
      return;
    }
    if (requestingLivePermRef.current) return;
    requestingLivePermRef.current = true;
    try {
      const granted = await ensureReminderPermission();
      if (!granted) {
        prismAlert(
          "需要通知权限",
          "请在系统设置中允许 Dark Study 发送通知。",
          [
            { text: "取消", style: "cancel" },
            {
              text: "打开设置",
              onPress: () => {
                void Linking.openSettings();
              },
            },
          ],
        );
        return;
      }
    } catch {
      prismAlert("无法开启通知", "请检查系统通知权限后重试。");
      return;
    } finally {
      requestingLivePermRef.current = false;
    }
    setLiveClassNotification(true);
  };

  if (Platform.OS === "web") return null;

  const coverageLabel = summary?.lastDate
    ? `${summary.lastDate.getMonth() + 1}月${summary.lastDate.getDate()}日`
    : "";

  const statusTitle = !summary
    ? "正在检查排程"
    : summary.scheduledCount > 0
      ? `已排程 ${summary.scheduledCount} 条提醒`
      : "暂无待触发的提醒";

  const statusSubtitle = !summary
    ? "请稍候"
    : summary.scheduledCount > 0
      ? `${coverageLabel ? `覆盖至 ${coverageLabel}` : "已按课表排程"}${summary.capped ? " · 达系统上限，稍后续排" : ""}`
      : "课表中暂无即将开始的课程";

  const sectionLabelStyle = {
    fontSize: sectionLabelSize,
    fontWeight: "600" as const,
    color: colorScheme.onSurfaceVariant,
    marginBottom: 8,
  };

  const dividerStyle = {
    height: StyleSheet.hairlineWidth,
    marginLeft: 16,
    backgroundColor: colorScheme.divider,
  };

  return (
    <View style={{ gap: 14 }}>
      <PrismListGroup
        header="上课提醒"
        atTop
        footer="弹窗、声音及准时性受系统通知与省电策略影响。"
      >
        <PrismRow
          title="上课提醒"
          trailing={
            <PrismSwitch
              accessibilityLabel="上课提醒"
              value={enabled}
              onValueChange={() => {
                void enable();
              }}
            />
          }
        />

        <View>
          <View style={{ padding: 16 }}>
            <Text style={sectionLabelStyle}>提前时间</Text>
            <PrismSegmentedControl
              options={[5, 10, 15, 30, 60].map((n) => ({
                key: n,
                label: `${n} 分钟`,
              }))}
              value={minutes}
              onChange={(n) => setReminder({ reminderMinutes: n })}
            />
          </View>

          <Collapse open={enabled}>
            <View style={dividerStyle} />
            <View style={{ padding: 16 }}>
              <Text style={sectionLabelStyle}>提醒次数</Text>
              <PrismSegmentedControl
                options={[1, 2, 3].map((n) => ({ key: n, label: `${n} 次` }))}
                value={count}
                onChange={(n) => setReminder({ reminderCount: n })}
              />
            </View>

            <View style={dividerStyle} />
            <PrismRow
              minHeight={64}
              title={statusTitle}
              subtitle={statusSubtitle}
              trailing={
                <PrismButton
                  label="测试通知"
                  icon="notifications-outline"
                  size="section"
                  variant="tonal"
                  loading={testing}
                  style={{ width: 116 }}
                  onPress={() => void handleTest()}
                />
              }
            />

            {permission === false ? (
              <>
                <View style={dividerStyle} />
                <PrismRow
                  title="开启通知权限"
                  chevron
                  onPress={() => {
                    void Linking.openSettings();
                  }}
                />
              </>
            ) : null}

            {Platform.OS === "android" && exact === false ? (
              <>
                <View style={dividerStyle} />
                <PrismRow
                  title="允许闹钟和提醒以提高准时性"
                  chevron
                  onPress={() => {
                    void askExact();
                  }}
                />
              </>
            ) : null}
          </Collapse>
        </View>
      </PrismListGroup>

      <PrismListGroup header="常驻通知">
        <PrismRow
          title="常驻上课进度通知"
          trailing={
            <PrismSwitch
              accessibilityLabel="常驻上课进度通知"
              value={liveClassNotification}
              onValueChange={(v) => {
                void toggleLiveClassNotification(v);
              }}
            />
          }
        />
      </PrismListGroup>

      {Platform.OS === "android" ? <SystemCourseReminders /> : null}
    </View>
  );
}
