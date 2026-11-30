import React, { useEffect, useState } from "react";
import {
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

import { PrismLiquidGlass } from "@/components/prism/PrismLiquidGlass";
import { glassFillOf } from "@/components/prism/prismGlassStyles";
import { useSettings } from "@/store/useSettings";
import { rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import { tapHaptic } from "@/utils/haptics";
import { renderQuality } from "@/utils/renderQuality";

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
  title: string;
  message?: string;
  actions?: PrismDialogAction[];
  dismissible?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}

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
export function PrismDialog({
  visible,
  onClose,
  title,
  message,
  actions = [],
  dismissible = true,
  contentStyle,
  children,
}: PrismDialogProps) {
  const { colorScheme } = usePrismTheme();
  const quality = useSettings((s) => s.renderQuality);
  const reducedMotion = useReducedMotion();
  const canAnimate = !reducedMotion && renderQuality(quality).idleAnimation;

  const titleSize = useScaledFont(17);
  const messageSize = useScaledFont(15);
  const buttonSize = useScaledFont(17);

  const [mounted, setMounted] = useState(visible);
  const [prevVisible, setPrevVisible] = useState(visible);
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      setMounted(true);
    } else if (!canAnimate) {
      setMounted(false);
    }
  }
  const isExiting = useSharedValue(false);
  const progress = useSharedValue(visible ? 1 : 0);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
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
      if (canAnimate) {
        progress.set(
          withTiming(0, {
            duration: 180,
            easing: Easing.out(Easing.cubic),
          }),
        );
        timer = setTimeout(() => {
          setMounted(false);
          isExiting.set(false);
        }, 185);
      } else {
        progress.set(0);
        isExiting.set(false);
      }
    }
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [visible, mounted, canAnimate, isExiting, progress]);

  useEffect(
    () => () => {
      cancelAnimation(progress);
    },
    [progress],
  );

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

  const secondaryFill = glassFillOf(colorScheme);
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

  return (
    <Modal
      visible={mounted}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={dismissible ? onClose : undefined}
    >
      <View style={styles.root}>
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
                {orderedActions.map((action, idx) => {
                  const role = action.role ?? "default";
                  const isDefault = role === "default";
                  const isDestructive = role === "destructive";
                  const btnBg = isDefault ? colorScheme.primary : secondaryFill;
                  const btnFg = isDefault
                    ? colorScheme.onPrimary
                    : isDestructive
                      ? colorScheme.destructive
                      : colorScheme.onSurface;

                  return (
                    <Pressable
                      key={`${action.label}-${idx}`}
                      disabled={action.disabled}
                      accessibilityRole="button"
                      onPress={() => {
                        tapHaptic();
                        if (action.onPress) {
                          action.onPress();
                        } else {
                          onClose();
                        }
                      }}
                      style={[
                        styles.actionBtn,
                        twoSideBySide ? styles.actionFlex : null,
                        {
                          backgroundColor: btnBg,
                          opacity: action.disabled ? 0.45 : 1,
                        },
                      ]}
                    >
                      {({ pressed }) => (
                        <>
                          <Text
                            numberOfLines={1}
                            style={{
                              fontSize: buttonSize,
                              fontWeight: isDefault ? "600" : "500",
                              color: btnFg,
                            }}
                          >
                            {action.label}
                          </Text>
                          {pressed && !action.disabled ? (
                            <View
                              pointerEvents="none"
                              style={[
                                StyleSheet.absoluteFill,
                                {
                                  backgroundColor: rgba(
                                    isDefault ? "#FFFFFF" : colorScheme.onSurface,
                                    0.18,
                                  ),
                                },
                              ]}
                            />
                          ) : null}
                        </>
                      )}
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </PrismLiquidGlass>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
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
  actionBtn: {
    height: 48,
    borderRadius: AppCorner.full,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    overflow: "hidden",
  },
  actionFlex: {
    flex: 1,
  },
});
