import React, { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

import { PrismButton, PrismSheet } from "@/components/prism";
import type { TaskKind } from "@/store/useImportTask";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner, resolveSurfaceColor } from "@/theme/prismTokens";

const PLACEHOLDERS: Record<TaskKind, string> = {
  schedule:
    "粘贴教务系统课表文本、群通知或表格内容，例如：\n高等数学 周一 1-2节 教一101 张老师 1-16周\n大学英语 周三 3-4节 外语楼202 1-16周(单)",
  periods:
    "粘贴学校作息时间表或通知文字，例如：\n第1节 08:00-08:45\n第2节 08:55-09:40\n第3节 10:00-10:45",
  grades:
    "粘贴教务系统成绩页复制的文本或表格行，例如：\n高等数学 5 92 4.2 必修\n大学英语 2 优秀 选修",
};

const TITLES: Record<TaskKind, string> = {
  schedule: "粘贴课表文本",
  periods: "粘贴作息表文本",
  grades: "粘贴成绩文本",
};

export function PasteImportModal({
  visible,
  kind,
  subtitle,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  kind: TaskKind;
  subtitle?: string;
  onClose: () => void;
  onSubmit: (text: string) => void;
}) {
  const { colorScheme } = usePrismTheme();
  const subSize = useScaledFont(12);
  const inputSize = useScaledFont(13);
  const hintSize = useScaledFont(11);
  const [text, setText] = useState("");

  const handleConfirm = () => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setText("");
    onClose();
    onSubmit(trimmed);
  };

  return (
    <PrismSheet visible={visible} onClose={onClose} title={TITLES[kind]}>
      <View style={styles.body}>
        {subtitle ? (
          <Text
            style={[
              styles.subtitle,
              { fontSize: subSize, color: colorScheme.onSurfaceVariant },
            ]}
          >
            {subtitle}
          </Text>
        ) : null}

        <TextInput
          value={text}
          onChangeText={setText}
          multiline
          textAlignVertical="top"
          placeholder={PLACEHOLDERS[kind]}
          placeholderTextColor={colorScheme.onSurfaceVariant}
          style={[
            styles.textArea,
            {
              fontSize: inputSize,
              backgroundColor: resolveSurfaceColor(colorScheme, "block"),
              color: colorScheme.onSurface,
            },
          ]}
        />

        <View style={styles.footerRow}>
          {text.length > 0 ? (
            <PrismButton
              label="清空"
              variant="text"
              size="compact"
              tintColor={colorScheme.onSurfaceVariant}
              onPress={() => setText("")}
            />
          ) : (
            <Text
              style={[
                styles.offlineHint,
                { fontSize: hintSize, color: colorScheme.onSurfaceVariant },
              ]}
            >
              联网走 AI，断网自动切换离线解析
            </Text>
          )}
          <View style={styles.actionsRow}>
            <PrismButton
              label="取消"
              variant="tonal"
              size="section"
              onPress={onClose}
            />
            <PrismButton
              label="开始识别"
              variant="filled"
              size="section"
              disabled={!text.trim()}
              onPress={handleConfirm}
            />
          </View>
        </View>
      </View>
    </PrismSheet>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  subtitle: {
    marginBottom: 8,
  },
  textArea: {
    minHeight: 164,
    maxHeight: 280,
    borderRadius: AppCorner.md,
    padding: 14,
    lineHeight: 20,
  },
  footerRow: {
    marginTop: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  offlineHint: {
    flex: 1,
  },
  actionsRow: {
    flexDirection: "row",
    gap: 8,
  },
});
