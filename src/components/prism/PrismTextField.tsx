import Ionicons from "@expo/vector-icons/Ionicons";
import { useState, type ReactNode } from "react";
import {
  Pressable, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from "react-native";

import { usePrismNestedFill } from "@/components/prism/PrismLiquidGlass";
import { rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";

export interface PrismTextFieldProps extends Omit<TextInputProps, "style" | "value" | "onChangeText"> {
  label?: string;
  hint?: string;
  trailingLabel?: string;
  onTrailingLabelPress?: () => void;
  value: string;
  onChangeText: (text: string) => void;
  passwordToggle?: boolean;
  error?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
}

export function PrismTextField({
  label, hint, trailingLabel, onTrailingLabelPress, value, onChangeText,
  passwordToggle, secureTextEntry, error, leading, trailing, compact,
  style, inputStyle, onFocus, onBlur, editable = true, ...inputProps
}: PrismTextFieldProps) {
  const { colorScheme, isDark } = usePrismTheme();
  const fill = usePrismNestedFill("inset");
  const fontSize = useScaledFont(compact ? 13 : 15);
  const labelSize = useScaledFont(12);
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [hadValue, setHadValue] = useState(Boolean(value));
  if (hadValue !== Boolean(value)) {
    setHadValue(Boolean(value));
    if (!value) setRevealed(false);
  }
  const borderColor = error ? colorScheme.error : focused ? colorScheme.primary
    : isDark ? rgba("#FFFFFF", 0.10) : rgba(colorScheme.onSurface, 0.10);
  const detailStyle = { fontSize: labelSize, color: colorScheme.onSurfaceVariant };

  return (
    <View style={[styles.field, style]}>
      {label || trailingLabel ? (
        <View style={styles.labelRow}>
          {label ? <Text style={[detailStyle, styles.label]}>{label}</Text> : null}
          {trailingLabel ? (
            onTrailingLabelPress ? (
              <Pressable accessibilityRole="button" onPress={onTrailingLabelPress} hitSlop={8}>
                <Text style={[detailStyle, { color: colorScheme.primary }]}>{trailingLabel}</Text>
              </Pressable>
            ) : <Text style={detailStyle}>{trailingLabel}</Text>
          ) : null}
        </View>
      ) : null}
      <View style={[styles.control, {
        backgroundColor: fill,
        borderColor,
        borderWidth: focused || error ? 1.5 : 1,
      }]}>
        {leading}
        <TextInput
          accessibilityLabel={label}
          {...inputProps}
          value={value}
          onChangeText={onChangeText}
          editable={editable}
          secureTextEntry={(secureTextEntry ?? passwordToggle) && !revealed}
          placeholderTextColor={rgba(colorScheme.onSurfaceVariant, 0.72)}
          selectionColor={colorScheme.primary}
          underlineColorAndroid="transparent"
          onFocus={(event) => { setFocused(true); onFocus?.(event); }}
          onBlur={(event) => { setFocused(false); onBlur?.(event); }}
          style={[styles.input, {
            color: colorScheme.onSurface,
            fontSize,
            minHeight: compact ? 32 : 42,
          }, inputStyle]}
        />
        {trailing}
        {passwordToggle ? (
          <Pressable
            accessibilityRole="button"
            disabled={!editable}
            accessibilityLabel={revealed ? "隐藏密码" : "显示密码"}
            onPress={() => setRevealed((previous) => !previous)}
            style={styles.eye}
          >
            <Ionicons name={revealed ? "eye-off-outline" : "eye-outline"} size={20} color={colorScheme.onSurfaceVariant} />
          </Pressable>
        ) : null}
      </View>
      {error || hint ? (
        <Text style={[detailStyle, error ? { color: colorScheme.error } : undefined]}>{error || hint}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 5 },
  labelRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", gap: 4 },
  label: { fontWeight: "600" },
  control: { borderRadius: AppCorner.md, borderCurve: "continuous", flexDirection: "row", alignItems: "center", overflow: "hidden" },
  input: { flex: 1, minWidth: 0, paddingHorizontal: 11, paddingVertical: 6 },
  eye: { minWidth: 42, alignSelf: "stretch", alignItems: "center", justifyContent: "center" },
});
