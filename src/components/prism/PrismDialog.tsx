import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  BackHandler,
  Modal,
  Pressable,
  type StyleProp,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { PrismLiquidGlass } from "@/components/prism/PrismLiquidGlass";
import { GlassTargetProvider } from "@/components/prism/GlassTargetContext";
import { PrismButton } from "@/components/prism/PrismButton";
import { ElevatedSurfaceTheme, SheetScope, usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { isOverlayRouteHandoffActive } from "@/theme/navigationMotion";
import { AppCorner } from "@/theme/prismTokens";

export type PrismDialogActionRole = "default" | "cancel" | "destructive";

export interface PrismDialogAction {
  label: string;
  role?: PrismDialogActionRole;
  onPress?: () => void;
  disabled?: boolean;
}

export interface PrismDialogProps {
  visible: boolean;
  onClose: () => void;
  onExited?: () => void;
  title: string;
  message?: string;
  actions?: PrismDialogAction[];
  dismissible?: boolean;
  inline?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}

const DIALOG_EXIT_DURATION = 180;
const EXIT_CALLBACK_GRACE_MS = 120;

// iOS 27 UIAlertController 实测临界阻尼弹簧：mass 1, stiffness 522.35, damping 45.71
const ALERT_ENTRY_SPRING = {
  mass: 1,
  stiffness: 522.35,
  damping: 45.71,
};

/**
 * FlClash / iOS 27 风格居中液态玻璃弹窗：
 * `AppCorner.alert (34dp)`、`alert` 高斯雾化材质、`48dp` 胶囊操作按钮。
 */
function PrismDialogInner({
  visible,
  onClose,
  onExited,
  title,
  message,
  actions = [],
  dismissible = true,
  inline = false,
  contentStyle,
  children,
}: PrismDialogProps) {
  const { colorScheme } = usePrismTheme();
  const reducedMotion = useReducedMotion();
  const canAnimate = !reducedMotion;

  const titleSize = useScaledFont(17);
  const messageSize = useScaledFont(15);

  const [mounted, setMounted] = useState(visible);
  const [prevVisible, setPrevVisible] = useState(visible);
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setMounted(true);
    } else if (!canAnimate || isOverlayRouteHandoffActive()) {
      if (mounted) setMounted(false);
    }
  }
  const isExiting = useSharedValue(false);
  const progress = useSharedValue(visible ? 1 : 0);
  const onExitedRef = useRef(onExited);
  const wasVisibleRef = useRef(visible);
  useLayoutEffect(() => {
    onExitedRef.current = onExited;
  }, [onExited]);

  useLayoutEffect(() => {
    const wasVisible = wasVisibleRef.current;
    wasVisibleRef.current = visible;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const finish = () => {
      if (!active) return;
      active = false;
      if (timer) clearTimeout(timer);
      setMounted(false);
      isExiting.set(false);
      onExitedRef.current?.();
    };
    if (visible) {
      isExiting.set(false);
      if (canAnimate) {
        progress.set(0);
        progress.set(withSpring(1, ALERT_ENTRY_SPRING));
      } else {
        progress.set(1);
      }
    } else if (mounted) {
      isExiting.set(true);
      if (canAnimate && !isOverlayRouteHandoffActive()) {
        timer = setTimeout(finish, DIALOG_EXIT_DURATION + EXIT_CALLBACK_GRACE_MS);
        progress.set(
          withTiming(
            0,
            {
              duration: DIALOG_EXIT_DURATION,
              easing: Easing.out(Easing.cubic),
            },
            (finished) => {
              if (finished) scheduleOnRN(finish);
            },
          ),
        );
      } else {
        progress.set(0);
        finish();
      }
    } else if (wasVisible) {
      progress.set(0);
      finish();
    }
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      cancelAnimation(progress);
    };
  }, [visible, mounted, canAnimate, isExiting, progress]);

  useEffect(() => {
    if (!inline || !mounted) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (dismissible) onClose();
      return true;
    });
    return () => sub.remove();
  }, [inline, mounted, dismissible, onClose]);

  const scrimStyle = useAnimatedStyle(() => ({
    opacity: progress.get(),
  }));

  const dialogStyle = useAnimatedStyle(() => {
    const p = progress.get();
    // 入场从 1.14 -> 1 收缩，退场仅淡出不缩放（对齐 ios-measurements.md）
    const scale = isExiting.get() || !canAnimate ? 1 : 1.14 + (1 - 1.14) * p;
    return {
      opacity: p,
      transform: [{ scale }],
    };
  });

  if (!mounted) return null;

  const twoSideBySide =
    actions.length === 2 &&
    actions.every((a) => a.label.length <= 6);

  const orderedActions = (() => {
    if (actions.length <= 1) return actions;
    const cancels = actions.filter((a) => a.role === "cancel");
    const others = actions.filter((a) => a.role !== "cancel");
    if (twoSideBySide) {
      // 双按钮并排时 cancel 在左，default 在右
      return [...cancels, ...others];
    }
    // 纵向堆叠时 cancel 移到底部
    return [...others, ...cancels];
  })();

  const dialogTree = (
    <View
      pointerEvents={visible ? "auto" : "none"}
      style={inline ? [StyleSheet.absoluteFill, styles.inlineHost, styles.root] : styles.root}
    >
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: colorScheme.alertScrim },
          scrimStyle,
        ]}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          disabled={!dismissible}
          onPress={onClose}
        />
      </Animated.View>

      <Animated.View style={[styles.dialogWrap, dialogStyle]}>
        <PrismLiquidGlass
          preset="alert"
          radius={AppCorner.alert}
          shadow="menu"
          style={[styles.dialogCard, contentStyle]}
        >
          <View style={styles.textBlock}>
            <Text
              style={{
                fontSize: titleSize,
                lineHeight: Math.round(titleSize * 1.3),
                fontWeight: "600",
                color: colorScheme.onSurface,
              }}
            >
              {title}
            </Text>
            {message ? (
              <Text
                style={{
                  marginTop: 7.33,
                  fontSize: messageSize,
                  lineHeight: Math.round(messageSize * 1.4),
                  color: colorScheme.onSurfaceVariant,
                }}
              >
                {message}
              </Text>
            ) : null}
          </View>

          {children ? <View style={styles.customBody}>{children}</View> : null}

          {orderedActions.length > 0 ? (
            <View
              style={[
                styles.actions,
                twoSideBySide ? styles.actionsRow : styles.actionsCol,
              ]}
            >
              {orderedActions.map((action, index) => (
                <PrismButton
                  key={`${action.label}-${index}`}
                  label={action.label}
                  variant={action.role === "cancel" ? "tonal" : action.role === "destructive" ? "destructive" : "filled"}
                  disabled={action.disabled}
                  fullWidth={!twoSideBySide}
                  style={twoSideBySide ? styles.actionFlex : undefined}
                  onPress={action.onPress ?? onClose}
                />
              ))}
            </View>
          ) : null}
        </PrismLiquidGlass>
      </Animated.View>
    </View>
  );

  if (inline) return dialogTree;

  return (
    <Modal
      visible={mounted}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={dismissible ? onClose : undefined}
    >
      {dialogTree}
    </Modal>
  );
}

export function PrismDialog(props: PrismDialogProps) {
  return (
    <ElevatedSurfaceTheme>
      <SheetScope inSheet>
        <GlassTargetProvider>
          <PrismDialogInner {...props} />
        </GlassTargetProvider>
      </SheetScope>
    </ElevatedSurfaceTheme>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  inlineHost: {
    zIndex: 9999,
    elevation: 9999,
  },
  dialogWrap: {
    width: "100%",
    maxWidth: 336,
  },
  dialogCard: {
    width: "100%",
  },
  textBlock: {
    paddingHorizontal: 30,
    paddingTop: 22,
    paddingBottom: 16,
  },
  customBody: {
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  actions: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    paddingTop: 4,
    gap: 8,
  },
  actionsRow: {
    flexDirection: "row",
  },
  actionsCol: {
    flexDirection: "column",
  },
  actionFlex: {
    flex: 1,
  },
});
