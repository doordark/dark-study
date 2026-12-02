import Animated, { cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue } from "react-native-reanimated";
import { useSettings } from "@/store/useSettings";
import { TabList, Tabs, TabSlot, TabTrigger, useTabTrigger } from "expo-router/ui";
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { Keyboard, Platform, StyleSheet } from "react-native";
import { Screen } from "react-native-screens";

import { Backdrop } from "@/components/Backdrop";
import {
  PrismGlassHost,
  PrismNavigationDock,
  type PrismDockDestination,
} from "@/components/prism";
import { AssistantFloatingOrb } from "@/components/assistant/AssistantFloatingOrb";
import { ScheduleEditSheet } from "@/components/schedule/ScheduleEditSheet";
import { useMainTabChromeVisible } from "@/hooks/useMainTabChrome";
import { getTabEnterStyle, tabEnterTiming } from "@/hooks/useTabEnterMotion";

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

const renderTab: NonNullable<ComponentProps<typeof TabSlot>["renderFn"]> = (
  descriptor, { isFocused, loaded, detachInactiveScreens },
) => {
  const { lazy = true, unmountOnBlur } = descriptor.options;
  if (!isFocused && (unmountOnBlur || (lazy && !loaded))) return null;
  return (
    <Screen
      enabled={detachInactiveScreens}
      activityState={isFocused ? 2 : 0}
      freezeOnBlur={detachInactiveScreens}
      style={[styles.tabScreen, isFocused ? styles.focusedTab : styles.inactiveTab]}
    >
      {descriptor.render()}
    </Screen>
  );
};

function TabsGlassChrome() {
  const { switchTab, getTrigger } = useTabTrigger({ name: "index" });
  const showChrome = useMainTabChromeVisible();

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
  const reducedMotion = useReducedMotion();
  const progress = useSharedValue(1);
  const direction = useSharedValue(1);
  const previousIndex = useRef(selectedIndex);
  const prepared = useRef<number | null>(null);
  const slotMotion = useAnimatedStyle(() =>
    getTabEnterStyle(progress.get(), tabAnimation, direction.get()),
  );

  useLayoutEffect(() => {
    const previous = previousIndex.current;
    previousIndex.current = selectedIndex;
    if (reducedMotion) {
      prepared.current = null;
      progress.set(1);
      return;
    }
    if (previous === selectedIndex) return;
    if (prepared.current !== selectedIndex) {
      direction.set(selectedIndex > previous ? 1 : -1);
      progress.set(0);
    }
    prepared.current = null;
    progress.set(tabEnterTiming(tabAnimation));
  }, [direction, progress, reducedMotion, selectedIndex, tabAnimation]);

  useEffect(() => () => cancelAnimation(progress), [progress]);

  const handleSelect = useCallback(
    (index: number) => {
      const target = DOCK_ITEMS[index];
      if (!target) return;
      if (target.isAction) {
        setEditSheetOpen(true);
        return;
      }
      if (target.tabName && index !== selectedIndex) {
        if (!reducedMotion) {
          prepared.current = index;
          direction.set(index > selectedIndex ? 1 : -1);
          progress.set(0);
        }
        switchTab(target.tabName, {});
      }
    },
    [direction, progress, reducedMotion, selectedIndex, switchTab],
  );

  return (
    <PrismGlassHost
      transparentBackground
      overlay={
        <>
          {showChrome && !editSheetOpen ? (
            <PrismNavigationDock
              destinations={destinations}
              selectedIndex={selectedIndex}
              onSelect={handleSelect}
              hidden={keyboardVisible}
            />
          ) : null}
          {!editSheetOpen ? <AssistantFloatingOrb /> : null}
          <ScheduleEditSheet visible={editSheetOpen} onClose={closeEditSheet} />
        </>
      }
    >
      <Backdrop>
        <Animated.View
          importantForAccessibility={editSheetOpen ? "no-hide-descendants" : "auto"}
          style={[styles.slotWrap, slotMotion]}
        >
          <TabSlot detachInactiveScreens={Platform.OS !== "web"} renderFn={renderTab} />
        </Animated.View>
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
  slotWrap: {
    flex: 1,
  },
  tabScreen: { flex: 1, position: "relative", height: "100%" },
  focusedTab: { zIndex: 1, display: "flex", flexShrink: 0, flexGrow: 1 },
  inactiveTab: { zIndex: -1, display: "none", flexShrink: 1, flexGrow: 0 },
  hiddenTabList: {
    display: "none",
  },
});
