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
  cardStyle?: WallpaperCardStyle;
  showSummary?: boolean;
  showScore?: boolean;
  showGpa?: boolean;
  showType?: boolean;
  width?: number;
}

export interface GradePosterCourseRow {
  id: string;
  y: number;
  height: number;
  nameLines: string[];
  metaText: string;
  scoreText: string;
  gpaText: string;
  included: boolean;
  accentColor: string;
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
  gpaText: string;
  maxGpaText: string;
  weightedScoreText: string;
  metaLine: string;
  listCard: { x: number; y: number; width: number; height: number; rx: number };
  rows: GradePosterCourseRow[];
  hiddenCount: number;
  footerY: number;
}

const MAX_POSTER_ROWS = 34;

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

function escapeCsvCell(value: string): string {
  const clean = value.replace(/\r?\n/g, " ");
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

export async function shareGradesCsvFile(
  data: ResolvedGradeExportData,
): Promise<void> {
  const csv = formatGradesExportText(data, "csv");
  const safeName =
    data.scopeLabel
      .replace(/[\\/:*?"<>|\s·]+/g, "_")
      .slice(0, 40) || "grades";
  const fileName = `DarkStudy-${safeName}.csv`;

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

  const { File, Paths } = await import("expo-file-system");
  const file = new File(Paths.cache, fileName);
  file.create({ overwrite: true });
  await file.write(`\uFEFF${csv}`);

  if (Platform.OS === "ios") {
    await Share.share({ url: file.uri, title: `${data.scopeLabel} (.csv)` });
  } else {
    await Share.share({ title: `${data.scopeLabel} (.csv)`, message: csv });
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
  const cardStyle: WallpaperCardStyle = config.cardStyle ?? "frosted";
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
  const accentColor = `rgb(${glowRgb[0]})`;

  const padX = Math.round(width * 0.052);
  const contentWidth = width - padX * 2;
  const headerTopY = 76;

  const summaryCardY = 204;
  const summaryCardH = showSummary ? 210 : 0;
  const summaryCard = {
    x: padX,
    y: summaryCardY,
    width: contentWidth,
    height: summaryCardH,
    rx: 34,
  };

  const listTopY = showSummary ? summaryCardY + summaryCardH + 26 : 204;
  const visibleRows = data.rows.slice(0, MAX_POSTER_ROWS);
  const hiddenCount = Math.max(0, data.rows.length - visibleRows.length);

  const rowHeight = 96;
  const listHeaderPad = 24;
  const rows: GradePosterCourseRow[] = [];
  let cursorY = listTopY + listHeaderPad;

  for (let i = 0; i < visibleRows.length; i++) {
    const r = visibleRows[i];
    const nameLines = wrapPosterText(r.name, 17, 1);
    const metaParts: string[] = [];
    if (showType) metaParts.push(r.typeName);
    metaParts.push(r.credit != null ? `${r.credit} 学分` : "学分待补");
    metaParts.push(`${r.yearName}·${r.semesterName}`);
    if (r.overridden) metaParts.push("覆盖");
    else if (!r.included) metaParts.push("未计入");

    rows.push({
      id: r.id,
      y: cursorY,
      height: rowHeight,
      nameLines: nameLines.length ? nameLines : [r.name],
      metaText: metaParts.join(" · "),
      scoreText: showScore ? r.score || "待填" : "",
      gpaText: showGpa ? `${formatCourseGpa(r.displayGpa)} 绩点` : "",
      included: r.included,
      accentColor,
    });
    cursorY += rowHeight;
  }

  const emptyH = visibleRows.length === 0 ? 220 : 0;
  const extraHintH = hiddenCount > 0 ? 52 : 0;
  const listHeight = Math.max(
    220,
    listHeaderPad * 2 + visibleRows.length * rowHeight + emptyH + extraHintH,
  );
  const listCard = {
    x: padX,
    y: listTopY,
    width: contentWidth,
    height: listHeight,
    rx: 34,
  };

  const minHeight = 1440;
  const naturalHeight = listCard.y + listCard.height + 110;
  const height = Math.max(minHeight, naturalHeight);
  const footerY = height - 48;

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
    gpaText: formatGpa(data.stats.value),
    maxGpaText: `加权绩点（满绩 ${data.resolvedScale.maxGpa}）`,
    weightedScoreText: formatWeightedScore(data.stats.weightedScore),
    metaLine,
    listCard,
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
    `<text x="${l.listCard.x}" y="98" fill="${escapeSvgXml(l.inkMuted)}" font-family="${fontFamily}" font-size="22" font-weight="700" letter-spacing="3.5">DARK STUDY · TRANSCRIPT</text>`,
    `<text x="${l.listCard.x}" y="158" fill="${escapeSvgXml(l.inkPrimary)}" font-family="${fontFamily}" font-size="44" font-weight="800">${escapeSvgXml(l.scopeLabel)}</text>`,
    `<text x="${l.listCard.x + l.listCard.width}" y="154" text-anchor="end" fill="${escapeSvgXml(l.inkMuted)}" font-family="${fontFamily}" font-size="24" font-weight="700">${escapeSvgXml(l.ruleBadge)}</text>`,
  );

  if (l.showSummary) {
    const s = l.summaryCard;
    parts.push(
      `<rect x="${s.x}" y="${s.y}" width="${s.width}" height="${s.height}" rx="${s.rx}" ry="${s.rx}" fill="${escapeSvgXml(l.surfaceBg)}" stroke="${escapeSvgXml(l.surfaceBorder)}" stroke-width="2" />`,
      `<text x="${s.x + 36}" y="${s.y + 88}" fill="${escapeSvgXml(l.inkPrimary)}" font-family="${fontFamily}" font-size="74" font-weight="800">${escapeSvgXml(l.gpaText)}</text>`,
      `<text x="${s.x + 36}" y="${s.y + 128}" fill="${escapeSvgXml(l.inkMuted)}" font-family="${fontFamily}" font-size="22" font-weight="600">${escapeSvgXml(l.maxGpaText)}</text>`,
      `<text x="${s.x + 320}" y="${s.y + 86}" fill="${escapeSvgXml(l.inkPrimary)}" font-family="${fontFamily}" font-size="44" font-weight="700">${escapeSvgXml(l.weightedScoreText)}</text>`,
      `<text x="${s.x + 320}" y="${s.y + 128}" fill="${escapeSvgXml(l.inkMuted)}" font-family="${fontFamily}" font-size="22" font-weight="600">加权均分</text>`,
      `<text x="${s.x + 36}" y="${s.y + 178}" fill="${escapeSvgXml(l.inkMuted)}" font-family="${fontFamily}" font-size="22" font-weight="600">${escapeSvgXml(l.metaLine)}</text>`,
    );
  }

  const c = l.listCard;
  parts.push(
    `<rect x="${c.x}" y="${c.y}" width="${c.width}" height="${c.height}" rx="${c.rx}" ry="${c.rx}" fill="${escapeSvgXml(l.surfaceBg)}" stroke="${escapeSvgXml(l.surfaceBorder)}" stroke-width="2" />`,
  );

  if (l.rows.length === 0) {
    parts.push(
      `<text x="${c.x + c.width / 2}" y="${c.y + c.height / 2 + 8}" text-anchor="middle" fill="${escapeSvgXml(l.inkMuted)}" font-family="${fontFamily}" font-size="26" font-weight="600">当前范围暂无成绩记录</text>`,
    );
  } else {
    l.rows.forEach((row, idx) => {
      if (idx > 0) {
        parts.push(
          `<line x1="${c.x + 32}" y1="${row.y}" x2="${c.x + c.width - 32}" y2="${row.y}" stroke="${escapeSvgXml(l.gridLine)}" stroke-width="1.5" />`,
        );
      }
      const opacity = row.included ? 1 : 0.52;
      if (l.cardStyle === "bar") {
        parts.push(
          `<rect x="${c.x + 24}" y="${row.y + 20}" width="6" height="${row.height - 40}" rx="3" fill="${escapeSvgXml(row.accentColor)}" fill-opacity="${opacity}" />`,
        );
      }
      const leftX = c.x + (l.cardStyle === "bar" ? 46 : 34);
      parts.push(
        `<text x="${leftX}" y="${row.y + 42}" fill="${escapeSvgXml(l.inkPrimary)}" fill-opacity="${opacity}" font-family="${fontFamily}" font-size="28" font-weight="700">${escapeSvgXml(row.nameLines[0] ?? "")}</text>`,
        `<text x="${leftX}" y="${row.y + 74}" fill="${escapeSvgXml(l.inkMuted)}" fill-opacity="${opacity}" font-family="${fontFamily}" font-size="21" font-weight="500">${escapeSvgXml(row.metaText)}</text>`,
      );
      const rightX = c.x + c.width - 34;
      if (row.scoreText) {
        parts.push(
          `<text x="${rightX}" y="${row.y + 44}" text-anchor="end" fill="${escapeSvgXml(l.inkPrimary)}" fill-opacity="${opacity}" font-family="${fontFamily}" font-size="30" font-weight="800">${escapeSvgXml(row.scoreText)}</text>`,
        );
      }
      if (row.gpaText) {
        parts.push(
          `<text x="${rightX}" y="${row.y + (row.scoreText ? 76 : 56)}" text-anchor="end" fill="${escapeSvgXml(row.accentColor)}" fill-opacity="${opacity}" font-family="${fontFamily}" font-size="21" font-weight="700">${escapeSvgXml(row.gpaText)}</text>`,
        );
      }
    });
    if (l.hiddenCount > 0) {
      parts.push(
        `<text x="${c.x + c.width / 2}" y="${c.y + c.height - 22}" text-anchor="middle" fill="${escapeSvgXml(l.inkMuted)}" font-family="${fontFamily}" font-size="20" font-weight="600">另有 ${l.hiddenCount} 门课程，可通过下方文本或 CSV 导出查看完整记录</text>`,
      );
    }
  }

  parts.push(
    `<text x="${l.width / 2}" y="${l.footerY}" text-anchor="middle" fill="${escapeSvgXml(l.inkMuted)}" font-family="${fontFamily}" font-size="21" font-weight="600">Dark Study · 成绩单导出</text>`,
    "</svg>",
  );

  return parts.join("");
}
