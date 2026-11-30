import { useMemo, useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { PrismButton, PrismCard, PrismSheet } from "@/components/prism";
import { useSettings } from "@/store/useSettings";
import { useActiveSchedule } from "@/store/useStore";
import { rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner, resolveSurfaceColor } from "@/theme/prismTokens";
import type { GradeRecord, GradeRule, GradeType } from "@/types";
import { projectGrades, type ProjectionCourse } from "@/utils/gradeProjection";
import { formatGpa, getGpaScaleMeta } from "@/utils/grades";

export function GradeProjection({
  grades,
  rule,
  types,
  scope,
  onClose,
}: {
  grades: GradeRecord[];
  rule?: GradeRule;
  types: GradeType[];
  scope: string;
  onClose: () => void;
}) {
  const { isDark, colorScheme } = usePrismTheme();
  const captionSize = useScaledFont(12);
  const inputSize = useScaledFont(14);
  const summaryTitleSize = useScaledFont(15);

  const gpaScale = useSettings((s) => s.gpaScale);
  const scaleMeta = getGpaScaleMeta(gpaScale);
  const activeSchedule = useActiveSchedule();
  const defaultType =
    types.find((item) => !rule?.excludedTypes.includes(item.id))?.id ??
    types[0]?.id ??
    "required";
  const [courses, setCourses] = useState<ProjectionCourse[]>([
    { id: 1, credit: "3", score: "", type: defaultType },
  ]);
  const [solveFor, setSolveFor] = useState<number | null>(null);
  const [goal, setGoal] = useState("");
  const goalValue = goal.trim() ? Number(goal) : undefined;
  const validGoal =
    goalValue !== undefined &&
    Number.isFinite(goalValue) &&
    goalValue >= 0 &&
    goalValue <= scaleMeta.maxGpa;
  const { actual, projection, prepared, requiredScore } = useMemo(
    () => projectGrades(grades, rule, courses, goalValue, solveFor, gpaScale),
    [grades, rule, courses, goalValue, solveFor, gpaScale],
  );
  const edit = (
    id: number,
    patch: Partial<Pick<ProjectionCourse, "credit" | "score" | "type">>,
  ) =>
    setCourses((previous) =>
      previous.map((course) =>
        course.id === id ? { ...course, ...patch } : course,
      ),
    );
  const selectedIndex = courses.findIndex((course) => course.id === solveFor);
  const delta =
    actual.value !== null && projection?.value != null
      ? projection.value - actual.value
      : null;
  const targetMet =
    validGoal &&
    projection?.value != null &&
    projection.value + 1e-10 >= goalValue;

  const importFromSchedule = () => {
    const seen = new Set<string>();
    const unique: { name: string; credit: string }[] = [];
    for (const c of activeSchedule.courses) {
      const name = c.name.trim();
      if (!name || seen.has(name)) continue;
      seen.add(name);
      unique.push({
        name,
        credit: c.credits != null && c.credits > 0 ? String(c.credits) : "2",
      });
      if (unique.length >= 20) break;
    }
    if (!unique.length) {
      Alert.alert("当前课表暂无课程", "先在首页导入或添加课程后再一键带入。");
      return;
    }
    setCourses(
      unique.map((u, idx) => ({
        id: idx + 1,
        name: u.name,
        credit: u.credit,
        score: "",
        type: defaultType,
      })),
    );
    setSolveFor(null);
  };

  const cardSurface = resolveSurfaceColor(colorScheme, "card");
  const blockSurface = resolveSurfaceColor(colorScheme, "block");
  const fieldStyle = [
    styles.fieldInput,
    {
      fontSize: inputSize,
      backgroundColor: blockSurface,
      color: colorScheme.onSurface,
    },
  ];

  return (
    <PrismSheet
      visible
      onClose={onClose}
      title="绩点目标试算"
      maxHeightRatio={0.9}
    >
      <View style={styles.body}>
        <View style={styles.subHeaderRow}>
          <Text
            numberOfLines={1}
            style={[
              styles.scopeText,
              { fontSize: captionSize, color: colorScheme.onSurfaceVariant },
            ]}
          >
            {scope} · {rule?.name ?? "默认规则"} · {scaleMeta.label}
          </Text>
          <PrismButton
            label="从当前课表带入"
            variant="tonal"
            size="compact"
            tintColor={colorScheme.primary}
            onPress={importFromSchedule}
          />
        </View>

        <ScrollView
          style={styles.scrollArea}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.goalBlock}>
            <Text
              style={[
                styles.captionText,
                { fontSize: captionSize, color: colorScheme.onSurfaceVariant },
              ]}
            >
              目标绩点（可选，0 ~ {scaleMeta.maxGpa}）
            </Text>
            <TextInput
              accessibilityLabel="目标绩点"
              placeholder="例如 3.50"
              placeholderTextColor={colorScheme.onSurfaceVariant}
              value={goal}
              onChangeText={setGoal}
              keyboardType="decimal-pad"
              maxLength={5}
              style={[
                styles.fieldInput,
                {
                  fontSize: inputSize,
                  backgroundColor: cardSurface,
                  color: colorScheme.onSurface,
                },
              ]}
            />
          </View>

          {courses.map((course, index) => {
            const details = prepared[index];
            const isSolvedTarget = solveFor === course.id;
            const displayName = course.name || `课程 ${index + 1}`;
            return (
              <PrismCard
                key={course.id}
                radius={AppCorner.md}
                padding={12}
                contentStyle={styles.courseCardInner}
              >
                <View style={styles.courseHeaderRow}>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.courseTitle,
                      { color: colorScheme.onSurface },
                    ]}
                  >
                    {displayName}
                  </Text>
                  {!details.excluded ? (
                    <Pressable
                      accessibilityRole="radio"
                      accessibilityState={{ checked: isSolvedTarget }}
                      onPress={() =>
                        setSolveFor(isSolvedTarget ? null : course.id)
                      }
                      style={[
                        styles.solveBtn,
                        {
                          backgroundColor: isSolvedTarget
                            ? colorScheme.primary
                            : rgba(colorScheme.primary, isDark ? 0.2 : 0.12),
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.solveBtnText,
                          {
                            color: isSolvedTarget
                              ? colorScheme.onPrimary
                              : colorScheme.primary,
                          },
                        ]}
                      >
                        {isSolvedTarget ? "✓ 反推这门" : "反推这门"}
                      </Text>
                    </Pressable>
                  ) : null}
                  {courses.length > 1 ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`移除试算课程 ${displayName}`}
                      onPress={() => {
                        setCourses((previous) =>
                          previous.filter((row) => row.id !== course.id),
                        );
                        if (isSolvedTarget) setSolveFor(null);
                      }}
                      style={styles.removeBtn}
                    >
                      <Text
                        style={[
                          styles.removeBtnText,
                          { color: colorScheme.onSurfaceVariant },
                        ]}
                      >
                        移除
                      </Text>
                    </Pressable>
                  ) : null}
                </View>

                <View style={styles.inputsRow}>
                  <View style={styles.flexOneGap}>
                    <Text
                      style={[
                        styles.captionText,
                        {
                          fontSize: captionSize,
                          color: colorScheme.onSurfaceVariant,
                        },
                      ]}
                    >
                      学分
                    </Text>
                    <TextInput
                      accessibilityLabel={`${displayName} 学分`}
                      value={course.credit}
                      onChangeText={(credit) => edit(course.id, { credit })}
                      keyboardType="decimal-pad"
                      maxLength={8}
                      style={fieldStyle}
                    />
                  </View>
                  <View style={styles.flexOneGap}>
                    <Text
                      style={[
                        styles.captionText,
                        {
                          fontSize: captionSize,
                          color: colorScheme.onSurfaceVariant,
                        },
                      ]}
                    >
                      {isSolvedTarget ? "预计成绩（反推项）" : "预计成绩"}
                    </Text>
                    <TextInput
                      accessibilityLabel={`${displayName} 预计成绩`}
                      value={course.score}
                      onChangeText={(score) => edit(course.id, { score })}
                      placeholder={isSolvedTarget ? "留空即可反推" : "85 或 A"}
                      placeholderTextColor={colorScheme.onSurfaceVariant}
                      maxLength={12}
                      style={[
                        ...fieldStyle,
                        isSolvedTarget ? styles.solvedDim : null,
                      ]}
                    />
                  </View>
                </View>

                <View style={styles.typesRow}>
                  {types.map((item) => {
                    const on = course.type === item.id;
                    return (
                      <Pressable
                        key={item.id}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: on }}
                        onPress={() => edit(course.id, { type: item.id })}
                        style={[
                          styles.typePill,
                          {
                            backgroundColor: on
                              ? colorScheme.primary
                              : blockSurface,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.typePillText,
                            {
                              color: on
                                ? colorScheme.onPrimary
                                : colorScheme.onSurfaceVariant,
                            },
                          ]}
                        >
                          {item.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                {details.excluded ? (
                  <Text
                    style={[
                      styles.captionText,
                      {
                        fontSize: captionSize,
                        color: colorScheme.onSurfaceVariant,
                      },
                    ]}
                  >
                    当前规则排除了这类课程。
                  </Text>
                ) : !details.validCredit ||
                  (!isSolvedTarget &&
                    course.score.trim() &&
                    details.row.gpa === null) ? (
                  <Text
                    style={[
                      styles.errorText,
                      { color: colorScheme.destructive },
                    ]}
                  >
                    请填写有效学分和成绩。
                  </Text>
                ) : null}
              </PrismCard>
            );
          })}

          {courses.length < 20 ? (
            <PrismButton
              label="＋ 添加试算课程"
              variant="tonal"
              size="section"
              tintColor={colorScheme.primary}
              onPress={() =>
                setCourses((previous) => [
                  ...previous,
                  {
                    id: Math.max(...previous.map((row) => row.id)) + 1,
                    credit: "3",
                    score: "",
                    type: defaultType,
                  },
                ])
              }
            />
          ) : null}

          <PrismCard
            radius={AppCorner.md}
            padding={14}
            fill={rgba(colorScheme.primary, isDark ? 0.16 : 0.1)}
            contentStyle={styles.summaryInner}
          >
            <Text
              style={[
                styles.summaryHeadline,
                { fontSize: summaryTitleSize, color: colorScheme.onSurface },
              ]}
            >
              当前 {formatGpa(actual.value)} → 预计{" "}
              {formatGpa(projection?.value)}
            </Text>
            {delta !== null ? (
              <Text
                style={[
                  styles.captionText,
                  {
                    fontSize: captionSize,
                    color:
                      delta >= 0
                        ? colorScheme.success
                        : colorScheme.warning,
                  },
                ]}
              >
                预计变化 {delta >= 0 ? "+" : ""}
                {delta.toFixed(2)}
              </Text>
            ) : null}
            {validGoal && projection?.value != null ? (
              <Text
                style={[
                  styles.captionText,
                  {
                    fontSize: captionSize,
                    color: targetMet
                      ? colorScheme.success
                      : colorScheme.onSurfaceVariant,
                  },
                ]}
              >
                {targetMet ? "预计达到目标" : "预计未达到目标"}
              </Text>
            ) : null}
            {selectedIndex >= 0 ? (
              <Text
                style={[
                  styles.requiredScoreText,
                  { color: colorScheme.primary },
                ]}
              >
                {requiredScore === null
                  ? `${courses[selectedIndex].name || `课程 ${selectedIndex + 1}`} 即使拿 100 分也达不到目标。`
                  : requiredScore !== undefined
                    ? `${courses[selectedIndex].name || `课程 ${selectedIndex + 1}`} 至少需要 ${requiredScore} 分（${scaleMeta.shortLabel}，百分制整数）。`
                    : "填写目标、这门课的学分和其他计入课程的预计成绩后，即可反推。"}
              </Text>
            ) : null}
            {goal.trim() && !validGoal ? (
              <Text
                style={[styles.errorText, { color: colorScheme.destructive }]}
              >
                目标绩点需在 0 到 {scaleMeta.maxGpa} 之间。
              </Text>
            ) : null}
            {actual.missingCredit || actual.missing ? (
              <Text
                style={[
                  styles.captionText,
                  {
                    fontSize: captionSize,
                    color: colorScheme.onSurfaceVariant,
                  },
                ]}
              >
                缺学分或绩点的正式成绩沿用当前统计规则处理。
              </Text>
            ) : null}
          </PrismCard>
        </ScrollView>

        <View style={styles.footer}>
          <PrismButton
            label="关闭试算"
            variant="filled"
            size="md"
            fullWidth
            onPress={onClose}
          />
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
  subHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 10,
  },
  scopeText: {
    flex: 1,
  },
  scrollArea: {
    maxHeight: 440,
  },
  scrollContent: {
    gap: 12,
    paddingBottom: 8,
  },
  goalBlock: {
    gap: 6,
  },
  captionText: {
    fontWeight: "500",
  },
  fieldInput: {
    minHeight: 44,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  courseCardInner: {
    gap: 8,
  },
  courseHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  courseTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: "600",
  },
  solveBtn: {
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  solveBtnText: {
    fontSize: 11.5,
    fontWeight: "600",
  },
  removeBtn: {
    paddingHorizontal: 6,
    paddingVertical: 6,
  },
  removeBtnText: {
    fontSize: 12,
  },
  inputsRow: {
    flexDirection: "row",
    gap: 8,
  },
  flexOneGap: {
    flex: 1,
    gap: 4,
  },
  solvedDim: {
    opacity: 0.6,
  },
  typesRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  typePill: {
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  typePillText: {
    fontSize: 11.5,
    fontWeight: "600",
  },
  errorText: {
    fontSize: 12,
  },
  summaryInner: {
    gap: 6,
  },
  summaryHeadline: {
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  requiredScoreText: {
    fontSize: 13.5,
    fontWeight: "600",
  },
  footer: {
    marginTop: 12,
  },
});
