import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { memo, useCallback, useEffect, useMemo, useState } from "react";
import {
  BackHandler,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  interpolate,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from "react-native-reanimated";

import { ChatImage } from "@/components/ChatImage";
import { ScheduleChangeDialog } from "@/components/ScheduleChangeDialog";
import { UnifiedChatView } from "@/components/assistant/UnifiedChatView";
import { WhaleAvatar } from "@/components/WhaleAvatar";
import type { GlassOpticalProfile } from "@/constants/glassThemes";
import { previewScheduleActions, type ScheduleActionPreview } from "@/services/assistantSchedule";
import { desktopPetAvailable } from "@/services/desktopPet";
import { speakWhale, stopWhaleVoice } from "@/services/whaleVoice";
import { useDesktopPet } from "@/store/useDesktopPet";
import { useActiveSchedule } from "@/store/useStore";
import { useWhaleMemory } from "@/store/useWhaleMemory";
import { useWhalePersona } from "@/store/useWhalePersona";
import type { WhaleCare } from "@/store/useWhalePet";
import { useWhaleVoice } from "@/store/useWhaleVoice";
import { rgba, shiftColorTone } from "@/theme/hct";
import {
  ElevatedSurfaceTheme,
  SheetScope,
  usePrismTheme,
} from "@/theme/PrismThemeProvider";
import { resolveSurfaceColor } from "@/theme/prismTokens";
import type { ChatMessage } from "@/types";
import { successHaptic, tapHaptic } from "@/utils/haptics";
import { describeWhaleEmotion } from "@/utils/whaleEmotion";
import { renderPersonaText } from "@/utils/whalePersona";

import {
  PET_QUICK_ACTIONS,
  SHEET_CLOSE_PULL_THRESHOLD,
  SHEET_CLOSE_VELOCITY_THRESHOLD,
  SHEET_FULLSCREEN_PULL_THRESHOLD,
  SHEET_SPRING,
  SHEET_VELOCITY_THRESHOLD,
  clampNumber,
  computeSheetMetrics,
  parsePetBubbleText,
  tintHex,
  whalePetStyles as styles,
  type PetQuickActionDef,
  type PetSheetDetent,
} from "./whalePetHelpers";

const QUICK_ACTION_ROWS: readonly (readonly PetQuickActionDef[])[] = [
  PET_QUICK_ACTIONS.slice(0, 3),
  PET_QUICK_ACTIONS.slice(3, 6),
  PET_QUICK_ACTIONS.slice(6, 9),
];

interface PetTactilePressableProps
  extends Omit<PressableProps, "style" | "children"> {
  style?: StyleProp<ViewStyle>;
  pressedOpacity?: number;
  pressedScale?: number;
  children?: React.ReactNode;
}

/** 静态数组 style 按压封装，彻底规避 NativeWind v4 + RN 0.88 丢弃函数式 style */
function PetTactilePressable({
  style,
  pressedOpacity = 0.76,
  pressedScale = 1,
  disabled,
  onPressIn,
  onPressOut,
  children,
  ...rest
}: PetTactilePressableProps) {
  const [pressed, setPressed] = useState(false);

  return (
    <Pressable
      {...rest}
      disabled={disabled}
      onPressIn={(event) => {
        if (!disabled) setPressed(true);
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        setPressed(false);
        onPressOut?.(event);
      }}
      style={[
        style,
        pressed && !disabled
          ? {
              opacity: pressedOpacity,
              ...(pressedScale !== 1 ? { transform: [{ scale: pressedScale }] } : {}),
            }
          : null,
      ]}
    >
      {children}
    </Pressable>
  );
}

function CareBar({
  label,
  value,
  color,
  icon,
  isDark,
  highlight = false,
  onPress,
  accessibilityLabel,
}: {
  label: string;
  value: number;
  color: string;
  icon: keyof typeof Ionicons.glyphMap;
  isDark: boolean;
  highlight?: boolean;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  const { colorScheme } = usePrismTheme();
  const cardSurface = resolveSurfaceColor(colorScheme, "card");
  const rounded = Math.round(clampNumber(value, 0, 100));
  const isZero = rounded <= 0;

  return (
    <PetTactilePressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      pressedOpacity={0.78}
      pressedScale={0.97}
      style={[
        styles.careCard,
        {
          backgroundColor: highlight
            ? colorScheme.warningContainer
            : isZero
              ? rgba(color, isDark ? 0.14 : 0.1)
              : cardSurface,
          borderColor: highlight
            ? rgba(colorScheme.warning, 0.56)
            : isZero
              ? rgba(color, 0.38)
              : rgba(colorScheme.outlineVariant, 0.32),
        },
      ]}
    >
      <View style={styles.careCardHeader}>
        <View style={styles.careLabelGroup}>
          <Ionicons
            name={icon}
            size={10.5}
            color={highlight ? colorScheme.warning : color}
          />
          <Text
            numberOfLines={1}
            style={[
              styles.careLabel,
              {
                color: highlight
                  ? colorScheme.onWarningContainer
                  : colorScheme.onSurfaceVariant,
              },
            ]}
          >
            {label}
          </Text>
        </View>
        <Text
          style={[
            styles.careValue,
            {
              color: highlight
                ? colorScheme.onWarningContainer
                : isZero
                  ? colorScheme.onSurfaceVariant
                  : colorScheme.onSurface,
            },
          ]}
        >
          {rounded}
        </Text>
      </View>
      <View
        style={[
          styles.careTrack,
          {
            backgroundColor: highlight
              ? rgba(colorScheme.warning, 0.22)
              : isZero
                ? rgba(color, 0.16)
                : rgba(colorScheme.onSurface, 0.12),
          },
        ]}
      >
        <View
          style={[
            styles.careFill,
            isZero
              ? {
                  width: 8,
                  backgroundColor: highlight ? colorScheme.warning : color,
                  opacity: 0.52,
                }
              : {
                  width: `${clampNumber(value, 6, 100)}%`,
                  backgroundColor: highlight ? colorScheme.warning : color,
                },
          ]}
        />
      </View>
    </PetTactilePressable>
  );
}

/** 桌宠浮层专属高对比度气泡：解决白底白框问题，并优雅清洗历史括号前缀 */
const WhalePetBubble = memo(function WhalePetBubble({
  message: m,
  isDark,
  onApply,
}: {
  message: ChatMessage;
  isDark: boolean;
  onApply: (id: string) => void;
}) {
  const { colorScheme } = usePrismTheme();
  const cardSurface = resolveSurfaceColor(colorScheme, "card");
  const isUser = m.role === "user";
  const parsed = useMemo(
    () => (isUser ? { stageNote: null, body: m.content } : parsePetBubbleText(m.content)),
    [isUser, m.content],
  );
  const userGradEnd = shiftColorTone(colorScheme.primary, isDark ? -6 : 6);

  return (
    <View style={{ alignItems: isUser ? "flex-end" : "flex-start" }}>
      {m.imageUri ? (
        <View
          style={{
            marginBottom: 6,
            borderRadius: 14,
            overflow: "hidden",
            borderWidth: 1,
            borderColor: rgba(colorScheme.primary, 0.36),
          }}
        >
          <ChatImage uri={m.imageUri} aspectRatio={m.imageAspect} />
        </View>
      ) : null}

      <View
        style={{
          maxWidth: "88%",
          borderRadius: 16,
          borderCurve: "continuous",
          borderBottomRightRadius: isUser ? 5 : 16,
          borderBottomLeftRadius: isUser ? 16 : 5,
          paddingHorizontal: 12,
          paddingVertical: 8.5,
          overflow: "hidden",
          backgroundColor: isUser ? colorScheme.primary : cardSurface,
          borderWidth: 1,
          borderColor: isUser
            ? rgba(colorScheme.onPrimary, 0.25)
            : rgba(colorScheme.outlineVariant, 0.36),
          boxShadow: [
            {
              offsetX: 0,
              offsetY: 2,
              blurRadius: 7,
              color: isUser
                ? rgba(colorScheme.primary, 0.26)
                : rgba(colorScheme.shadow, isDark ? 0.34 : 0.09),
            },
          ],
        }}
      >
        {isUser ? (
          <LinearGradient
            pointerEvents="none"
            colors={[colorScheme.primary, userGradEnd]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        ) : null}

        {parsed.stageNote ? (
          <View
            style={{
              alignSelf: "flex-start",
              flexDirection: "row",
              alignItems: "center",
              gap: 3,
              marginBottom: 4,
              borderRadius: 999,
              paddingHorizontal: 7,
              paddingVertical: 2,
              backgroundColor: rgba(colorScheme.primary, isDark ? 0.18 : 0.12),
            }}
          >
            <Ionicons
              name="sparkles"
              size={9}
              color={colorScheme.primary}
            />
            <Text
              style={{
                fontSize: 9.5,
                fontWeight: "600",
                color: colorScheme.primary,
              }}
            >
              {parsed.stageNote}
            </Text>
          </View>
        ) : null}

        <Text
          style={{
            fontSize: 12,
            lineHeight: 18,
            letterSpacing: 0.1,
            color: isUser ? colorScheme.onPrimary : colorScheme.onSurface,
          }}
        >
          {parsed.body}
        </Text>

        {m.actions?.length ? (
          <PetTactilePressable
            onPress={() => onApply(m.id)}
            pressedOpacity={0.78}
            pressedScale={0.97}
            style={{
              marginTop: 7,
              alignSelf: "flex-start",
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              borderRadius: 999,
              paddingHorizontal: 10,
              paddingVertical: 4.5,
              backgroundColor: colorScheme.successContainer,
              borderWidth: 1,
              borderColor: rgba(colorScheme.success, 0.42),
            }}
          >
            <Ionicons
              name="calendar-outline"
              size={11}
              color={colorScheme.success}
            />
            <Text
              style={{
                fontSize: 10.5,
                fontWeight: "700",
                color: colorScheme.onSuccessContainer,
              }}
            >
              预览课表变更 · {m.actions.length} 项
            </Text>
          </PetTactilePressable>
        ) : null}
      </View>
    </View>
  );
});

export interface WhalePetPopoverProps {
  isDark: boolean;
  height: number;
  insetTop: number;
  insetBottom: number;
  petHeight: number;
  detent: PetSheetDetent;
  onDetentChange: (next: PetSheetDetent) => void;
  sheetVisibleHeight: SharedValue<number>;
  panelProgress: SharedValue<number>;
  reducedMotion: boolean;
  glassProfile: GlassOpticalProfile;
  care: WhaleCare;
  hungry: boolean;
  input: string;
  busy: boolean;
  onChangeInput: (text: string) => void;
  onSend: () => void;
  onStopRequest: () => void;
  onClose: () => void;
  onDismiss: () => void;
  onQuickAction: (id: PetQuickActionDef["id"]) => void;
  onQuickDesktopFollow: () => void;
  onExpandToAssistant: () => void;
}

/** 仅在桌宠互动浮层展开期间挂载的养护面板与迷你对话浮层（关闭即卸载，零闲置开销） */
export function WhalePetPopover(props: WhalePetPopoverProps) {
  return (
    <ElevatedSurfaceTheme>
      <SheetScope inSheet>
        <WhalePetPopoverInner {...props} />
      </SheetScope>
    </ElevatedSurfaceTheme>
  );
}

function WhalePetPopoverInner({
  isDark,
  height,
  insetTop,
  insetBottom,
  petHeight,
  detent,
  onDetentChange,
  sheetVisibleHeight,
  panelProgress,
  reducedMotion,
  glassProfile,
  care,
  hungry,
  input,
  busy,
  onChangeInput,
  onSend,
  onStopRequest,
  onClose,
  onDismiss,
  onQuickAction,
  onQuickDesktopFollow,
  onExpandToAssistant,
}: WhalePetPopoverProps) {
  const { colorScheme } = usePrismTheme();
  const pageSurface = resolveSurfaceColor(colorScheme, "page");
  const cardSurface = resolveSurfaceColor(colorScheme, "card");
  const blockSurface = resolveSurfaceColor(colorScheme, "block");

  const personaName = useWhalePersona((s) => s.persona.name);
  const emotionRaw = useWhaleMemory((s) => s.emotion);
  const emotionDesc = useMemo(() => describeWhaleEmotion(emotionRaw), [emotionRaw]);
  const chatMsgs = useWhaleMemory((s) => s.messages);
  const setChatMsgs = useWhaleMemory((s) => s.setMessages);
  const autoFollow = useDesktopPet((s) => s.autoFollowBackground);
  const desktopPermission = useDesktopPet((s) => s.permission);
  const voiceOn = useWhaleVoice((s) => s.on);
  const toggleVoice = useWhaleVoice((s) => s.toggle);
  const schedule = useActiveSchedule();

  const [kbHeight, setKbHeight] = useState(0);
  const [armedFullscreen, setArmedFullscreen] = useState(false);
  const [scheduleChange, setScheduleChange] = useState<{
    preview: ScheduleActionPreview;
    id: string;
  } | null>(null);

  const metrics = useMemo(
    () => computeSheetMetrics({ height, insetTop, insetBottom, petHeight }),
    [height, insetTop, insetBottom, petHeight],
  );
  const safeBottom = Math.max(insetBottom, 8);
  const kbChromeH = 138;
  const kbChatMaxH =
    kbHeight > 0 && detent === "expanded"
      ? clampNumber(height - kbHeight - insetTop - petHeight - 28 - kbChromeH, 92, 220)
      : 0;
  const kbCardH = detent === "expanded" ? kbChromeH + kbChatMaxH : kbChromeH;
  const targetCardH =
    kbHeight > 0 ? kbCardH : detent === "expanded" ? metrics.expandedH : metrics.compactH;

  const sheetH = useSharedValue(targetCardH);
  const dragStartH = useSharedValue(targetCardH);
  const overPull = useSharedValue(0);
  const fullArmed = useSharedValue(false);
  const isDragging = useSharedValue(false);
  const kbHeightShared = useSharedValue(0);

  const triggerHaptic = useCallback(() => {
    tapHaptic();
  }, []);

  const dismissKeyboard = useCallback(() => {
    Keyboard.dismiss();
  }, []);

  // 键盘高度监听仅在浮层展开时注册，关闭即注销
  useEffect(() => {
    const showEvt = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvt = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const s = Keyboard.addListener(showEvt, (e) => setKbHeight(e.endCoordinates.height));
    const h = Keyboard.addListener(hideEvt, () => setKbHeight(0));
    return () => {
      s.remove();
      h.remove();
    };
  }, []);

  // 同步档位与键盘高度到抽屉动画高度
  useEffect(() => {
    kbHeightShared.set(kbHeight);
    if (isDragging.value) return;
    cancelAnimation(sheetH);
    sheetH.set(reducedMotion ? targetCardH : withSpring(targetCardH, SHEET_SPRING));
  }, [kbHeight, kbHeightShared, isDragging, reducedMotion, sheetH, targetCardH]);

  useEffect(
    () => () => {
      cancelAnimation(sheetH);
      cancelAnimation(overPull);
    },
    [overPull, sheetH],
  );

  // 在 UI 线程实时将可见抽屉总高度同步给大肥鱼舞台追踪
  useAnimatedReaction(
    () => sheetH.value + kbHeightShared.value + Math.min(36, overPull.value * 0.35),
    (visibleH) => {
      sheetVisibleHeight.set(visibleH);
    },
    [kbHeightShared, overPull, sheetH, sheetVisibleHeight],
  );

  // Android 物理返回键：先关闭课表变更确认弹窗，否则收起抽屉
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (scheduleChange) {
        setScheduleChange(null);
        return true;
      }
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose, scheduleChange]);

  const sheetPan = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY([-6, 6])
        .failOffsetX([-28, 28])
        .onStart(() => {
          if (kbHeightShared.value > 0) return;
          isDragging.set(true);
          dragStartH.set(sheetH.value);
          overPull.set(0);
          fullArmed.set(false);
          cancelAnimation(sheetH);
        })
        .onUpdate((e) => {
          if (kbHeightShared.value > 0) return;
          const rawH = dragStartH.value - e.translationY;
          if (rawH > metrics.expandedH) {
            sheetH.set(metrics.expandedH);
            const rawOver = rawH - metrics.expandedH;
            overPull.set(rawOver);
            const armed = rawOver >= SHEET_FULLSCREEN_PULL_THRESHOLD;
            if (armed !== fullArmed.value) {
              fullArmed.set(armed);
              runOnJS(setArmedFullscreen)(armed);
              runOnJS(triggerHaptic)();
            }
          } else {
            overPull.set(0);
            if (fullArmed.value) {
              fullArmed.set(false);
              runOnJS(setArmedFullscreen)(false);
            }
            sheetH.set(Math.max(120, rawH));
          }
        })
        .onEnd((e) => {
          if (kbHeightShared.value > 0) {
            if (e.translationY > 36 || e.velocityY > 500) {
              runOnJS(dismissKeyboard)();
            }
            return;
          }
          isDragging.set(false);
          const wasArmed = fullArmed.value;
          overPull.set(withSpring(0, SHEET_SPRING));
          if (fullArmed.value) {
            fullArmed.set(false);
            runOnJS(setArmedFullscreen)(false);
          }
          if (wasArmed) {
            runOnJS(onExpandToAssistant)();
            return;
          }
          const currentH = sheetH.value;
          const vy = e.velocityY;
          const midH = (metrics.compactH + metrics.expandedH) / 2;
          const shouldClose =
            currentH < metrics.compactH - SHEET_CLOSE_PULL_THRESHOLD ||
            (dragStartH.value <= metrics.compactH + 10 && vy > SHEET_CLOSE_VELOCITY_THRESHOLD) ||
            (vy > 1350 && currentH < midH);
          if (shouldClose) {
            runOnJS(onClose)();
            return;
          }
          if (vy < -SHEET_VELOCITY_THRESHOLD || currentH >= midH) {
            sheetH.set(
              reducedMotion ? metrics.expandedH : withSpring(metrics.expandedH, SHEET_SPRING),
            );
            runOnJS(onDetentChange)("expanded");
          } else {
            sheetH.set(
              reducedMotion ? metrics.compactH : withSpring(metrics.compactH, SHEET_SPRING),
            );
            runOnJS(onDetentChange)("compact");
          }
        })
        .onFinalize(() => {
          isDragging.set(false);
          if (overPull.value > 0) {
            overPull.set(withSpring(0, SHEET_SPRING));
          }
          if (fullArmed.value) {
            fullArmed.set(false);
            runOnJS(setArmedFullscreen)(false);
          }
        }),
    [
      dismissKeyboard,
      dragStartH,
      fullArmed,
      isDragging,
      kbHeightShared,
      metrics.compactH,
      metrics.expandedH,
      onClose,
      onDetentChange,
      onExpandToAssistant,
      overPull,
      reducedMotion,
      sheetH,
      triggerHaptic,
    ],
  );

  const panelScrimStyle = useAnimatedStyle(() => ({
    opacity: panelProgress.value,
  }));

  const sheetAnimatedStyle = useAnimatedStyle(() => {
    const p = panelProgress.value;
    const visualH = sheetH.value + Math.min(36, overPull.value * 0.35);
    return {
      height: visualH,
      opacity: Math.max(0, Math.min(1, p * 1.35)),
      transform: [{ translateY: (1 - p) * (visualH + 36) }],
    };
  });

  const pullHintAnimStyle = useAnimatedStyle(() => ({
    height: interpolate(overPull.value, [6, 34], [0, 24], "clamp"),
    marginTop: interpolate(overPull.value, [6, 30], [0, 6], "clamp"),
    opacity: interpolate(overPull.value, [6, 30], [0, 1], "clamp"),
  }));

  const applyPending = useCallback(
    (id: string) => {
      const msg = useWhaleMemory.getState().messages.find((m) => m.id === id);
      if (!msg?.actions?.length) return;
      setScheduleChange({ preview: previewScheduleActions(msg.actions, schedule), id });
    },
    [schedule],
  );

  const renderPetMessage = useCallback(
    (message: ChatMessage) => (
      <WhalePetBubble message={message} isDark={isDark} onApply={applyPending} />
    ),
    [isDark, applyPending],
  );

  const chatMaxHeight =
    kbHeight > 0
      ? kbChatMaxH
      : clampNumber(metrics.expandedH - (248 + safeBottom), 140, 340);

  const footerHint = hungry
    ? {
        icon: "restaurant-outline" as const,
        text: "肚子饿啦，点「抛白饭」喂喂她～",
        iconColor: colorScheme.warning,
        textColor: colorScheme.warning,
      }
    : care.mood < 35
      ? {
          icon: "heart-outline" as const,
          text: "心情有点低落，摸摸头哄哄她吧～",
          iconColor: colorScheme.tertiary,
          textColor: colorScheme.tertiary,
        }
      : {
          icon: "sparkles-outline" as const,
          text: "轻点上方状态卡也能直接互动哦",
          iconColor: colorScheme.primary,
          textColor: colorScheme.onSurfaceVariant,
        };

  const handleSendFromSheet = useCallback(() => {
    if (detent === "compact") {
      onDetentChange("expanded");
    }
    onSend();
  }, [detent, onDetentChange, onSend]);

  return (
    <>
      {/* 极浅透明遮罩：大肥鱼与团子亮显在上方，点击空白柔和收起抽屉 */}
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          styles.scrim,
          {
            backgroundColor: isDark ? "rgba(4, 10, 22, 0.24)" : "rgba(15, 23, 42, 0.12)",
          },
          panelScrimStyle,
        ]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="点击空白处收起桌宠互动抽屉"
        />
      </Animated.View>

      {/* 底部全宽液态玻璃抽屉：顶部居中可拖拽小灰条支持两段展开与顶拉全屏 */}
      <Animated.View
        style={[
          styles.sheetOuter,
          { bottom: kbHeight },
          sheetAnimatedStyle,
        ]}
      >
        <View
          style={[
            styles.sheetCard,
            {
              backgroundColor: pageSurface,
              borderColor: rgba(colorScheme.primary, 0.28),
              boxShadow: [
                {
                  offsetX: 0,
                  offsetY: -10,
                  blurRadius: 32,
                  color: glassProfile.shadowColor,
                },
              ],
            },
          ]}
        >
          {/* 主题自适应液态玻璃斜向折射高光 */}
          <LinearGradient
            pointerEvents="none"
            colors={glassProfile.sheenColors}
            locations={[0, 0.36, 1]}
            start={{ x: 0, y: 0 }}
            end={{ x: 0.9, y: 1 }}
            style={StyleSheet.absoluteFill}
          />

          {/* 可拖拽小灰条 + 顶栏热区 */}
          <GestureDetector gesture={sheetPan}>
            <View collapsable={false}>
              <View style={styles.grabberZone}>
                <View
                  style={[
                    styles.grabberPill,
                    {
                      backgroundColor: armedFullscreen
                        ? colorScheme.primary
                        : rgba(colorScheme.onSurfaceVariant, isDark ? 0.42 : 0.28),
                    },
                  ]}
                />
                <Animated.View
                  pointerEvents="none"
                  style={[{ overflow: "hidden" }, pullHintAnimStyle]}
                >
                  <View
                    style={[
                      styles.pullHintPill,
                      {
                        marginTop: 0,
                        backgroundColor: armedFullscreen
                          ? rgba(colorScheme.primary, isDark ? 0.22 : 0.14)
                          : blockSurface,
                        borderColor: armedFullscreen
                          ? rgba(colorScheme.primary, 0.44)
                          : rgba(colorScheme.outlineVariant, 0.32),
                      },
                    ]}
                  >
                    <Ionicons
                      name={armedFullscreen ? "expand" : "chevron-up"}
                      size={11}
                      color={armedFullscreen ? colorScheme.primary : colorScheme.onSurfaceVariant}
                    />
                    <Text
                      style={[
                        styles.pullHintText,
                        {
                          color: armedFullscreen
                            ? colorScheme.primary
                            : colorScheme.onSurfaceVariant,
                        },
                      ]}
                    >
                      {armedFullscreen ? "松手进入全屏助手" : "继续上拉进入全屏助手"}
                    </Text>
                  </View>
                </Animated.View>
              </View>

              {/* 顶栏：角色头像 + 名称/心情胶囊 + 桌面随行/语音/全屏/关闭 */}
              <View style={styles.headerRow}>
            <View
              style={[
                styles.avatarFrame,
                {
                  backgroundColor: rgba(colorScheme.primary, isDark ? 0.18 : 0.12),
                  borderColor: emotionDesc.color,
                },
              ]}
            >
              <WhaleAvatar size={36} />
            </View>
            <View style={styles.headerInfo}>
              <Text
                numberOfLines={1}
                style={[
                  styles.headerName,
                  { color: colorScheme.onSurface },
                ]}
              >
                {personaName}
              </Text>
              <View style={styles.moodRow}>
                <View style={[styles.moodDot, { backgroundColor: emotionDesc.color }]} />
                <Text
                  numberOfLines={1}
                  style={[
                    styles.moodLabel,
                    { color: colorScheme.primary },
                  ]}
                >
                  {emotionDesc.label}
                </Text>
              </View>
            </View>

            <View style={styles.headerControls}>
              {Platform.OS === "android" && desktopPetAvailable ? (
                <PetTactilePressable
                  onPress={onQuickDesktopFollow}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel="开启后台自动驻留桌面"
                  pressedOpacity={0.76}
                  style={[
                    styles.desktopPill,
                    {
                      backgroundColor:
                        autoFollow && desktopPermission
                          ? rgba(colorScheme.primary, isDark ? 0.22 : 0.14)
                          : blockSurface,
                      borderColor:
                        autoFollow && desktopPermission
                          ? rgba(colorScheme.primary, 0.4)
                          : rgba(colorScheme.outlineVariant, 0.3),
                    },
                  ]}
                >
                  <Ionicons
                    name="phone-portrait-outline"
                    size={12}
                    color={
                      autoFollow && desktopPermission
                        ? colorScheme.primary
                        : colorScheme.onSurfaceVariant
                    }
                  />
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.desktopPillText,
                      {
                        color:
                          autoFollow && desktopPermission
                            ? colorScheme.primary
                            : colorScheme.onSurfaceVariant,
                      },
                    ]}
                  >
                    {autoFollow && desktopPermission ? "随行中" : "去桌面"}
                  </Text>
                </PetTactilePressable>
              ) : null}

              <PetTactilePressable
                onPress={() => {
                  const next = !voiceOn;
                  tapHaptic();
                  toggleVoice();
                  if (next) {
                    speakWhale(
                      renderPersonaText("声音开好啦，{{user}}。", useWhalePersona.getState().persona),
                    );
                  } else {
                    stopWhaleVoice();
                  }
                }}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={voiceOn ? "关闭鱼语" : "开启鱼语"}
                pressedOpacity={0.72}
                style={[
                  styles.roundIconBtn,
                  {
                    backgroundColor: voiceOn
                      ? rgba(colorScheme.primary, isDark ? 0.2 : 0.13)
                      : blockSurface,
                    borderColor: voiceOn
                      ? rgba(colorScheme.primary, 0.34)
                      : rgba(colorScheme.outlineVariant, 0.3),
                  },
                ]}
              >
                <Ionicons
                  name={voiceOn ? "volume-high" : "volume-mute"}
                  size={14}
                  color={voiceOn ? colorScheme.primary : colorScheme.onSurfaceVariant}
                />
              </PetTactilePressable>

              <PetTactilePressable
                onPress={onExpandToAssistant}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="进入全屏助手"
                pressedOpacity={0.72}
                style={[
                  styles.roundIconBtn,
                  {
                    backgroundColor: rgba(colorScheme.primary, isDark ? 0.18 : 0.12),
                    borderColor: rgba(colorScheme.primary, 0.32),
                  },
                ]}
              >
                <Ionicons
                  name="expand-outline"
                  size={13.5}
                  color={colorScheme.primary}
                />
              </PetTactilePressable>

              <PetTactilePressable
                onPress={onClose}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="关闭聊天"
                pressedOpacity={0.72}
                style={[
                  styles.roundIconBtn,
                  {
                    backgroundColor: cardSurface,
                    borderColor: rgba(colorScheme.outlineVariant, 0.3),
                  },
                ]}
              >
                <Ionicons name="close" size={15} color={colorScheme.onSurfaceVariant} />
              </PetTactilePressable>
            </View>
          </View>
            </View>
          </GestureDetector>

          {/* 养护数值条（键盘收起时显示，轻点直接喂食 / 摸头 / 打招呼） */}
          {kbHeight === 0 ? (
            <View style={styles.careRow}>
              <CareBar
                label="饱食"
                value={care.fullness}
                color={colorScheme.warning}
                icon="restaurant"
                isDark={isDark}
                highlight={hungry}
                onPress={() => {
                  tapHaptic();
                  onQuickAction("feed");
                }}
                accessibilityLabel={`饱食度 ${Math.round(care.fullness)}，轻点${hungry ? "抛白饭" : "抛团子"}喂食`}
              />
              <CareBar
                label="心情"
                value={care.mood}
                color={colorScheme.primary}
                icon="happy"
                isDark={isDark}
                onPress={() => {
                  tapHaptic();
                  onQuickAction("pat");
                }}
                accessibilityLabel={`心情 ${Math.round(care.mood)}，轻点摸摸头`}
              />
              <CareBar
                label="好感"
                value={care.bond}
                color={colorScheme.tertiary}
                icon="heart"
                isDark={isDark}
                onPress={() => {
                  tapHaptic();
                  onQuickAction("wave");
                }}
                accessibilityLabel={`好感 ${Math.round(care.bond)}，轻点打个招呼`}
              />
            </View>
          ) : null}

          <View style={{ flex: 1, justifyContent: "flex-end" }}>
            {detent === "compact" && kbHeight === 0 ? (
              <PetTactilePressable
                onPress={() => {
                  tapHaptic();
                  onDetentChange("expanded");
                }}
                accessibilityRole="button"
                accessibilityLabel="展开聊天记录"
                pressedOpacity={0.76}
                pressedScale={0.99}
                style={[
                  styles.expandChatBar,
                  {
                    backgroundColor: blockSurface,
                    borderColor: rgba(colorScheme.outlineVariant, 0.34),
                  },
                ]}
              >
                <Ionicons name="chevron-up" size={13} color={colorScheme.primary} />
                <Text
                  numberOfLines={1}
                  style={[styles.expandChatBarText, { color: colorScheme.onSurfaceVariant }]}
                >
                  {chatMsgs.length > 0
                    ? `上拉或轻点查看聊天记录 · ${chatMsgs.length} 条`
                    : "上拉或轻点展开对话"}
                </Text>
              </PetTactilePressable>
            ) : null}

            {/* 与全屏助手共用的统一单消息流聊天组件（compact 模式） */}
            <UnifiedChatView
              variant="compact"
              compactHideMessages={detent === "compact"}
              messages={chatMsgs}
              whale
              personaName={personaName}
              isDark={isDark}
              input={input}
              onChangeText={onChangeInput}
              onSend={handleSendFromSheet}
              onStop={onStopRequest}
              busy={busy}
              placeholder="跟她说点什么…"
              bottomInset={kbHeight > 0 ? 6 : safeBottom}
              compactMaxHeight={chatMaxHeight}
              compactFrameStyle={{
                backgroundColor: blockSurface,
                borderColor: rgba(colorScheme.outlineVariant, 0.32),
              }}
              compactListContentStyle={styles.chatListContent}
              compactRenderMessage={renderPetMessage}
              quickStrip={
                kbHeight > 0 ? null : (
                  <>
                    {detent === "compact" ? (
                      /* 紧凑档：3×3 对称快捷互动网格 */
                      <View style={styles.quickGrid}>
                        {QUICK_ACTION_ROWS.map((row, rowIndex) => (
                          <View key={rowIndex} style={styles.quickGridRow}>
                            {row.map((action) => {
                              const isHungryFeed = action.id === "feed" && hungry;
                              const textLabel =
                                isHungryFeed && action.hungryLabel ? action.hungryLabel : action.label;
                              return (
                                <PetTactilePressable
                                  key={action.id}
                                  onPress={() => {
                                    tapHaptic();
                                    onQuickAction(action.id);
                                  }}
                                  accessibilityRole="button"
                                  accessibilityLabel={textLabel}
                                  pressedOpacity={0.78}
                                  pressedScale={0.96}
                                  style={[
                                    styles.quickPill,
                                    {
                                      borderColor: isHungryFeed
                                        ? rgba(colorScheme.warning, 0.65)
                                        : tintHex(action.accent, 0.34),
                                      backgroundColor: isHungryFeed
                                        ? colorScheme.warningContainer
                                        : tintHex(action.accent, isDark ? 0.15 : 0.11),
                                      boxShadow: [
                                        {
                                          offsetX: 0,
                                          offsetY: 1,
                                          blurRadius: isHungryFeed ? 6 : 4,
                                          color: isHungryFeed
                                            ? rgba(colorScheme.warning, 0.22)
                                            : rgba(colorScheme.shadow, isDark ? 0.24 : 0.05),
                                        },
                                      ],
                                    },
                                  ]}
                                >
                                  <Ionicons
                                    name={action.icon}
                                    size={12}
                                    color={isHungryFeed ? colorScheme.warning : action.accent}
                                  />
                                  <Text
                                    numberOfLines={1}
                                    style={[
                                      styles.quickPillText,
                                      {
                                        color: isHungryFeed
                                          ? colorScheme.onWarningContainer
                                          : colorScheme.onSurface,
                                      },
                                    ]}
                                  >
                                    {textLabel}
                                  </Text>
                                </PetTactilePressable>
                              );
                            })}
                          </View>
                        ))}
                      </View>
                    ) : (
                      /* 展开聊天档：单行横滑快捷胶囊，释放更多聊天视野 */
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        style={styles.quickStripScroll}
                        contentContainerStyle={styles.quickStripContent}
                      >
                        {PET_QUICK_ACTIONS.map((action) => {
                          const isHungryFeed = action.id === "feed" && hungry;
                          const textLabel =
                            isHungryFeed && action.hungryLabel ? action.hungryLabel : action.label;
                          return (
                            <PetTactilePressable
                              key={action.id}
                              onPress={() => {
                                tapHaptic();
                                onQuickAction(action.id);
                              }}
                              accessibilityRole="button"
                              accessibilityLabel={textLabel}
                              pressedOpacity={0.78}
                              pressedScale={0.96}
                              style={[
                                styles.quickStripPill,
                                {
                                  borderColor: isHungryFeed
                                    ? rgba(colorScheme.warning, 0.65)
                                    : tintHex(action.accent, 0.34),
                                  backgroundColor: isHungryFeed
                                    ? colorScheme.warningContainer
                                    : tintHex(action.accent, isDark ? 0.15 : 0.11),
                                },
                              ]}
                            >
                              <Ionicons
                                name={action.icon}
                                size={12}
                                color={isHungryFeed ? colorScheme.warning : action.accent}
                              />
                              <Text
                                numberOfLines={1}
                                style={[
                                  styles.quickPillText,
                                  {
                                    color: isHungryFeed
                                      ? colorScheme.onWarningContainer
                                      : colorScheme.onSurface,
                                  },
                                ]}
                              >
                                {textLabel}
                              </Text>
                            </PetTactilePressable>
                          );
                        })}
                      </ScrollView>
                    )}

                    {/* 轻盈底栏：左侧情境照料提示 + 右侧常驻「收起来」控制 */}
                    <View style={styles.utilityRow}>
                      <View style={styles.utilityHintWrap}>
                        <Ionicons name={footerHint.icon} size={11.5} color={footerHint.iconColor} />
                        <Text
                          numberOfLines={1}
                          style={[styles.utilityHintText, { color: footerHint.textColor }]}
                        >
                          {footerHint.text}
                        </Text>
                      </View>

                      <PetTactilePressable
                        onPress={onDismiss}
                        hitSlop={4}
                        accessibilityRole="button"
                        accessibilityLabel="收起桌宠"
                        pressedOpacity={0.78}
                        pressedScale={0.96}
                        style={[
                          styles.dismissPill,
                          {
                            borderColor: rgba(colorScheme.outlineVariant, 0.34),
                            backgroundColor: blockSurface,
                          },
                        ]}
                      >
                        <Ionicons
                          name="moon-outline"
                          size={11.5}
                          color={colorScheme.onSurfaceVariant}
                        />
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.dismissPillText,
                            { color: colorScheme.onSurface },
                          ]}
                        >
                          收起来
                        </Text>
                      </PetTactilePressable>
                    </View>
                  </>
                )
              }
            />
          </View>

          <ScheduleChangeDialog
            visible={Boolean(scheduleChange)}
            preview={scheduleChange?.preview ?? null}
            onClose={() => setScheduleChange(null)}
            onApplied={() => {
              if (!scheduleChange) return;
              const appliedId = scheduleChange.id;
              successHaptic();
              setChatMsgs((previous) =>
                previous.map((message) =>
                  message.id === appliedId ? { ...message, actions: undefined } : message,
                ),
              );
            }}
          />
        </View>
      </Animated.View>
    </>
  );
}
