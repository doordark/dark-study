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
import { WhaleAvatar } from "@/components/WhaleAvatar";
import { useWhaleMemory } from "@/store/useWhaleMemory";
import { useWhalePet } from "@/store/useWhalePet";
import { usePrismTheme } from "@/theme/PrismThemeProvider";

interface TabRouteMeta {
  name: "index" | "grades" | "assistant" | "settings";
  href: "/" | "/grades" | "/assistant" | "/settings";
  label: string;
  icon: PrismDockDestination["icon"];
  selectedIcon: NonNullable<PrismDockDestination["selectedIcon"]>;
  isWhaleAnchor?: boolean;
}

const TAB_ROUTES: readonly TabRouteMeta[] = [
  {
    name: "index",
    href: "/",
    label: "课表",
    icon: "calendar-outline",
    selectedIcon: "calendar",
  },
  {
    name: "grades",
    href: "/grades",
    label: "成绩",
    icon: "school-outline",
    selectedIcon: "school",
  },
  {
    name: "assistant",
    href: "/assistant",
    label: "助手",
    icon: "chatbubble-ellipses-outline",
    selectedIcon: "chatbubble-ellipses",
    isWhaleAnchor: true,
  },
  {
    name: "settings",
    href: "/settings",
    label: "设置",
    icon: "options-outline",
    selectedIcon: "options",
  },
] as const;

function TabsGlassChrome() {
  const { switchTab, getTrigger } = useTabTrigger({ name: "index" });
  const { tabAnimation, useLegacyBackdrop } = usePrismTheme();
  const whaleActive = useWhaleMemory((s) => s.active);
  const petVisible = useWhalePet((s) => s.visible);
  const whaleMode = whaleActive || petVisible;
  const reducedMotion = useReducedMotion();

  const [keyboardVisible, setKeyboardVisible] = useState(false);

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
    for (let i = 0; i < TAB_ROUTES.length; i++) {
      if (getTrigger(TAB_ROUTES[i].name)?.isFocused) {
        return i;
      }
    }
    return 0;
  })();

  const destinations = useMemo<PrismDockDestination[]>(
    () =>
      TAB_ROUTES.map((route) => ({
        key: route.name,
        label: route.label,
        icon: route.icon,
        selectedIcon: route.selectedIcon,
        isWhaleAnchor: route.isWhaleAnchor,
        iconNode:
          route.isWhaleAnchor && whaleMode ? (
            <WhaleAvatar size={26} variant="dock" />
          ) : undefined,
      })),
    [whaleMode],
  );

  const handleSelect = useCallback(
    (index: number) => {
      const target = TAB_ROUTES[index];
      if (!target) return;
      switchTab(target.name, {});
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
    <PrismGlassHost
      transparentBackground={useLegacyBackdrop}
      overlay={
        <PrismNavigationDock
          destinations={destinations}
          selectedIndex={selectedIndex}
          onSelect={handleSelect}
          hidden={keyboardVisible}
          whaleWaveEnabled={whaleMode}
        />
      }
    >
      <Animated.View style={[styles.slotWrap, slotAnimStyle]}>
        <TabSlot />
      </Animated.View>
    </PrismGlassHost>
  );
}

export default function TabsLayout() {
  return (
    <Tabs style={styles.root}>
      <TabsGlassChrome />
      {/* 声明式注册 4 个 Tab 路由供 Expo Router TabRouter 维护状态与懒加载 */}
      <TabList style={styles.hiddenTabList}>
        {TAB_ROUTES.map((route) => (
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
