import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider, usePathname } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { colorScheme as appColorScheme, useColorScheme } from "nativewind";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, AppState, Platform, Pressable, Text, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { enableFreeze } from "react-native-screens";

import { useDataSession } from '@/store/useDataSession';
import { recoverInterruptedRestore } from '@/services/restoreTransaction';
import { flushPendingWrites, withPendingWritesSuspended } from '@/utils/coalescedWriter';
import { disposeWhaleVoice, stopWhaleVoice } from "@/services/whaleVoice";
import { releaseVoiceCacheMemory } from "@/services/whaleVoiceCache";
import { stopAllSfx } from "@/services/soundEffects";
import { useSoundEffects } from "@/store/useSoundEffects";
import { useWhaleMemory } from "@/store/useWhaleMemory";
import { useWhalePet } from "@/store/useWhalePet";
import { useWhaleVoice } from "@/store/useWhaleVoice";

import { AppErrorBoundary } from "@/components/AppErrorBoundary";
import { AssistantFloatingOrb } from "@/components/assistant/AssistantFloatingOrb";
import { CourseReminderSync } from "@/components/CourseReminderSync";
import { CourseWidgetSync } from "@/components/CourseWidgetSync";
import { ImportTaskOverlay } from "@/components/ImportTaskOverlay";
import { WebdavAutoSync } from "@/components/WebdavAutoSync";
import { WhalePet } from "@/components/WhalePet";
import type { WhaleWaveRequest } from "@/components/WhaleSummonFX";
import { useSettings } from "@/store/useSettings";
import { PrismThemeProvider, ThemeCrossFade } from "@/theme/PrismThemeProvider";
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

/** 衔接大肥鱼界面进出、人格切换与主题色温变更时的全局径向水波纹扩散 */
function WhaleWaveCoordinator() {
  const pathname = usePathname();
  const whaleActive = useWhaleMemory((s) => s.active);
  const whalePetVisible = useWhalePet((s) => s.visible);
  const whaleOn = whaleActive || whalePetVisible;
  const [waveMounted, setWaveMounted] = useState(
    () => useWhaleMemory.getState().active || useWhalePet.getState().visible,
  );
  const prevPathRef = useRef<string | null>(null);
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
    const prev = prevPathRef.current;
    prevPathRef.current = pathname;
    if (!prev || prev === pathname) return;
    const isWhaleActive = useWhaleMemory.getState().active || useWhalePet.getState().visible;
    if (!isWhaleActive) return;
    const tint = useSettings.getState().backgroundTint;
    if (prev === "/assistant" && pathname !== "/assistant") {
      fireWave({ kind: "exit", tint });
    } else if (prev !== "/assistant" && pathname === "/assistant") {
      fireWave({ kind: "enter", tint });
    }
  }, [pathname, fireWave]);

  useEffect(() => {
    let settingsReady = useSettings.persist.hasHydrated();
    const unsubHydrate = useSettings.persist.onFinishHydration(() => {
      settingsReady = true;
    });
    const unsubSettings = useSettings.subscribe((next, prev) => {
      if (!settingsReady) return;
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
  }, [fireWave]);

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

export default function RootLayout() {
  const { colorScheme } = useColorScheme();
  const appearance = useSettings((s) => s.appearance);
  const pureBlack = useSettings((s) => s.pureBlack);
  const primaryColor = useSettings((s) => s.primaryColor);
  const isDark = colorScheme !== "light";
  const dataRevision = useDataSession(s => s.revision);
  const restoring = useDataSession(s => s.restoring);
  const [bootReady, setBootReady] = useState(false);
  const [bootError, setBootError] = useState('');
  const [retry, setRetry] = useState(0);

  const navTheme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    const background = isDark
      ? pureBlack
        ? "#000000"
        : "#0F1014"
      : "#EFEFF4";
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: primaryColor,
        background,
        card: isDark ? (pureBlack ? "#121214" : "#222328") : "#FAFAFA",
      },
    };
  }, [isDark, pureBlack, primaryColor]);
  useEffect(() => {
    let mounted = true;
    void withPendingWritesSuspended(async () => {
      const recovered = await recoverInterruptedRestore();
      if (recovered) await (await import('@/services/backupStorage')).hydrateBackupStores();
    }).then(() => {
      if (mounted) setBootReady(true);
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

  if (!bootReady) return <GestureHandlerRootView style={{ flex: 1 }}><View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: isDark ? (pureBlack ? '#000000' : '#0F1014') : '#EFEFF4', gap: 16 }}>
    {bootError ? <><Text style={{ color: isDark ? '#F5F5F7' : '#1C1C1E' }}>{bootError}</Text><Pressable onPress={() => { setBootError(''); setRetry(value => value + 1); }}><Text style={{ color: primaryColor }}>重试恢复原数据</Text></Pressable></> : <ActivityIndicator color={primaryColor} />}
  </View></GestureHandlerRootView>;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider value={navTheme}>
        <PrismThemeProvider>
          <AppErrorBoundary isDark={isDark} onGoHome={() => router.replace("/")}>
            <Stack
              key={`navigation-${dataRevision}`}
              screenOptions={{
                headerShown: false,
                animation: "slide_from_bottom",
                contentStyle: { backgroundColor: "transparent" },
              }}
            >
              <Stack.Screen name="(tabs)" options={{ animation: "none" }} />
              <Stack.Screen
                name="assistant"
                options={{
                  presentation: "transparentModal",
                  animation: "none",
                  contentStyle: { backgroundColor: "transparent" },
                }}
              />
              <Stack.Screen name="import" options={{ presentation: "modal" }} />
              <Stack.Screen name="settings/[category]" options={{ animation: "slide_from_right" }} />
              <Stack.Screen name="whale-settings" options={{ presentation: "modal" }} />
              <Stack.Screen
                name="farm"
                options={{
                  presentation: "fullScreenModal",
                  animation: "none",
                  contentStyle: { backgroundColor: "#081224" },
                }}
              />
            </Stack>
          </AppErrorBoundary>
          {/* 全局导入任务悬浮层：分析进度弹窗 / 可拖动进度球，退出导入页后任务继续 */}
          <CourseReminderSync />
          <CourseWidgetSync />
          <WebdavAutoSync />
          <ImportTaskOverlay />
          {/* 大肥鱼进退场与主题切换径向扩散波纹层（精确锚定触发球/桌宠坐标） */}
          <WhaleWaveCoordinator />
          {/* 全局可拖动助手悬浮球（桌宠可见时自动隐藏并让位） */}
          <AssistantFloatingOrb />
          {/* 大肥鱼桌宠：从对话里叫出来后常驻在所有页面之上 */}
          <WhalePet key={`pet-${dataRevision}`} />
          <ThemeCrossFade />
          {restoring ? <View style={{ position: 'absolute', inset: 0, backgroundColor: isDark ? (pureBlack ? '#000000EE' : '#0F1014EE') : '#EFEFF4EE', justifyContent: 'center', alignItems: 'center', gap: 14 }}>
            <ActivityIndicator color={primaryColor} /><Text style={{ color: isDark ? '#F5F5F7' : '#1C1C1E' }}>正在恢复数据…</Text>
          </View> : null}
          <StatusBar style={isDark ? "light" : "dark"} />
        </PrismThemeProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
