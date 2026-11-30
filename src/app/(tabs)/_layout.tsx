import { TabList, Tabs, TabSlot, TabTrigger, useTabTrigger } from "expo-router/ui";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Keyboard, Platform, StyleSheet } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import {
  PrismGlassHost,
  PrismNavigationDock,
  type PrismDockDestination,
} from "@/components/prism";
import { ScheduleEditSheet } from "@/components/schedule/ScheduleEditSheet";
import { usePrismTheme } from "@/theme/PrismThemeProvider";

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

function TabsGlassChrome() {
  const { switchTab, getTrigger } = useTabTrigger({ name: "index" });
  const { tabAnimation } = usePrismTheme();
  const reducedMotion = useReducedMotion();

  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [editSheetOpen, setEditSheetOpen] = useState(false);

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

  const handleSelect = useCallback(
    (index: number) => {
      const target = DOCK_ITEMS[index];
      if (!target) return;
      if (target.isAction) {
        setEditSheetOpen(true);
        return;
      }
      if (target.tabName) {
        switchTab(target.tabName, {});
      }
    },
    [switchTab],
  );

  // 根据 `tabAnimation`（slide / fade / none）驱动 Tab 内容区轻量过渡
  const slotOpacity = useSharedValue(1);
  const slotTranslateX = useSharedValue(0);
  const prevIndexRef = useRef(selectedIndex);

  useEffect(() => {
    const prev = prevIndexRef.current;
    prevIndexRef.current = selectedIndex;
    if (prev === selectedIndex) return;

    if (reducedMotion || tabAnimation === "none") {
      slotOpacity.set(1);
      slotTranslateX.set(0);
      return;
    }

    if (tabAnimation === "fade") {
      slotTranslateX.set(0);
      slotOpacity.set(0.62);
      slotOpacity.set(
        withTiming(1, {
          duration: 180,
          easing: Easing.out(Easing.cubic),
        }),
      );
      return;
    }

    const direction = selectedIndex > prev ? 1 : -1;
    slotTranslateX.set(direction * 20);
    slotOpacity.set(0.86);
    slotTranslateX.set(
      withTiming(0, {
        duration: 210,
        easing: Easing.out(Easing.cubic),
      }),
    );
    slotOpacity.set(
      withTiming(1, {
        duration: 210,
        easing: Easing.out(Easing.cubic),
      }),
    );
  }, [selectedIndex, tabAnimation, reducedMotion, slotOpacity, slotTranslateX]);

  useEffect(
    () => () => {
      cancelAnimation(slotOpacity);
      cancelAnimation(slotTranslateX);
    },
    [slotOpacity, slotTranslateX],
  );

  const slotAnimStyle = useAnimatedStyle(() => ({
    opacity: slotOpacity.get(),
    transform: [{ translateX: slotTranslateX.get() }],
  }));

  return (
    <>
      <PrismGlassHost
        transparentBackground
        overlay={
          <PrismNavigationDock
            destinations={destinations}
            selectedIndex={selectedIndex}
            onSelect={handleSelect}
            hidden={keyboardVisible}
          />
        }
      >
        <Animated.View style={[styles.slotWrap, slotAnimStyle]}>
          <TabSlot />
        </Animated.View>
      </PrismGlassHost>

      <ScheduleEditSheet
        visible={editSheetOpen}
        onClose={() => setEditSheetOpen(false)}
      />
    </>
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
  hiddenTabList: {
    display: "none",
  },
});
