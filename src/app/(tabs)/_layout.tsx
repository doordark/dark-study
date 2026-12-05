import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import { Freeze } from "react-freeze";
import { useIsFocused } from "expo-router";
import { useSettings } from "@/store/useSettings";
import { TabList, Tabs, TabSlot, TabTrigger, useTabTrigger } from "expo-router/ui";
import React, { startTransition, Suspense, useCallback, useEffect, useMemo, useState, type ComponentProps, type ReactNode } from "react";
import { Keyboard, Platform, StyleSheet, View, useWindowDimensions } from "react-native";

import { Backdrop } from "@/components/Backdrop";
import {
  PrismGlassHost,
  PrismNavigationDock,
  type PrismDockDestination,
} from "@/components/prism";
import { GlassSamplingScope } from "@/components/prism/GlassTargetContext";
import { AssistantFloatingOrb } from "@/components/assistant/AssistantFloatingOrb";
import { LazyNightSky } from "@/components/schedule/lazyScheduleModals";
import { ScheduleEditSheet } from "@/components/schedule/ScheduleEditSheet";
import { useInlineTabChromeVisible } from "@/hooks/useMainTabChrome";
import { useNightSkyHost } from "@/hooks/useNightSkyHost";
import { getTabLayerStyle, useTabTransition, type TabTransition } from "@/hooks/useTabEnterMotion";

type RealTabName = "index" | "grades" | "more" | "settings";

interface RealTabMeta {
  name: RealTabName;
  href: "/" | "/grades" | "/more" | "/settings";
  dockIndex: number;
}

const REAL_TAB_ROUTES: readonly RealTabMeta[] = [
  { name: "index", href: "/", dockIndex: 0 },
  { name: "grades", href: "/grades", dockIndex: 1 },
  { name: "more", href: "/more", dockIndex: 3 },
  { name: "settings", href: "/settings", dockIndex: 4 },
] as const;

interface DockSlotMeta {
  key: string;
  label: string;
  icon: PrismDockDestination["icon"];
  selectedIcon: NonNullable<PrismDockDestination["selectedIcon"]>;
  tabName?: RealTabName;
  isAction?: boolean;
}

/** 固定 5 项底栏顺序：课表 · 成绩 · 编辑 · 更多 · 设置 */
const DOCK_ITEMS: readonly DockSlotMeta[] = [
  {
    key: "index",
    label: "课表",
    icon: "calendar-outline",
    selectedIcon: "calendar",
    tabName: "index",
  },
  {
    key: "grades",
    label: "成绩",
    icon: "school-outline",
    selectedIcon: "school",
    tabName: "grades",
  },
  {
    key: "edit",
    label: "编辑",
    icon: "add-circle-outline",
    selectedIcon: "add-circle",
    isAction: true,
  },
  {
    key: "more",
    label: "更多",
    icon: "grid-outline",
    selectedIcon: "grid",
    tabName: "more",
  },
  {
    key: "settings",
    label: "设置",
    icon: "options-outline",
    selectedIcon: "options",
    tabName: "settings",
  },
] as const;

function TabFreeze({ freeze, children }: { freeze: boolean; children: ReactNode }) {
  const [frozen, setFrozen] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setFrozen(freeze), 0);
    return () => clearTimeout(timer);
  }, [freeze]);
  return <Freeze freeze={freeze && frozen}>{children}</Freeze>;
}

function TabPage({ index, frame, width, progress, active, transitioning, ready, samplingPaused, focused, onReady, children }: {
  index: number;
  frame: SharedValue<TabTransition>;
  width: number;
  progress: SharedValue<number>;
  active: boolean;
  transitioning: boolean;
  ready: boolean;
  samplingPaused: boolean;
  focused: boolean;
  onReady: (index: number) => void;
  children: ReactNode;
}) {
  const motion = useAnimatedStyle(() => getTabLayerStyle(index, frame.get(), progress.get(), width));
  return (
    <Animated.View
      onLayout={({ nativeEvent: { layout } }) => {
        if (layout.width > 0 && layout.height > 0) onReady(index);
      }}
      needsOffscreenAlphaCompositing={transitioning && active}
      pointerEvents={focused ? "auto" : "none"}
      accessibilityElementsHidden={!focused}
      importantForAccessibility={focused ? "auto" : "no-hide-descendants"}
      style={[StyleSheet.absoluteFill, motion]}
    >
      <GlassSamplingScope paused={samplingPaused} hidden={!active}>
        <TabFreeze freeze={!active && ready}>{children}</TabFreeze>
      </GlassSamplingScope>
    </Animated.View>
  );
}

function NightSkyOverlayHost() {
  const props = useNightSkyHost((s) => s.props);
  if (!props) return null;
  return (
    <Suspense fallback={null}>
      <LazyNightSky {...props} />
    </Suspense>
  );
}

function TabsGlassChrome() {
  const { switchTab, getTrigger } = useTabTrigger({ name: "index" });
  const tabsFocused = useIsFocused();
  const inlineChromeVisible = useInlineTabChromeVisible();

  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [editSheetOpen, setEditSheetOpen] = useState(false);
  const closeEditSheet = useCallback(() => setEditSheetOpen(false), []);

  useEffect(() => {
    const showEvent =
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent =
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const subShow = Keyboard.addListener(showEvent, () =>
      setKeyboardVisible(true),
    );
    const subHide = Keyboard.addListener(hideEvent, () =>
      setKeyboardVisible(false),
    );
    return () => {
      subShow.remove();
      subHide.remove();
    };
  }, []);

  const selectedIndex = (() => {
    for (const route of REAL_TAB_ROUTES) {
      if (getTrigger(route.name)?.isFocused) {
        return route.dockIndex;
      }
    }
    return 0;
  })();

  const destinations = useMemo<PrismDockDestination[]>(
    () =>
      DOCK_ITEMS.map((item) => ({
        key: item.key,
        label: item.label,
        icon: item.icon,
        selectedIcon: item.selectedIcon,
        isAction: item.isAction,
      })),
    [],
  );

  const tabAnimation = useSettings((s) => s.tabAnimation);
  const minimalMode = useSettings((s) => s.minimalMode);
  const { width } = useWindowDimensions();
  const [readyTabs, setReadyTabs] = useState<ReadonlySet<number>>(() => new Set());
  const [prewarmedTabs, setPrewarmedTabs] = useState<ReadonlySet<number>>(() => new Set());
  const markTabReady = useCallback((index: number) => {
    setReadyTabs(previous => previous.has(index) ? previous : new Set([...previous, index]));
  }, []);
  const { frame, from, to, progress } = useTabTransition(selectedIndex, tabAnimation, readyTabs.has(selectedIndex));
  const [minimalModePendingWake, setMinimalModePendingWake] = useState(false);
  const [prevMinimalMode, setPrevMinimalMode] = useState(minimalMode);
  const [prevFromTab, setPrevFromTab] = useState<number | null>(from);
  const [dockRefreshToken, setDockRefreshToken] = useState(0);

  if (prevMinimalMode !== minimalMode) {
    setPrevMinimalMode(minimalMode);
    if (prevMinimalMode && !minimalMode) {
      if (tabsFocused) {
        setMinimalModePendingWake(false);
        setDockRefreshToken((token) => token + 1);
      } else {
        setMinimalModePendingWake(true);
      }
    } else if (minimalMode) {
      setMinimalModePendingWake(false);
    }
  }

  if (tabsFocused && minimalModePendingWake) {
    setMinimalModePendingWake(false);
    if (!minimalMode) {
      setDockRefreshToken((token) => token + 1);
    }
  }

  if (prevFromTab !== from) {
    setPrevFromTab(from);
    if (prevFromTab !== null && from === null && tabsFocused && !minimalMode) {
      setDockRefreshToken((token) => token + 1);
    }
  }

  // Staggered silent idle pre-mount of remaining main tabs after initial screen settles.
  useEffect(() => {
    if (!tabsFocused || from !== null || !readyTabs.has(selectedIndex)) return;
    const pendingMount = REAL_TAB_ROUTES.find(
      (route) =>
        route.dockIndex !== selectedIndex &&
        prewarmedTabs.has(route.dockIndex) &&
        !readyTabs.has(route.dockIndex),
    );
    if (pendingMount) return;
    const nextRoute = REAL_TAB_ROUTES.find(
      (route) =>
        route.dockIndex !== selectedIndex &&
        !readyTabs.has(route.dockIndex) &&
        !prewarmedTabs.has(route.dockIndex),
    );
    if (!nextRoute) return;
    const delayMs = prewarmedTabs.size === 0 ? 420 : 160;
    let rafId: number | null = null;
    const timer = setTimeout(() => {
      rafId = requestAnimationFrame(() => {
        rafId = null;
        startTransition(() => {
          setPrewarmedTabs((prev) =>
            prev.has(nextRoute.dockIndex) ? prev : new Set([...prev, nextRoute.dockIndex]),
          );
        });
      });
    }, delayMs);
    return () => {
      clearTimeout(timer);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [from, prewarmedTabs, readyTabs, selectedIndex, tabsFocused]);

  const renderTab: NonNullable<ComponentProps<typeof TabSlot>["renderFn"]> = (descriptor, options) => {
    const { isFocused, loaded } = options;
    const { lazy = true, unmountOnBlur } = descriptor.options;
    const dockIndex = REAL_TAB_ROUTES.find(route => route.name === descriptor.route.name)?.dockIndex;
    if (dockIndex === undefined) return null;
    const visible = isFocused || dockIndex === from || dockIndex === to;
    const prewarmed = prewarmedTabs.has(dockIndex);
    if (!visible && !prewarmed && (unmountOnBlur || (lazy && !loaded))) return null;
    return (
      <TabPage
        index={dockIndex}
        frame={frame}
        width={width}
        progress={progress}
        active={visible}
        transitioning={from !== null}
        ready={readyTabs.has(dockIndex)}
        samplingPaused={!isFocused || !tabsFocused}
        focused={tabsFocused && isFocused && dockIndex === to}
        onReady={markTabReady}
      >
        {descriptor.render()}
      </TabPage>
    );
  };

  const handleSelect = useCallback(
    (index: number) => {
      const target = DOCK_ITEMS[index];
      if (!target) return;
      if (target.isAction) {
        setEditSheetOpen(true);
        return;
      }
      if (target.tabName && index !== selectedIndex) {
        switchTab(target.tabName, {});
      }
    },
    [selectedIndex, switchTab],
  );

  return (
    <PrismGlassHost
      transparentBackground
      overlay={
        <View
          pointerEvents={tabsFocused ? "box-none" : "none"}
          style={StyleSheet.absoluteFill}
        >
          <PrismNavigationDock
            destinations={destinations}
            selectedIndex={selectedIndex}
            onSelect={handleSelect}
            hidden={keyboardVisible || editSheetOpen || !inlineChromeVisible}
            refreshToken={dockRefreshToken}
          />
          <AssistantFloatingOrb
            hidden={editSheetOpen}
            onHomeTab={selectedIndex === 0}
          />
          <ScheduleEditSheet visible={editSheetOpen} onClose={closeEditSheet} />
        </View>
      }
    >
      <Backdrop overlay={<NightSkyOverlayHost />}>
        <View
          importantForAccessibility={editSheetOpen ? "no-hide-descendants" : "auto"}
          style={styles.slotViewport}
        >
          <TabSlot detachInactiveScreens={false} renderFn={renderTab} />
        </View>
      </Backdrop>
    </PrismGlassHost>
  );
}

export default function TabsLayout() {
  return (
    <Tabs style={styles.root}>
      <TabsGlassChrome />
      {/* 声明式注册 4 个真实 Tab 路由供 Expo Router TabRouter 维护状态与懒加载 */}
      <TabList style={styles.hiddenTabList}>
        {REAL_TAB_ROUTES.map((route) => (
          <TabTrigger key={route.name} name={route.name} href={route.href} />
        ))}
      </TabList>
    </Tabs>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  slotViewport: { flex: 1, overflow: "hidden" },
  hiddenTabList: {
    display: "none",
  },
});
