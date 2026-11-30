import Ionicons from "@expo/vector-icons/Ionicons";
import React from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import {
  PrismButton,
  PrismCard,
  PrismListGroup,
  PrismRow,
  PrismSheet,
} from "@/components/prism";
import type { ImportFrom } from "@/services/importRunner";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner, resolveSurfaceColor } from "@/theme/prismTokens";
import type { GpaScaleId, GradeYear, SemesterKind } from "@/types";
import { GPA_SCALES, GRADE_SEMESTERS } from "@/utils/grades";

export interface GpaScalePickerModalProps {
  gpaScale: GpaScaleId;
  onSelect: (next: GpaScaleId) => void;
  onClose: () => void;
}

export function GpaScalePickerModal({
  gpaScale,
  onSelect,
  onClose,
}: GpaScalePickerModalProps) {
  const { colorScheme } = usePrismTheme();
  const subtitleSize = useScaledFont(12);

  return (
    <PrismSheet visible onClose={onClose} title="选择学校绩点制式">
      <View style={styles.sheetBody}>
        <Text
          style={[
            styles.subtitle,
            { fontSize: subtitleSize, color: colorScheme.onSurfaceVariant },
          ]}
        >
          影响手动录入换算、识别缺绩点补全以及绩点目标试算反推
        </Text>
        <PrismListGroup atTop>
          {GPA_SCALES.map((item) => (
            <PrismRow
              key={item.id}
              title={item.label}
              subtitle={item.summary}
              selected={item.id === gpaScale}
              onPress={() => onSelect(item.id)}
            />
          ))}
        </PrismListGroup>
      </View>
    </PrismSheet>
  );
}

export interface GradeImportSheetModalProps {
  gradeYears: GradeYear[];
  importYearId: string;
  importSemester: SemesterKind;
  onSelectYear: (yearId: string) => void;
  onSelectSemester: (semester: SemesterKind) => void;
  onStartImport: (from: ImportFrom) => void;
  onOpenScheduleImport: () => void;
  onOpenCreate: () => void;
  onClose: () => void;
}

export function GradeImportSheetModal({
  gradeYears,
  importYearId,
  importSemester,
  onSelectYear,
  onSelectSemester,
  onStartImport,
  onOpenScheduleImport,
  onOpenCreate,
  onClose,
}: GradeImportSheetModalProps) {
  const { colorScheme } = usePrismTheme();
  const subtitleSize = useScaledFont(12);
  const labelSize = useScaledFont(11.5);
  const cardSurface = resolveSurfaceColor(colorScheme, "card");

  return (
    <PrismSheet visible onClose={onClose} title="导入成绩">
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.sheetBody}
      >
        <Text
          style={[
            styles.subtitle,
            { fontSize: subtitleSize, color: colorScheme.onSurfaceVariant },
          ]}
        >
          支持照片（多选 9 张）、Excel(.xlsx)/CSV/HTML 文档或直接粘贴文本
        </Text>

        {/* 目标学年与默认学期选择 */}
        <View style={styles.scopeSection}>
          <View style={styles.scopeRow}>
            <Text
              style={[
                styles.scopeLabel,
                { fontSize: labelSize, color: colorScheme.onSurfaceVariant },
              ]}
            >
              归入学年
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.yearChips}
              style={styles.flexOne}
            >
              {gradeYears.map((y) => {
                const on = y.id === importYearId;
                return (
                  <Pressable
                    key={y.id}
                    onPress={() => onSelectYear(y.id)}
                    style={[
                      styles.yearPill,
                      {
                        backgroundColor: on
                          ? colorScheme.primary
                          : cardSurface,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        {
                          color: on
                            ? colorScheme.onPrimary
                            : colorScheme.onSurfaceVariant,
                        },
                      ]}
                    >
                      {y.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          <View style={styles.scopeRow}>
            <Text
              style={[
                styles.scopeLabel,
                { fontSize: labelSize, color: colorScheme.onSurfaceVariant },
              ]}
            >
              默认学期
            </Text>
            <View style={styles.semRow}>
              {GRADE_SEMESTERS.map((s) => {
                const on = s.kind === importSemester;
                return (
                  <Pressable
                    key={s.kind}
                    onPress={() => onSelectSemester(s.kind)}
                    style={[
                      styles.semBtn,
                      {
                        backgroundColor: on
                          ? colorScheme.primary
                          : cardSurface,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        {
                          color: on
                            ? colorScheme.onPrimary
                            : colorScheme.onSurfaceVariant,
                        },
                      ]}
                    >
                      {s.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>

        <View style={styles.sourcesGrid}>
          {(
            [
              { key: "image", icon: "images", label: "相册" },
              { key: "camera", icon: "camera", label: "拍照" },
              { key: "text", icon: "document-text", label: "表格/文档" },
              { key: "paste", icon: "clipboard-outline", label: "粘贴文本" },
            ] as const
          ).map((it) => (
            <PrismCard
              key={it.key}
              radius={AppCorner.md}
              padding={12}
              haptic
              onPress={() => onStartImport(it.key)}
              style={styles.sourceTile}
              contentStyle={styles.sourceTileInner}
            >
              <Ionicons name={it.icon} size={20} color={colorScheme.primary} />
              <Text
                style={[styles.sourceLabel, { color: colorScheme.onSurface }]}
              >
                {it.label}
              </Text>
            </PrismCard>
          ))}
        </View>

        <View style={styles.actionsCol}>
          <PrismButton
            label="从当前课表一键结课导入"
            icon="calendar-outline"
            variant="tonal"
            size="md"
            fullWidth
            tintColor={colorScheme.primary}
            onPress={onOpenScheduleImport}
          />
          <PrismButton
            label="手动添加成绩"
            icon="add"
            variant="filled"
            size="md"
            fullWidth
            onPress={onOpenCreate}
          />
        </View>
      </ScrollView>
    </PrismSheet>
  );
}

const styles = StyleSheet.create({
  sheetBody: {
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  subtitle: {
    marginBottom: 12,
    paddingHorizontal: 4,
  },
  scopeSection: {
    gap: 10,
  },
  scopeRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  scopeLabel: {
    marginRight: 10,
    fontWeight: "600",
  },
  flexOne: {
    flex: 1,
  },
  yearChips: {
    gap: 6,
  },
  yearPill: {
    borderRadius: AppCorner.full,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  semRow: {
    flex: 1,
    flexDirection: "row",
    gap: 6,
  },
  semBtn: {
    flex: 1,
    alignItems: "center",
    borderRadius: 12,
    paddingVertical: 7,
  },
  chipText: {
    fontSize: 11.5,
    fontWeight: "600",
  },
  sourcesGrid: {
    marginTop: 16,
    flexDirection: "row",
    gap: 8,
  },
  sourceTile: {
    flex: 1,
  },
  sourceTileInner: {
    alignItems: "center",
    justifyContent: "center",
  },
  sourceLabel: {
    marginTop: 6,
    fontSize: 11,
    fontWeight: "600",
  },
  actionsCol: {
    marginTop: 14,
    gap: 10,
  },
});
