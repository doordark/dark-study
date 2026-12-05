import { LinearGradient } from "expo-linear-gradient";
import React, { useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
} from "react-native";

import { PrismButton, PrismSheet, PrismTextField } from "@/components/prism";
import { useSheetPresence } from "@/components/prism/PrismSheet";
import { hexToRgb, normalizeHexColor, rgbToHex } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";

type Hsv = { hue: number; saturation: number; value: number };

const HUE_COLORS = [
  "#FF0000", "#FFFF00", "#00FF00", "#00FFFF", "#0000FF", "#FF00FF", "#FF0000",
] as const;
const LEFT = { x: 0, y: 0.5 };
const RIGHT = { x: 1, y: 0.5 };
const clampUnit = (n: number) => Math.max(0, Math.min(1, n));

function fromHex(hex: string, previousHue = 0): Hsv {
  const [r, g, b] = hexToRgb(hex);
  const max = Math.max(r, g, b);
  const delta = max - Math.min(r, g, b);
  let hue = previousHue;
  if (delta > 0) {
    const sector = max === r ? (g - b) / delta : max === g ? 2 + (b - r) / delta : 4 + (r - g) / delta;
    hue = ((sector + 6) % 6) * 60;
  }
  return { hue, saturation: max === 0 ? 0 : delta / max, value: max / 255 };
}

function toHex({ hue, saturation, value }: Hsv): string {
  const chroma = value * saturation;
  const sector = (hue % 360) / 60;
  const secondary = chroma * (1 - Math.abs(sector % 2 - 1));
  const [r, g, b] = [
    [chroma, secondary, 0], [secondary, chroma, 0], [0, chroma, secondary],
    [0, secondary, chroma], [secondary, 0, chroma], [chroma, 0, secondary],
  ][Math.floor(sector)];
  const base = value - chroma;
  return rgbToHex((r + base) * 255, (g + base) * 255, (b + base) * 255);
}

interface ColorPickerSheetProps {
  visible: boolean;
  title: string;
  initialColor: string;
  suggestions: readonly string[];
  applyLabel: string;
  onClose: () => void;
  onApply: (hex: string) => void;
}

export function ColorPickerSheet({
  visible,
  title,
  onClose,
  ...picker
}: ColorPickerSheetProps) {
  const sheet = useSheetPresence(visible);
  if (!sheet.present) return null;
  return (
    <PrismSheet visible={visible} title={title} onClose={onClose} onExited={sheet.onExited}>
      <ColorPicker key={picker.initialColor} {...picker} />
    </PrismSheet>
  );
}

function ColorPicker({
  initialColor,
  suggestions,
  applyLabel,
  onApply,
}: Pick<ColorPickerSheetProps, "initialColor" | "suggestions" | "applyLabel" | "onApply">) {
  const { colorScheme } = usePrismTheme();
  const hintSize = useScaledFont(12);
  const [input, setInput] = useState(initialColor);
  const [hsv, setHsv] = useState(() => fromHex(initialColor));
  const [invalid, setInvalid] = useState(false);
  const planeSize = useRef({ width: 1, height: 1 });
  const hueWidth = useRef(1);
  const selectedHex = normalizeHexColor(input);

  function pick(next: Hsv) {
    setHsv(next);
    setInput(toHex(next));
    setInvalid(false);
  }

  function changeInput(text: string) {
    setInput(text);
    setInvalid(false);
    const hex = normalizeHexColor(text);
    if (hex) setHsv((previous) => fromHex(hex, previous.hue));
  }

  function pickPlane(event: GestureResponderEvent) {
    const { locationX, locationY } = event.nativeEvent;
    pick({
      ...hsv,
      saturation: clampUnit(locationX / planeSize.current.width),
      value: 1 - clampUnit(locationY / planeSize.current.height),
    });
  }

  function pickHue(event: GestureResponderEvent) {
    pick({
      ...hsv,
      hue: clampUnit(event.nativeEvent.locationX / hueWidth.current) * 360,
    });
  }

  return (
    <ScrollView keyboardShouldPersistTaps="handled" bounces={false} contentContainerStyle={styles.body}>
      <View style={styles.previewRow}>
        <View
          style={[
            styles.preview,
            {
              backgroundColor: selectedHex ?? colorScheme.surfaceContainerHighest,
              borderColor: colorScheme.outlineVariant,
            },
          ]}
        />
        <PrismTextField
          accessibilityLabel="十六进制颜色"
          value={input}
          onChangeText={changeInput}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={7}
          style={styles.inputField}
          inputStyle={{ fontWeight: "600" }}
        />
      </View>
      {invalid ? (
        <Text accessibilityLiveRegion="polite" style={{ fontSize: hintSize, color: colorScheme.error }}>
          请输入有效的十六进制颜色，例如 #00C7BE
        </Text>
      ) : null}

      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="调色板，饱和度与亮度"
        accessibilityValue={{
          text: `饱和度 ${Math.round(hsv.saturation * 100)}%，亮度 ${Math.round(hsv.value * 100)}%`,
        }}
        accessibilityActions={[
          { name: "increment", label: "增加饱和度" },
          { name: "decrement", label: "降低饱和度" },
          { name: "brighten", label: "提高亮度" },
          { name: "darken", label: "降低亮度" },
        ]}
        onAccessibilityAction={({ nativeEvent: { actionName } }) => {
          if (actionName === "brighten" || actionName === "darken") {
            pick({ ...hsv, value: clampUnit(hsv.value + (actionName === "brighten" ? 0.05 : -0.05)) });
          } else {
            pick({ ...hsv, saturation: clampUnit(hsv.saturation + (actionName === "increment" ? 0.05 : -0.05)) });
          }
        }}
        onLayout={({ nativeEvent: { layout } }) => { planeSize.current = layout; }}
        onStartShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={pickPlane}
        onResponderMove={pickPlane}
        style={styles.plane}
      >
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <LinearGradient
            colors={["#FFFFFF", toHex({ hue: hsv.hue, saturation: 1, value: 1 })]}
            start={LEFT}
            end={RIGHT}
            style={StyleSheet.absoluteFill}
          />
          <LinearGradient colors={["#00000000", "#000000"]} style={StyleSheet.absoluteFill} />
          <View
            style={[
              styles.thumb,
              { borderColor: colorScheme.onSurface, backgroundColor: colorScheme.surfaceBright },
              { left: `${hsv.saturation * 100}%`, top: `${(1 - hsv.value) * 100}%` },
            ]}
          >
            <View style={[styles.thumbCenter, { backgroundColor: selectedHex ?? "#FFFFFF" }]} />
          </View>
        </View>
      </View>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="色相"
        accessibilityValue={{ min: 0, max: 360, now: Math.round(hsv.hue) }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={({ nativeEvent: { actionName } }) => {
          pick({ ...hsv, hue: (hsv.hue + (actionName === "increment" ? 10 : 350)) % 360 });
        }}
        onLayout={({ nativeEvent: { layout } }) => { hueWidth.current = layout.width; }}
        onStartShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={pickHue}
        onResponderMove={pickHue}
        style={styles.hueTrack}
      >
        <View pointerEvents="none" style={styles.hueRamp}>
          <LinearGradient colors={HUE_COLORS} start={LEFT} end={RIGHT} style={StyleSheet.absoluteFill} />
          <View style={[styles.thumb, { left: `${hsv.hue / 3.6}%`, top: "50%" }]} />
        </View>
      </View>

      <View style={styles.suggestions}>
        {suggestions.map((hex) => {
          const selected = selectedHex === hex;
          return (
            <Pressable
              key={hex}
              onPress={() => changeInput(hex)}
              hitSlop={4}
              accessibilityRole="button"
              accessibilityLabel={hex === "#FFFFFF" ? "纯白" : `选择推荐色 ${hex}`}
              accessibilityState={{ selected }}
              style={[
                styles.suggestion,
                {
                  backgroundColor: hex,
                  borderColor: selected ? colorScheme.onSurface : colorScheme.outlineVariant,
                },
              ]}
            />
          );
        })}
      </View>
      <PrismButton
        label={applyLabel}
        onPress={() => selectedHex ? onApply(selectedHex) : setInvalid(true)}
        fullWidth
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 6, paddingBottom: 12, gap: 12 },
  previewRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  preview: { width: 44, height: 44, borderRadius: AppCorner.full, borderWidth: 1 },
  inputField: { flex: 1 },
  plane: { height: 144, borderRadius: AppCorner.md, overflow: "hidden" },
  hueTrack: { height: 32, justifyContent: "center" },
  hueRamp: { height: 18, borderRadius: AppCorner.full, overflow: "hidden" },
  thumb: {
    position: "absolute", width: 18, height: 18, marginLeft: -9, marginTop: -9,
    borderRadius: 9, borderWidth: 2,
    alignItems: "center", justifyContent: "center",
  },
  thumbCenter: { width: 10, height: 10, borderRadius: 5 },
  suggestions: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  suggestion: { width: 36, height: 36, borderRadius: AppCorner.full, borderWidth: 2 },
});
