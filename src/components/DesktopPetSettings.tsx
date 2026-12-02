import { generatePrismColorScheme, rgba } from "@/theme/hct";
import { usePrismTheme } from "@/theme/PrismThemeProvider";
import { PrismButton, PrismCard, PrismChip, PrismListGroup, PrismRow, PrismSwitch, usePrismNestedFill } from "@/components/prism";
import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useMemo, useRef, useState } from "react";
import { AppState, Platform, Pressable, Text, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { PetAnimation, type PetAnimationKind } from "@/components/PetAnimation";
import { useAnimationActive } from "@/hooks/useAnimationActive";
import { buildDesktopPetPayload } from "@/hooks/useDesktopPetSync";
import {
  desktopPetAvailable,
  desktopPetSupportsPanel,
  getDesktopPetStatus,
  openDesktopPetAppSettings,
  openDesktopPetPanel,
  requestDesktopPetBatteryWhitelist,
  requestDesktopPetPermission,
  startDesktopPet,
  stopDesktopPet,
} from "@/services/desktopPet";
import {
  useDesktopPet,
  type DesktopPanelTheme,
  type DesktopTapAction,
} from "@/store/useDesktopPet";
import { useActiveSchedule } from "@/store/useStore";
import { useWhaleMemory } from "@/store/useWhaleMemory";
import { useWhalePersona } from "@/store/useWhalePersona";
import { useWhalePet } from "@/store/useWhalePet";
import { tapHaptic } from "@/utils/haptics";
import { findUpcomingCourse } from "@/utils/whaleBehavior";
import { describeWhaleEmotion } from "@/utils/whaleEmotion";

const SCALE_OPTIONS = [
  { label: "小巧", hint: "85%", value: 0.85 },
  { label: "标准", hint: "100%", value: 1.0 },
  { label: "偏大", hint: "120%", value: 1.2 },
] as const;

const OPACITY_OPTIONS = [
  { label: "轻透", hint: "65%", value: 0.65 },
  { label: "柔和", hint: "82%", value: 0.82 },
  { label: "清晰", hint: "100%", value: 1.0 },
] as const;

const PANEL_THEME_OPTIONS: readonly { key: DesktopPanelTheme; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: "auto", label: "跟随系统", icon: "contrast-outline" },
  { key: "dark", label: "深海玻璃", icon: "moon-outline" },
  { key: "light", label: "冰晶浅色", icon: "sunny-outline" },
];

const TAP_ACTION_OPTIONS: readonly {
  key: DesktopTapAction;
  label: string;
  desc: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  {
    key: "interact",
    label: "摸头 / 戳戳互动",
    desc: "单击摸头或戳肚，双击 / 长按开互动卡片",
    icon: "heart-outline",
  },
  {
    key: "panel",
    label: "单击直开互动卡片",
    desc: "单手轻点立刻展开玻璃菜单，适合频繁喂饭查课表",
    icon: "sparkles-outline",
  },
];

function oemKeepAliveTip(manufacturer: string): string {
  const m = manufacturer.toLowerCase();
  if (/xiaomi|redmi|poco/.test(m)) {
    return "检测到小米 / HyperOS：建议在应用详情开启「自启动」、省电策略设为「无限制」，并在多任务界面下拉锁定 Dark Study。";
  }
  if (/oppo|oneplus|realme/.test(m)) {
    return "检测到 OPPO / ColorOS：建议开启「允许后台运行 / 自启动」，并在最近任务卡片右上角点击锁定应用。";
  }
  if (/vivo|iqoo/.test(m)) {
    return "检测到 vivo / OriginOS：建议在电池设置中允许「后台高耗电」，并在多任务界面下拉锁定应用。";
  }
  if (/huawei|honor/.test(m)) {
    return "检测到华为 / 荣耀：建议在「应用启动管理」中关闭自动管理，手动勾选允许后台活动。";
  }
  return "为避免系统清理后台桌宠，建议允许忽略电池优化，并在多任务界面锁定 Dark Study。";
}

export function DesktopPetSettings() {
  const { colorScheme, isDark: systemDark, primaryColor, effectiveColorStyle } = usePrismTheme();
  const blockFill = usePrismNestedFill("block");

  const running = useDesktopPet((s) => s.running);
  const visible = useDesktopPet((s) => s.visible);
  const permission = useDesktopPet((s) => s.permission);
  const ghostMode = useDesktopPet((s) => s.ghostMode);
  const edgeRest = useDesktopPet((s) => s.edgeRest);
  const batteryIgnored = useDesktopPet((s) => s.batteryIgnored);
  const manufacturer = useDesktopPet((s) => s.manufacturer);
  const autoFollow = useDesktopPet((s) => s.autoFollowBackground);
  const overlayMode = useDesktopPet((s) => s.overlayMode);
  const petScale = useDesktopPet((s) => s.petScale);
  const petOpacity = useDesktopPet((s) => s.petOpacity);
  const panelTheme = useDesktopPet((s) => s.panelTheme);
  const tapAction = useDesktopPet((s) => s.tapAction);
  const showBubbles = useDesktopPet((s) => s.showBubbles);

  const setAutoFollow = useDesktopPet((s) => s.setAutoFollowBackground);
  const setOverlayMode = useDesktopPet((s) => s.setOverlayMode);
  const setPetScale = useDesktopPet((s) => s.setPetScale);
  const setPetOpacity = useDesktopPet((s) => s.setPetOpacity);
  const setPanelTheme = useDesktopPet((s) => s.setPanelTheme);
  const setTapAction = useDesktopPet((s) => s.setTapAction);
  const setShowBubbles = useDesktopPet((s) => s.setShowBubbles);
  const toggleGhostMode = useDesktopPet((s) => s.toggleGhostMode);
  const toggleEdgeRest = useDesktopPet((s) => s.toggleEdgeRest);
  const refresh = useDesktopPet((s) => s.refresh);

  const showInAppPet = useWhalePet((s) => s.show);
  const care = useWhalePet((s) => s.care);
  const personaName = useWhalePersona((s) => s.persona.name);
  const emotion = useWhaleMemory((s) => s.emotion);
  const schedule = useActiveSchedule();

  const reduced = useReducedMotion();
  const animationActive = useAnimationActive();
  const pendingPermission = useRef<"always" | "auto" | "grant" | null>(null);
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [previewClip, setPreviewClip] = useState<PetAnimationKind>("idle");
  const [previewBubble, setPreviewBubble] = useState("点我体验全新液态玻璃互动面板～");

  const emotionDesc = useMemo(() => describeWhaleEmotion(emotion), [emotion]);
  const upcomingCourse = useMemo(() => findUpcomingCourse(schedule, new Date(), 240), [schedule]);

  const previewDark = panelTheme === "dark" || (panelTheme === "auto" && systemDark);
  const previewScheme = useMemo(() => generatePrismColorScheme({
    seedColor: primaryColor, style: effectiveColorStyle, brightness: previewDark ? "dark" : "light",
  }), [primaryColor, effectiveColorStyle, previewDark]);

  useEffect(() => {
    void refresh().catch(() => {});
  }, [refresh]);

  useEffect(() => {
    return () => {
      if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      if (!pendingPermission.current) {
        void refresh().catch(() => {});
        return;
      }
      const mode = pendingPermission.current;
      pendingPermission.current = null;
      void (async () => {
        try {
          const status = await getDesktopPetStatus();
          if (!status.permission) {
            setNotice("还没有悬浮窗权限，允许后才能在手机桌面陪你。");
            return;
          }
          if (mode === "grant") {
            await refresh();
            setNotice("悬浮窗权限已就绪！现在可以随时召唤大肥鱼去桌面了。");
            return;
          }
          if (mode === "always") {
            setOverlayMode("always");
            await startDesktopPet(buildDesktopPetPayload(reduced, false));
            await refresh();
            setNotice("大肥鱼已经常驻到桌面啦！按 Home 键即可体验全新液态玻璃互动卡片。");
          } else {
            setAutoFollow(true);
            setOverlayMode("auto");
            showInAppPet();
            await startDesktopPet(buildDesktopPetPayload(reduced, true));
            await refresh();
            setNotice("后台自动随行已就绪！切到桌面或其他应用时，她会无缝接力出来陪你。");
          }
        } catch (error) {
          setNotice(error instanceof Error ? error.message : "桌宠未能启动，请重试。");
        } finally {
          setBusy(false);
        }
      })();
    });
    return () => sub.remove();
  }, [refresh, reduced, setAutoFollow, setOverlayMode, showInAppPet]);

  const triggerPreviewAction = (clip: PetAnimationKind, text: string, duration = 2200) => {
    tapHaptic();
    if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
    setPreviewClip(clip);
    setPreviewBubble(text);
    previewTimerRef.current = setTimeout(() => {
      setPreviewClip("idle");
    }, duration);
  };

  const requestPermissionOnly = async () => {
    if (!desktopPetAvailable) return;
    setBusy(true);
    setNotice("");
    try {
      pendingPermission.current = "grant";
      await requestDesktopPetPermission();
      setNotice("请在系统页面开启「显示在其他应用上层」，开启后返回这里。");
    } catch (error) {
      pendingPermission.current = null;
      setBusy(false);
      setNotice(error instanceof Error ? error.message : "无法打开权限页面，请前往系统设置手动开启。");
    }
  };

  const toggleAlwaysDesktop = async () => {
    tapHaptic();
    setBusy(true);
    setNotice("");
    try {
      if (running && (overlayMode === "always" || visible)) {
        setOverlayMode("auto");
        await stopDesktopPet();
        await refresh();
        setNotice("桌面常驻桌宠已收回。");
      } else {
        const status = await getDesktopPetStatus();
        if (!status.permission) {
          pendingPermission.current = "always";
          await requestDesktopPetPermission();
          setNotice("请允许「显示在其他应用上层」，然后返回本软件。");
          return;
        }
        setOverlayMode("always");
        await startDesktopPet(buildDesktopPetPayload(reduced, false));
        await refresh();
        setNotice("大肥鱼已经常驻到桌面啦！双击或长按可展开液态玻璃互动卡片。");
      }
    } catch (error) {
      pendingPermission.current = null;
      setNotice(error instanceof Error ? error.message : "操作失败，请重试。");
    } finally {
      if (!pendingPermission.current) setBusy(false);
    }
  };

  const handleAutoFollowToggle = async (next: boolean) => {
    tapHaptic();
    setNotice("");
    if (!next) {
      setAutoFollow(false);
      if (overlayMode === "auto" && running) {
        await stopDesktopPet().catch(() => {});
        await refresh().catch(() => {});
      }
      setNotice("已关闭后台自动随行。");
      return;
    }
    if (!desktopPetAvailable) {
      setAutoFollow(true);
      return;
    }
    const status = await getDesktopPetStatus();
    if (!status.permission) {
      setBusy(true);
      pendingPermission.current = "auto";
      await requestDesktopPetPermission();
      setNotice("开启后台自动随行需要悬浮窗权限，允许后返回即可生效。");
      return;
    }
    setAutoFollow(true);
    setOverlayMode("auto");
    showInAppPet();
    await startDesktopPet(buildDesktopPetPayload(reduced, true)).catch(() => {});
    await refresh().catch(() => {});
    setNotice("后台自动随行已开启！退到桌面或其他软件时，大肥鱼会自动出来陪你。");
  };

  const isAlwaysActive = running && (overlayMode === "always" || visible);

  const statusMeta = useMemo(() => {
    if (!desktopPetAvailable) {
      return { label: Platform.OS === "android" ? "待更新原生包" : "仅应用内支持", dot: colorScheme.onSurfaceVariant };
    }
    if (!permission) return { label: "待授予悬浮权限", dot: colorScheme.warning };
    if (running && ghostMode) return { label: "防误触穿透中", dot: colorScheme.primary };
    if (running && edgeRest) return { label: "贴边安静休息中", dot: colorScheme.primary };
    if (running && visible) return { label: "桌面陪伴运行中", dot: colorScheme.success };
    if (running) return { label: "后台随行待命中", dot: colorScheme.primary };
    return { label: "未在桌面运行", dot: colorScheme.onSurfaceVariant };
  }, [permission, running, visible, ghostMode, edgeRest, colorScheme]);

  const previewPetWidth = Math.round(76 * petScale);
  const previewPetHeight = Math.round(previewPetWidth * 1.33);

  return (
    <View className="gap-4">
      {/* 1. 实时互动预览舞台 + 一键召唤主卡 */}
      <PrismListGroup>
        <View className="p-4">
          <View className="flex-row items-center justify-between">
            <View className="flex-1 pr-2">
              <Text className="text-[16px] font-extrabold" style={{ color: colorScheme.onSurface }}>
                桌面悬浮大肥鱼
              </Text>
              <Text className="mt-0.5 text-[11px]" style={{ color: colorScheme.onSurfaceVariant }}>
                液态玻璃悬浮互动卡片 · 贴边自适应展开
              </Text>
            </View>
            <View className="flex-row items-center rounded-full border px-2.5 py-1" style={{ borderColor: rgba(colorScheme.primary, 0.3), backgroundColor: rgba(colorScheme.primary, 0.1) }}>
              <View
                style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: statusMeta.dot }}
                className="mr-1.5"
              />
              <Text className="text-[10.5px] font-bold" style={{ color: colorScheme.onSurface }}>
                {statusMeta.label}
              </Text>
            </View>
          </View>

          {/* 沉浸式桌面效果实时预览舞台 */}
          <View className="mt-3.5 overflow-hidden rounded-[22px] border" style={{ borderColor: rgba(colorScheme.primary, 0.3) }}>
            <LinearGradient
              colors={
                [previewScheme.surfaceContainer, previewScheme.primaryContainer, previewScheme.surfaceBright]
              }
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={{ padding: 14 }}
            >
              {/* 模拟悬浮互动玻璃卡片预览 */}
              <View
                style={{
                  borderRadius: 18,
                  padding: 11,
                  backgroundColor: previewScheme.surfaceBright,
                  borderWidth: 1,
                  borderColor: rgba(previewScheme.primary, 0.22),
                }}
              >
                <View className="flex-row items-center justify-between">
                  <View className="flex-row items-center">
                    <Text
                      style={{ color: previewScheme.onSurface }}
                      className="text-[12.5px] font-extrabold"
                    >
                      {personaName}
                    </Text>
                    <View
                      style={{
                        backgroundColor: rgba(previewScheme.primary, 0.22),
                      }}
                      className="ml-2 rounded-full px-2 py-0.5"
                    >
                      <Text
                        style={{ color: previewScheme.primary }}
                        className="text-[9.5px] font-bold"
                      >
                        ● {emotionDesc.label}
                      </Text>
                    </View>
                  </View>
                  <Text
                    style={{ color: previewScheme.onSurfaceVariant }}
                    className="text-[9.5px] font-semibold"
                  >
                    饱食 {Math.round(care.fullness)} · 心情 {Math.round(care.mood)}
                  </Text>
                </View>

                {upcomingCourse ? (
                  <View
                    style={{
                      backgroundColor: rgba(previewScheme.primary, 0.22),
                      borderColor: rgba(previewScheme.primary, 0.22),
                    }}
                    className="mt-2 flex-row items-center justify-between rounded-xl border px-2.5 py-1.5"
                  >
                    <Text
                      numberOfLines={1}
                      style={{ color: previewScheme.primary }}
                      className="flex-1 text-[10px] font-bold"
                    >
                      下一节 · {upcomingCourse.name} · {upcomingCourse.minutesUntil}分钟后
                    </Text>
                    <Text style={{ color: previewScheme.primary }} className="ml-2 text-[10px] font-bold">
                      课表 ›
                    </Text>
                  </View>
                ) : null}

                {/* 互动试玩快捷胶囊 */}
                <View className="mt-2.5 flex-row gap-1.5">
                  {([
                    { label: "喂团子", icon: "fast-food-outline" as const, clip: "eat" as const, line: "嗷呜——白饭团子最好吃啦！" },
                    { label: "摸摸头", icon: "heart-outline" as const, clip: "cuddle" as const, line: "嘿嘿…手好暖，再摸一小会儿～" },
                    { label: "跳支舞", icon: "musical-notes-outline" as const, clip: "dance" as const, line: "♪ 扭一扭～今天也要加油呀！" },
                    { label: "贴边探头", icon: "moon-outline" as const, clip: "peek" as const, line: "我靠边歇会儿，不挡你屏幕哦～" },
                  ]).map((item) => (
                    <Pressable
                      key={item.label}
                      accessibilityRole="button"
                      onPress={() => triggerPreviewAction(item.clip, item.line)}
                      style={{
                        backgroundColor: previewScheme.surfaceBright,
                        borderColor: rgba(previewScheme.primary, 0.22),
                      }}
                      className="flex-1 items-center rounded-xl border py-1.5"
                    >
                      <Ionicons name={item.icon} size={13} color={previewScheme.primary} />
                      <Text
                        style={{ color: previewScheme.onSurface }}
                        className="mt-0.5 text-[9.5px] font-bold"
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              {/* 实时比例 & 透明度角色舞台 + 气泡预览 */}
              <View className="mt-3 flex-row items-center justify-between px-1">
                <View className="flex-1 pr-3">
                  {showBubbles ? (
                    <View
                      style={{
                        backgroundColor: previewScheme.surfaceBright,
                        borderColor: rgba(previewScheme.primary, 0.22),
                      }}
                      className="rounded-2xl border px-3 py-2"
                    >
                      <View className="flex-row items-center">
                        <View className="mr-1.5 h-1.5 w-1.5 rounded-full" style={{ backgroundColor: rgba(previewScheme.primary, 0.14) }} />
                        <Text
                          style={{ color: previewScheme.onSurface }}
                          className="flex-1 text-[11px] leading-4"
                        >
                          {previewBubble}
                        </Text>
                      </View>
                    </View>
                  ) : (
                    <Text
                      style={{ color: previewScheme.onSurfaceVariant }}
                      className="text-[11px] leading-4"
                    >
                      自主气泡已静音（主动喂饭/摸头时仍会回应）
                    </Text>
                  )}
                  <Text
                    style={{ color: previewScheme.primary }}
                    className="mt-2 text-[10px] font-semibold"
                  >
                    当前预览：体型 {Math.round(petScale * 100)}% · 透明度 {Math.round(petOpacity * 100)}%
                  </Text>
                </View>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="点击预览大肥鱼互动反应"
                  onPress={() =>
                    triggerPreviewAction(
                      previewClip === "cuddle" ? "happy" : "cuddle",
                      tapAction === "panel" ? "单击就能直接展开互动卡片啦～" : "嘿嘿，摸头好舒服呀～",
                    )
                  }
                  style={{ opacity: petOpacity, minWidth: 94, minHeight: 112 }}
                  className="items-center justify-center"
                >
                  <PetAnimation
                    kind={previewClip}
                    width={previewPetWidth}
                    height={previewPetHeight}
                    active={animationActive}
                  />
                </Pressable>
              </View>
            </LinearGradient>
          </View>

          {!desktopPetAvailable ? (
            <View className="mt-3 flex-row items-start rounded-2xl border p-3" style={{ borderColor: rgba(colorScheme.warning, 0.3), backgroundColor: rgba(colorScheme.warning, 0.1) }}>
              <Ionicons name="information-circle-outline" size={16} color={colorScheme.warning} style={{ marginTop: 1 }} />
              <Text className="ml-2 flex-1 text-[11.5px] leading-5" style={{ color: colorScheme.warning }}>
                {Platform.OS === "android"
                  ? "当前安装包尚未包含升级后的原生桌面悬浮模块，请安装重新构建的新 APK（Expo Go 不支持应用外悬浮）。"
                  : "应用外悬浮桌宠目前支持 Android 手机；网页与 iOS 保留完整的软件内互动桌宠。"}
              </Text>
            </View>
          ) : null}

          {/* 主召唤按钮 + 运行时快捷控制 */}
          <PrismButton
            label={isAlwaysActive ? "收回桌面桌宠" : "立刻常驻到桌面"}
            icon={isAlwaysActive ? "close-circle-outline" : "sparkles"}
            variant={isAlwaysActive ? "tonal" : "filled"}
            disabled={!desktopPetAvailable}
            loading={busy}
            fullWidth
            style={{ marginTop: 16 }}
            onPress={() => void toggleAlwaysDesktop()}
          />

          {/* 运行时三项快捷胶囊：展开互动卡 / 贴边休息 / 防误触穿透 */}
          {desktopPetAvailable && running ? (
            <View className="mt-2.5 flex-row gap-2">
              {desktopPetSupportsPanel ? (
                <PrismButton
                  label="呼出互动卡"
                  icon="apps-outline"
                  variant="tonal"
                  size="section"
                  style={{ flex: 1 }}
                  onPress={() => { void openDesktopPetPanel().catch(() => {}); }}
                />
              ) : null}
              <PrismChip
                label={edgeRest ? "唤醒她" : "贴边休息"}
                icon={edgeRest ? "sunny-outline" : "moon-outline"}
                selected={edgeRest}
                size="sm"
                style={{ flex: 1 }}
                onPress={() => { void toggleEdgeRest(!edgeRest).catch(() => {}); }}
              />
              <PrismChip
                label={ghostMode ? "恢复触控" : "防误触"}
                icon="eye-off-outline"
                selected={ghostMode}
                size="sm"
                style={{ flex: 1 }}
                onPress={() => { void toggleGhostMode(!ghostMode).catch(() => {}); }}
              />
            </View>
          ) : null}

          {notice ? (
            <View className="mt-3 flex-row items-start rounded-2xl px-3 py-2.5" style={{ backgroundColor: rgba(colorScheme.primary, 0.12) }}>
              <Ionicons name="sparkles-outline" size={14} color={colorScheme.primary} style={{ marginTop: 2 }} />
              <Text
                accessibilityLiveRegion="polite"
                className="ml-2 flex-1 text-[11.5px] leading-5" style={{ color: colorScheme.primary }}
              >
                {notice}
              </Text>
            </View>
          ) : null}
        </View>
      </PrismListGroup>

      {/* 2. 外观尺寸、透明度与液态玻璃主题 */}
      <PrismListGroup>
        <View className="p-4">
          <View className="flex-row items-center">
            <Ionicons name="color-palette-outline" size={17} color={colorScheme.primary} />
            <Text className="ml-2 text-[15px] font-bold" style={{ color: colorScheme.onSurface }}>
              外观与玻璃质感
            </Text>
          </View>
          <Text className="mt-1 text-[11px]" style={{ color: colorScheme.onSurfaceVariant }}>
            调整后实时同步到桌面悬浮大肥鱼，无需重启服务
          </Text>

          {/* 体型大小 */}
          <Text className="mt-3.5 text-[12px] font-semibold" style={{ color: colorScheme.onSurfaceVariant }}>
            桌面体型尺寸
          </Text>
          <View className="mt-2 flex-row gap-2">
            {SCALE_OPTIONS.map((opt) => {
              const active = Math.abs(petScale - opt.value) < 0.05;
              return (
                <PrismChip
                  key={opt.label}
                  label={opt.label}
                  accessibilityLabel={opt.label + "，" + opt.hint}
                  selected={active}
                  accessibilityRole="radio"
                  size="sm"
                  style={{ flex: 1 }}
                  onPress={() => setPetScale(opt.value)}
                />
              );
            })}
          </View>

          {/* 本体透明度 */}
          <Text className="mt-4 text-[12px] font-semibold" style={{ color: colorScheme.onSurfaceVariant }}>
            桌宠透明度（兼顾阅读与打游戏不遮挡）
          </Text>
          <View className="mt-2 flex-row gap-2">
            {OPACITY_OPTIONS.map((opt) => {
              const active = Math.abs(petOpacity - opt.value) < 0.05;
              return (
                <PrismChip
                  key={opt.label}
                  label={opt.label}
                  accessibilityLabel={opt.label + "，" + opt.hint}
                  selected={active}
                  accessibilityRole="radio"
                  size="sm"
                  style={{ flex: 1 }}
                  onPress={() => setPetOpacity(opt.value)}
                />
              );
            })}
          </View>

          {/* 互动卡片主题 */}
          <Text className="mt-4 text-[12px] font-semibold" style={{ color: colorScheme.onSurfaceVariant }}>
            互动面板与气泡主题
          </Text>
          <View className="mt-2 flex-row gap-2">
            {PANEL_THEME_OPTIONS.map((opt) => {
              const active = panelTheme === opt.key;
              return (
                <PrismChip
                  key={opt.key}
                  label={opt.label}
                  icon={opt.icon}
                  selected={active}
                  accessibilityRole="radio"
                  size="sm"
                  style={{ flex: 1 }}
                  onPress={() => setPanelTheme(opt.key)}
                />
              );
            })}
          </View>
        </View>
      </PrismListGroup>

      {/* 3. 互动偏好与手势指南 */}
      <PrismListGroup>
        <View className="p-4">
          <View className="flex-row items-center">
            <Ionicons name="hand-right-outline" size={17} color={colorScheme.primary} />
            <Text className="ml-2 text-[15px] font-bold" style={{ color: colorScheme.onSurface }}>
              互动偏好与手势
            </Text>
          </View>

          {/* 切后台自动随行 */}
          <View className="mt-3.5 flex-row items-center justify-between rounded-2xl px-3.5 py-3" style={{ backgroundColor: blockFill }}>
            <View className="flex-1 pr-3">
              <Text className="text-[13px] font-bold" style={{ color: colorScheme.onSurface }}>
                切后台自动出现在桌面
              </Text>
              <Text className="mt-0.5 text-[11px] leading-4" style={{ color: colorScheme.onSurfaceVariant }}>
                在软件内叫出桌宠后，按 Home 键或切应用 0ms 无缝接力到桌面；待命时自动释放贴图内存
              </Text>
            </View>
            <PrismSwitch
              accessibilityLabel="切后台自动出现在桌面"
              value={autoFollow}
              disabled={busy || !desktopPetAvailable}
              onValueChange={(v) => void handleAutoFollowToggle(v)}
            />
          </View>

          {/* 自主冒泡对话 */}
          <View className="mt-2.5 flex-row items-center justify-between rounded-2xl px-3.5 py-3" style={{ backgroundColor: blockFill }}>
            <View className="flex-1 pr-3">
              <Text className="text-[13px] font-bold" style={{ color: colorScheme.onSurface }}>
                自主冒泡对话与闲聊
              </Text>
              <Text className="mt-0.5 text-[11px] leading-4" style={{ color: colorScheme.onSurfaceVariant }}>
                关闭后更安静专注，但课前倒计时与你主动摸头/喂饭仍会温柔回应
              </Text>
            </View>
            <PrismSwitch
              accessibilityLabel="自主冒泡对话与闲聊"
              value={showBubbles}
              onValueChange={(v) => {
                tapHaptic();
                setShowBubbles(v);
              }}
            />
          </View>

          {/* 单击手势偏好 */}
          <Text className="mt-4 text-[12px] font-semibold" style={{ color: colorScheme.onSurfaceVariant }}>
            单击桌宠触发方式
          </Text>
          <View className="mt-2 gap-2">
            {TAP_ACTION_OPTIONS.map((opt) => {
              const active = tapAction === opt.key;
              return (
                <PrismCard key={opt.key}>
                  <PrismRow
                    leading={<Ionicons name={opt.icon} size={16} color={active ? colorScheme.primary : colorScheme.onSurfaceVariant} />}
                    title={opt.label}
                    subtitle={opt.desc}
                    accessibilityRole="radio"
                    selected={active}
                    onPress={() => setTapAction(opt.key)}
                  />
                </PrismCard>
              );
            })}
          </View>
        </View>
      </PrismListGroup>

      {/* 4. 权限与后台保活引导卡片（Android） */}
      {Platform.OS === "android" && desktopPetAvailable ? (
        <PrismListGroup>
          <View className="p-4">
            <View className="flex-row items-center">
              <Ionicons name="shield-checkmark-outline" size={17} color={colorScheme.primary} />
              <Text className="ml-2 text-[15px] font-bold" style={{ color: colorScheme.onSurface }}>
                权限与防系统清理
              </Text>
            </View>

            {/* 权限状态条目 1：悬浮窗 */}
            <View className="mt-3 flex-row items-center justify-between rounded-2xl px-3 py-2.5" style={{ backgroundColor: blockFill }}>
              <View className="flex-1 pr-2">
                <Text className="text-[12.5px] font-bold" style={{ color: colorScheme.onSurface }}>
                  显示在其他应用上层
                </Text>
                <Text className="mt-0.5 text-[10.5px]" style={{ color: colorScheme.onSurfaceVariant }}>
                  {permission ? "已授权 · 可自由悬浮于桌面和其他软件上方" : "必须开启才能在桌面看到大肥鱼"}
                </Text>
              </View>
              {permission ? (
                <View className="flex-row items-center rounded-full px-2.5 py-1" style={{ backgroundColor: rgba(colorScheme.success, 0.15) }}>
                  <Ionicons name="checkmark-circle" size={13} color={colorScheme.success} />
                  <Text className="ml-1 text-[10.5px] font-bold" style={{ color: colorScheme.success }}>
                    已就绪
                  </Text>
                </View>
              ) : (
                <PrismButton label="去开启" size="section" variant="filled" onPress={() => void requestPermissionOnly()} />
              )}
            </View>

            {/* 权限状态条目 2：电池优化白名单 */}
            <View className="mt-2 flex-row items-center justify-between rounded-2xl px-3 py-2.5" style={{ backgroundColor: blockFill }}>
              <View className="flex-1 pr-2">
                <Text className="text-[12.5px] font-bold" style={{ color: colorScheme.onSurface }}>
                  忽略电池优化（后台保活）
                </Text>
                <Text className="mt-0.5 text-[10.5px]" style={{ color: colorScheme.onSurfaceVariant }}>
                  {batteryIgnored ? "已放行 · 切后台不易被系统误杀" : "建议放行，防止锁屏或切应用后桌宠被回收"}
                </Text>
              </View>
              {batteryIgnored ? (
                <View className="flex-row items-center rounded-full px-2.5 py-1" style={{ backgroundColor: rgba(colorScheme.success, 0.15) }}>
                  <Ionicons name="checkmark-circle" size={13} color={colorScheme.success} />
                  <Text className="ml-1 text-[10.5px] font-bold" style={{ color: colorScheme.success }}>
                    已放行
                  </Text>
                </View>
              ) : (
                <PrismButton
                  label="去放行"
                  size="section"
                  variant="filled"
                  onPress={() => {
                    tapHaptic();
                    void requestDesktopPetBatteryWhitelist().catch(() => {});
                  }}
                />
              )}
            </View>

            <Text className="mt-3 text-[11px] leading-5" style={{ color: colorScheme.onSurfaceVariant }}>
              {oemKeepAliveTip(manufacturer)}
            </Text>

            <PrismButton
              label="打开系统应用详情"
              icon="settings-outline"
              variant="tonal"
              fullWidth
              size="bar"
              style={{ marginTop: 12 }}
              onPress={() => { void openDesktopPetAppSettings().catch(() => {}); }}
            />
          </View>
        </PrismListGroup>
      ) : null}
    </View>
  );
}
