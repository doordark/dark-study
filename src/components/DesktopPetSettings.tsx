import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AppState,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useReducedMotion } from "react-native-reanimated";

import {
  PetAnimation,
  getPetMotionDurationMs,
  type PetAnimationKind,
} from "@/components/PetAnimation";
import {
  PrismButton,
  PrismChip,
  PrismListGroup,
  PrismRow,
  PrismSegmentedControl,
  PrismSwitch,
} from "@/components/prism";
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
import { useWhalePet } from "@/store/useWhalePet";
import { generatePrismColorScheme, rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import { tapHaptic } from "@/utils/haptics";

const SCALE_OPTIONS = [
  { key: 0.85, label: "小巧" },
  { key: 1.0, label: "标准" },
  { key: 1.2, label: "偏大" },
] as const;

const OPACITY_OPTIONS = [
  { key: 0.65, label: "轻透" },
  { key: 0.82, label: "柔和" },
  { key: 1.0, label: "清晰" },
] as const;

const PANEL_THEME_OPTIONS: readonly {
  key: DesktopPanelTheme;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { key: "auto", label: "跟随系统", icon: "contrast-outline" },
  { key: "dark", label: "深海玻璃", icon: "moon-outline" },
  { key: "light", label: "冰晶浅色", icon: "sunny-outline" },
];

const TAP_ACTION_OPTIONS: readonly {
  key: DesktopTapAction;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { key: "interact", label: "摸头互动", icon: "heart-outline" },
  { key: "panel", label: "直开面板", icon: "sparkles-outline" },
];

function IconBadge({ icon }: { icon: keyof typeof Ionicons.glyphMap }) {
  const { colorScheme, isDark } = usePrismTheme();
  return (
    <View
      style={[
        styles.iconBadge,
        { backgroundColor: rgba(colorScheme.primary, isDark ? 0.2 : 0.12) },
      ]}
    >
      <Ionicons name={icon} size={18} color={colorScheme.primary} />
    </View>
  );
}

export function DesktopPetSettings() {
  const {
    colorScheme,
    isDark: systemDark,
    primaryColor,
    effectiveColorStyle,
  } = usePrismTheme();
  const labelSize = useScaledFont(13);
  const hintSize = useScaledFont(11.5);
  const statusSize = useScaledFont(12);

  const running = useDesktopPet((s) => s.running);
  const visible = useDesktopPet((s) => s.visible);
  const permission = useDesktopPet((s) => s.permission);
  const ghostMode = useDesktopPet((s) => s.ghostMode);
  const edgeRest = useDesktopPet((s) => s.edgeRest);
  const batteryIgnored = useDesktopPet((s) => s.batteryIgnored);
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

  const reduced = useReducedMotion();
  const animationActive = useAnimationActive();
  const pendingPermission = useRef<"always" | "auto" | "grant" | null>(null);
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [previewClip, setPreviewClip] = useState<PetAnimationKind>("idle");

  const previewDark =
    panelTheme === "dark" || (panelTheme === "auto" && systemDark);
  const previewScheme = useMemo(
    () =>
      generatePrismColorScheme({
        seedColor: primaryColor,
        style: effectiveColorStyle,
        brightness: previewDark ? "dark" : "light",
      }),
    [primaryColor, effectiveColorStyle, previewDark],
  );

  useEffect(() => {
    void refresh().catch(() => {});
  }, [refresh]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      pendingPermission.current = null;
      if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active" || !mountedRef.current) return;
      if (!pendingPermission.current) {
        void refresh().catch(() => {});
        return;
      }
      const mode = pendingPermission.current;
      pendingPermission.current = null;
      void (async () => {
        try {
          const status = await getDesktopPetStatus();
          if (!mountedRef.current) return;
          if (!status.permission) {
            setNotice("尚未授予悬浮窗权限。");
            return;
          }
          if (mode === "grant") {
            await refresh();
            if (mountedRef.current) setNotice("悬浮窗权限已就绪。");
            return;
          }
          if (mode === "always") {
            setOverlayMode("always");
            await startDesktopPet(buildDesktopPetPayload(reduced, false));
            await refresh();
            if (mountedRef.current) setNotice("大肥鱼已常驻桌面。");
          } else {
            setAutoFollow(true);
            setOverlayMode("auto");
            showInAppPet();
            await startDesktopPet(buildDesktopPetPayload(reduced, true));
            await refresh();
            if (mountedRef.current) setNotice("后台自动随行已开启。");
          }
        } catch (error) {
          if (mountedRef.current) {
            setNotice(
              error instanceof Error ? error.message : "桌宠未能启动，请重试。",
            );
          }
        } finally {
          if (mountedRef.current) setBusy(false);
        }
      })();
    });
    return () => sub.remove();
  }, [refresh, reduced, setAutoFollow, setOverlayMode, showInAppPet]);

  const previewCycleRef = useRef(0);
  const triggerPreviewTap = () => {
    tapHaptic();
    if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
    const clips: PetAnimationKind[] = [
      "cuddle",
      "heart",
      "drink",
      "dance_idol",
      "dance_wiggle",
      "dance_waltz",
      "happy",
      "stretch",
      "play_tail",
    ];
    const next = clips[previewCycleRef.current % clips.length];
    previewCycleRef.current += 1;
    setPreviewClip(next);
    const duration = next.startsWith("dance_") ? getPetMotionDurationMs(next) * 2 : getPetMotionDurationMs(next);
    previewTimerRef.current = setTimeout(() => {
      if (mountedRef.current) setPreviewClip("idle");
    }, duration + 60);
  };

  const requestPermissionOnly = async () => {
    if (!desktopPetAvailable) return;
    setBusy(true);
    setNotice("");
    try {
      pendingPermission.current = "grant";
      await requestDesktopPetPermission();
      if (mountedRef.current) setNotice("请在系统页面开启悬浮窗权限。");
    } catch (error) {
      pendingPermission.current = null;
      if (mountedRef.current) {
        setBusy(false);
        setNotice(
          error instanceof Error
            ? error.message
            : "无法打开权限页面，请前往系统设置开启。",
        );
      }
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
        if (mountedRef.current) setNotice("已收回桌面桌宠。");
      } else {
        const status = await getDesktopPetStatus();
        if (!mountedRef.current) return;
        if (!status.permission) {
          pendingPermission.current = "always";
          await requestDesktopPetPermission();
          if (mountedRef.current) setNotice("请先开启悬浮窗权限。");
          return;
        }
        setOverlayMode("always");
        await startDesktopPet(buildDesktopPetPayload(reduced, false));
        await refresh();
        if (mountedRef.current) setNotice("大肥鱼已常驻桌面。");
      }
    } catch (error) {
      pendingPermission.current = null;
      if (mountedRef.current) {
        setNotice(error instanceof Error ? error.message : "操作失败，请重试。");
      }
    } finally {
      if (mountedRef.current && !pendingPermission.current) setBusy(false);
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
      return;
    }
    if (!desktopPetAvailable) {
      setAutoFollow(true);
      return;
    }
    setBusy(true);
    try {
      const status = await getDesktopPetStatus();
      if (!mountedRef.current) return;
      if (!status.permission) {
        pendingPermission.current = "auto";
        await requestDesktopPetPermission();
        if (mountedRef.current) setNotice("请先开启悬浮窗权限。");
        return;
      }
      setAutoFollow(true);
      setOverlayMode("auto");
      showInAppPet();
      await startDesktopPet(buildDesktopPetPayload(reduced, true));
      await refresh();
      if (mountedRef.current) setNotice("后台自动随行已开启。");
    } catch (error) {
      pendingPermission.current = null;
      if (mountedRef.current) {
        setNotice(
          error instanceof Error
            ? error.message
            : "无法开启后台自动随行，请重试。",
        );
      }
    } finally {
      if (mountedRef.current && !pendingPermission.current) {
        setBusy(false);
      }
    }
  };

  const isAlwaysActive = running && (overlayMode === "always" || visible);

  const statusMeta = useMemo(() => {
    if (!desktopPetAvailable) {
      return {
        label: Platform.OS === "android" ? "待更新原生包" : "仅应用内支持",
        dot: colorScheme.onSurfaceVariant,
      };
    }
    if (!permission) return { label: "待开启权限", dot: colorScheme.warning };
    if (running && ghostMode)
      return { label: "防误触穿透中", dot: colorScheme.primary };
    if (running && edgeRest)
      return { label: "贴边休息中", dot: colorScheme.primary };
    if (running && visible)
      return { label: "桌面运行中", dot: colorScheme.success };
    if (running) return { label: "后台待命中", dot: colorScheme.primary };
    return { label: "未运行", dot: colorScheme.onSurfaceVariant };
  }, [permission, running, visible, ghostMode, edgeRest, colorScheme]);

  const closestScaleKey = useMemo(
    () =>
      SCALE_OPTIONS.reduce((best, item) =>
        Math.abs(petScale - item.key) < Math.abs(petScale - best.key)
          ? item
          : best,
      ).key,
    [petScale],
  );

  const closestOpacityKey = useMemo(
    () =>
      OPACITY_OPTIONS.reduce((best, item) =>
        Math.abs(petOpacity - item.key) < Math.abs(petOpacity - best.key)
          ? item
          : best,
      ).key,
    [petOpacity],
  );

  const previewPetWidth = Math.round(62 * petScale);
  const previewPetHeight = Math.round(previewPetWidth * 1.33);

  return (
    <View style={styles.root}>
      {/* 1. 紧凑状态预览与召唤入口 */}
      <View style={styles.groupWrap}>
        <PrismListGroup header="桌面桌宠" atTop>
          <View style={styles.groupBlock}>
            <View style={styles.previewRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="点击预览大肥鱼互动"
                onPress={triggerPreviewTap}
                style={styles.previewStageWrap}
              >
                <LinearGradient
                  colors={[
                    previewScheme.surfaceContainer,
                    previewScheme.primaryContainer,
                  ]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={[
                    styles.previewStage,
                    { borderColor: rgba(colorScheme.primary, 0.24) },
                  ]}
                >
                  <View style={{ opacity: petOpacity }}>
                    <PetAnimation
                      kind={previewClip}
                      width={previewPetWidth}
                      height={previewPetHeight}
                      active={animationActive}
                    />
                  </View>
                </LinearGradient>
              </Pressable>

              <View style={styles.previewControls}>
                <View style={styles.statusRow}>
                  <View
                    style={[
                      styles.statusDot,
                      { backgroundColor: statusMeta.dot },
                    ]}
                  />
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.statusTitle,
                      { fontSize: statusSize, color: colorScheme.onSurface },
                    ]}
                  >
                    {statusMeta.label}
                  </Text>
                </View>

                <Text
                  numberOfLines={1}
                  style={{
                    fontSize: hintSize,
                    color: colorScheme.onSurfaceVariant,
                  }}
                >
                  体型 {Math.round(petScale * 100)}% · 透明度{" "}
                  {Math.round(petOpacity * 100)}%
                </Text>

                <PrismButton
                  label={isAlwaysActive ? "收回桌面桌宠" : "立刻常驻到桌面"}
                  icon={isAlwaysActive ? "close-circle-outline" : "sparkles"}
                  variant={isAlwaysActive ? "tonal" : "filled"}
                  size="section"
                  disabled={!desktopPetAvailable}
                  loading={busy}
                  fullWidth
                  onPress={() => void toggleAlwaysDesktop()}
                />
              </View>
            </View>

            {desktopPetAvailable && running ? (
              <View style={styles.runtimeRow}>
                {desktopPetSupportsPanel ? (
                  <PrismButton
                    label="呼出互动卡"
                    icon="apps-outline"
                    variant="tonal"
                    size="compact"
                    style={styles.flexOne}
                    onPress={() => {
                      void openDesktopPetPanel().catch(() => {});
                    }}
                  />
                ) : null}
                <PrismChip
                  label={edgeRest ? "唤醒她" : "贴边休息"}
                  icon={edgeRest ? "sunny-outline" : "moon-outline"}
                  selected={edgeRest}
                  size="sm"
                  style={styles.flexOne}
                  onPress={() => {
                    void toggleEdgeRest(!edgeRest).catch(() => {});
                  }}
                />
                <PrismChip
                  label={ghostMode ? "恢复触控" : "防误触"}
                  icon="eye-off-outline"
                  selected={ghostMode}
                  size="sm"
                  style={styles.flexOne}
                  onPress={() => {
                    void toggleGhostMode(!ghostMode).catch(() => {});
                  }}
                />
              </View>
            ) : null}

            {!desktopPetAvailable ? (
              <Text
                style={[
                  styles.bannerText,
                  { fontSize: hintSize, color: colorScheme.warning },
                ]}
              >
                {Platform.OS === "android"
                  ? "当前安装包未包含桌面悬浮模块，请安装新构建的 APK。"
                  : "应用外悬浮仅支持 Android，当前保留软件内桌宠。"}
              </Text>
            ) : null}

            {notice ? (
              <Text
                accessibilityLiveRegion="polite"
                style={[
                  styles.bannerText,
                  { fontSize: hintSize, color: colorScheme.primary },
                ]}
              >
                {notice}
              </Text>
            ) : null}
          </View>
        </PrismListGroup>
      </View>

      {/* 2. 外观设置（分段器撑满宽度，无冗余副标题与括号） */}
      <View style={styles.groupWrap}>
        <PrismListGroup header="外观设置">
          <View style={styles.groupBlock}>
            <Text
              style={[
                styles.fieldLabel,
                { fontSize: labelSize, color: colorScheme.onSurfaceVariant },
              ]}
            >
              桌面体型尺寸
            </Text>
            <PrismSegmentedControl
              size="sm"
              options={SCALE_OPTIONS}
              value={closestScaleKey}
              onChange={(next) => setPetScale(next)}
            />

            <Text
              style={[
                styles.fieldLabel,
                styles.fieldSpacing,
                { fontSize: labelSize, color: colorScheme.onSurfaceVariant },
              ]}
            >
              桌宠透明度
            </Text>
            <PrismSegmentedControl
              size="sm"
              options={OPACITY_OPTIONS}
              value={closestOpacityKey}
              onChange={(next) => setPetOpacity(next)}
            />

            <Text
              style={[
                styles.fieldLabel,
                styles.fieldSpacing,
                { fontSize: labelSize, color: colorScheme.onSurfaceVariant },
              ]}
            >
              互动面板主题
            </Text>
            <PrismSegmentedControl
              size="sm"
              options={PANEL_THEME_OPTIONS}
              value={panelTheme}
              onChange={setPanelTheme}
            />
          </View>
        </PrismListGroup>
      </View>

      {/* 3. 互动设置（极简开关行 + 触发方式分段器） */}
      <View style={styles.groupWrap}>
        <PrismListGroup header="互动设置" separatorInset={66}>
          <PrismRow
            leading={<IconBadge icon="phone-portrait-outline" />}
            title="切后台自动出现在桌面"
            trailing={
              <PrismSwitch
                accessibilityLabel="切后台自动出现在桌面"
                value={autoFollow}
                disabled={busy || !desktopPetAvailable}
                onValueChange={(v) => void handleAutoFollowToggle(v)}
              />
            }
          />
          <PrismRow
            leading={<IconBadge icon="chatbubble-ellipses-outline" />}
            title="自主冒泡对话与闲聊"
            trailing={
              <PrismSwitch
                accessibilityLabel="自主冒泡对话与闲聊"
                value={showBubbles}
                onValueChange={(v) => {
                  tapHaptic();
                  setShowBubbles(v);
                }}
              />
            }
          />
          <View style={styles.groupBlock}>
            <Text
              style={[
                styles.fieldLabel,
                { fontSize: labelSize, color: colorScheme.onSurfaceVariant },
              ]}
            >
              单击桌宠触发方式
            </Text>
            <PrismSegmentedControl
              size="sm"
              options={TAP_ACTION_OPTIONS}
              value={tapAction}
              onChange={setTapAction}
            />
          </View>
        </PrismListGroup>
      </View>

      {/* 4. 系统权限（Android） */}
      {Platform.OS === "android" && desktopPetAvailable ? (
        <View style={styles.groupWrap}>
          <PrismListGroup header="系统权限" separatorInset={66}>
            <PrismRow
              leading={<IconBadge icon="layers-outline" />}
              title="悬浮窗权限"
              value={permission ? "已开启" : undefined}
              trailing={
                !permission ? (
                  <PrismButton
                    label="去开启"
                    size="compact"
                    variant="filled"
                    onPress={() => void requestPermissionOnly()}
                  />
                ) : undefined
              }
            />
            <PrismRow
              leading={<IconBadge icon="battery-charging-outline" />}
              title="忽略电池优化"
              value={batteryIgnored ? "已放行" : undefined}
              trailing={
                !batteryIgnored ? (
                  <PrismButton
                    label="去放行"
                    size="compact"
                    variant="filled"
                    onPress={() => {
                      tapHaptic();
                      void requestDesktopPetBatteryWhitelist().catch(() => {});
                    }}
                  />
                ) : undefined
              }
            />
            <PrismRow
              leading={<IconBadge icon="settings-outline" />}
              title="系统应用详情"
              chevron
              onPress={() => {
                void openDesktopPetAppSettings().catch(() => {});
              }}
            />
          </PrismListGroup>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    paddingBottom: 8,
  },
  groupWrap: {
    marginBottom: 16,
  },
  groupBlock: {
    padding: 16,
  },
  iconBadge: {
    width: 36,
    height: 36,
    borderRadius: 11,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
  },
  previewRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  previewStageWrap: {
    flexShrink: 0,
  },
  previewStage: {
    width: 92,
    height: 104,
    borderRadius: AppCorner.lg,
    borderCurve: "continuous",
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  previewControls: {
    flex: 1,
    gap: 8,
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  statusTitle: {
    fontWeight: "700",
  },
  runtimeRow: {
    marginTop: 12,
    flexDirection: "row",
    gap: 8,
  },
  flexOne: {
    flex: 1,
  },
  bannerText: {
    marginTop: 10,
    fontWeight: "500",
  },
  fieldLabel: {
    fontWeight: "600",
    marginBottom: 8,
  },
  fieldSpacing: {
    marginTop: 14,
  },
});
