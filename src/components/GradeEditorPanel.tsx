import Ionicons from "@expo/vector-icons/Ionicons";
import React, { useRef, useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
} from "react-native";

import { PrismButton, PrismCard, PrismSheet } from "@/components/prism";
import { useSettings } from "@/store/useSettings";
import { useStore } from "@/store/useStore";
import { rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner, resolveSurfaceColor } from "@/theme/prismTokens";
import type {
  GradeRecord,
  GradeRetakePolicy,
  GradeRule,
  GradeScoreType,
  GradeYear,
  SemesterKind,
} from "@/types";
import {
  deriveGpa,
  getGpaScaleMeta,
  getRetakePolicyMeta,
  GRADE_RETAKE_POLICIES,
  GRADE_SEMESTERS,
  resolveRetakePolicy,
} from "@/utils/grades";

const SCORE_TYPE_LABEL: Record<GradeScoreType, string> = {
  numeric: "数字",
  letter: "字母",
  text: "文字",
};

const SCORE_PLACEHOLDER: Record<GradeScoreType, string> = {
  numeric: "如 87 或 87.5",
  letter: "如 A / B+",
  text: "如 优秀 / 及格",
};

function Field({
  label,
  value,
  placeholder,
  onChange,
  keyboardType,
}: {
  label: string;
  value: string;
  placeholder?: string;
  onChange: (v: string) => void;
  keyboardType?: "default" | "decimal-pad" | "number-pad";
}) {
  const { colorScheme } = usePrismTheme();
  const labelSize = useScaledFont(11.5);
  const inputSize = useScaledFont(14);

  return (
    <View style={styles.fieldWrap}>
      <Text
        style={[
          styles.fieldLabel,
          { fontSize: labelSize, color: colorScheme.onSurfaceVariant },
        ]}
      >
        {label}
      </Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colorScheme.onSurfaceVariant}
        keyboardType={keyboardType}
        style={[
          styles.textInput,
          {
            fontSize: inputSize,
            backgroundColor: resolveSurfaceColor(colorScheme, "block"),
            color: colorScheme.onSurface,
          },
        ]}
      />
    </View>
  );
}

export interface GradeEditorPanelProps {
  visible: boolean;
  /** 传入则为编辑，undefined 为新建 */
  grade?: GradeRecord;
  /** 新建时默认归入的学年 */
  defaultYearId: string;
  /** 新建时默认归入的学期 */
  defaultSemester: SemesterKind;
  onClose: () => void;
  onSave: (data: Omit<GradeRecord, "id"> & { id?: string }) => void;
  onDelete?: (id: string) => void;
}

export function GradeEditorPanel({
  visible,
  grade,
  defaultYearId,
  defaultSemester,
  onClose,
  onSave,
  onDelete,
}: GradeEditorPanelProps) {
  const { colorScheme } = usePrismTheme();
  const labelSize = useScaledFont(11.5);
  const inputSize = useScaledFont(14);
  const hintSize = useScaledFont(10.5);

  const types = useStore((s) => s.gradeTypes);
  const years = useStore((s) => s.gradeYears);
  const addGradeType = useStore((s) => s.addGradeType);
  const removeGradeType = useStore((s) => s.removeGradeType);
  const gpaScale = useSettings((s) => s.gpaScale);
  const scaleMeta = getGpaScaleMeta(gpaScale);
  const scrollRef = useRef<ScrollViewInstance>(null);

  const initialDerived = grade
    ? deriveGpa(grade.scoreType, grade.score, gpaScale)
    : null;
  const initialMatchesDerived =
    !grade ||
    (grade.gpa != null &&
      initialDerived != null &&
      Math.abs(grade.gpa - initialDerived) < 1e-6);

  const [name, setName] = useState(grade?.name ?? "");
  const [credit, setCredit] = useState(
    grade?.credit != null ? String(grade.credit) : "",
  );
  const [scoreType, setScoreType] = useState<GradeScoreType>(
    grade?.scoreType ?? "numeric",
  );
  const [score, setScore] = useState(grade?.score ?? "");
  const [gpa, setGpa] = useState(grade?.gpa != null ? String(grade.gpa) : "");
  /** true 时改分数会按当前绩点制自动同步绩点；手动编辑绩点框后改为 false */
  const [gpaAuto, setGpaAuto] = useState(initialMatchesDerived);
  /** 用户是否主动清空过绩点框（支持显式设为「不计绩点」） */
  const [gpaExplicitEmpty, setGpaExplicitEmpty] = useState(
    Boolean(grade && grade.gpa == null),
  );
  const [type, setType] = useState(
    grade?.type ?? types[0]?.id ?? "required",
  );
  const [yearId, setYearId] = useState(grade?.yearId ?? defaultYearId);
  const [semester, setSemester] = useState<SemesterKind>(
    grade?.semester ?? defaultSemester,
  );
  const [addingType, setAddingType] = useState(false);
  const [newTypeName, setNewTypeName] = useState("");
  const [manageTypes, setManageTypes] = useState(false);

  const fillGpa = (nextScoreType: GradeScoreType, nextScore: string) => {
    const derived = deriveGpa(nextScoreType, nextScore, gpaScale);
    setGpa(derived == null ? "" : String(derived));
    setGpaAuto(true);
    setGpaExplicitEmpty(false);
  };

  const changeScore = (v: string) => {
    setScore(v);
    if (gpaAuto) {
      const derived = deriveGpa(scoreType, v, gpaScale);
      setGpa(derived == null ? "" : String(derived));
      setGpaExplicitEmpty(false);
    }
  };

  const changeScoreType = (next: GradeScoreType) => {
    setScoreType(next);
    if (gpaAuto) {
      const derived = deriveGpa(next, score, gpaScale);
      setGpa(derived == null ? "" : String(derived));
      setGpaExplicitEmpty(false);
    }
  };

  const addType = () => {
    const id = addGradeType(newTypeName);
    if (!id) return;
    setType(id);
    setNewTypeName("");
    setAddingType(false);
  };

  const deleteType = (id: string) => {
    if (types.length <= 1) {
      Alert.alert("至少保留一个课程类型");
      return;
    }
    const fallback = types.find((t) => t.id !== id);
    removeGradeType(id);
    if (type === id && fallback) setType(fallback.id);
    if (types.length <= 2) setManageTypes(false);
  };

  const confirmDeleteGrade = () => {
    if (!grade || !onDelete) return;
    Alert.alert(
      "删除这门成绩",
      `确定删除「${grade.name}」的成绩记录？删除后不可恢复。`,
      [
        { text: "取消", style: "cancel" },
        {
          text: "删除",
          style: "destructive",
          onPress: () => {
            onDelete(grade.id);
            onClose();
          },
        },
      ],
    );
  };

  const submit = () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      Alert.alert("请填写课程名称");
      return;
    }
    const creditText = credit.trim();
    let creditNum: number | null = null;
    if (creditText) {
      const parsed = Number(creditText);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        Alert.alert("学分格式不正确", "学分需要是大于 0 的数字，或留空");
        return;
      }
      creditNum = parsed;
    }

    const trimmedScore = score.trim();
    if (scoreType === "numeric" && trimmedScore) {
      const n = Number(trimmedScore);
      if (!Number.isFinite(n) || n < 0 || n > 100) {
        Alert.alert("分数格式不正确", "百分制分数需要在 0 ~ 100 之间");
        return;
      }
    }

    let gpaNum: number | null = null;
    if (gpa.trim()) {
      gpaNum = Number(gpa);
      if (!Number.isFinite(gpaNum) || gpaNum < 0 || gpaNum > 5) {
        Alert.alert("绩点格式不正确", "绩点需要在 0 ~ 5 之间");
        return;
      }
    } else if (!gpaExplicitEmpty) {
      gpaNum = deriveGpa(scoreType, trimmedScore, gpaScale);
    }

    if (!trimmedScore && gpaNum == null) {
      Alert.alert("请填写分数或绩点", "至少填写一项才能保存");
      return;
    }

    onSave({
      ...(grade ? { id: grade.id } : {}),
      name: trimmedName,
      credit: creditNum,
      scoreType,
      score: trimmedScore,
      gpa: gpaNum,
      yearId,
      semester,
      type,
    });
  };

  const cardSurface = resolveSurfaceColor(colorScheme, "card");
  const blockSurface = resolveSurfaceColor(colorScheme, "block");

  return (
    <PrismSheet
      visible={visible}
      onClose={onClose}
      title={grade ? "编辑成绩" : "添加成绩"}
      maxHeightRatio={0.88}
    >
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Field
          label="课程名称"
          value={name}
          placeholder="如 高等数学"
          onChange={setName}
        />
        <Field
          label="学分（可留空）"
          value={credit}
          placeholder="如 3 或 1.5，识别不到可稍后补填"
          onChange={setCredit}
          keyboardType="decimal-pad"
        />

        <Text
          style={[
            styles.fieldLabel,
            { fontSize: labelSize, color: colorScheme.onSurfaceVariant },
          ]}
        >
          分数类型
        </Text>
        <PrismCard radius={AppCorner.md} padding={4} style={styles.segmentOuter}>
          <View style={styles.segmentRow}>
            {(["numeric", "letter", "text"] as GradeScoreType[]).map((key) => {
              const on = scoreType === key;
              return (
                <Pressable
                  key={key}
                  onPress={() => changeScoreType(key)}
                  style={[
                    styles.segmentBtn,
                    on ? { backgroundColor: colorScheme.primary } : null,
                  ]}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      {
                        color: on
                          ? colorScheme.onPrimary
                          : colorScheme.onSurfaceVariant,
                      },
                    ]}
                  >
                    {SCORE_TYPE_LABEL[key]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </PrismCard>

        <Field
          label="分数"
          value={score}
          placeholder={SCORE_PLACEHOLDER[scoreType]}
          onChange={changeScore}
          keyboardType={scoreType === "numeric" ? "decimal-pad" : "default"}
        />

        <View style={styles.fieldWrap}>
          <View style={styles.sectionHeaderRow}>
            <Text
              style={[
                styles.sectionLabelNoMargin,
                { fontSize: labelSize, color: colorScheme.onSurfaceVariant },
              ]}
            >
              绩点（{scaleMeta.shortLabel}，留空可不计绩点）
            </Text>
            <Pressable
              onPress={() => fillGpa(scoreType, score)}
              style={styles.inlineLink}
            >
              <Ionicons
                name="calculator-outline"
                size={13}
                color={colorScheme.primary}
              />
              <Text
                style={[styles.inlineLinkText, { color: colorScheme.primary }]}
              >
                按分数换算
              </Text>
            </Pressable>
          </View>
          <TextInput
            value={gpa}
            onChangeText={(v) => {
              setGpa(v);
              setGpaAuto(false);
              setGpaExplicitEmpty(v.trim() === "");
            }}
            placeholder="可手动修改，清空即不计绩点"
            placeholderTextColor={colorScheme.onSurfaceVariant}
            keyboardType="decimal-pad"
            style={[
              styles.textInput,
              {
                fontSize: inputSize,
                backgroundColor: blockSurface,
                color: colorScheme.onSurface,
              },
            ]}
          />
          <Text
            style={[
              styles.scaleHint,
              { fontSize: hintSize, color: colorScheme.onSurfaceVariant },
            ]}
          >
            当前制式：{scaleMeta.label}（{scaleMeta.summary}）
          </Text>
        </View>

        <View style={styles.sectionHeaderRow}>
          <Text
            style={[
              styles.sectionLabelNoMargin,
              { fontSize: labelSize, color: colorScheme.onSurfaceVariant },
            ]}
          >
            课程类型
          </Text>
          <Pressable onPress={() => setManageTypes((v) => !v)}>
            <Text
              style={[
                styles.manageLinkText,
                {
                  color: manageTypes
                    ? colorScheme.primary
                    : colorScheme.onSurfaceVariant,
                },
              ]}
            >
              {manageTypes ? "完成" : "长按类型可删除"}
            </Text>
          </Pressable>
        </View>
        <View style={styles.chipsWrap}>
          {types.map((t) => {
            const on = type === t.id;
            return (
              <View key={t.id} style={styles.chipRel}>
                <Pressable
                  onPress={() => setType(t.id)}
                  onLongPress={() => setManageTypes(true)}
                  delayLongPress={320}
                  style={[
                    styles.pillChip,
                    {
                      paddingRight: manageTypes ? 24 : 12,
                      backgroundColor: on ? colorScheme.primary : cardSurface,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.pillChipText,
                      {
                        color: on
                          ? colorScheme.onPrimary
                          : colorScheme.onSurfaceVariant,
                      },
                    ]}
                  >
                    {t.name}
                  </Text>
                </Pressable>
                {manageTypes ? (
                  <Pressable
                    onPress={() => deleteType(t.id)}
                    hitSlop={8}
                    style={[
                      styles.deleteBadge,
                      { backgroundColor: colorScheme.destructive },
                    ]}
                  >
                    <Ionicons name="close" size={10} color="#fff" />
                  </Pressable>
                ) : null}
              </View>
            );
          })}
          <Pressable
            onPress={() => setAddingType((v) => !v)}
            style={[
              styles.addChip,
              { borderColor: rgba(colorScheme.primary, 0.55) },
            ]}
          >
            <Text style={[styles.pillChipText, { color: colorScheme.primary }]}>
              + 类型
            </Text>
          </Pressable>
        </View>
        {manageTypes ? (
          <Text
            style={[styles.manageWarn, { color: colorScheme.destructive }]}
          >
            点击类型右上角 × 删除；相关成绩会自动归入其他类型
          </Text>
        ) : null}
        {addingType ? (
          <View style={styles.addTypeRow}>
            <TextInput
              value={newTypeName}
              onChangeText={setNewTypeName}
              placeholder="新类型名称，如 专业选修课"
              placeholderTextColor={colorScheme.onSurfaceVariant}
              style={[
                styles.addTypeInput,
                {
                  backgroundColor: blockSurface,
                  color: colorScheme.onSurface,
                },
              ]}
            />
            <PrismButton
              label="添加"
              variant="filled"
              size="section"
              onPress={addType}
            />
          </View>
        ) : null}

        <Text
          style={[
            styles.fieldLabel,
            {
              marginTop: 10,
              fontSize: labelSize,
              color: colorScheme.onSurfaceVariant,
            },
          ]}
        >
          学年
        </Text>
        <View style={styles.chipsWrap}>
          {years.map((y) => {
            const on = yearId === y.id;
            return (
              <Pressable
                key={y.id}
                onPress={() => setYearId(y.id)}
                style={[
                  styles.pillChip,
                  { backgroundColor: on ? colorScheme.primary : cardSurface },
                ]}
              >
                <Text
                  style={[
                    styles.pillChipText,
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
        </View>

        <Text
          style={[
            styles.fieldLabel,
            {
              marginTop: 8,
              fontSize: labelSize,
              color: colorScheme.onSurfaceVariant,
            },
          ]}
        >
          学期
        </Text>
        <PrismCard radius={AppCorner.md} padding={4} style={styles.segmentOuter}>
          <View style={styles.segmentRow}>
            {GRADE_SEMESTERS.map((s) => {
              const on = semester === s.kind;
              return (
                <Pressable
                  key={s.kind}
                  onPress={() => setSemester(s.kind)}
                  style={[
                    styles.segmentBtn,
                    on ? { backgroundColor: colorScheme.primary } : null,
                  ]}
                >
                  <Text
                    style={[
                      styles.segmentText,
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
        </PrismCard>

        <View style={styles.footerBtns}>
          <PrismButton
            label="保存成绩"
            variant="filled"
            size="md"
            fullWidth
            onPress={submit}
          />
          {grade && onDelete ? (
            <PrismButton
              label="删除这门成绩"
              variant="destructive"
              size="md"
              fullWidth
              onPress={confirmDeleteGrade}
            />
          ) : null}
        </View>
      </ScrollView>
    </PrismSheet>
  );
}

/* -------------------------------------------------------------------------- */
/*  学年编辑（新建 / 重命名 / 删除）                                            */
/* -------------------------------------------------------------------------- */

export interface GradeYearEditorProps {
  visible: boolean;
  year?: GradeYear;
  canDelete: boolean;
  gradeCount: number;
  onClose: () => void;
  onSave: (name: string) => void;
  onDelete?: () => void;
}

export function GradeYearEditor({
  visible,
  year,
  canDelete,
  gradeCount,
  onClose,
  onSave,
  onDelete,
}: GradeYearEditorProps) {
  const { colorScheme } = usePrismTheme();
  const hintSize = useScaledFont(11);
  const [name, setName] = useState(year?.name ?? "");

  const submit = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      Alert.alert("请填写学年名称", "例如「大一」「2024-2025学年」");
      return;
    }
    onSave(trimmed);
  };

  const confirmDelete = () => {
    if (!year || !onDelete) return;
    Alert.alert(
      "删除学年",
      gradeCount > 0
        ? `「${year.name}」下的 ${gradeCount} 门成绩会一并删除，且无法恢复。`
        : `确定删除「${year.name}」？`,
      [
        { text: "取消", style: "cancel" },
        {
          text: "删除",
          style: "destructive",
          onPress: () => {
            onDelete();
            onClose();
          },
        },
      ],
    );
  };

  return (
    <PrismSheet
      visible={visible}
      onClose={onClose}
      title={year ? "编辑学年" : "新建学年"}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Field
          label="学年名称"
          value={name}
          placeholder="如 大一 / 大二 / 2024-2025学年"
          onChange={setName}
        />

        <Text
          style={[
            styles.helperParagraph,
            { fontSize: hintSize, color: colorScheme.onSurfaceVariant },
          ]}
        >
          每个学年内部再分为上学期、下学期与短学期，可分别统计，也可统计学年总绩点
        </Text>

        <View style={styles.footerBtns}>
          <PrismButton
            label={year ? "保存名称" : "创建学年"}
            variant="filled"
            size="md"
            fullWidth
            onPress={submit}
          />
          {year && canDelete && onDelete ? (
            <PrismButton
              label="删除这个学年"
              variant="destructive"
              size="md"
              fullWidth
              onPress={confirmDelete}
            />
          ) : null}
        </View>
      </ScrollView>
    </PrismSheet>
  );
}

/* -------------------------------------------------------------------------- */
/*  计算规则编辑                                                               */
/* -------------------------------------------------------------------------- */

export interface GradeRuleEditorProps {
  visible: boolean;
  rule?: GradeRule;
  canDelete: boolean;
  onClose: () => void;
  onSave: (data: {
    name: string;
    excludedTypes: string[];
    retakePolicy: GradeRetakePolicy;
    clearManual: boolean;
  }) => void;
  onDelete?: () => void;
}

export function GradeRuleEditor({
  visible,
  rule,
  canDelete,
  onClose,
  onSave,
  onDelete,
}: GradeRuleEditorProps) {
  const { colorScheme } = usePrismTheme();
  const labelSize = useScaledFont(11.5);
  const hintSize = useScaledFont(10.5);
  const types = useStore((s) => s.gradeTypes);

  const [name, setName] = useState(rule?.name ?? "");
  const [excludedTypes, setExcludedTypes] = useState<string[]>(
    rule?.excludedTypes ?? [],
  );
  const [retakePolicy, setRetakePolicy] = useState<GradeRetakePolicy>(
    resolveRetakePolicy(rule?.retakePolicy),
  );
  const [clearManual, setClearManual] = useState(false);

  const toggleType = (id: string) =>
    setExcludedTypes((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );

  const submit = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      Alert.alert("请给计算规则命名", "例如「综测绩点」「保研绩点」");
      return;
    }
    onSave({ name: trimmed, excludedTypes, retakePolicy, clearManual });
  };

  const confirmDeleteRule = () => {
    if (!rule || !onDelete) return;
    Alert.alert(
      "删除计算规则",
      `确定删除规则「${rule.name}」？不会删除你的成绩数据。`,
      [
        { text: "取消", style: "cancel" },
        {
          text: "删除",
          style: "destructive",
          onPress: () => {
            onDelete();
            onClose();
          },
        },
      ],
    );
  };

  const cardSurface = resolveSurfaceColor(colorScheme, "card");

  return (
    <PrismSheet
      visible={visible}
      onClose={onClose}
      title={rule ? "编辑计算规则" : "新建计算规则"}
      maxHeightRatio={0.85}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Field
          label="规则名称"
          value={name}
          placeholder="如 保研绩点"
          onChange={setName}
        />

        <View style={styles.sectionHeaderRow}>
          <Text
            style={[
              styles.sectionLabelNoMargin,
              { fontSize: labelSize, color: colorScheme.onSurfaceVariant },
            ]}
          >
            一键排除课程类型
          </Text>
          <Pressable
            onPress={() => {
              setExcludedTypes([]);
              setClearManual(true);
            }}
          >
            <Text style={[styles.inlineLinkText, { color: colorScheme.primary }]}>
              全部计入
            </Text>
          </Pressable>
        </View>
        <Text
          style={[
            styles.helperParagraph,
            { fontSize: hintSize, color: colorScheme.onSurfaceVariant },
          ]}
        >
          点按类型即可从统计中排除，例如一键去掉「通识选修课」
        </Text>

        <View style={styles.chipsWrap}>
          {types.map((t) => {
            const excluded = excludedTypes.includes(t.id);
            return (
              <Pressable
                key={t.id}
                onPress={() => toggleType(t.id)}
                style={[
                  styles.excludeChip,
                  {
                    backgroundColor: excluded
                      ? colorScheme.errorContainer
                      : colorScheme.successContainer,
                  },
                ]}
              >
                <Ionicons
                  name={excluded ? "close-circle" : "checkmark-circle"}
                  size={13}
                  color={
                    excluded ? colorScheme.error : colorScheme.success
                  }
                />
                <Text
                  style={[
                    styles.excludeChipText,
                    {
                      color: excluded
                        ? colorScheme.onErrorContainer
                        : colorScheme.onSuccessContainer,
                    },
                  ]}
                >
                  {t.name}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {rule && rule.excludedCourseIds.length ? (
          <Pressable
            onPress={() => setClearManual((v) => !v)}
            style={[styles.restoreCard, { backgroundColor: cardSurface }]}
          >
            <Ionicons
              name={clearManual ? "checkbox" : "square-outline"}
              size={18}
              color={colorScheme.primary}
            />
            <Text
              style={[styles.restoreText, { color: colorScheme.onSurface }]}
            >
              恢复手动勾除的 {rule.excludedCourseIds.length} 门课程
            </Text>
          </Pressable>
        ) : null}

        <Text
          style={[
            styles.fieldLabel,
            {
              marginTop: 8,
              fontSize: labelSize,
              color: colorScheme.onSurfaceVariant,
            },
          ]}
        >
          重修计分策略
        </Text>
        <PrismCard radius={AppCorner.md} padding={4} style={styles.segmentOuter}>
          <View style={styles.segmentRow}>
            {GRADE_RETAKE_POLICIES.map((item) => {
              const on = retakePolicy === item.id;
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  onPress={() => setRetakePolicy(item.id)}
                  style={[
                    styles.segmentBtn,
                    on ? { backgroundColor: colorScheme.primary } : null,
                  ]}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      {
                        color: on
                          ? colorScheme.onPrimary
                          : colorScheme.onSurfaceVariant,
                      },
                    ]}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </PrismCard>
        <Text
          style={[
            styles.helperParagraph,
            { fontSize: hintSize, color: colorScheme.onSurfaceVariant },
          ]}
        >
          {getRetakePolicyMeta(retakePolicy).description}
        </Text>

        <PrismCard radius={AppCorner.md} padding={12} style={styles.formulaCard}>
          <Text
            style={[
              styles.formulaText,
              { fontSize: hintSize, color: colorScheme.onSurfaceVariant },
            ]}
          >
            统计方式：Σ(课程绩点 × 学分) ÷ Σ学分，只统计勾选且绩点有效的课程
          </Text>
        </PrismCard>

        <View style={styles.footerBtns}>
          <PrismButton
            label="保存规则"
            variant="filled"
            size="md"
            fullWidth
            onPress={submit}
          />
          {rule && canDelete && onDelete ? (
            <PrismButton
              label="删除这条规则"
              variant="destructive"
              size="md"
              fullWidth
              onPress={confirmDeleteRule}
            />
          ) : null}
        </View>
      </ScrollView>
    </PrismSheet>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  fieldWrap: {
    marginBottom: 12,
  },
  fieldLabel: {
    marginBottom: 6,
    fontWeight: "600",
  },
  textInput: {
    borderRadius: AppCorner.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  segmentOuter: {
    marginBottom: 12,
  },
  segmentRow: {
    flexDirection: "row",
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    alignItems: "center",
    borderRadius: 12,
    paddingVertical: 8,
  },
  segmentText: {
    fontSize: 12,
    fontWeight: "600",
  },
  sectionHeaderRow: {
    marginBottom: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sectionLabelNoMargin: {
    fontWeight: "600",
  },
  inlineLink: {
    flexDirection: "row",
    alignItems: "center",
  },
  inlineLinkText: {
    marginLeft: 4,
    fontSize: 11,
    fontWeight: "600",
  },
  scaleHint: {
    marginTop: 5,
  },
  manageLinkText: {
    fontSize: 11,
    fontWeight: "600",
  },
  chipsWrap: {
    marginBottom: 8,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chipRel: {
    position: "relative",
  },
  pillChip: {
    borderRadius: AppCorner.full,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  pillChipText: {
    fontSize: 11.5,
    fontWeight: "600",
  },
  addChip: {
    borderRadius: AppCorner.full,
    borderWidth: 1,
    borderStyle: "dashed",
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  deleteBadge: {
    position: "absolute",
    right: 2,
    top: 2,
    width: 15,
    height: 15,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  manageWarn: {
    marginBottom: 6,
    fontSize: 10.5,
  },
  addTypeRow: {
    marginTop: 4,
    marginBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  addTypeInput: {
    flex: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
  },
  footerBtns: {
    marginTop: 14,
    gap: 10,
  },
  helperParagraph: {
    marginBottom: 10,
    lineHeight: 16,
  },
  excludeChip: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: AppCorner.full,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  excludeChipText: {
    marginLeft: 5,
    fontSize: 11.5,
    fontWeight: "600",
  },
  restoreCard: {
    marginBottom: 12,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: AppCorner.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  restoreText: {
    marginLeft: 8,
    flex: 1,
    fontSize: 12,
  },
  formulaCard: {
    marginTop: 4,
  },
  formulaText: {
    lineHeight: 16,
  },
});
