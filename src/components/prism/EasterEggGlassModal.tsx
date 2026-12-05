import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { useCallback, useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";

import { PrismButton } from "@/components/prism/PrismButton";
import { GlassTargetProvider } from "@/components/prism/GlassTargetContext";
import { PrismLiquidGlass, usePrismGlassMode, usePrismNestedFill } from "@/components/prism/PrismLiquidGlass";
import { rgba } from "@/theme/hct";
import { SheetScope, usePrismTheme } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import { tapHaptic } from "@/utils/haptics";

const DIALOG_EASING = Easing.bezier(0.22, 1, 0.36, 1);
const EXIT_DURATION_MS = 180;
const EXIT_CALLBACK_GRACE_MS = 120;

export function EasterEggGlassModal({
  children,
  footerLabel,
  onClose,
  hideFooter = false,
  dismissible = true,
  shakeToken = 0,
}: {
  children: ReactNode;
  footerLabel: string;
  onClose: () => void;
  hideFooter?: boolean;
  dismissible?: boolean;
  shakeToken?: number;
}) {
  const { colorScheme, isDark } = usePrismTheme();
  const glass = usePrismGlassMode() !== "none";
  const closeFill = usePrismNestedFill("block");
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(reduceMotion ? 1 : 0);
  const shakeX = useSharedValue(0);
  const shakeY = useSharedValue(0);
  const closing = useRef(false);
  const closed = useRef(false);
  const exitTimeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const onCloseRef = useRef(onClose);
  useLayoutEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => () => {
    if (exitTimeoutRef.current !== undefined) {
      clearTimeout(exitTimeoutRef.current);
      exitTimeoutRef.current = undefined;
    }
  }, []);

  useLayoutEffect(() => {
    progress.set(reduceMotion ? 1 : withTiming(1, { duration: 220, easing: DIALOG_EASING }));
    return () => cancelAnimation(progress);
  }, [progress, reduceMotion]);

  useEffect(() => {
    if (shakeToken <= 0 || reduceMotion) return;
    shakeX.set(
      withSequence(
        withTiming(-11, { duration: 40 }),
        withTiming(11, { duration: 46 }),
        withTiming(-8, { duration: 44 }),
        withTiming(7, { duration: 44 }),
        withTiming(-4, { duration: 40 }),
        withTiming(0, { duration: 48 }),
      ),
    );
    shakeY.set(
      withSequence(
        withTiming(-3, { duration: 40 }),
        withTiming(3, { duration: 46 }),
        withTiming(-2, { duration: 44 }),
        withTiming(0, { duration: 48 }),
      ),
    );
    return () => {
      cancelAnimation(shakeX);
      cancelAnimation(shakeY);
    };
  }, [reduceMotion, shakeToken, shakeX, shakeY]);

  const finishClose = useCallback(() => {
    if (closed.current) return;
    closed.current = true;
    if (exitTimeoutRef.current !== undefined) {
      clearTimeout(exitTimeoutRef.current);
      exitTimeoutRef.current = undefined;
    }
    onCloseRef.current();
  }, []);

  const close = () => {
    if (!dismissible || closing.current) return;
    closing.current = true;
    if (reduceMotion) {
      finishClose();
      return;
    }
    exitTimeoutRef.current = setTimeout(finishClose, EXIT_DURATION_MS + EXIT_CALLBACK_GRACE_MS);
    progress.set(withTiming(0, { duration: EXIT_DURATION_MS, easing: Easing.out(Easing.cubic) }, (finished) => {
      if (finished) scheduleOnRN(finishClose);
    }));
  };

  const scrim = useAnimatedStyle(() => ({ opacity: progress.get() }));
  const motion = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: [
      { translateX: shakeX.get() },
      { translateY: shakeY.get() },
      { scale: 0.94 + 0.06 * progress.get() },
    ],
  }));

  return (
    <Modal visible transparent animationType="none" onRequestClose={close} statusBarTranslucent>
      <GlassTargetProvider>
        <SheetScope inSheet>
          <View style={[styles.root, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
            <Animated.View style={[StyleSheet.absoluteFill, scrim, { backgroundColor: rgba(colorScheme.scrim, isDark ? 0.56 : 0.32) }]}>
              <Pressable
                style={StyleSheet.absoluteFill}
                onPress={dismissible ? close : undefined}
                accessibilityElementsHidden
                importantForAccessibility="no"
              />
            </Animated.View>
            <Animated.View
              accessibilityViewIsModal
              style={[styles.panel, motion, {
                backgroundColor: glass && Platform.OS === "ios"
                  ? "transparent"
                  : glass
                    ? rgba(isDark ? colorScheme.darkGlassTint : colorScheme.surfaceBright, isDark ? 0.84 : 0.80)
                    : colorScheme.surface,
                borderColor: rgba("#FFFFFF", isDark ? 0.16 : 0.85),
              }]}
            >
              {glass && Platform.OS === "ios" ? (
                <PrismLiquidGlass pointerEvents="none" preset="alert" radius={AppCorner.alert} style={StyleSheet.absoluteFill} />
              ) : null}
              {glass ? (
                <LinearGradient pointerEvents="none" colors={[rgba(colorScheme.primary, 0.08), "transparent"]}
                  style={styles.highlight} />
              ) : null}
              {dismissible ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="关闭并返回"
                  hitSlop={8}
                  style={({ pressed }) => [
                    styles.close,
                    { backgroundColor: closeFill, opacity: pressed ? 0.72 : 1 },
                  ]}
                  onPress={() => {
                    tapHaptic();
                    close();
                  }}
                >
                  <Ionicons name="close" size={20} color={colorScheme.onSurfaceVariant} />
                </Pressable>
              ) : (
                <View style={styles.topSpacer} />
              )}
              <ScrollView bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
                {children}
                {!hideFooter ? (
                  <PrismButton label={footerLabel} onPress={close} variant="tonal" size="bar" haptic={false} fullWidth />
                ) : null}
              </ScrollView>
            </Animated.View>
          </View>
        </SheetScope>
      </GlassTargetProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "center", paddingHorizontal: 18 },
  panel: { width: "100%", maxWidth: 420, maxHeight: "100%", alignSelf: "center",
    borderRadius: AppCorner.alert, borderCurve: "continuous", overflow: "hidden", borderWidth: 1 },
  highlight: { position: "absolute", left: 0, right: 0, top: 0, height: 180 },
  close: { alignSelf: "flex-end", marginTop: 10, marginRight: 12, width: 44, height: 44,
    borderRadius: 22, alignItems: "center", justifyContent: "center" },
  topSpacer: { height: 24 },
  content: { paddingHorizontal: 20, paddingBottom: 23, gap: 15 },
});
