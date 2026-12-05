import { useReducedMotion } from "react-native-reanimated";
import { DarkTheme, DefaultTheme, router, ThemeProvider, useNavigationContainerRef } from "expo-router";
import { Stack, type StackNavigationOptions } from "expo-router/js-stack";
import { StatusBar } from "expo-status-bar";
import { colorScheme as appColorScheme, useColorScheme } from "nativewind";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentProps, type PropsWithChildren } from "react";
import { ActivityIndicator, Animated, AppState, Easing, Platform, Pressable, Text, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { enableFreeze } from "react-native-screens";

import { useDataSession } from '@/store/useDataSession';
import { recoverInterruptedRestore } from '@/services/restoreTransaction';
import { flushPendingWrites, withPendingWritesSuspended } from '@/utils/coalescedWriter';
import { storageHealth } from '@/utils/coordinatedStorage';
import { disposeWhaleVoice, stopWhaleVoice } from "@/services/whaleVoice";
import { releaseVoiceCacheMemory } from "@/services/whaleVoiceCache";
import { stopAllSfx } from "@/services/soundEffects";
import { useSoundEffects } from "@/store/useSoundEffects";
import { useWhaleMemory } from "@/store/useWhaleMemory";
import { useWhalePet } from "@/store/useWhalePet";
import { useWhaleVoice } from "@/store/useWhaleVoice";

import { AppErrorBoundary } from "@/components/AppErrorBoundary";
import { CourseReminderSync } from "@/components/CourseReminderSync";
import { CourseWidgetSync } from "@/components/CourseWidgetSync";
import { ImportTaskOverlay } from "@/components/ImportTaskOverlay";
import { prismAlert, PrismAlertHost } from "@/components/prism/PrismAlertHost";
import { WhalePet } from "@/components/WhalePet";
import type { WhaleWaveRequest } from "@/components/WhaleSummonFX";
import { useSettings } from "@/store/useSettings";
import { PAGE_TRANSITION_CURVE, pageSlideDistance, pageTransitionDuration } from "@/theme/navigationMotion";
import { PrismThemeProvider, ThemeCrossFade, usePrismTheme } from "@/theme/PrismThemeProvider";
import { resolveSurfaceColor } from "@/theme/prismTokens";
import { LazyBoundary, lazyNamed } from "@/utils/lazyModule";
import "@/global.css";

if (Platform.OS !== "web") {
  try {
    enableFreeze(true);
  } catch {
    // Safe fallback in non-native or test environments.
  }
}

type WhaleSummonFXModule = typeof import("@/components/WhaleSummonFX");
let whaleFxModule: WhaleSummonFXModule | null = null;
function loadWhaleFx(): Promise<WhaleSummonFXModule> {
  if (whaleFxModule) return Promise.resolve(whaleFxModule);
  return import("@/components/WhaleSummonFX").then((mod) => {
    whaleFxModule = mod;
    return mod;
  });
}

const LazyWhaleWaveOverlay = lazyNamed(loadWhaleFx, "WhaleWaveOverlay");

function WhaleWaveReadySignal({
  onReady,
  onDispose,
}: {
  onReady: () => void;
  onDispose: () => void;
}) {
  useEffect(() => {
    onReady();
    return onDispose;
  }, [onReady, onDispose]);
  return null;
}

/** 衔接大肥鱼人格切换与主题色温变更时的全局径向水波纹扩散 */
function WhaleWaveCoordinator() {
  const navigationRef = useNavigationContainerRef();
  const whaleActive = useWhaleMemory((s) => s.active);
  const whalePetVisible = useWhalePet((s) => s.visible);
  const whaleOn = whaleActive || whalePetVisible;
  const [waveMounted, setWaveMounted] = useState(
    () => useWhaleMemory.getState().active || useWhalePet.getState().visible,
  );
  const overlayReadyRef = useRef(false);
  const pendingWaveRef = useRef<WhaleWaveRequest | null>(null);

  const fireWave = useCallback((req: WhaleWaveRequest) => {
    setWaveMounted(true);
    if (overlayReadyRef.current && whaleFxModule) {
      whaleFxModule.triggerWhaleWave(req);
      return;
    }
    pendingWaveRef.current = req;
  }, []);

  const handleOverlayReady = useCallback(() => {
    overlayReadyRef.current = true;
    const pending = pendingWaveRef.current;
    pendingWaveRef.current = null;
    if (pending && whaleFxModule) {
      whaleFxModule.triggerWhaleWave(pending);
    }
  }, []);

  const handleOverlayDispose = useCallback(() => {
    overlayReadyRef.current = false;
  }, []);

  useEffect(() => {
    let settingsReady = useSettings.persist.hasHydrated();
    const unsubHydrate = useSettings.persist.onFinishHydration(() => {
      settingsReady = true;
    });
    const unsubSettings = useSettings.subscribe((next, prev) => {
      if (!settingsReady) return;
      const currentRoute = navigationRef.isReady()
        ? (navigationRef.getCurrentRoute() as { name?: string } | undefined)
        : undefined;
      const routeName = currentRoute?.name;
      if (routeName !== "index" && routeName !== "(tabs)" && routeName !== "assistant") {
        return;
      }
      if (
        next.backgroundTint !== prev.backgroundTint ||
        next.appearance !== prev.appearance ||
        next.material !== prev.material
      ) {
        fireWave({ kind: "theme", tint: next.backgroundTint });
      }
    });
    const unsubMemory = useWhaleMemory.subscribe((next, prev) => {
      if (next.active) setWaveMounted(true);
      if (!prev.hydrated || !next.hydrated) return;
      if (next.active !== prev.active) {
        fireWave({
          kind: next.active ? "summon" : "leave",
          tint: useSettings.getState().backgroundTint,
          silent: true,
        });
      }
    });
    const unsubPet = useWhalePet.subscribe((next) => {
      if (next.visible) setWaveMounted(true);
    });
    return () => {
      unsubHydrate();
      unsubSettings();
      unsubMemory();
      unsubPet();
    };
  }, [fireWave, navigationRef]);

  if (!waveMounted && !whaleOn) return null;

  return (
    <LazyBoundary>
      <LazyWhaleWaveOverlay />
      <WhaleWaveReadySignal
        onReady={handleOverlayReady}
        onDispose={handleOverlayDispose}
      />
    </LazyBoundary>
  );
}

function StorageHealthMonitor() {
  const failedSaves = useSyncExternalStore(
    storageHealth.subscribe,
    storageHealth.getSnapshot,
    storageHealth.getSnapshot,
  );
  const alertedKeysRef = useRef<Set<string>>(new Set());
  const alertOpenRef = useRef(false);

  useEffect(() => {
    if (failedSaves.length === 0) {
      alertedKeysRef.current.clear();
      return;
    }
    const hasNewFailure = failedSaves.some((key) => !alertedKeysRef.current.has(key));
    if (!hasNewFailure || alertOpenRef.current) return;

    failedSaves.forEach((key) => alertedKeysRef.current.add(key));
    alertOpenRef.current = true;
    prismAlert(
      "本地数据保存失败",
      `${failedSaves.length} 项数据暂时未能写入本地，当前修改仍保留在内存中。`,
      [
        {
          text: "稍后再说",
          style: "cancel",
          onPress: () => {
            alertOpenRef.current = false;
          },
        },
        {
          text: "重试保存",
          onPress: () => {
            alertOpenRef.current = false;
            void flushPendingWrites()
              .catch(() => {})
              .finally(() => {
                if (storageHealth.getSnapshot().length > 0) {
                  prismAlert("重试仍未成功", "请检查设备剩余存储空间后重试。");
                }
              });
          },
        },
      ],
      {
        cancelable: true,
        onDismiss: () => {
          alertOpenRef.current = false;
        },
      },
    );
  }, [failedSaves]);

  return null;
}

function AppNavigationTheme({ children }: PropsWithChildren) {
  const { backgroundMode, colorScheme, isDark, primaryColor } = usePrismTheme();
  const navTheme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    const background = backgroundMode === "solid"
      ? resolveSurfaceColor(colorScheme, "page")
      : isDark
      ? "#0F1014"
      : "#EFEFF4";
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: primaryColor,
        background,
        card: backgroundMode === "solid"
          ? resolveSurfaceColor(colorScheme, "card")
          : isDark ? "#222328" : "#FAFAFA",
      },
    };
  }, [backgroundMode, colorScheme, isDark, primaryColor]);
  return <ThemeProvider value={navTheme}>{children}</ThemeProvider>;
}

export default function RootLayout() {
  const tabAnimation = useSettings((s) => s.tabAnimation);
  const reducedMotion = useReducedMotion();
  const screenOptions = useMemo<NonNullable<ComponentProps<typeof Stack>["screenOptions"]>>(() => {
    const timing = {
      animation: "timing" as const,
      config: {
        duration: pageTransitionDuration(tabAnimation),
        easing: Easing.bezier(...PAGE_TRANSITION_CURVE),
      },
    };
    const transitionSpec = { open: timing, close: timing };
    const chrome: StackNavigationOptions = {
      headerShown: false,
      presentation: "card",
      detachPreviousScreen: false,
      cardOverlayEnabled: false,
      cardShadowEnabled: false,
      gestureDirection: "horizontal",
    };
    const buildInterpolator = (
      isFarm: boolean,
    ): NonNullable<StackNavigationOptions["cardStyleInterpolator"]> => ({
      closing,
      current,
      index,
      inverted,
      layouts,
      next,
    }) => {
      // Stationary root card under a pushed route must not allocate an offscreen alpha layer.
      if (!isFarm && next && index === 0) return {};
      // Farm's terrain-ready reveal owns its opening animation.
      const progress = isFarm
        ? Animated.add(1, Animated.multiply(closing, Animated.subtract(current.progress, 1)))
        : current.progress;
      const translateX = tabAnimation === "slide"
        ? Animated.multiply(progress.interpolate({
            inputRange: [0, 1],
            outputRange: [pageSlideDistance(layouts.screen.width), 0],
            extrapolate: "clamp",
          }), inverted)
        : 0;
      return { cardStyle: { opacity: progress, transform: [{ translateX }] } };
    };
    const standardCardInterpolator = buildInterpolator(false);
    const farmCardInterpolator = buildInterpolator(true);
    return ({ route }): StackNavigationOptions => {
      const isFarm = route.name === "farm";
      if (reducedMotion || route.name === "(tabs)") return { ...chrome, animation: "none" };
      return {
        ...chrome,
        animation: "default",
        gestureEnabled: !isFarm && Platform.OS === "ios",
        transitionSpec,
        cardStyleInterpolator: isFarm ? farmCardInterpolator : standardCardInterpolator,
      };
    };
  }, [reducedMotion, tabAnimation]);
  const { colorScheme } = useColorScheme();
  const appearance = useSettings((s) => s.appearance);
  const primaryColor = useSettings((s) => s.primaryColor);
  const isDark = colorScheme !== "light";
  const dataRevision = useDataSession(s => s.revision);
  const restoring = useDataSession(s => s.restoring);
  const recoveryError = useDataSession(s => s.recoveryError);
  const [bootReady, setBootReady] = useState(false);
  const [bootError, setBootError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let mounted = true;
    void withPendingWritesSuspended(async () => {
      await recoverInterruptedRestore(undefined, async () => {
        await (await import('@/services/backupStorage')).hydrateBackupStores(true);
      });
    }).then(() => {
      if (mounted) {
        useDataSession.setState({ recoveryError: '' });
        setBootReady(true);
        void import('@/services/removeLegacyCloudBackup')
          .then(({ removeLegacyCloudBackup }) => removeLegacyCloudBackup())
          .catch(() => { /* Retry cleanup on the next launch. */ });
      }
    }).catch(error => { if (mounted) setBootError(error instanceof Error ? error.message : '数据恢复未完成'); });
    return () => { mounted = false; };
  }, [retry]);

  useEffect(() => {
    void useWhaleVoice.getState().hydrate();
    void useSoundEffects.getState().hydrate();
    const state = AppState.addEventListener("change", (next) => {
      if (next !== "active") {
        stopWhaleVoice();
        stopAllSfx();
        if (typeof releaseVoiceCacheMemory === "function") {
          releaseVoiceCacheMemory();
        }
        void flushPendingWrites().catch(() => {});
      }
    });
    const unsubscribe = useWhaleVoice.subscribe((next, prev) => {
      if (!next.on && prev.on) stopWhaleVoice();
    });
    const unsubscribeSfx = useSoundEffects.subscribe((next, prev) => {
      if (!next.on && prev.on) stopAllSfx();
    });
    return () => { state.remove(); unsubscribe(); unsubscribeSfx(); disposeWhaleVoice(); stopAllSfx(); };
  }, []);

  // Reapply the saved theme after storage hydration, including direct web loads.
  useEffect(() => {
    appColorScheme.set(appearance);
  }, [appearance]);

  if (!bootReady || recoveryError) return <GestureHandlerRootView style={{ flex: 1 }}><View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: isDark ? '#0F1014' : '#EFEFF4', gap: 16 }}>
    {(bootError || recoveryError) ? <><Text style={{ color: isDark ? '#F5F5F7' : '#1C1C1E' }}>{bootError || recoveryError}</Text><Pressable onPress={() => { setBootReady(false); setBootError(''); setRetry(value => value + 1); }}><Text style={{ color: primaryColor }}>重试恢复原数据</Text></Pressable></> : <ActivityIndicator color={primaryColor} />}
  </View></GestureHandlerRootView>;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <PrismThemeProvider>
        <AppNavigationTheme>
          <AppErrorBoundary isDark={isDark} primaryColor={primaryColor} onGoHome={() => router.replace("/")}>
            <Stack
              key={`navigation-${dataRevision}`}
              detachInactiveScreens={false}
              screenOptions={screenOptions}
            >
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="assistant" />
              <Stack.Screen name="settings/[category]" />
              <Stack.Screen name="edu-import" />
              <Stack.Screen name="import" options={{ presentation: "modal", detachPreviousScreen: false }} />
              <Stack.Screen name="whale-settings" options={{ presentation: "modal", detachPreviousScreen: false }} />
              <Stack.Screen name="farm" options={{ presentation: "transparentModal", detachPreviousScreen: false }} />
            </Stack>
          </AppErrorBoundary>
          {/* 全局导入任务悬浮层：分析进度弹窗 / 可拖动进度球，退出导入页后任务继续 */}
          <CourseReminderSync />
          <CourseWidgetSync />
          <ImportTaskOverlay />
          <StorageHealthMonitor />
          {/* 大肥鱼召唤、离开与主题切换时的水波纹层 */}
          <WhaleWaveCoordinator />
          {/* 大肥鱼桌宠：从对话里叫出来后常驻在所有页面之上 */}
          <WhalePet key={`pet-${dataRevision}`} />
          <ThemeCrossFade />
          {restoring ? <View style={{ position: 'absolute', inset: 0, backgroundColor: isDark ? '#0F1014EE' : '#EFEFF4EE', justifyContent: 'center', alignItems: 'center', gap: 14 }}>
            <ActivityIndicator color={primaryColor} /><Text style={{ color: isDark ? '#F5F5F7' : '#1C1C1E' }}>正在恢复数据…</Text>
          </View> : null}
          <PrismAlertHost />
          <StatusBar style={isDark ? "light" : "dark"} />
        </AppNavigationTheme>
      </PrismThemeProvider>
    </GestureHandlerRootView>
  );
}
