import Ionicons from "@expo/vector-icons/Ionicons";
import React, { useEffect } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import { AppCorner } from "@/theme/prismTokens";
import { selectHaptic } from "@/utils/haptics";

export function PrismColorSwatch({
  hex,
  selected,
  label,
  hideCheck = false,
  removeBadge,
  wide = false,
  onPress,
  onLongPress,
}: {
  hex: string;
  selected: boolean;
  label: string;
  hideCheck?: boolean;
  removeBadge?: { background: string; foreground: string };
  wide?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const reducedMotion = useReducedMotion();
  const selectAnim = useSharedValue(selected ? 1 : 0);
  const pressScale = useSharedValue(1);

  useEffect(() => {
    if (reducedMotion) {
      selectAnim.set(selected ? 1 : 0);
      return;
    }
    selectAnim.set(
      withTiming(selected ? 1 : 0, {
        duration: 200,
        easing: Easing.out(Easing.back(1.4)),
      }),
    );
  }, [reducedMotion, selectAnim, selected]);

  const ringStyle = useAnimatedStyle(() => {
    const p = Math.min(1, Math.max(0, selectAnim.get()));
    return {
      opacity: p,
      transform: [{ scale: 0.88 + 0.12 * p }],
    };
  });

  const checkStyle = useAnimatedStyle(() => {
    const p = Math.max(0, selectAnim.get());
    return {
      opacity: Math.min(1, p),
      transform: [{ scale: p }],
    };
  });

  const pressStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.get() }],
  }));

  return (
    <Animated.View style={[styles.swatchBtn, wide && styles.wide, pressStyle]}>
      <Pressable
        accessibilityRole="radio"
        accessibilityLabel={label}
        accessibilityState={{ checked: selected }}
        onPressIn={() => {
          if (!reducedMotion)
            pressScale.set(withSpring(0.92, { damping: 20, stiffness: 300 }));
        }}
        onPressOut={() => {
          if (!reducedMotion)
            pressScale.set(withSpring(1, { damping: 20, stiffness: 300 }));
        }}
        onPress={() => {
          selectHaptic();
          onPress();
        }}
        onLongPress={onLongPress}
        style={styles.swatchHitArea}
      >
        <Animated.View
          pointerEvents="none"
          style={[styles.swatchOuterRing, wide && styles.wideRing, { borderColor: hex }, ringStyle]}
        />
        <View style={[styles.swatchInnerDot, wide && styles.wideDot, { backgroundColor: hex }]}>
          {!hideCheck ? (
            <Animated.View style={checkStyle}>
              <Ionicons name="checkmark" size={18} color="#FFFFFF" style={styles.checkIcon} />
            </Animated.View>
          ) : null}
        </View>
      </Pressable>

      {removeBadge ? (
        <View
          pointerEvents="none"
          style={[styles.removeBadge, { backgroundColor: removeBadge.background }]}
        >
          <Ionicons name="remove" size={12} color={removeBadge.foreground} />
        </View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  swatchBtn: {
    position: "relative",
    width: 44,
    height: 44,
  },
  swatchHitArea: {
    width: "100%",
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  swatchOuterRing: {
    position: "absolute",
    width: 44,
    height: 44,
    borderRadius: AppCorner.full,
    borderWidth: 2.5,
  },
  swatchInnerDot: {
    width: 32,
    height: 32,
    borderRadius: AppCorner.full,
    alignItems: "center",
    justifyContent: "center",
  },
  wide: {
    flex: 1,
    width: undefined,
  },
  wideRing: {
    width: "100%",
  },
  wideDot: {
    alignSelf: "stretch",
    width: undefined,
    height: 34,
    marginHorizontal: 5,
  },
  removeBadge: {
    position: "absolute",
    top: 0,
    right: 0,
    width: 17,
    height: 17,
    borderRadius: AppCorner.full,
    alignItems: "center",
    justifyContent: "center",
  },
  checkIcon: {
    textShadowColor: "rgba(0, 0, 0, 0.22)",
    textShadowOffset: { width: 0, height: 0.5 },
    textShadowRadius: 2,
  },
});
