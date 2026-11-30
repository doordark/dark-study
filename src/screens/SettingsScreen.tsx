import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import React, { Suspense, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  getDockBottomClearance,
  PrismButton,
  PrismListGroup,
  PrismRow,
} from "@/components/prism";
import { playSfx, playStarScaleNote } from "@/services/soundEffects";
import { currentVersion } from "@/services/updater";
import { useSettings } from "@/store/useSettings";
import { rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import {
  advanceTapSequence,
  INITIAL_TAP_SEQUENCE,
} from "@/utils/ambientCraft";
import { selectHaptic, thumpHaptic } from "@/utils/haptics";

import {
  SettingsCategoryFallback,
  SettingsOverview,
  SettingsPage,
  UpdateCard,
  useCardEnter,
} from "./settings/SettingsShared";

const LazyScheduleSemesterSettings = React.lazy(
  () => import("./settings/ScheduleSemesterSettings"),
);
const LazyReminderWidgetSettings = React.lazy(
  () => import("./settings/ReminderWidgetSettings"),
);
const LazyAppearanceSettings = React.lazy(
  () => import("./settings/AppearanceSettings"),
);
const LazyAiPetSettings = React.lazy(() => import("./settings/AiPetSettings"));
const LazyBackupSyncSettings = React.lazy(
  () => import("./settings/BackupSyncSettings"),
);
const LazyPerformanceDiagSettings = React.lazy(
  () => import("./settings/PerformanceDiagSettings"),
);
const LazyAmbientCraftModal = React.lazy(() =>
  import("@/components/AmbientCraft").then((m) => ({
    default: m.AmbientCraftModal,
  })),
);

/** 按高频使用顺序排列：核心课表与提醒置顶，低频备份与性能诊断靠后 */
const SETTINGS_GROUPS = [
  {
    id: "schedule",
    title: "课表与学期",
    description: "显示偏好、作息时间、学期日期与多课表",
    icon: "calendar-outline",
    Content: LazyScheduleSemesterSettings,
  },
  {
    id: "reminders",
    title: "提醒与小组件",
    description: "上课提醒、手机闹钟/日程与桌面小组件",
    icon: "notifications-outline",
    Content: LazyReminderWidgetSettings,
  },
  {
    id: "appearance",
    title: "外观与主题",
    description: "主题色板、配色风格、液态玻璃与背景壁纸",
    icon: "color-palette-outline",
    Content: LazyAppearanceSettings,
  },
  {
    id: "ai",
    title: "AI 与桌宠",
    description: "多服务商连接测试、模型配置、人设与记忆",
    icon: "sparkles-outline",
    Content: LazyAiPetSettings,
  },
  {
    id: "backup",
    title: "备份与恢复",
    description: "导入导出备份、WebDAV 同步与重置数据",
    icon: "save-outline",
    Content: LazyBackupSyncSettings,
  },
  {
    id: "performance",
    title: "性能与诊断",
    description: "画面表现、保存状态与请求耗时",
    icon: "speedometer-outline",
    Content: LazyPerformanceDiagSettings,
  },
] as const;

export function SettingsScreen({ inTabBar = false }: { inTabBar?: boolean } = {}) {
  const enterList = useCardEnter(50);
  const { colorScheme } = usePrismTheme();
  const [ambientOpen, setAmbientOpen] = useState(false);
  const versionTapRef = useRef(INITIAL_TAP_SEQUENCE);
  const appVersion = currentVersion();
  const insets = useSafeAreaInsets();
  const floatingNavBar = useSettings((s) => s.floatingNavBar);
  const bottomClearance = getDockBottomClearance(floatingNavBar, insets.bottom);
  const versionSize = useScaledFont(12);
  const canGoBack = router.canGoBack();
  const showBack = !inTabBar && canGoBack;

  const handleVersionTap = () => {
    const res = advanceTapSequence(versionTapRef.current, Date.now(), {
      targetCount: 5,
      windowMs: 2400,
    });
    versionTapRef.current = res.next;
    if (res.triggered) {
      thumpHaptic();
      playSfx("star_constellation", { volume: 0.66 });
      setAmbientOpen(true);
    } else if (res.next.count >= 3) {
      selectHaptic();
      playStarScaleNote(res.next.count - 3, { volume: 0.34 });
    }
  };

  return (
    <SettingsPage
      title="设置"
      bottomClearance={bottomClearance}
      showBack={showBack}
      onBack={showBack ? () => router.back() : undefined}
    >
      <SettingsOverview />

      <Animated.View entering={enterList} style={styles.groupSection}>
        <PrismListGroup header="偏好与管理" separatorInset={66}>
          {SETTINGS_GROUPS.map((group) => (
            <PrismRow
              key={group.id}
              title={group.title}
              subtitle={group.description}
              chevron
              leading={
                <View
                  style={[
                    styles.iconBadge,
                    { backgroundColor: rgba(colorScheme.primary, 0.14) },
                  ]}
                >
                  <Ionicons
                    name={group.icon}
                    size={19}
                    color={colorScheme.primary}
                  />
                </View>
              }
              onPress={() =>
                router.push({
                  pathname: "/settings/[category]",
                  params: { category: group.id },
                })
              }
            />
          ))}
        </PrismListGroup>
      </Animated.View>

      <UpdateCard />

      <Pressable
        onPress={handleVersionTap}
        accessibilityRole="button"
        accessibilityLabel={`Dark Study 版本 ${appVersion}`}
        style={styles.versionBtn}
      >
        <Text
          style={{
            fontSize: versionSize,
            color: colorScheme.onSurfaceVariant,
          }}
        >
          Dark Study v{appVersion}
        </Text>
      </Pressable>

      {ambientOpen ? (
        <Suspense fallback={null}>
          <LazyAmbientCraftModal
            visible
            kind="musicbox"
            context={{ version: appVersion }}
            onClose={() => setAmbientOpen(false)}
          />
        </Suspense>
      ) : null}
    </SettingsPage>
  );
}

export function SettingsCategoryScreen({ category }: { category: string }) {
  const group = SETTINGS_GROUPS.find((item) => item.id === category);
  const Content = group?.Content;
  const insets = useSafeAreaInsets();
  const bottomClearance = Math.max(insets.bottom + 24, 32);

  return (
    <SettingsPage
      title={group?.title ?? "设置"}
      showBack
      bottomClearance={bottomClearance}
      onBack={() =>
        router.canGoBack() ? router.back() : router.replace("/settings")
      }
    >
      {Content ? (
        <Suspense fallback={<SettingsCategoryFallback />}>
          <Content />
        </Suspense>
      ) : (
        <View style={styles.missingWrap}>
          <PrismButton
            label="返回设置"
            variant="tonal"
            onPress={() => router.replace("/settings")}
          />
        </View>
      )}
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  groupSection: {
    marginTop: 14,
  },
  iconBadge: {
    width: 36,
    height: 36,
    borderRadius: 11,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
  },
  versionBtn: {
    marginTop: 18,
    paddingVertical: 6,
    alignItems: "center",
  },
  missingWrap: {
    paddingVertical: 16,
    alignItems: "flex-start",
  },
});
