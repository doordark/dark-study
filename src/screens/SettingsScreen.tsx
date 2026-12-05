import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import React, { Suspense, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  getDockBottomClearance,
  PrismButton,
  PrismListGroup,
  PrismRow,
  TabEnterSection,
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
} from "./settings/SettingsShared";

function createCategoryLoader(
  importer: () => Promise<{
    default: React.ComponentType;
    preloadDeps?: () => Promise<unknown>;
  }>,
) {
  let resolved: React.ComponentType | null = null;
  let inflight: Promise<{ default: React.ComponentType }> | null = null;
  const preload = () => {
    if (!inflight) {
      inflight = importer()
        .then(async (mod) => {
          await mod.preloadDeps?.().catch(() => {});
          resolved = mod.default;
          return mod;
        })
        .catch((err) => {
          inflight = null;
          throw err;
        });
    }
    return inflight;
  };
  const LazyContent = React.lazy(preload);
  function CategoryContent() {
    return resolved ? React.createElement(resolved) : <LazyContent />;
  }
  return { Content: CategoryContent, preload };
}

const scheduleCategory = createCategoryLoader(
  () => import("./settings/ScheduleSemesterSettings"),
);
const remindersCategory = createCategoryLoader(
  () => import("./settings/ReminderWidgetSettings"),
);
const appearanceCategory = createCategoryLoader(
  () => import("./settings/AppearanceSettings"),
);
const aiCategory = createCategoryLoader(() => import("./settings/AiPetSettings"));
const backupCategory = createCategoryLoader(
  () => import("./settings/BackupSyncSettings"),
);
const LazyAmbientCraftModal = React.lazy(() =>
  import("@/components/AmbientCraft").then((m) => ({
    default: m.AmbientCraftModal,
  })),
);

/** 按高频使用顺序排列：核心课表与提醒置顶，低频备份靠后 */
const SETTINGS_GROUPS = [
  {
    id: "schedule",
    title: "课表与学期",
    icon: "calendar-outline",
    Content: scheduleCategory.Content,
    preload: scheduleCategory.preload,
  },
  {
    id: "reminders",
    title: "提醒与小组件",
    icon: "notifications-outline",
    Content: remindersCategory.Content,
    preload: remindersCategory.preload,
  },
  {
    id: "appearance",
    title: "外观与主题",
    icon: "color-palette-outline",
    Content: appearanceCategory.Content,
    preload: appearanceCategory.preload,
  },
  {
    id: "ai",
    title: "AI助手配置",
    icon: "sparkles-outline",
    Content: aiCategory.Content,
    preload: aiCategory.preload,
  },
  {
    id: "backup",
    title: "备份与恢复",
    icon: "save-outline",
    Content: backupCategory.Content,
    preload: backupCategory.preload,
  },
] as const;

export function SettingsScreen({ inTabBar = false }: { inTabBar?: boolean } = {}) {
  const { colorScheme } = usePrismTheme();
  const [ambientOpen, setAmbientOpen] = useState(false);
  const versionTapRef = useRef(INITIAL_TAP_SEQUENCE);
  const navLockUntilRef = useRef(0);
  const appVersion = currentVersion();

  useEffect(() => {
    const timers = SETTINGS_GROUPS.map((group, idx) =>
      setTimeout(() => {
        void group.preload().catch(() => {});
      }, 280 + idx * 80),
    );
    return () => {
      timers.forEach(clearTimeout);
    };
  }, []);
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
      omitBackdrop={inTabBar}
      bottomClearance={bottomClearance}
      showBack={showBack}
      onBack={showBack ? () => router.back() : undefined}
    >
      <TabEnterSection index={0}>
        <SettingsOverview />
      </TabEnterSection>

      <TabEnterSection index={1} style={styles.groupSection}>
        <PrismListGroup header="偏好与管理" separatorInset={66}>
          {SETTINGS_GROUPS.map((group) => (
            <PrismRow
              key={group.id}
              title={group.title}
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
              onPressIn={() => {
                void group.preload().catch(() => {});
              }}
              onPress={() => {
                const now = Date.now();
                if (now < navLockUntilRef.current) return;
                navLockUntilRef.current = now + 240;
                router.push({
                  pathname: "/settings/[category]",
                  params: { category: group.id },
                });
              }}
            />
          ))}
        </PrismListGroup>
      </TabEnterSection>

      <TabEnterSection index={2}>
        <UpdateCard />
      </TabEnterSection>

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
