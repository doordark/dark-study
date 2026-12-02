import React from "react";
import { StyleSheet, View } from "react-native";

import { PrismButton, PrismSheet, PrismTextField } from "@/components/prism";

export interface PeriodPresetNameSheetProps {
  visible: boolean;
  mode: "create" | "rename";
  value: string;
  onChangeText: (text: string) => void;
  onSubmit: () => void;
  onClose: () => void;
}

export function PeriodPresetNameSheet({
  visible,
  mode,
  value,
  onChangeText,
  onSubmit,
  onClose,
}: PeriodPresetNameSheetProps) {
  return (
    <PrismSheet
      visible={visible}
      onClose={onClose}
      title={mode === "create" ? "新建作息时间表" : "重命名作息时间表"}
    >
      <View style={styles.body}>
        <PrismTextField
          label="作息方案名称"
          placeholder="例如：冬令时 / 本部作息 / 医学区作息"
          value={value}
          onChangeText={onChangeText}
          autoFocus
        />
        <PrismButton
          label={mode === "create" ? "创建并应用" : "保存名称"}
          onPress={onSubmit}
          fullWidth
        />
      </View>
    </PrismSheet>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: 20,
    paddingBottom: 16,
    gap: 12,
  },
});
