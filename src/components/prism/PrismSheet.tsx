import Ionicons from "@expo/vector-icons/Ionicons";
import React, { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  type StyleProp,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
  useWindowDimensions,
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
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useSettings } from "@/store/useSettings";
import { rgba } from "@/theme/hct";
import {
  ElevatedSurfaceTheme,
  usePrismTheme,
  useScaledFont,
} from "@/theme/PrismThemeProvider";
import { AppCorner, resolveSurfaceColor } from "@/theme/prismTokens";
import { renderQuality } from "@/utils/renderQuality";

export interface PrismSheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  headerLeft?: React.ReactNode;
  headerRight?: React.ReactNode;
  maxHeightRatio?: number;
  dismissible?: boolean;
  showHandle?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

const SHEET_SPRING = { mass: 1, stiffness: 360, damping: 32 };

function PrismSheetInner({
  visible,
  onClose,
  title,
  headerLeft,
  headerRight,
  maxHeightRatio = 0.88,
  dismissible = true,
  showHandle = true,
  contentStyle,
  children,
}: PrismSheetProps) {
  // ElevatedSurfaceTheme 内取到的 colorScheme 已在深色/纯黑模式下自动抬升一阶
  const { colorScheme } = usePrismTheme();
  const quality = useSettings((s) => s.renderQuality);
  const reducedMotion = useReducedMotion();
  const canAnimate = !reducedMotion && renderQuality(quality).idleAnimation;
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const titleSize = useScaledFont(17);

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
  const progress = useSharedValue(visible ? 1 : 0);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    if (visible) {
      if (canAnimate) {
        progress.set(0);
        progress.set(withSpring(1, SHEET_SPRING));
      } else {
        progress.set(1);
      }
    } else if (mounted) {
      if (canAnimate) {
        progress.set(
          withTiming(0, {
            duration: 210,
            easing: Easing.out(Easing.cubic),
          }),
        );
        timer = setTimeout(() => {
          setMounted(false);
        }, 215);
      } else {
        progress.set(0);
      }
    }
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [visible, mounted, canAnimate, progress]);

  useEffect(
    () => () => {
      cancelAnimation(progress);
    },
    [progress],
  );

  const scrimStyle = useAnimatedStyle(() => ({
    opacity: progress.get(),
  }));

  const sheetAnimStyle = useAnimatedStyle(() => {
    const p = progress.get();
    return {
      transform: [{ translateY: (1 - p) * 280 }],
      opacity: canAnimate ? Math.min(1, p * 1.4) : 1,
    };
  });

  if (!mounted) return null;

  const sheetBg = resolveSurfaceColor(colorScheme, "page");
  const maxSheetHeight = Math.round(screenHeight * maxHeightRatio);

  return (
    <Modal
      visible={mounted}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={dismissible ? onClose : undefined}
    >
      <View style={styles.modalRoot}>
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: colorScheme.modalScrim },
            scrimStyle,
          ]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            disabled={!dismissible}
            onPress={onClose}
          />
        </Animated.View>

        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          pointerEvents="box-none"
          style={styles.keyboardHost}
        >
          <Animated.View
            style={[
              styles.sheet,
              {
                maxHeight: maxSheetHeight,
                backgroundColor: sheetBg,
                paddingBottom: Math.max(insets.bottom, 16),
              },
              sheetAnimStyle,
              contentStyle,
            ]}
          >
            {showHandle ? (
              <View style={styles.handleWrap}>
                <View
                  style={[
                    styles.handle,
                    { backgroundColor: rgba(colorScheme.onSurfaceVariant, 0.36) },
                  ]}
                />
              </View>
            ) : null}

            {title || headerLeft || headerRight ? (
              <View style={styles.header}>
                <View style={styles.headerSide}>{headerLeft}</View>
                <Text
                  numberOfLines={1}
                  style={[
                    styles.headerTitle,
                    { fontSize: titleSize, color: colorScheme.onSurface },
                  ]}
                >
                  {title ?? ""}
                </Text>
                <View style={[styles.headerSide, styles.headerRight]}>
                  {headerRight ??
                    (dismissible ? (
                      <Pressable
                        onPress={onClose}
                        accessibilityRole="button"
                        accessibilityLabel="关闭"
                        style={[
                          styles.closeBtn,
                          {
                            backgroundColor: resolveSurfaceColor(
                              colorScheme,
                              "card",
                            ),
                          },
                        ]}
                      >
                        <Ionicons
                          name="close"
                          size={18}
                          color={colorScheme.onSurfaceVariant}
                        />
                      </Pressable>
                    ) : null)}
                </View>
              </View>
            ) : null}

            <View style={styles.body}>{children}</View>
          </Animated.View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

/**
 * FlClash 底部弹出面板：
 * 深色与纯黑模式下自动通过 `ElevatedSurfaceTheme` 抬升全部 4 层表面明度，
 * 确保弹窗本身及其内部 `PrismListGroup` / `PrismCard` 在黑底上轮廓清晰。
 */
export function PrismSheet(props: PrismSheetProps) {
  return (
    <ElevatedSurfaceTheme>
      <PrismSheetInner {...props} />
    </ElevatedSurfaceTheme>
  );
}

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
    justifyContent: "flex-end",
  },
  keyboardHost: {
    width: "100%",
    justifyContent: "flex-end",
  },
  sheet: {
    width: "100%",
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    borderCurve: "continuous",
    overflow: "hidden",
  },
  handleWrap: {
    alignItems: "center",
    paddingTop: 10,
    paddingBottom: 4,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: AppCorner.full,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
  },
  headerSide: {
    minWidth: 40,
    flexDirection: "row",
    alignItems: "center",
  },
  headerRight: {
    justifyContent: "flex-end",
  },
  headerTitle: {
    flex: 1,
    textAlign: "center",
    fontWeight: "600",
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: AppCorner.full,
    alignItems: "center",
    justifyContent: "center",
  },
  body: {
    flexShrink: 1,
  },
});
