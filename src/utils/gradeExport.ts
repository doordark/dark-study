import { Platform, Share } from "react-native";

import {
  BACKGROUND_PRESETS,
  type BackgroundTint,
} from "@/constants/backgrounds";
import type {
  GpaScaleId,
  GradeRecord,
  GradeRule,
  GradeType,
  GradeYear,
  SemesterKind,
} from "@/types";
import {
  calcGradeStats,
  formatCourseGpa,
  formatGpa,
  formatWeightedScore,
  GRADE_SEMESTERS,
  isGradeIncluded,
  resolveEffectiveGrades,
  resolveGradeGpa,
  resolveRuleGpaScale,
  semesterLabel,
  type GradeStats,
  type ResolvedGpaScale,
} from "@/utils/grades";
import {
  escapeSvgXml,
  resolvePosterSolidCourseFill,
  resolveWallpaperCardStyle,
  WALLPAPER_DEFAULT_WIDTH,
  wrapPosterText,
  type WallpaperBgMode,
  type WallpaperCardStyle,
} from "@/utils/scheduleWallpaperExport";

export interface GradeExportScope {
  yearId: "all" | string;
  semester: "all" | SemesterKind;
}

export type GradeTextFormat = "summary" | "markdown" | "csv";

export interface GradeExportRow {
  id: string;
  name: string;
  yearId: string;
  yearName: string;
  semester: SemesterKind;
  semesterName: string;
  typeId: string;
  typeName: string;
  credit: number | null;
  score: string;
  displayGpa: number | null;
  included: boolean;
  overridden: boolean;
}

export interface ResolvedGradeExportData {
  scopeLabel: string;
  ruleName: string;
  resolvedScale: ResolvedGpaScale;
  stats: GradeStats;
  rows: GradeExportRow[];
}

export interface GradePosterConfig {
  data: ResolvedGradeExportData;
  tint: BackgroundTint;
  posterDark: boolean;
  bgMode?: WallpaperBgMode;
  bgImageUri?: string | null;
  bgImageDim?: number;
  cardStyle?: WallpaperCardStyle | "solid" | "bar";
  showAccentBar?: boolean;
  showSummary?: boolean;
  showScore?: boolean;
  showGpa?: boolean;
  showType?: boolean;
  width?: number;
}

export interface GradePosterMetric {
  label: string;
  value: string;
  sublabel: string;
  accent?: boolean;
}

export interface GradePosterGroupHeader {
  key: string;
  title: string;
  countText: string;
  x: number;
  y: number;
  width: number;
}

export interface GradePosterCourseRow {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rx: number;
  nameLines: string[];
  metaText: string;
  scoreText: string;
  gpaText: string;
  included: boolean;
  accentColor: string;
  solidFill: string;
}

export interface GradePosterLayout {
  width: number;
  height: number;
  posterDark: boolean;
  bgMode: WallpaperBgMode;
  solidColor: string;
  bgImageUri: string | null;
  bgImageDimColor: string;
  cardStyle: WallpaperCardStyle;
  showAccentBar: boolean;
  gradientColors: readonly [string, string, string];
  glowRgb: readonly [string, string, string];
  glowOpacities: readonly [number, number, number];
  inkPrimary: string;
  inkMuted: string;
  gridLine: string;
  surfaceBg: string;
  surfaceBorder: string;
  accentColor: string;
  scopeLabel: string;
  ruleBadge: string;
  showSummary: boolean;
  summaryCard: { x: number; y: number; width: number; height: number; rx: number };
  summaryMetrics: GradePosterMetric[];
  gpaText: string;
  maxGpaText: string;
  weightedScoreText: string;
  metaLine: string;
  listCard: { x: number; y: number; width: number; height: number; rx: number };
  groups: GradePosterGroupHeader[];
  rows: GradePosterCourseRow[];
  hiddenCount: number;
  footerY: number;
}

const MAX_POSTER_ROWS = 40;

const TINT_ACCENT_HEX: Record<BackgroundTint, string> = {
  sky: "#0EA5E9",
  rose: "#EC4899",
  mint: "#10B981",
  amber: "#D97706",
  violet: "#8B5CF6",
  noir: "#475569",
};

export function resolveGradeExportData(
  grades: readonly GradeRecord[],
  gradeYears: readonly GradeYear[],
  gradeTypes: readonly GradeType[],
  scope: GradeExportScope,
  rule: GradeRule | undefined,
  fallbackScale: GpaScaleId,
): ResolvedGradeExportData {
  const resolvedScale = resolveRuleGpaScale(rule, fallbackScale);
  const yearNameById = new Map(gradeYears.map((y) => [y.id, y.name]));
  const typeNameById = new Map(gradeTypes.map((t) => [t.id, t.name]));
  const yearOrderById = new Map(gradeYears.map((y, idx) => [y.id, idx]));
  const semOrder: Record<SemesterKind, number> = {
    fall: 0,
    spring: 1,
    summer: 2,
  };

  const targetYear =
    scope.yearId !== "all"
      ? gradeYears.find((y) => y.id === scope.yearId)
      : undefined;
  const effectiveSemester = targetYear ? scope.semester : "all";

  const scoped = grades.filter(
    (g) =>
      (!targetYear || g.yearId === targetYear.id) &&
      (effectiveSemester === "all" || g.semester === effectiveSemester),
  );

  const ordered = [...scoped].sort((a, b) => {
    const ya = yearOrderById.get(a.yearId) ?? 999;
    const yb = yearOrderById.get(b.yearId) ?? 999;
    if (ya !== yb) return ya - yb;
    return (semOrder[a.semester] ?? 0) - (semOrder[b.semester] ?? 0);
  });

  const stats = calcGradeStats(rule, ordered, gradeYears, fallbackScale);
  const effective = resolveEffectiveGrades(rule, ordered, gradeYears, fallbackScale);

  const rows: GradeExportRow[] = ordered.map((g) => {
    const ruleIncluded = isGradeIncluded(rule, g);
    const overridden = ruleIncluded && effective.overriddenIds.has(g.id);
    return {
      id: g.id,
      name: g.name,
      yearId: g.yearId,
      yearName: yearNameById.get(g.yearId) ?? "未分学年",
      semester: g.semester,
      semesterName: semesterLabel(g.semester),
      typeId: g.type,
      typeName: typeNameById.get(g.type) ?? "未分类",
      credit: g.credit,
      score: g.score,
      displayGpa: resolveGradeGpa(g, resolvedScale.scale, resolvedScale.custom),
      included: ruleIncluded && !overridden,
      overridden,
    };
  });

  const scopeLabel = targetYear
    ? effectiveSemester === "all"
      ? `${targetYear.name} · 学年成绩单`
      : `${targetYear.name} · ${semesterLabel(effectiveSemester)}`
    : "全部学年成绩单";

  return {
    scopeLabel,
    ruleName: rule?.name ?? "默认规则",
    resolvedScale,
    stats,
    rows,
  };
}

const CSV_FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

export function escapeCsvCell(value: string): string {
  const neutralized = CSV_FORMULA_PREFIX_RE.test(value) ? `'${value}` : value;
  const clean = neutralized.replace(/\r\n|\r|\n/g, " ");
  if (/[",]/.test(clean)) {
    return `"${clean.replace(/"/g, '""')}"`;
  }
  return clean;
}

function escapeMdCell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim() || "—";
}

export function formatGradesExportText(
  data: ResolvedGradeExportData,
  format: GradeTextFormat,
): string {
  const { scopeLabel, ruleName, resolvedScale, stats, rows } = data;
  const gpaStr = formatGpa(stats.value);
  const scoreStr = formatWeightedScore(stats.weightedScore);

  if (format === "csv") {
    const header = [
      "课程名称",
      "学年",
      "学期",
      "课程类型",
      "学分",
      "原始分数",
      "绩点",
      "计入状态",
    ].join(",");
    const lines = rows.map((r) =>
      [
        escapeCsvCell(r.name),
        escapeCsvCell(r.yearName),
        escapeCsvCell(r.semesterName),
        escapeCsvCell(r.typeName),
        r.credit != null ? String(r.credit) : "",
        escapeCsvCell(r.score || ""),
        r.displayGpa != null ? formatCourseGpa(r.displayGpa) : "",
        r.overridden ? "重修覆盖" : r.included ? "计入" : "未计入",
      ].join(","),
    );
    return [header, ...lines].join("\n");
  }

  if (format === "markdown") {
    const lines: string[] = [
      `# ${scopeLabel}`,
      "",
      `> 规则：**${ruleName}**（${resolvedScale.label}） · 加权绩点：**${gpaStr} / ${resolvedScale.maxGpa}** · 加权均分：**${scoreStr}** · 计入 ${stats.count} 门 / ${stats.credits} 学分`,
      "",
      "| 课程 | 学期 | 类型 | 学分 | 分数 | 绩点 | 状态 |",
      "| --- | --- | --- | --- | --- | --- | --- |",
    ];
    if (!rows.length) {
      lines.push("| 暂无成绩 | — | — | — | — | — | — |");
    } else {
      for (const r of rows) {
        lines.push(
          `| ${escapeMdCell(r.name)} | ${escapeMdCell(`${r.yearName}·${r.semesterName}`)} | ${escapeMdCell(r.typeName)} | ${r.credit != null ? r.credit : "—"} | ${escapeMdCell(r.score || "待填")} | ${formatCourseGpa(r.displayGpa)} | ${r.overridden ? "覆盖" : r.included ? "计入" : "未计入"} |`,
        );
      }
    }
    return lines.join("\n");
  }

  // summary（简洁成绩单）
  const lines: string[] = [
    `【${scopeLabel}】`,
    `规则：${ruleName}（${resolvedScale.shortLabel}）`,
    `加权绩点：${gpaStr} / ${resolvedScale.maxGpa}  |  加权均分：${scoreStr}`,
    `计入 ${stats.count} 门 · ${stats.credits} 学分（共 ${stats.total} 门）`,
  ];

  if (!rows.length) {
    lines.push("", "当前范围暂无成绩记录");
  } else {
    const grouped = new Map<string, GradeExportRow[]>();
    for (const r of rows) {
      const key = `${r.yearName} · ${r.semesterName}`;
      const list = grouped.get(key);
      if (list) list.push(r);
      else grouped.set(key, [r]);
    }
    for (const [termTitle, items] of grouped) {
      lines.push("", termTitle);
      for (const r of items) {
        const creditPart = r.credit != null ? `${r.credit}学分` : "学分待补";
        const scorePart = r.score || "待填";
        const gpaPart =
          r.displayGpa != null ? `${formatCourseGpa(r.displayGpa)}绩点` : "无绩点";
        const statusPart = r.overridden
          ? " [重修覆盖]"
          : !r.included
            ? " [未计入]"
            : "";
        lines.push(
          `• ${r.name} · ${scorePart} · ${gpaPart} · ${creditPart}${statusPart}`,
        );
      }
    }
  }

  lines.push("", "—— 导出自 Dark Study");
  return lines.join("\n");
}

let csvShareSeq = 0;

export async function shareGradesCsvFile(
  data: ResolvedGradeExportData,
): Promise<void> {
  const csv = formatGradesExportText(data, "csv");
  const safeName =
    data.scopeLabel
      .replace(/[\\/:*?"<>|\s·]+/g, "_")
      .slice(0, 40) || "grades";
  const fileName = `DarkStudy-${safeName}.csv`;
  const dialogTitle = `${data.scopeLabel} (.csv)`;

  if (Platform.OS === "web") {
    if (
      typeof Blob !== "undefined" &&
      typeof URL !== "undefined" &&
      typeof URL.createObjectURL === "function" &&
      typeof document !== "undefined"
    ) {
      const url = URL.createObjectURL(
        new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }),
      );
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = fileName;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      return;
    }
    await Share.share({ title: data.scopeLabel, message: csv });
    return;
  }

  const Sharing = Platform.OS !== "ios" ? await import("expo-sharing") : null;
  if (Sharing && !(await Sharing.isAvailableAsync())) {
    await Share.share({ title: dialogTitle, message: csv });
    return;
  }

  const { Directory, File, Paths } = await import("expo-file-system");
  const exportDir = new Directory(Paths.cache, "grade-exports");
  if (exportDir.exists) {
    try {
      for (const entry of exportDir.list()) {
        if (entry instanceof File && entry.name.endsWith(".csv")) {
          entry.delete();
        }
      }
    } catch {
      // ignore stale cache cleanup failure
    }
  } else {
    exportDir.create({ idempotent: true, intermediates: true });
  }

  const seq = ++csvShareSeq;
  const file = new File(exportDir, fileName);
  let handedOff = false;
  try {
    file.create({ overwrite: true });
    await file.write(`\uFEFF${csv}`);

    if (Platform.OS === "ios") {
      await Share.share({ url: file.uri, title: dialogTitle });
    } else {
      await Sharing!.shareAsync(file.uri, {
        mimeType: "text/csv",
        dialogTitle,
      });
    }
    handedOff = true;
  } finally {
    if (!handedOff) {
      try {
        if (file.exists) file.delete();
      } catch {
        // ignore temp cleanup failure
      }
    } else {
      const timer = setTimeout(() => {
        if (seq !== csvShareSeq) return;
        try {
          if (file.exists) file.delete();
        } catch {
          // ignore delayed temp cleanup failure
        }
      }, 60_000);
      if (typeof timer === "object" && timer !== null && "unref" in timer) {
        (timer as { unref?: () => void }).unref?.();
      }
    }
  }
}

export function computeGradePosterLayout(
  config: GradePosterConfig,
): GradePosterLayout {
  const width = Math.max(
    540,
    Math.round(config.width ?? WALLPAPER_DEFAULT_WIDTH),
  );
  const { data, tint, posterDark } = config;
  const bgMode: WallpaperBgMode = config.bgMode ?? "aurora";
  const bgImageUri =
    bgMode === "image" &&
    typeof config.bgImageUri === "string" &&
    config.bgImageUri.trim()
      ? config.bgImageUri.trim()
      : null;
  const effectiveBgMode: WallpaperBgMode =
    bgMode === "image" && !bgImageUri ? "aurora" : bgMode;
  const rawDim =
    typeof config.bgImageDim === "number" && Number.isFinite(config.bgImageDim)
      ? Math.max(0, Math.min(0.65, config.bgImageDim))
      : 0.35;
  const bgImageDimColor = posterDark
    ? `rgba(6,10,20,${rawDim})`
    : `rgba(248,250,252,${rawDim})`;
  const rawCardStyle = config.cardStyle;
  const cardStyle: WallpaperCardStyle = resolveWallpaperCardStyle(rawCardStyle);
  const showAccentBar =
    rawCardStyle === "bar" ? true : config.showAccentBar !== false;
  const showSummary = config.showSummary !== false;
  const showScore = config.showScore !== false;
  const showGpa = config.showGpa !== false;
  const showType = config.showType !== false;

  const preset = BACKGROUND_PRESETS[tint] ?? BACKGROUND_PRESETS.sky;
  const gradientColors = posterDark ? preset.glassDark : preset.glassLight;
  const solidColor = posterDark ? preset.dark[1] : preset.light[2];
  const glowSrc = posterDark ? preset.glassDarkGlowRgb : preset.glassLightGlowRgb;
  const glowRgb: readonly [string, string, string] = [
    glowSrc[0],
    glowSrc[1],
    glowSrc[2],
  ];
  const glowOpacities: readonly [number, number, number] =
    effectiveBgMode === "aurora"
      ? posterDark
        ? [0.36, 0.32, 0.26]
        : [0.42, 0.36, 0.3]
      : [0, 0, 0];

  const inkPrimary = posterDark ? "#F8FAFC" : "#0F172A";
  const inkMuted = posterDark
    ? "rgba(226,232,240,0.74)"
    : "rgba(51,65,85,0.76)";
  const gridLine = posterDark
    ? "rgba(255,255,255,0.10)"
    : "rgba(15,23,42,0.08)";
  const surfaceBg = posterDark
    ? "rgba(15,23,42,0.56)"
    : "rgba(255,255,255,0.72)";
  const surfaceBorder = posterDark
    ? "rgba(255,255,255,0.18)"
    : "rgba(255,255,255,0.88)";
  const accentHex = TINT_ACCENT_HEX[tint] ?? "#0EA5E9";
  const accentColor = accentHex;
  const solidFill = resolvePosterSolidCourseFill(accentHex);

  const padX = Math.round(width * 0.048);
  const contentWidth = width - padX * 2;
  const headerTopY = 72;

  const summaryCardY = 196;
  const summaryCardH = showSummary ? 154 : 0;
  const summaryCard = {
    x: padX,
    y: summaryCardY,
    width: contentWidth,
    height: summaryCardH,
    rx: 30,
  };

  const gpaText = formatGpa(data.stats.value);
  const maxGpaText = `满绩 ${data.resolvedScale.maxGpa}`;
  const weightedScoreText = formatWeightedScore(data.stats.weightedScore);
  const summaryMetrics: GradePosterMetric[] = [
    { label: "加权绩点", value: gpaText, sublabel: maxGpaText, accent: true },
    { label: "加权均分", value: weightedScoreText, sublabel: "百分制均分" },
    { label: "计入学分", value: `${data.stats.credits}`, sublabel: "有效学分" },
    {
      label: "计入门数",
      value: `${data.stats.count}/${data.stats.total}`,
      sublabel: "计入/总门数",
    },
  ];

  const listTopY = showSummary ? summaryCardY + summaryCardH + 22 : 196;
  const visibleRows = data.rows.slice(0, MAX_POSTER_ROWS);
  const hiddenCount = Math.max(0, data.rows.length - visibleRows.length);

  // 按学年·学期分组，若仅有单个学期则省略冗余分组标题
  const groupedItems: { key: string; title: string; items: GradeExportRow[] }[] = [];
  const groupIndexMap = new Map<string, number>();
  for (const r of visibleRows) {
    const key = `${r.yearId}::${r.semester}`;
    const existingIdx = groupIndexMap.get(key);
    if (existingIdx != null) {
      groupedItems[existingIdx].items.push(r);
    } else {
      groupIndexMap.set(key, groupedItems.length);
      groupedItems.push({
        key,
        title: `${r.yearName} · ${r.semesterName}`,
        items: [r],
      });
    }
  }
  const showGroupHeaders = groupedItems.length >= 2;

  const listPadX = 24;
  const listPadY = 24;
  const innerWidth = contentWidth - listPadX * 2;
  const colGap = 14;
  const rowGap = 14;
  const cardW = (innerWidth - colGap) / 2;
  const cardH = 104;
  const cardRx = 20;
  const groupHeaderH = 40;
  const groupGap = 18;

  const groups: GradePosterGroupHeader[] = [];
  const rows: GradePosterCourseRow[] = [];
  let cursorY = listTopY + listPadY;

  groupedItems.forEach((grp, gIdx) => {
    if (gIdx > 0) cursorY += groupGap;
    if (showGroupHeaders) {
      groups.push({
        key: grp.key,
        title: grp.title,
        countText: `${grp.items.length} 门`,
        x: padX + listPadX,
        y: cursorY,
        width: innerWidth,
      });
      cursorY += groupHeaderH;
    }

    for (let i = 0; i < grp.items.length; i += 2) {
      const pair = grp.items.slice(i, i + 2);
      pair.forEach((r, colIdx) => {
        const cx = padX + listPadX + colIdx * (cardW + colGap);
        const scoreText = showScore ? r.score || "待填" : "";
        const gpaTextItem = showGpa ? `${formatCourseGpa(r.displayGpa)} 绩点` : "";
        const hasRightCol = Boolean(scoreText || gpaTextItem);
        const textAvailW =
          cardW - (showAccentBar ? 22 : 16) - (hasRightCol ? 112 : 16);
        const maxUnits = Math.max(6, textAvailW / 22);
        const nameLines = wrapPosterText(r.name, maxUnits, 2);

        const metaParts: string[] = [];
        if (showType) metaParts.push(r.typeName);
        metaParts.push(r.credit != null ? `${r.credit}学分` : "待补学分");
        if (r.overridden) metaParts.push("覆盖");
        else if (!r.included) metaParts.push("未计入");

        rows.push({
          id: r.id,
          x: cx,
          y: cursorY,
          width: cardW,
          height: cardH,
          rx: cardRx,
          nameLines: nameLines.length ? nameLines : [r.name],
          metaText: wrapPosterText(metaParts.join(" · "), maxUnits + 2, 1)[0] ?? "",
          scoreText,
          gpaText: gpaTextItem,
          included: r.included,
          accentColor,
          solidFill,
        });
      });
      cursorY += cardH + (i + 2 < grp.items.length ? rowGap : 0);
    }
  });

  const emptyH = visibleRows.length === 0 ? 200 : 0;
  const extraHintH = hiddenCount > 0 ? 48 : 0;
  const listHeight = Math.max(
    220,
    cursorY - listTopY + listPadY + emptyH + extraHintH,
  );
  const listCard = {
    x: padX,
    y: listTopY,
    width: contentWidth,
    height: listHeight,
    rx: 32,
  };

  const minHeight = 860;
  const naturalHeight = listCard.y + listCard.height + 92;
  const height = Math.max(minHeight, naturalHeight);
  const footerY = height - 42;

  const semSummary = GRADE_SEMESTERS.length ? data.stats : data.stats;
  const metaLine = `计入 ${semSummary.count} 门 · 计入学分 ${semSummary.credits} · 共 ${semSummary.total} 门`;

  return {
    width,
    height,
    posterDark,
    bgMode: effectiveBgMode,
    solidColor,
    bgImageUri,
    bgImageDimColor,
    cardStyle,
    showAccentBar,
    gradientColors,
    glowRgb,
    glowOpacities,
    inkPrimary,
    inkMuted,
    gridLine,
    surfaceBg,
    surfaceBorder,
    accentColor,
    scopeLabel: data.scopeLabel,
    ruleBadge: `${data.ruleName} · ${data.resolvedScale.shortLabel}`,
    showSummary,
    summaryCard,
    summaryMetrics,
    gpaText,
    maxGpaText: `加权绩点（满绩 ${data.resolvedScale.maxGpa}）`,
    weightedScoreText,
    metaLine,
    listCard,
    groups,
    rows,
    hiddenCount,
    footerY: Math.max(footerY, headerTopY + 120),
  };
}

export function buildGradePosterSvgMarkup(config: GradePosterConfig): string {
  const l = computeGradePosterLayout(config);
  const fontFamily =
    "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif";

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${l.width}" height="${l.height}" viewBox="0 0 ${l.width} ${l.height}">`,
    "<defs>",
    `<linearGradient id="gp-bg" x1="0%" y1="0%" x2="90%" y2="100%">`,
    `<stop offset="0%" stop-color="${escapeSvgXml(l.gradientColors[0])}" />`,
    `<stop offset="50%" stop-color="${escapeSvgXml(l.gradientColors[1])}" />`,
    `<stop offset="100%" stop-color="${escapeSvgXml(l.gradientColors[2])}" />`,
    "</linearGradient>",
    `<radialGradient id="gp-glow1" cx="18%" cy="14%" r="55%">`,
    `<stop offset="0%" stop-color="rgb(${l.glowRgb[0]})" stop-opacity="${l.glowOpacities[0]}" />`,
    `<stop offset="100%" stop-color="rgb(${l.glowRgb[0]})" stop-opacity="0" />`,
    "</radialGradient>",
    `<radialGradient id="gp-glow2" cx="85%" cy="32%" r="52%">`,
    `<stop offset="0%" stop-color="rgb(${l.glowRgb[1]})" stop-opacity="${l.glowOpacities[1]}" />`,
    `<stop offset="100%" stop-color="rgb(${l.glowRgb[1]})" stop-opacity="0" />`,
    "</radialGradient>",
    `<radialGradient id="gp-glow3" cx="50%" cy="90%" r="58%">`,
    `<stop offset="0%" stop-color="rgb(${l.glowRgb[2]})" stop-opacity="${l.glowOpacities[2]}" />`,
    `<stop offset="100%" stop-color="rgb(${l.glowRgb[2]})" stop-opacity="0" />`,
    "</radialGradient>",
    `<linearGradient id="gp-bubble-dome" x1="50%" y1="0%" x2="50%" y2="100%">`,
    `<stop offset="0%" stop-color="#FFFFFF" stop-opacity="${l.posterDark ? 0.28 : 0.72}" />`,
    `<stop offset="50%" stop-color="#FFFFFF" stop-opacity="${l.posterDark ? 0.05 : 0.14}" />`,
    `<stop offset="100%" stop-color="#FFFFFF" stop-opacity="0" />`,
    "</linearGradient>",
    `<linearGradient id="gp-prism-sheen" x1="0%" y1="0%" x2="90%" y2="90%">`,
    `<stop offset="0%" stop-color="#FFFFFF" stop-opacity="${l.posterDark ? 0.16 : 0.48}" />`,
    `<stop offset="100%" stop-color="#FFFFFF" stop-opacity="0" />`,
    "</linearGradient>",
    "</defs>",
  ];

  if (l.bgMode === "solid") {
    parts.push(
      `<rect x="0" y="0" width="${l.width}" height="${l.height}" fill="${escapeSvgXml(l.solidColor)}" />`,
    );
  } else {
    parts.push(
      `<rect x="0" y="0" width="${l.width}" height="${l.height}" fill="url(#gp-bg)" />`,
    );
    if (l.bgMode === "image" && l.bgImageUri) {
      parts.push(
        `<image href="${escapeSvgXml(l.bgImageUri)}" x="0" y="0" width="${l.width}" height="${l.height}" preserveAspectRatio="xMidYMid slice" />`,
        `<rect x="0" y="0" width="${l.width}" height="${l.height}" fill="${escapeSvgXml(l.bgImageDimColor)}" />`,
      );
    } else if (l.bgMode === "aurora") {
      parts.push(
        `<circle cx="${Math.round(l.width * 0.18)}" cy="${Math.round(l.height * 0.14)}" r="${Math.round(l.width * 0.56)}" fill="url(#gp-glow1)" />`,
        `<circle cx="${Math.round(l.width * 0.85)}" cy="${Math.round(l.height * 0.32)}" r="${Math.round(l.width * 0.52)}" fill="url(#gp-glow2)" />`,
        `<circle cx="${Math.round(l.width * 0.5)}" cy="${Math.round(l.height * 0.9)}" r="${Math.round(l.width * 0.58)}" fill="url(#gp-glow3)" />`,
      );
    }
  }

  parts.push(
    `<text x="${l.listCard.x}" y="94" fill="${escapeSvgXml(l.inkMuted)}" font-family="${fontFamily}" font-size="21" font-weight="700" letter-spacing="3.5">DARK STUDY · TRANSCRIPT</text>`,
    `<text x="${l.listCard.x}" y="152" fill="${escapeSvgXml(l.inkPrimary)}" font-family="${fontFamily}" font-size="42" font-weight="800">${escapeSvgXml(l.scopeLabel)}</text>`,
    `<text x="${l.listCard.x + l.listCard.width}" y="148" text-anchor="end" fill="${escapeSvgXml(l.inkMuted)}" font-family="${fontFamily}" font-size="23" font-weight="700">${escapeSvgXml(l.ruleBadge)}</text>`,
  );

  if (l.showSummary) {
    const s = l.summaryCard;
    parts.push(
      `<rect x="${s.x}" y="${s.y}" width="${s.width}" height="${s.height}" rx="${s.rx}" ry="${s.rx}" fill="${escapeSvgXml(l.surfaceBg)}" stroke="${escapeSvgXml(l.surfaceBorder)}" stroke-width="2" />`,
    );
    const colW = s.width / 4;
    l.summaryMetrics.forEach((m, idx) => {
      const cx = s.x + colW * (idx + 0.5);
      if (idx > 0) {
        const lx = s.x + colW * idx;
        parts.push(
          `<line x1="${lx.toFixed(1)}" y1="${s.y + 26}" x2="${lx.toFixed(1)}" y2="${s.y + s.height - 26}" stroke="${escapeSvgXml(l.gridLine)}" stroke-width="1.5" />`,
        );
      }
      parts.push(
        `<text x="${cx.toFixed(1)}" y="${s.y + 40}" text-anchor="middle" fill="${escapeSvgXml(l.inkMuted)}" font-family="${fontFamily}" font-size="19" font-weight="600">${escapeSvgXml(m.label)}</text>`,
        `<text x="${cx.toFixed(1)}" y="${s.y + 94}" text-anchor="middle" fill="${escapeSvgXml(m.accent ? l.accentColor : l.inkPrimary)}" font-family="${fontFamily}" font-size="${idx === 0 ? 46 : 40}" font-weight="800">${escapeSvgXml(m.value)}</text>`,
        `<text x="${cx.toFixed(1)}" y="${s.y + 128}" text-anchor="middle" fill="${escapeSvgXml(l.inkMuted)}" font-family="${fontFamily}" font-size="18" font-weight="500">${escapeSvgXml(m.sublabel)}</text>`,
      );
    });
  }

  const c = l.listCard;
  parts.push(
    `<rect x="${c.x}" y="${c.y}" width="${c.width}" height="${c.height}" rx="${c.rx}" ry="${c.rx}" fill="${escapeSvgXml(l.surfaceBg)}" stroke="${escapeSvgXml(l.surfaceBorder)}" stroke-width="2" />`,
  );

  if (l.rows.length === 0) {
    parts.push(
      `<text x="${c.x + c.width / 2}" y="${c.y + c.height / 2 + 8}" text-anchor="middle" fill="${escapeSvgXml(l.inkMuted)}" font-family="${fontFamily}" font-size="25" font-weight="600">当前范围暂无成绩记录</text>`,
    );
  } else {
    for (const grp of l.groups) {
      parts.push(
        `<rect x="${grp.x}" y="${grp.y + 7}" width="6" height="22" rx="3" fill="${escapeSvgXml(l.accentColor)}" />`,
        `<text x="${grp.x + 16}" y="${grp.y + 26}" fill="${escapeSvgXml(l.inkPrimary)}" font-family="${fontFamily}" font-size="22" font-weight="800">${escapeSvgXml(grp.title)}</text>`,
        `<text x="${grp.x + grp.width}" y="${grp.y + 25}" text-anchor="end" fill="${escapeSvgXml(l.inkMuted)}" font-family="${fontFamily}" font-size="19" font-weight="600">${escapeSvgXml(grp.countText)}</text>`,
      );
    }

    const isFlatStyle = l.cardStyle === "flat";
    for (const row of l.rows) {
      const opacity = row.included ? 1 : 0.54;
      const cardInkPrimary = isFlatStyle ? "#FFFFFF" : l.inkPrimary;
      const cardInkMuted = isFlatStyle ? "rgba(255,255,255,0.84)" : l.inkMuted;
      const cardGpaColor = isFlatStyle ? "#FFFFFF" : row.accentColor;

      if (isFlatStyle) {
        parts.push(
          `<rect x="${row.x.toFixed(1)}" y="${row.y.toFixed(1)}" width="${row.width.toFixed(1)}" height="${row.height.toFixed(1)}" rx="${row.rx}" ry="${row.rx}" fill="${escapeSvgXml(row.solidFill)}" fill-opacity="${opacity * 0.94}" />`,
        );
      } else if (l.cardStyle === "frosted") {
        parts.push(
          `<rect x="${row.x.toFixed(1)}" y="${row.y.toFixed(1)}" width="${row.width.toFixed(1)}" height="${row.height.toFixed(1)}" rx="${row.rx}" ry="${row.rx}" fill="${l.posterDark ? "rgba(24,33,49,0.58)" : "rgba(255,255,255,0.72)"}" fill-opacity="${opacity}" />`,
          `<rect x="${row.x.toFixed(1)}" y="${row.y.toFixed(1)}" width="${row.width.toFixed(1)}" height="${row.height.toFixed(1)}" rx="${row.rx}" ry="${row.rx}" fill="${escapeSvgXml(row.accentColor)}" fill-opacity="${(l.posterDark ? 0.14 : 0.08) * opacity}" stroke="${l.posterDark ? "rgba(255,255,255,0.18)" : "rgba(255,255,255,0.9)"}" stroke-width="1.5" />`,
        );
      } else if (l.cardStyle === "glass") {
        parts.push(
          `<rect x="${row.x.toFixed(1)}" y="${row.y.toFixed(1)}" width="${row.width.toFixed(1)}" height="${row.height.toFixed(1)}" rx="${row.rx}" ry="${row.rx}" fill="${escapeSvgXml(row.accentColor)}" fill-opacity="${(l.posterDark ? 0.2 : 0.12) * opacity}" stroke="${escapeSvgXml(row.accentColor)}" stroke-opacity="${(l.posterDark ? 0.42 : 0.34) * opacity}" stroke-width="1.8" />`,
          `<rect x="${(row.x + 3).toFixed(1)}" y="${(row.y + 2).toFixed(1)}" width="${(row.width - 6).toFixed(1)}" height="${(row.height * 0.45).toFixed(1)}" rx="${Math.max(4, row.rx - 2)}" ry="${Math.max(4, row.rx - 2)}" fill="url(#gp-bubble-dome)" />`,
        );
      } else {
        parts.push(
          `<rect x="${row.x.toFixed(1)}" y="${row.y.toFixed(1)}" width="${row.width.toFixed(1)}" height="${row.height.toFixed(1)}" rx="${row.rx}" ry="${row.rx}" fill="${escapeSvgXml(row.accentColor)}" fill-opacity="${(l.posterDark ? 0.12 : 0.07) * opacity}" stroke="${l.posterDark ? "rgba(255,255,255,0.22)" : "rgba(255,255,255,0.72)"}" stroke-width="1.5" />`,
          `<rect x="${row.x.toFixed(1)}" y="${row.y.toFixed(1)}" width="${row.width.toFixed(1)}" height="${row.height.toFixed(1)}" rx="${row.rx}" ry="${row.rx}" fill="url(#gp-prism-sheen)" />`,
        );
      }

      if (l.showAccentBar) {
        const barFill = isFlatStyle ? "rgba(255,255,255,0.76)" : row.accentColor;
        parts.push(
          `<rect x="${(row.x + 8).toFixed(1)}" y="${(row.y + 16).toFixed(1)}" width="5" height="${(row.height - 32).toFixed(1)}" rx="2.5" fill="${escapeSvgXml(barFill)}" fill-opacity="${opacity}" />`,
        );
      }

      const leftX = row.x + (l.showAccentBar ? 22 : 16);
      const rightX = row.x + row.width - 16;
      if (row.nameLines.length >= 2) {
        parts.push(
          `<text x="${leftX.toFixed(1)}" y="${(row.y + 33).toFixed(1)}" fill="${escapeSvgXml(cardInkPrimary)}" fill-opacity="${opacity}" font-family="${fontFamily}" font-size="21" font-weight="700">${escapeSvgXml(row.nameLines[0] ?? "")}</text>`,
          `<text x="${leftX.toFixed(1)}" y="${(row.y + 58).toFixed(1)}" fill="${escapeSvgXml(cardInkPrimary)}" fill-opacity="${opacity}" font-family="${fontFamily}" font-size="21" font-weight="700">${escapeSvgXml(row.nameLines[1] ?? "")}</text>`,
          `<text x="${leftX.toFixed(1)}" y="${(row.y + 85).toFixed(1)}" fill="${escapeSvgXml(cardInkMuted)}" fill-opacity="${opacity}" font-family="${fontFamily}" font-size="16" font-weight="500">${escapeSvgXml(row.metaText)}</text>`,
        );
      } else {
        parts.push(
          `<text x="${leftX.toFixed(1)}" y="${(row.y + 44).toFixed(1)}" fill="${escapeSvgXml(cardInkPrimary)}" fill-opacity="${opacity}" font-family="${fontFamily}" font-size="23" font-weight="700">${escapeSvgXml(row.nameLines[0] ?? "")}</text>`,
          `<text x="${leftX.toFixed(1)}" y="${(row.y + 78).toFixed(1)}" fill="${escapeSvgXml(cardInkMuted)}" fill-opacity="${opacity}" font-family="${fontFamily}" font-size="17" font-weight="500">${escapeSvgXml(row.metaText)}</text>`,
        );
      }

      if (row.scoreText) {
        parts.push(
          `<text x="${rightX.toFixed(1)}" y="${(row.y + 45).toFixed(1)}" text-anchor="end" fill="${escapeSvgXml(cardInkPrimary)}" fill-opacity="${opacity}" font-family="${fontFamily}" font-size="27" font-weight="800">${escapeSvgXml(row.scoreText)}</text>`,
        );
      }
      if (row.gpaText) {
        parts.push(
          `<text x="${rightX.toFixed(1)}" y="${(row.y + (row.scoreText ? 77 : 58)).toFixed(1)}" text-anchor="end" fill="${escapeSvgXml(cardGpaColor)}" fill-opacity="${opacity}" font-family="${fontFamily}" font-size="17" font-weight="700">${escapeSvgXml(row.gpaText)}</text>`,
        );
      }
    }

    if (l.hiddenCount > 0) {
      parts.push(
        `<text x="${c.x + c.width / 2}" y="${c.y + c.height - 20}" text-anchor="middle" fill="${escapeSvgXml(l.inkMuted)}" font-family="${fontFamily}" font-size="19" font-weight="600">另有 ${l.hiddenCount} 门课程，可通过下方文本或 CSV 导出查看完整记录</text>`,
      );
    }
  }

  parts.push(
    `<text x="${l.width / 2}" y="${l.footerY}" text-anchor="middle" fill="${escapeSvgXml(l.inkMuted)}" font-family="${fontFamily}" font-size="20" font-weight="600">Dark Study · 成绩单导出</text>`,
    "</svg>",
  );

  return parts.join("");
}
