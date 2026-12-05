import { UNIFIED_SHEET_HEIGHT_RATIO } from "@/components/prism/PrismSheet";
import Ionicons from "@expo/vector-icons/Ionicons";
import React, { useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
} from "react-native";

import {
  prismAlert,
  PrismButton,
  PrismCard,
  PrismChip,
  PrismSegmentedControl,
  PrismSheet,
  usePrismNestedFill,
} from "@/components/prism";
import {
  resolvePrismNestedFill,
  usePrismGlassMode,
} from "@/components/prism/PrismLiquidGlass";
import { useSettings } from "@/store/useSettings";
import { useStore } from "@/store/useStore";
import { rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import type {
  CustomGpaScaleConfig,
  GpaScaleId,
  GradeGpaMode,
  GradeRecord,
  GradeRetakePolicy,
  GradeRule,
  GradeScoreType,
  GradeYear,
  SemesterKind,
} from "@/types";
import {
  DEFAULT_CUSTOM_GPA_SCALE,
  deriveGpa,
  getGpaScaleMeta,
  getRetakePolicyMeta,
  GPA_SCALES,
  GRADE_RETAKE_POLICIES,
  GRADE_SEMESTERS,
  normalizeCustomGpaScale,
  numericScoreToGpa,
  resolveGradeGpa,
  resolveRetakePolicy,
  resolveRuleGpaScale,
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

  const blockSurface = usePrismNestedFill("block");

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
            backgroundColor: blockSurface,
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
  /** 当前规则（用于按规则绑定的绩点制式自动换算） */
  activeRule?: GradeRule;
  onClose: () => void;
  onExited?: () => void;
  onSave: (data: Omit<GradeRecord, "id"> & { id?: string }) => void;
  onDelete?: (id: string) => void;
}

export function GradeEditorPanel({
  visible,
  grade,
  defaultYearId,
  defaultSemester,
  activeRule,
  onClose,
  onExited,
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
  const fallbackScale = useSettings((s) => s.gpaScale);
  const resolvedScale = resolveRuleGpaScale(activeRule, fallbackScale);
  const gpaScale = resolvedScale.scale;
  const customScale = resolvedScale.custom;
  const scaleMeta = resolvedScale;
  const scrollRef = useRef<ScrollViewInstance>(null);

  const initialGpaMode: GradeGpaMode = grade?.gpaMode ?? "auto";
  const initialResolvedGpa = grade
    ? resolveGradeGpa(grade, gpaScale, customScale)
    : null;

  const [name, setName] = useState(grade?.name ?? "");
  const [credit, setCredit] = useState(
    grade?.credit != null ? String(grade.credit) : "",
  );
  const [scoreType, setScoreType] = useState<GradeScoreType>(
    grade?.scoreType ?? "numeric",
  );
  const [score, setScore] = useState(grade?.score ?? "");
  const [gpa, setGpa] = useState(
    initialResolvedGpa != null ? String(initialResolvedGpa) : "",
  );
  /** auto 按当前制式由分数自动同步；manual 手动编辑锁定；none 清空显式不计绩点 */
  const [gpaMode, setGpaMode] = useState<GradeGpaMode>(initialGpaMode);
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
    const derived = deriveGpa(nextScoreType, nextScore, gpaScale, customScale);
    setGpa(derived == null ? "" : String(derived));
    setGpaMode("auto");
  };

  const changeScore = (v: string) => {
    setScore(v);
    if (gpaMode === "auto") {
      const derived = deriveGpa(scoreType, v, gpaScale, customScale);
      setGpa(derived == null ? "" : String(derived));
    }
  };

  const changeScoreType = (next: GradeScoreType) => {
    setScoreType(next);
    if (gpaMode === "auto") {
      const derived = deriveGpa(next, score, gpaScale, customScale);
      setGpa(derived == null ? "" : String(derived));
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
      prismAlert("至少保留一个课程类型");
      return;
    }
    const fallback = types.find((t) => t.id !== id);
    removeGradeType(id);
    if (type === id && fallback) setType(fallback.id);
    if (types.length <= 2) setManageTypes(false);
  };

  const confirmDeleteGrade = () => {
    if (!grade || !onDelete) return;
    prismAlert(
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
      prismAlert("请填写课程名称");
      return;
    }
    const creditText = credit.trim();
    let creditNum: number | null = null;
    if (creditText) {
      const parsed = Number(creditText);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        prismAlert("学分格式不正确", "学分需要是大于 0 的数字，或留空");
        return;
      }
      creditNum = parsed;
    }

    const trimmedScore = score.trim();
    if (scoreType === "numeric" && trimmedScore) {
      const n = Number(trimmedScore);
      if (!Number.isFinite(n) || n < 0 || n > 100) {
        prismAlert("分数格式不正确", "百分制分数需要在 0 ~ 100 之间");
        return;
      }
    }

    const maxAllowedGpa = Math.max(5, scaleMeta.maxGpa);
    let finalGpaMode: GradeGpaMode = gpaMode;
    let gpaNum: number | null = null;
    const trimmedGpa = gpa.trim();
    if (finalGpaMode === "none") {
      gpaNum = null;
    } else if (finalGpaMode === "manual") {
      if (!trimmedGpa) {
        finalGpaMode = "none";
        gpaNum = null;
      } else {
        gpaNum = Number(trimmedGpa);
        if (!Number.isFinite(gpaNum) || gpaNum < 0 || gpaNum > maxAllowedGpa) {
          prismAlert("绩点格式不正确", `绩点需要在 0 ~ ${maxAllowedGpa} 之间`);
          return;
        }
      }
    } else {
      const derived = deriveGpa(scoreType, trimmedScore, gpaScale, customScale);
      if (derived != null) {
        gpaNum = derived;
      } else if (trimmedGpa) {
        gpaNum = Number(trimmedGpa);
        if (!Number.isFinite(gpaNum) || gpaNum < 0 || gpaNum > maxAllowedGpa) {
          prismAlert("绩点格式不正确", `绩点需要在 0 ~ ${maxAllowedGpa} 之间`);
          return;
        }
      }
    }

    if (!trimmedScore && gpaNum == null) {
      prismAlert("请填写分数或绩点", "至少填写一项才能保存");
      return;
    }

    onSave({
      ...(grade ? { id: grade.id } : {}),
      name: trimmedName,
      credit: creditNum,
      scoreType,
      score: trimmedScore,
      gpa: gpaNum,
      gpaMode: finalGpaMode,
      yearId,
      semester,
      type,
    });
  };

  const glassMode = usePrismGlassMode();
  const blockSurface = resolvePrismNestedFill(colorScheme, "block", glassMode, {
    inSheet: true,
  });

  return (
    <PrismSheet
      visible={visible}
      onClose={onClose}
      onExited={onExited}
      title={grade ? "编辑成绩" : "添加成绩"}
      maxHeightRatio={UNIFIED_SHEET_HEIGHT_RATIO}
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
        <PrismSegmentedControl
          size="sm"
          value={scoreType}
          onChange={changeScoreType}
          style={styles.segmentOuter}
          options={(["numeric", "letter", "text"] as GradeScoreType[]).map(
            (key) => ({
              key,
              label: SCORE_TYPE_LABEL[key],
            }),
          )}
        />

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
              setGpaMode(v.trim() === "" ? "none" : "manual");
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
            {gpaMode === "none"
              ? "已设为不计绩点（点击「按分数换算」恢复自动）"
              : gpaMode === "manual"
                ? `手动绩点 · 当前制式：${scaleMeta.label}（点击「按分数换算」恢复自动）`
                : `当前制式：${scaleMeta.label}（${scaleMeta.summary}）`}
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
          {types.map((t) => (
            <View key={t.id} style={styles.chipRel}>
              <PrismChip
                label={t.name}
                size="sm"
                selected={type === t.id}
                onPress={() => setType(t.id)}
                onLongPress={() => setManageTypes(true)}
                style={manageTypes ? { paddingRight: 22 } : undefined}
              />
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
          ))}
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
          {years.map((y) => (
            <PrismChip
              key={y.id}
              label={y.name}
              size="sm"
              selected={yearId === y.id}
              onPress={() => setYearId(y.id)}
            />
          ))}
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
        <PrismSegmentedControl
          size="sm"
          value={semester}
          onChange={setSemester}
          style={styles.segmentOuter}
          options={GRADE_SEMESTERS.map((s) => ({
            key: s.kind,
            label: s.label,
          }))}
        />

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
  onExited?: () => void;
  onSave: (name: string) => void;
  onDelete?: () => void;
}

export function GradeYearEditor({
  visible,
  year,
  canDelete,
  gradeCount,
  onClose,
  onExited,
  onSave,
  onDelete,
}: GradeYearEditorProps) {
  const { colorScheme } = usePrismTheme();
  const hintSize = useScaledFont(11);
  const [name, setName] = useState(year?.name ?? "");

  const submit = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      prismAlert("请填写学年名称", "例如「大一」「2024-2025学年」");
      return;
    }
    onSave(trimmed);
  };

  const confirmDelete = () => {
    if (!year || !onDelete) return;
    prismAlert(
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
      onExited={onExited}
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
  fallbackScale?: GpaScaleId;
  onClose: () => void;
  onExited?: () => void;
  onSave: (data: {
    name: string;
    excludedTypes: string[];
    retakePolicy: GradeRetakePolicy;
    gpaScale: GpaScaleId;
    customGpaScale?: CustomGpaScaleConfig;
    clearManual: boolean;
  }) => void;
  onDelete?: () => void;
}

interface CustomSegmentDraft {
  id: number;
  minScore: string;
  gpa: string;
}

export function GradeRuleEditor({
  visible,
  rule,
  canDelete,
  fallbackScale,
  onClose,
  onExited,
  onSave,
  onDelete,
}: GradeRuleEditorProps) {
  const { colorScheme } = usePrismTheme();
  const labelSize = useScaledFont(11.5);
  const hintSize = useScaledFont(10.5);
  const inputSize = useScaledFont(13);
  const types = useStore((s) => s.gradeTypes);
  const globalGpaScale = useSettings((s) => s.gpaScale);
  const defaultScale = fallbackScale ?? globalGpaScale;

  const initialScale: GpaScaleId = rule?.gpaScale ?? defaultScale;
  const initialCustom = normalizeCustomGpaScale(rule?.customGpaScale);

  const [name, setName] = useState(rule?.name ?? "");
  const [excludedTypes, setExcludedTypes] = useState<string[]>(
    rule?.excludedTypes ?? [],
  );
  const [retakePolicy, setRetakePolicy] = useState<GradeRetakePolicy>(
    resolveRetakePolicy(rule?.retakePolicy),
  );
  const [gpaScale, setGpaScale] = useState<GpaScaleId>(initialScale);
  const [customMode, setCustomMode] = useState<"linear" | "segments">(
    initialCustom.mode,
  );
  const [linearMaxGpa, setLinearMaxGpa] = useState(String(initialCustom.maxGpa));
  const [linearPassScore, setLinearPassScore] = useState(
    String(initialCustom.passScore),
  );
  const [linearBaseGpa, setLinearBaseGpa] = useState(
    String(initialCustom.baseGpa),
  );
  const [linearStep, setLinearStep] = useState(
    String(initialCustom.stepPerPoint),
  );
  const [segmentDrafts, setSegmentDrafts] = useState<CustomSegmentDraft[]>(() =>
    initialCustom.segments.map((seg, idx) => ({
      id: idx + 1,
      minScore: String(seg.minScore),
      gpa: String(seg.gpa),
    })),
  );
  const [clearManual, setClearManual] = useState(false);

  const toggleType = (id: string) =>
    setExcludedTypes((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );

  const buildValidatedCustomConfig = (): CustomGpaScaleConfig | null => {
    if (customMode === "linear") {
      const maxGpa = Number(linearMaxGpa.trim());
      const passScore = Number(linearPassScore.trim());
      const baseGpa = Number(linearBaseGpa.trim());
      const stepPerPoint = Number(linearStep.trim());
      if (!Number.isFinite(maxGpa) || maxGpa <= 0 || maxGpa > 10) {
        prismAlert("满绩上限无效", "请输入 0 到 10 之间的满绩上限（如 4.0 或 5.0）");
        return null;
      }
      if (!Number.isFinite(passScore) || passScore < 0 || passScore > 100) {
        prismAlert("起算分数无效", "及格起算分需在 0 ~ 100 之间");
        return null;
      }
      if (!Number.isFinite(baseGpa) || baseGpa < 0 || baseGpa > maxGpa) {
        prismAlert("起算绩点无效", `起算绩点需在 0 ~ ${maxGpa} 之间`);
        return null;
      }
      if (!Number.isFinite(stepPerPoint) || stepPerPoint < 0 || stepPerPoint > 2) {
        prismAlert("每分步长无效", "每高 1 分增量需在 0 ~ 2 之间（如 0.1）");
        return null;
      }
      return normalizeCustomGpaScale({
        mode: "linear",
        maxGpa,
        passScore,
        baseGpa,
        stepPerPoint,
        segments: initialCustom.segments,
      });
    }

    const parsedSegments: { minScore: number; gpa: number }[] = [];
    for (const row of segmentDrafts) {
      const minScore = Number(row.minScore.trim());
      const gpaVal = Number(row.gpa.trim());
      if (
        row.minScore.trim() === "" ||
        row.gpa.trim() === "" ||
        !Number.isFinite(minScore) ||
        !Number.isFinite(gpaVal) ||
        minScore < 0 ||
        minScore > 100 ||
        gpaVal < 0 ||
        gpaVal > 10
      ) {
        prismAlert(
          "分段对照表有无效项",
          "每条分段需填写 0~100 的最低分数与 0~10 的对应绩点",
        );
        return null;
      }
      parsedSegments.push({ minScore, gpa: gpaVal });
    }
    if (!parsedSegments.length) {
      prismAlert("请至少保留一条分数段");
      return null;
    }
    return normalizeCustomGpaScale({
      ...DEFAULT_CUSTOM_GPA_SCALE,
      mode: "segments",
      segments: parsedSegments,
    });
  };

  const previewCustomConfig = normalizeCustomGpaScale({
    mode: customMode,
    maxGpa: Number(linearMaxGpa) || 4.0,
    passScore: Number.isFinite(Number(linearPassScore)) ? Number(linearPassScore) : 60,
    baseGpa: Number.isFinite(Number(linearBaseGpa)) ? Number(linearBaseGpa) : 1.0,
    stepPerPoint: Number.isFinite(Number(linearStep)) ? Number(linearStep) : 0.1,
    segments: segmentDrafts
      .map((s) => ({ minScore: Number(s.minScore), gpa: Number(s.gpa) }))
      .filter((s) => Number.isFinite(s.minScore) && Number.isFinite(s.gpa)),
  });

  const submit = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      prismAlert("请给计算规则命名", "例如「综测绩点」「保研绩点」");
      return;
    }
    let customGpaScale: CustomGpaScaleConfig | undefined;
    if (gpaScale === "custom") {
      const validated = buildValidatedCustomConfig();
      if (!validated) return;
      customGpaScale = validated;
    } else if (rule?.customGpaScale) {
      customGpaScale = rule.customGpaScale;
    }
    onSave({
      name: trimmed,
      excludedTypes,
      retakePolicy,
      gpaScale,
      customGpaScale,
      clearManual,
    });
  };

  const confirmDeleteRule = () => {
    if (!rule || !onDelete) return;
    prismAlert(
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

  const glassMode = usePrismGlassMode();
  const cardSurface = resolvePrismNestedFill(colorScheme, "card", glassMode, {
    inSheet: true,
  });
  const insetSurface = resolvePrismNestedFill(colorScheme, "inset", glassMode, {
    inSheet: true,
  });

  const activeScaleSummary =
    gpaScale === "custom"
      ? getGpaScaleMeta("custom", previewCustomConfig).summary
      : getGpaScaleMeta(gpaScale).summary;

  return (
    <PrismSheet
      visible={visible}
      onClose={onClose}
      onExited={onExited}
      title={rule ? "编辑计算规则" : "新建计算规则"}
      maxHeightRatio={UNIFIED_SHEET_HEIGHT_RATIO}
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

        {/* 绩点换算制式（整合进规则 + 支持自定义） */}
        <Text
          style={[
            styles.fieldLabel,
            { fontSize: labelSize, color: colorScheme.onSurfaceVariant },
          ]}
        >
          绩点制式
        </Text>
        <View style={styles.chipsWrap}>
          {GPA_SCALES.map((item) => (
            <PrismChip
              key={item.id}
              label={item.label}
              size="sm"
              selected={gpaScale === item.id}
              onPress={() => setGpaScale(item.id)}
            />
          ))}
          <PrismChip
            label="自定义"
            size="sm"
            selected={gpaScale === "custom"}
            onPress={() => setGpaScale("custom")}
          />
        </View>
        <Text
          style={[
            styles.helperParagraph,
            { fontSize: hintSize, color: colorScheme.onSurfaceVariant },
          ]}
        >
          {activeScaleSummary}
        </Text>

        {gpaScale === "custom" ? (
          <PrismCard
            radius={AppCorner.md}
            padding={12}
            style={{ marginBottom: 12 }}
          >
            <PrismSegmentedControl
              size="sm"
              value={customMode}
              onChange={setCustomMode}
              style={{ marginBottom: 10 }}
              options={[
                { key: "linear" as const, label: "线性公式" },
                { key: "segments" as const, label: "分段对照表" },
              ]}
            />

            {customMode === "linear" ? (
              <View style={{ gap: 8 }}>
                <View style={styles.customGrid}>
                  <View style={styles.customCell}>
                    <Text
                      style={[
                        styles.customCellLabel,
                        { color: colorScheme.onSurfaceVariant },
                      ]}
                    >
                      满绩上限
                    </Text>
                    <TextInput
                      value={linearMaxGpa}
                      onChangeText={setLinearMaxGpa}
                      keyboardType="decimal-pad"
                      placeholder="4.0"
                      placeholderTextColor={colorScheme.onSurfaceVariant}
                      style={[
                        styles.customInput,
                        {
                          fontSize: inputSize,
                          backgroundColor: insetSurface,
                          color: colorScheme.onSurface,
                        },
                      ]}
                    />
                  </View>
                  <View style={styles.customCell}>
                    <Text
                      style={[
                        styles.customCellLabel,
                        { color: colorScheme.onSurfaceVariant },
                      ]}
                    >
                      及格起算分
                    </Text>
                    <TextInput
                      value={linearPassScore}
                      onChangeText={setLinearPassScore}
                      keyboardType="decimal-pad"
                      placeholder="60"
                      placeholderTextColor={colorScheme.onSurfaceVariant}
                      style={[
                        styles.customInput,
                        {
                          fontSize: inputSize,
                          backgroundColor: insetSurface,
                          color: colorScheme.onSurface,
                        },
                      ]}
                    />
                  </View>
                </View>

                <View style={styles.customGrid}>
                  <View style={styles.customCell}>
                    <Text
                      style={[
                        styles.customCellLabel,
                        { color: colorScheme.onSurfaceVariant },
                      ]}
                    >
                      起算绩点
                    </Text>
                    <TextInput
                      value={linearBaseGpa}
                      onChangeText={setLinearBaseGpa}
                      keyboardType="decimal-pad"
                      placeholder="1.0"
                      placeholderTextColor={colorScheme.onSurfaceVariant}
                      style={[
                        styles.customInput,
                        {
                          fontSize: inputSize,
                          backgroundColor: insetSurface,
                          color: colorScheme.onSurface,
                        },
                      ]}
                    />
                  </View>
                  <View style={styles.customCell}>
                    <Text
                      style={[
                        styles.customCellLabel,
                        { color: colorScheme.onSurfaceVariant },
                      ]}
                    >
                      每高 1 分增量
                    </Text>
                    <TextInput
                      value={linearStep}
                      onChangeText={setLinearStep}
                      keyboardType="decimal-pad"
                      placeholder="0.1"
                      placeholderTextColor={colorScheme.onSurfaceVariant}
                      style={[
                        styles.customInput,
                        {
                          fontSize: inputSize,
                          backgroundColor: insetSurface,
                          color: colorScheme.onSurface,
                        },
                      ]}
                    />
                  </View>
                </View>

                <Text
                  style={[
                    styles.customPreviewText,
                    { color: colorScheme.primary },
                  ]}
                >
                  示例：
                  {[60, 75, 85, 95]
                    .map(
                      (s) =>
                        `${s}分→${numericScoreToGpa(s, "custom", previewCustomConfig)}`,
                    )
                    .join(" · ")}
                </Text>
              </View>
            ) : (
              <View style={{ gap: 6 }}>
                {segmentDrafts.map((seg) => (
                  <View key={seg.id} style={styles.segmentRuleRow}>
                    <Text
                      style={[
                        styles.segmentRuleLabel,
                        { color: colorScheme.onSurfaceVariant },
                      ]}
                    >
                      ≥
                    </Text>
                    <TextInput
                      value={seg.minScore}
                      onChangeText={(v) =>
                        setSegmentDrafts((prev) =>
                          prev.map((item) =>
                            item.id === seg.id ? { ...item, minScore: v } : item,
                          ),
                        )
                      }
                      keyboardType="decimal-pad"
                      placeholder="分数"
                      placeholderTextColor={colorScheme.onSurfaceVariant}
                      style={[
                        styles.segmentInput,
                        {
                          fontSize: inputSize,
                          backgroundColor: insetSurface,
                          color: colorScheme.onSurface,
                        },
                      ]}
                    />
                    <Text
                      style={[
                        styles.segmentRuleLabel,
                        { color: colorScheme.onSurfaceVariant },
                      ]}
                    >
                      分 → 绩点
                    </Text>
                    <TextInput
                      value={seg.gpa}
                      onChangeText={(v) =>
                        setSegmentDrafts((prev) =>
                          prev.map((item) =>
                            item.id === seg.id ? { ...item, gpa: v } : item,
                          ),
                        )
                      }
                      keyboardType="decimal-pad"
                      placeholder="绩点"
                      placeholderTextColor={colorScheme.onSurfaceVariant}
                      style={[
                        styles.segmentInput,
                        {
                          fontSize: inputSize,
                          backgroundColor: insetSurface,
                          color: colorScheme.onSurface,
                        },
                      ]}
                    />
                    <Pressable
                      onPress={() => {
                        if (segmentDrafts.length <= 1) return;
                        setSegmentDrafts((prev) =>
                          prev.filter((item) => item.id !== seg.id),
                        );
                      }}
                      hitSlop={8}
                      style={{ opacity: segmentDrafts.length <= 1 ? 0.35 : 1 }}
                    >
                      <Ionicons
                        name="trash-outline"
                        size={16}
                        color={colorScheme.error}
                      />
                    </Pressable>
                  </View>
                ))}
                <PrismButton
                  label="添加分数段"
                  icon="add"
                  variant="tonal"
                  size="section"
                  onPress={() =>
                    setSegmentDrafts((prev) => [
                      ...prev,
                      {
                        id: Date.now() + prev.length,
                        minScore: "60",
                        gpa: "1.0",
                      },
                    ])
                  }
                  style={{ marginTop: 4 }}
                />
              </View>
            )}
          </PrismCard>
        ) : null}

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
        <PrismSegmentedControl
          size="sm"
          value={retakePolicy}
          onChange={setRetakePolicy}
          style={styles.segmentOuter}
          options={GRADE_RETAKE_POLICIES.map((item) => ({
            key: item.id,
            label: item.label,
          }))}
        />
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
  customGrid: {
    flexDirection: "row",
    gap: 8,
  },
  customCell: {
    flex: 1,
  },
  customCellLabel: {
    fontSize: 11,
    fontWeight: "600",
    marginBottom: 4,
  },
  customInput: {
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  customPreviewText: {
    fontSize: 11,
    fontWeight: "600",
    marginTop: 2,
  },
  segmentRuleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  segmentRuleLabel: {
    fontSize: 12,
    fontWeight: "600",
  },
  segmentInput: {
    flex: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
});
