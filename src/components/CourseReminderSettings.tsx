import { prismAlert, PrismButton, PrismListGroup, PrismSwitch } from "@/components/prism";
import { usePrismTheme } from "@/theme/PrismThemeProvider";
import * as Notifications from "expo-notifications";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking, Platform, Text, View } from "react-native";

import { PrismSegmentedControl } from "@/components/prism/PrismSegmentedControl";
import { usePrismNestedFill } from "@/components/prism/PrismLiquidGlass";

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

export function CourseReminderSettings() {
  const { colorScheme } = usePrismTheme();
  const panelFill = usePrismNestedFill("block");
  const schedule = useActiveSchedule();
  const enabled = useSettings((s) => s.reminderEnabled);
  const minutes = useSettings((s) => s.reminderMinutes);
  const count = useSettings((s) => s.reminderCount);
  const setReminder = useSettings((s) => s.setReminder);
  const liveClassNotification = useSettings((s) => s.liveClassNotification);
  const setLiveClassNotification = useSettings(
    (s) => s.setLiveClassNotification,
  );
  const [permission, setPermission] = useState(false);
  const [exact, setExact] = useState(false);
  const [summary, setSummary] = useState<CourseReminderSummary | null>(null);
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
      setPermission(p.granted);
      if (Platform.OS === "android") {
        const ex = await Notifications.getExactAlarmPermissionsAsync();
        if (!mountedRef.current) return;
        setExact(ex.granted);
      }
      const nextSummary = await getCourseReminderSummary(schedule, minutes, count);
      if (!mountedRef.current) return;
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

  return (
    <View style={{ marginBottom: 14 }}>
      <PrismListGroup>
        <View className="px-4 py-4">
          <View className="flex-row items-center justify-between">
            <View className="flex-1 pr-2">
              <Text className="text-[14px] font-bold" style={{ color: colorScheme.onSurface }}>
                上课提醒
              </Text>
              <Text className="mt-1 text-[11px]" style={{ color: colorScheme.onSurfaceVariant }}>
                根据当前课表在上课前发送本地通知
              </Text>
            </View>
            <PrismSwitch
              accessibilityLabel="上课提醒"
              value={enabled}
              onValueChange={() => { void enable(); }}
            />
          </View>

          {/* 提前提醒分钟数抽到上方共用：关闭应用内通知时也能单独给「手机闹钟/日程」调提前量 */}
          <Text className="mt-4 text-[12px] font-semibold" style={{ color: colorScheme.onSurface }}>
            提前提醒时间（应用内通知与手机闹钟/日程共用）
          </Text>
          <PrismSegmentedControl
            style={{ marginTop: 8 }}
            options={[5, 10, 15, 30, 60].map((n) => ({ key: n, label: `${n} 分钟` }))}
            value={minutes}
            onChange={(n) => setReminder({ reminderMinutes: n })}
          />

          {enabled ? (
            <>
              <Text className="mt-4 text-[12px] font-semibold" style={{ color: colorScheme.onSurface }}>
                单节课提醒次数
              </Text>
              <PrismSegmentedControl
                style={{ marginTop: 8 }}
                options={[1, 2, 3].map((n) => ({ key: n, label: `${n} 次` }))}
                value={count}
                onChange={(n) => setReminder({ reminderCount: n })}
              />
              <Text className="mt-2 text-[11px]" style={{ color: colorScheme.onSurfaceVariant }}>
                多次提醒会从首次提醒到上课前均匀分布。
              </Text>

              {/* 排程状态与一键测试 */}
              <View className="mt-3 flex-row items-center justify-between rounded-2xl px-3.5 py-2.5" style={{ backgroundColor: panelFill }}>
                <View className="flex-1 pr-2">
                  <Text className="text-[11.5px] font-semibold" style={{ color: colorScheme.onSurface }}>
                    {summary
                      ? summary.scheduledCount > 0
                        ? `已排程 ${summary.scheduledCount} 条提醒${coverageLabel ? ` · 覆盖至 ${coverageLabel}` : ""}`
                        : "当前暂无待触发的上课提醒"
                      : "正在检查排程状态…"}
                  </Text>
                  {summary?.capped ? (
                    <Text className="mt-0.5 text-[10px]" style={{ color: colorScheme.warning }}>
                      受系统单应用通知队列上限限制，后续课程会在下次打开应用时自动续排
                    </Text>
                  ) : null}
                </View>
                <PrismButton
                  label={testing ? "发送中…" : "测试通知"}
                  size="section"
                  variant="tonal"
                  disabled={testing}
                  onPress={() => void handleTest()}
                />
              </View>

              {!permission ? (
                <PrismButton
                  label="通知权限已关闭，点击前往系统设置"
                  size="section"
                  variant="text"
                  onPress={() => {
                    void Linking.openSettings();
                  }}
                />
              ) : null}
              {Platform.OS === "android" && !exact ? (
                <PrismButton
                  label="允许「闹钟和提醒」可提高准时性，点击设置"
                  size="section"
                  variant="text"
                  onPress={() => {
                    void askExact();
                  }}
                />
              ) : null}
              <Text className="mt-2 text-[11px]" style={{ color: colorScheme.onSurfaceVariant }}>
                弹窗、声音及后台准时性受系统通知渠道与省电策略影响。
              </Text>
            </>
          ) : null}

          <View
            className="mt-4 flex-row items-center justify-between border-t pt-3.5"
            style={{ borderColor: colorScheme.divider }}
          >
            <View className="flex-1 pr-2">
              <Text className="text-[14px] font-bold" style={{ color: colorScheme.onSurface }}>
                常驻上课进度通知
              </Text>
              <Text className="mt-1 text-[11px]" style={{ color: colorScheme.onSurfaceVariant }}>
                课前准备与上课期间在通知栏实时展示当前课程剩余时间与进度
              </Text>
            </View>
            <PrismSwitch
              accessibilityLabel="常驻上课进度通知"
              value={liveClassNotification}
              onValueChange={(v) => {
                void toggleLiveClassNotification(v);
              }}
            />
          </View>

          {Platform.OS === "android" ? <SystemCourseReminders /> : null}
        </View>
      </PrismListGroup>
    </View>
  );
}
