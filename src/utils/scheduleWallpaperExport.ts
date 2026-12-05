import { Linking, Platform, Share } from "react-native";

import {
  BACKGROUND_PRESETS,
  type BackgroundTint,
} from "@/constants/backgrounds";
import { coursePalette, WEEKDAY_LABELS } from "@/constants/palette";
import { getColorTone, hctToHex, hexToHct } from "@/theme/hct";
import type { Course, Schedule } from "@/types";
import {
  addDays,
  countDistinctCourses,
  formatWeeksCompact,
  mondayOf,
  parseIsoDate,
} from "@/utils/time";

export const WALLPAPER_DEFAULT_WIDTH = 1080;
export const WALLPAPER_DEFAULT_HEIGHT = 1920;

const TO_DATA_URL_TIMEOUT_MS = 12_000;

export type WallpaperBgMode = "aurora" | "gradient" | "solid" | "image";
export type WallpaperCardStyle = "prism" | "glass" | "frosted" | "flat";

export function resolveWallpaperCardStyle(value: unknown): WallpaperCardStyle {
  if (value === "solid") return "flat";
  if (value === "bar") return "frosted";
  if (
    value === "prism" ||
    value === "glass" ||
    value === "frosted" ||
    value === "flat"
  ) {
    return value;
  }
  return "frosted";
}

export function resolvePosterSolidCourseFill(hex: string): string {
  const tone = getColorTone(hex);
  if (tone <= 48) return hex;
  const hct = hexToHct(hex);
  return hctToHctSafe(hct.hue, hct.chroma, 46);
}

function hctToHctSafe(hue: number, chroma: number, tone: number): string {
  return hctToHex(hue, chroma, tone);
}

export interface WallpaperPosterConfig {
  schedule: Schedule;
  week: number;
  allWeeks?: boolean;
  tint: BackgroundTint;
  posterDark: boolean;
  showWeekend: boolean;
  bgMode?: WallpaperBgMode;
  bgImageUri?: string | null;
  bgImageDim?: number;
  cardStyle?: WallpaperCardStyle | "solid" | "bar";
  showAccentBar?: boolean;
  showClassroom?: boolean;
  showTeacher?: boolean;
  showPeriodTime?: boolean;
  width?: number;
  height?: number;
}

export interface WallpaperDayColumn {
  weekday: number;
  shortLabel: string;
  dateLabel: string;
  x: number;
  width: number;
  centerX: number;
}

export interface WallpaperPeriodRow {
  index: number;
  startTime: string;
  endTime: string;
  y: number;
  height: number;
  centerY: number;
}

export interface WallpaperCourseBlock {
  id: string;
  clipId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rx: number;
  accentColor: string;
  solidFill: string;
  fillOpacity: number;
  strokeOpacity: number;
  nameLines: string[];
  nameFontSize: number;
  nameLineHeight: number;
  metaText: string;
  metaFontSize: number;
  teacherText: string;
}

export interface WallpaperPosterLayout {
  width: number;
  height: number;
  week: number;
  allWeeks: boolean;
  badgeTitle: string;
  posterDark: boolean;
  bgMode: WallpaperBgMode;
  solidColor: string;
  bgImageUri: string | null;
  bgImageDimColor: string;
  cardStyle: WallpaperCardStyle;
  showAccentBar: boolean;
  showPeriodTime: boolean;
  scheduleName: string;
  dateRange: string;
  semesterRange: string;
  courseCountLabel: string;
  gradientColors: readonly [string, string, string];
  glowRgb: readonly [string, string, string];
  glowOpacities: readonly [number, number, number];
  inkPrimary: string;
  inkMuted: string;
  gridLine: string;
  surfaceBg: string;
  surfaceBorder: string;
  card: { x: number; y: number; width: number; height: number; rx: number };
  badge: { x: number; y: number; width: number; height: number; rx: number };
  headerRowHeight: number;
  axisWidth: number;
  gridTopY: number;
  gridHeight: number;
  days: WallpaperDayColumn[];
  periods: WallpaperPeriodRow[];
  courses: WallpaperCourseBlock[];
  footerY: number;
}

export interface SvgExportRefLike {
  toDataURL?: (
    callback: (base64: string) => void,
    options?: { width?: number; height?: number },
  ) => void;
}

export interface ExportWallpaperPngOptions {
  svgRef?: { current: SvgExportRefLike | null } | null;
  svgMarkup: string;
  fileName: string;
  width?: number;
  height?: number;
  title?: string;
  /** "save" 直接保存到本地相册；"share" 拉起系统社交媒体分享面板 */
  action?: "save" | "share";
}

export interface ExportWallpaperPngResult {
  uri: string;
  fileName: string;
  format: "png" | "svg";
  method: "download" | "share" | "gallery";
  canceled?: boolean;
  permissionDenied?: boolean;
}

function charVisualUnits(ch: string): number {
  const code = ch.charCodeAt(0);
  if (code <= 0x007f) {
    if ("ilI1.,:;'|! ".includes(ch)) return 0.36;
    if ("MW@#%&".includes(ch)) return 0.82;
    return 0.56;
  }
  return 1.0;
}

/** 按 CJK / ASCII 视觉宽度进行精确折行，避免 SVG 文本溢出课程卡片 */
export function wrapPosterText(
  raw: string,
  maxUnitsPerLine: number,
  maxLines: number,
): string[] {
  const text = raw.replace(/\s+/g, " ").trim();
  if (!text || maxLines <= 0 || maxUnitsPerLine <= 0) return [];

  const chars = Array.from(text);
  const lines: string[] = [];
  let current = "";
  let units = 0;

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const w = charVisualUnits(ch);
    if (units + w > maxUnitsPerLine && current.length > 0) {
      if (lines.length === maxLines - 1) {
        while (current.length > 1 && units + 0.85 > maxUnitsPerLine) {
          const popped = current.slice(-1);
          current = current.slice(0, -1);
          units -= charVisualUnits(popped);
        }
        lines.push(`${current.trimEnd()}…`);
        return lines;
      }
      lines.push(current.trimEnd());
      current = ch === " " ? "" : ch;
      units = ch === " " ? 0 : w;
    } else {
      current += ch;
      units += w;
    }
  }

  if (current.trim()) {
    lines.push(current.trim());
  }
  return lines.slice(0, maxLines);
}

export function escapeSvgXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function buildWallpaperFileName(
  scheduleName: string,
  week: number | "all",
  ext: "png" | "svg" = "png",
): string {
  const safeBase =
    (scheduleName || "schedule")
      .trim()
      .replace(/[\\/:*?"<>|\s]+/g, "_")
      .slice(0, 40) || "schedule";
  if (week === "all") {
    return `DarkStudy-${safeBase}-All.${ext}`;
  }
  const safeWeek = Math.max(1, Math.floor(Number(week) || 1));
  return `DarkStudy-${safeBase}-W${safeWeek}.${ext}`;
}

function formatWeekDateRange(schedule: Schedule, week: number): string {
  const startMonday = mondayOf(parseIsoDate(schedule.startDate));
  if (!Number.isFinite(startMonday.getTime())) return "";
  const weekMon = addDays(startMonday, (week - 1) * 7);
  const weekSun = addDays(weekMon, 6);
  const fmt = (d: Date) =>
    `${d.getMonth() + 1}.${String(d.getDate()).padStart(2, "0")}`;
  return `${fmt(weekMon)} – ${fmt(weekSun)}`;
}

/** 计算高清课表壁纸的全部矢量几何坐标、主题配色与折行文本 */
export function computeScheduleWallpaperLayout(
  config: WallpaperPosterConfig,
): WallpaperPosterLayout {
  const width = Math.max(
    540,
    Math.round(config.width ?? WALLPAPER_DEFAULT_WIDTH),
  );
  const height = Math.max(
    960,
    Math.round(config.height ?? WALLPAPER_DEFAULT_HEIGHT),
  );
  const { schedule, tint, posterDark, showWeekend } = config;
  const bgMode: WallpaperBgMode = config.bgMode ?? "aurora";
  const bgImageUri =
    bgMode === "image" && typeof config.bgImageUri === "string" && config.bgImageUri.trim()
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
  const showClassroom = config.showClassroom !== false;
  const showTeacher = config.showTeacher !== false;
  const showPeriodTime = config.showPeriodTime !== false;

  const totalWeeks = Math.max(1, schedule.totalWeeks || 18);
  const allWeeks = Boolean(config.allWeeks);
  const week = Math.min(totalWeeks, Math.max(1, Math.floor(config.week || 1)));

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
    : "rgba(15,23,42,0.09)";
  const surfaceBg = posterDark
    ? "rgba(15,23,42,0.52)"
    : "rgba(255,255,255,0.68)";
  const surfaceBorder = posterDark
    ? "rgba(255,255,255,0.18)"
    : "rgba(255,255,255,0.86)";

  const padX = Math.round(width * 0.044);
  const headerTopY = Math.round(height * 0.045);
  const cardY = Math.round(height * 0.125);
  const footerReserve = Math.round(height * 0.056);
  const cardWidth = width - padX * 2;
  const cardHeight = height - cardY - footerReserve;
  const card = {
    x: padX,
    y: cardY,
    width: cardWidth,
    height: cardHeight,
    rx: 42,
  };

  const badgeWidth = 248;
  const badgeHeight = 104;
  const badge = {
    x: width - padX - badgeWidth,
    y: headerTopY + 4,
    width: badgeWidth,
    height: badgeHeight,
    rx: 28,
  };

  const headerRowHeight = 96;
  const axisWidth = 96;
  const gridTopY = card.y + headerRowHeight;
  const gridHeight = card.height - headerRowHeight;

  const dayCount = showWeekend ? 7 : 5;
  const colWidth = (card.width - axisWidth) / dayCount;
  const startMonday = mondayOf(parseIsoDate(schedule.startDate));
  const hasValidStart = Number.isFinite(startMonday.getTime());
  const weekStart = hasValidStart ? addDays(startMonday, (week - 1) * 7) : null;

  const days: WallpaperDayColumn[] = Array.from(
    { length: dayCount },
    (_, i) => {
      const weekday = i + 1;
      const x = card.x + axisWidth + i * colWidth;
      const date = !allWeeks && weekStart ? addDays(weekStart, i) : null;
      return {
        weekday,
        shortLabel: (WEEKDAY_LABELS[i] ?? `周${weekday}`).replace("周", ""),
        dateLabel: date ? `${date.getMonth() + 1}/${date.getDate()}` : "",
        x,
        width: colWidth,
        centerX: x + colWidth / 2,
      };
    },
  );

  const rawPeriods = schedule.periods.length
    ? schedule.periods
    : [
        { index: 1, label: "第1节", startTime: "08:00", endTime: "08:45" },
        { index: 2, label: "第2节", startTime: "08:55", endTime: "09:40" },
      ];
  const rowHeight = gridHeight / rawPeriods.length;
  const periods: WallpaperPeriodRow[] = rawPeriods.map((p, idx) => {
    const y = gridTopY + idx * rowHeight;
    return {
      index: p.index,
      startTime: p.startTime,
      endTime: p.endTime,
      y,
      height: rowHeight,
      centerY: y + rowHeight / 2,
    };
  });

  const visibleCourses: Course[] = schedule.courses.filter((c) => {
    if (c.weekday < 1 || c.weekday > dayCount) return false;
    return allWeeks ? true : c.weeks.includes(week);
  });

  const nameFontSize = showWeekend ? 23 : 27;
  const nameLineHeight = showWeekend ? 30 : 35;
  const metaFontSize = showWeekend ? 18 : 21;

  const fillOpacity =
    cardStyle === "flat"
      ? 0.96
      : cardStyle === "glass"
        ? posterDark
          ? 0.24
          : 0.18
        : cardStyle === "frosted"
          ? posterDark
            ? 0.22
            : 0.15
          : posterDark
            ? 0.14
            : 0.1;
  const strokeOpacity =
    cardStyle === "flat"
      ? 0
      : cardStyle === "glass"
        ? posterDark
          ? 0.48
          : 0.42
        : cardStyle === "frosted"
          ? posterDark
            ? 0.36
            : 0.3
          : posterDark
            ? 0.34
            : 0.28;

  interface IndexedCourseSpan {
    course: Course;
    origIdx: number;
    startIdx: number;
    endIdx: number;
    span: number;
  }

  const courseSpans: IndexedCourseSpan[] = visibleCourses.map((course, origIdx) => {
    const startIdx = Math.max(
      0,
      rawPeriods.findIndex((p) => p.index === course.startPeriod),
    );
    const endIdxFound = rawPeriods.findIndex(
      (p) => p.index === course.endPeriod,
    );
    const endIdx =
      endIdxFound >= startIdx
        ? endIdxFound
        : Math.min(
            rawPeriods.length - 1,
            startIdx + Math.max(0, course.endPeriod - course.startPeriod),
          );
    return {
      course,
      origIdx,
      startIdx,
      endIdx,
      span: Math.max(1, endIdx - startIdx + 1),
    };
  });

  // 同一天存在重叠节次时（总课表常见单双周同节次不同课）自动分栏并排
  const laneLayout = new Map<number, { lane: number; laneCount: number }>();
  for (let d = 1; d <= dayCount; d++) {
    const dayItems = courseSpans
      .filter((item) => item.course.weekday === d)
      .sort((a, b) => a.startIdx - b.startIdx || b.span - a.span);
    if (dayItems.length === 0) continue;

    // 划分连通重叠簇
    const clusters: IndexedCourseSpan[][] = [];
    let currentCluster: IndexedCourseSpan[] = [];
    let clusterEnd = -1;
    for (const item of dayItems) {
      if (currentCluster.length === 0 || item.startIdx <= clusterEnd) {
        currentCluster.push(item);
        clusterEnd = Math.max(clusterEnd, item.endIdx);
      } else {
        clusters.push(currentCluster);
        currentCluster = [item];
        clusterEnd = item.endIdx;
      }
    }
    if (currentCluster.length > 0) clusters.push(currentCluster);

    for (const cluster of clusters) {
      const laneEndIdx: number[] = [];
      const assigned: { origIdx: number; lane: number }[] = [];
      for (const item of cluster) {
        let targetLane = laneEndIdx.findIndex((end) => end < item.startIdx);
        if (targetLane === -1) {
          targetLane = laneEndIdx.length;
          laneEndIdx.push(item.endIdx);
        } else {
          laneEndIdx[targetLane] = item.endIdx;
        }
        assigned.push({ origIdx: item.origIdx, lane: targetLane });
      }
      const laneCount = Math.max(1, laneEndIdx.length);
      for (const entry of assigned) {
        laneLayout.set(entry.origIdx, { lane: entry.lane, laneCount });
      }
    }
  }

  const courses: WallpaperCourseBlock[] = courseSpans.map((item) => {
    const { course, origIdx, startIdx, span } = item;
    const palette = coursePalette[course.color] ?? coursePalette.sky;
    const { lane, laneCount } = laneLayout.get(origIdx) ?? {
      lane: 0,
      laneCount: 1,
    };

    const colX = card.x + axisWidth + (course.weekday - 1) * colWidth;
    const insetX = 6;
    const insetY = 5;
    const innerW = Math.max(40, colWidth - insetX * 2);
    const laneGap = 4;
    const bw =
      laneCount > 1
        ? Math.max(28, (innerW - laneGap * (laneCount - 1)) / laneCount)
        : innerW;
    const bx = colX + insetX + (laneCount > 1 ? lane * (bw + laneGap) : 0);
    const by = gridTopY + startIdx * rowHeight + insetY;
    const bh = Math.max(48, span * rowHeight - insetY * 2);

    const courseNameFontSize =
      laneCount > 1
        ? Math.max(17, Math.round(nameFontSize * (laneCount >= 3 ? 0.72 : 0.82)))
        : nameFontSize;
    const courseNameLineHeight =
      laneCount > 1
        ? Math.max(22, Math.round(nameLineHeight * (laneCount >= 3 ? 0.76 : 0.84)))
        : nameLineHeight;
    const courseMetaFontSize =
      laneCount > 1
        ? Math.max(14, Math.round(metaFontSize * (laneCount >= 3 ? 0.78 : 0.86)))
        : metaFontSize;

    const textAvailWidth = Math.max(
      20,
      bw - (laneCount > 1 ? (showAccentBar ? 18 : 12) : showAccentBar ? 26 : 18),
    );
    const maxNameUnits = Math.max(1.8, textAvailWidth / courseNameFontSize);
    const maxMetaUnits = Math.max(2.0, textAvailWidth / courseMetaFontSize);

    const hasClassroom = showClassroom && Boolean(course.classroom?.trim());
    const hasTeacher = showTeacher && Boolean(course.teacher?.trim());
    const weekTag =
      allWeeks && course.weeks.length > 0
        ? formatWeeksCompact(course.weeks)
        : "";

    const rawMeta = allWeeks
      ? hasClassroom
        ? course.classroom.trim()
        : weekTag
      : hasClassroom
        ? course.classroom.trim()
        : "";
    const rawSecondary = allWeeks
      ? hasClassroom && weekTag
        ? hasTeacher && laneCount === 1
          ? `${weekTag} · ${course.teacher.trim()}`
          : weekTag
        : !hasClassroom && hasTeacher
          ? course.teacher.trim()
          : ""
      : hasTeacher
        ? course.teacher.trim()
        : "";

    const reserveForMeta = Boolean(rawMeta) && bh >= 108 ? 32 : 0;
    const reserveForTeacher = Boolean(rawSecondary) && bh >= 164 ? 26 : 0;
    const maxNameLines = Math.max(
      1,
      Math.min(
        span >= 3 ? 4 : 3,
        Math.floor(
          (bh - 20 - reserveForMeta - reserveForTeacher) / courseNameLineHeight,
        ),
      ),
    );

    const nameLines = wrapPosterText(
      course.name,
      maxNameUnits,
      maxNameLines,
    );
    const metaText =
      reserveForMeta > 0
        ? (wrapPosterText(rawMeta, maxMetaUnits, 1)[0] ?? "")
        : "";
    const teacherText =
      reserveForTeacher > 0
        ? (wrapPosterText(rawSecondary, maxMetaUnits, 1)[0] ?? "")
        : "";

    return {
      id: course.id || `course-${origIdx}`,
      clipId: `wp-clip-${dayCount}d-${allWeeks ? "all" : week}-${origIdx}`,
      x: bx,
      y: by,
      width: bw,
      height: bh,
      rx: 18,
      accentColor: palette.solid,
      solidFill: resolvePosterSolidCourseFill(palette.solid),
      fillOpacity,
      strokeOpacity,
      nameLines,
      nameFontSize: courseNameFontSize,
      nameLineHeight: courseNameLineHeight,
      metaText,
      metaFontSize: courseMetaFontSize,
      teacherText,
    };
  });

  const scheduleTitle =
    wrapPosterText(schedule.name?.trim() || "Dark Study 课表", 13.5, 1)[0] ??
    "Dark Study 课表";

  return {
    width,
    height,
    week,
    allWeeks,
    badgeTitle: allWeeks ? "学期总课表" : `第 ${week} 周`,
    posterDark,
    bgMode: effectiveBgMode,
    solidColor,
    bgImageUri,
    bgImageDimColor,
    cardStyle,
    showAccentBar,
    showPeriodTime,
    scheduleName: scheduleTitle,
    dateRange: allWeeks ? `共 ${totalWeeks} 周` : formatWeekDateRange(schedule, week),
    semesterRange:
      schedule.startDate && schedule.endDate
        ? `${schedule.startDate} ~ ${schedule.endDate}`
        : schedule.startDate || "",
    courseCountLabel: allWeeks
      ? `本学期共 ${countDistinctCourses(visibleCourses)} 门课 · ${visibleCourses.length} 条排课`
      : `本周共 ${visibleCourses.length} 节次排课`,
    gradientColors,
    glowRgb,
    glowOpacities,
    inkPrimary,
    inkMuted,
    gridLine,
    surfaceBg,
    surfaceBorder,
    card,
    badge,
    headerRowHeight,
    axisWidth,
    gridTopY,
    gridHeight,
    days,
    periods,
    courses,
    footerY: card.y + card.height + 54,
  };
}

/** 生成独立完整的 W3C 标准 SVG 壁纸 XML（用于 Web 端 Canvas 栅格化 PNG 与单元测试） */
export function buildScheduleWallpaperSvgMarkup(
  config: WallpaperPosterConfig,
): string {
  const l = computeScheduleWallpaperLayout(config);
  const fontFamily =
    "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans CJK SC', sans-serif";

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${l.width}" height="${l.height}" viewBox="0 0 ${l.width} ${l.height}">`,
    "<defs>",
    `<linearGradient id="wp-bg" x1="0%" y1="0%" x2="90%" y2="100%">`,
    `<stop offset="0%" stop-color="${escapeSvgXml(l.gradientColors[0])}" />`,
    `<stop offset="50%" stop-color="${escapeSvgXml(l.gradientColors[1])}" />`,
    `<stop offset="100%" stop-color="${escapeSvgXml(l.gradientColors[2])}" />`,
    "</linearGradient>",
    `<radialGradient id="wp-glow1" cx="18%" cy="14%" r="55%">`,
    `<stop offset="0%" stop-color="rgb(${l.glowRgb[0]})" stop-opacity="${l.glowOpacities[0]}" />`,
    `<stop offset="100%" stop-color="rgb(${l.glowRgb[0]})" stop-opacity="0" />`,
    "</radialGradient>",
    `<radialGradient id="wp-glow2" cx="85%" cy="32%" r="52%">`,
    `<stop offset="0%" stop-color="rgb(${l.glowRgb[1]})" stop-opacity="${l.glowOpacities[1]}" />`,
    `<stop offset="100%" stop-color="rgb(${l.glowRgb[1]})" stop-opacity="0" />`,
    "</radialGradient>",
    `<radialGradient id="wp-glow3" cx="50%" cy="90%" r="58%">`,
    `<stop offset="0%" stop-color="rgb(${l.glowRgb[2]})" stop-opacity="${l.glowOpacities[2]}" />`,
    `<stop offset="100%" stop-color="rgb(${l.glowRgb[2]})" stop-opacity="0" />`,
    "</radialGradient>",
    `<linearGradient id="wp-bubble-dome" x1="50%" y1="0%" x2="50%" y2="100%">`,
    `<stop offset="0%" stop-color="#FFFFFF" stop-opacity="${l.posterDark ? 0.34 : 0.76}" />`,
    `<stop offset="48%" stop-color="#FFFFFF" stop-opacity="${l.posterDark ? 0.06 : 0.16}" />`,
    `<stop offset="100%" stop-color="#FFFFFF" stop-opacity="0" />`,
    "</linearGradient>",
    `<linearGradient id="wp-bubble-bounce" x1="50%" y1="0%" x2="50%" y2="100%">`,
    `<stop offset="0%" stop-color="#FFFFFF" stop-opacity="0" />`,
    `<stop offset="100%" stop-color="#FFFFFF" stop-opacity="${l.posterDark ? 0.14 : 0.44}" />`,
    "</linearGradient>",
    `<linearGradient id="wp-prism-sheen" x1="0%" y1="0%" x2="90%" y2="90%">`,
    `<stop offset="0%" stop-color="#FFFFFF" stop-opacity="${l.posterDark ? 0.18 : 0.52}" />`,
    `<stop offset="100%" stop-color="#FFFFFF" stop-opacity="0" />`,
    "</linearGradient>",
  ];

  for (const c of l.courses) {
    parts.push(
      `<clipPath id="${escapeSvgXml(c.clipId)}"><rect x="${c.x.toFixed(1)}" y="${c.y.toFixed(1)}" width="${c.width.toFixed(1)}" height="${c.height.toFixed(1)}" rx="${c.rx}" ry="${c.rx}" /></clipPath>`,
    );
  }

  parts.push("</defs>");

  // 背景底图 / 纯色 / 渐变 + 极光光晕
  if (l.bgMode === "solid") {
    parts.push(
      `<rect x="0" y="0" width="${l.width}" height="${l.height}" fill="${escapeSvgXml(l.solidColor)}" />`,
    );
  } else {
    parts.push(
      `<rect x="0" y="0" width="${l.width}" height="${l.height}" fill="url(#wp-bg)" />`,
    );
    if (l.bgMode === "image" && l.bgImageUri) {
      parts.push(
        `<image href="${escapeSvgXml(l.bgImageUri)}" x="0" y="0" width="${l.width}" height="${l.height}" preserveAspectRatio="xMidYMid slice" />`,
        `<rect x="0" y="0" width="${l.width}" height="${l.height}" fill="${escapeSvgXml(l.bgImageDimColor)}" />`,
      );
    } else if (l.bgMode === "aurora") {
      parts.push(
        `<circle cx="${Math.round(l.width * 0.18)}" cy="${Math.round(l.height * 0.14)}" r="${Math.round(l.width * 0.56)}" fill="url(#wp-glow1)" />`,
        `<circle cx="${Math.round(l.width * 0.85)}" cy="${Math.round(l.height * 0.32)}" r="${Math.round(l.width * 0.52)}" fill="url(#wp-glow2)" />`,
        `<circle cx="${Math.round(l.width * 0.5)}" cy="${Math.round(l.height * 0.9)}" r="${Math.round(l.width * 0.58)}" fill="url(#wp-glow3)" />`,
      );
    }
  }

  // 页眉
  const headerBaseY = l.badge.y + 30;
  parts.push(
    `<text x="${l.card.x}" y="${headerBaseY}" fill="${escapeSvgXml(l.inkMuted)}" font-family="${fontFamily}" font-size="22" font-weight="700" letter-spacing="3.5">DARK STUDY · TIMETABLE</text>`,
    `<text x="${l.card.x}" y="${headerBaseY + 62}" fill="${escapeSvgXml(l.inkPrimary)}" font-family="${fontFamily}" font-size="48" font-weight="800">${escapeSvgXml(l.scheduleName)}</text>`,
    `<rect x="${l.badge.x}" y="${l.badge.y}" width="${l.badge.width}" height="${l.badge.height}" rx="${l.badge.rx}" ry="${l.badge.rx}" fill="${escapeSvgXml(l.surfaceBg)}" stroke="${escapeSvgXml(l.surfaceBorder)}" stroke-width="2" />`,
    `<text x="${l.badge.x + l.badge.width - 26}" y="${l.badge.y + 48}" text-anchor="end" fill="${escapeSvgXml(l.inkPrimary)}" font-family="${fontFamily}" font-size="32" font-weight="800">${escapeSvgXml(l.badgeTitle)}</text>`,
  );
  if (l.dateRange) {
    parts.push(
      `<text x="${l.badge.x + l.badge.width - 26}" y="${l.badge.y + 82}" text-anchor="end" fill="${escapeSvgXml(l.inkMuted)}" font-family="${fontFamily}" font-size="22" font-weight="600">${escapeSvgXml(l.dateRange)}</text>`,
    );
  }

  // 玻璃课表卡片外壳
  parts.push(
    `<rect x="${l.card.x}" y="${l.card.y}" width="${l.card.width}" height="${l.card.height}" rx="${l.card.rx}" ry="${l.card.rx}" fill="${escapeSvgXml(l.surfaceBg)}" stroke="${escapeSvgXml(l.surfaceBorder)}" stroke-width="2.5" />`,
    `<line x1="${l.card.x}" y1="${l.gridTopY}" x2="${l.card.x + l.card.width}" y2="${l.gridTopY}" stroke="${escapeSvgXml(l.gridLine)}" stroke-width="2" />`,
    `<line x1="${l.card.x + l.axisWidth}" y1="${l.card.y}" x2="${l.card.x + l.axisWidth}" y2="${l.card.y + l.card.height}" stroke="${escapeSvgXml(l.gridLine)}" stroke-width="2" />`,
    `<text x="${l.card.x + l.axisWidth / 2}" y="${l.card.y + l.headerRowHeight / 2 + 9}" text-anchor="middle" fill="${escapeSvgXml(l.inkMuted)}" font-family="${fontFamily}" font-size="22" font-weight="700">节</text>`,
  );

  // 星期表头与列分割线
  for (let i = 0; i < l.days.length; i++) {
    const day = l.days[i];
    if (i > 0) {
      parts.push(
        `<line x1="${day.x.toFixed(1)}" y1="${l.gridTopY}" x2="${day.x.toFixed(1)}" y2="${l.card.y + l.card.height}" stroke="${escapeSvgXml(l.gridLine)}" stroke-width="1.5" />`,
      );
    }
    const dayHeaderY = day.dateLabel
      ? l.card.y + 42
      : l.card.y + l.headerRowHeight / 2 + 10;
    parts.push(
      `<text x="${day.centerX.toFixed(1)}" y="${dayHeaderY.toFixed(1)}" text-anchor="middle" fill="${escapeSvgXml(l.inkPrimary)}" font-family="${fontFamily}" font-size="27" font-weight="800">${escapeSvgXml(day.shortLabel)}</text>`,
    );
    if (day.dateLabel) {
      parts.push(
        `<text x="${day.centerX.toFixed(1)}" y="${l.card.y + 74}" text-anchor="middle" fill="${escapeSvgXml(l.inkMuted)}" font-family="${fontFamily}" font-size="20" font-weight="600">${escapeSvgXml(day.dateLabel)}</text>`,
      );
    }
  }

  // 节次轴与行分割线
  for (let i = 0; i < l.periods.length; i++) {
    const p = l.periods[i];
    if (i > 0) {
      parts.push(
        `<line x1="${l.card.x}" y1="${p.y.toFixed(1)}" x2="${l.card.x + l.card.width}" y2="${p.y.toFixed(1)}" stroke="${escapeSvgXml(l.gridLine)}" stroke-width="1.5" />`,
      );
    }
    const axisCx = l.card.x + l.axisWidth / 2;
    if (l.showPeriodTime) {
      parts.push(
        `<text x="${axisCx.toFixed(1)}" y="${(p.centerY - 4).toFixed(1)}" text-anchor="middle" fill="${escapeSvgXml(l.inkPrimary)}" font-family="${fontFamily}" font-size="25" font-weight="800">${p.index}</text>`,
        `<text x="${axisCx.toFixed(1)}" y="${(p.centerY + 23).toFixed(1)}" text-anchor="middle" fill="${escapeSvgXml(l.inkMuted)}" font-family="${fontFamily}" font-size="18" font-weight="600">${escapeSvgXml(p.startTime)}</text>`,
      );
    } else {
      parts.push(
        `<text x="${axisCx.toFixed(1)}" y="${(p.centerY + 9).toFixed(1)}" text-anchor="middle" fill="${escapeSvgXml(l.inkPrimary)}" font-family="${fontFamily}" font-size="26" font-weight="800">${p.index}</text>`,
      );
    }
  }

  // 课程色块
  const isFlatStyle = l.cardStyle === "flat";
  const courseTextPrimary = isFlatStyle ? "#FFFFFF" : l.inkPrimary;
  const courseTextMuted = isFlatStyle ? "rgba(255,255,255,0.88)" : l.inkMuted;
  for (const c of l.courses) {
    parts.push(`<g clip-path="url(#${escapeSvgXml(c.clipId)})">`);
    if (isFlatStyle) {
      parts.push(
        `<rect x="${c.x.toFixed(1)}" y="${c.y.toFixed(1)}" width="${c.width.toFixed(1)}" height="${c.height.toFixed(1)}" rx="${c.rx}" ry="${c.rx}" fill="${escapeSvgXml(c.solidFill)}" fill-opacity="0.96" />`,
      );
    } else if (l.cardStyle === "frosted") {
      parts.push(
        `<rect x="${c.x.toFixed(1)}" y="${c.y.toFixed(1)}" width="${c.width.toFixed(1)}" height="${c.height.toFixed(1)}" rx="${c.rx}" ry="${c.rx}" fill="${l.posterDark ? "rgba(24,33,49,0.68)" : "rgba(255,255,255,0.68)"}" />`,
        `<rect x="${c.x.toFixed(1)}" y="${c.y.toFixed(1)}" width="${c.width.toFixed(1)}" height="${c.height.toFixed(1)}" rx="${c.rx}" ry="${c.rx}" fill="${escapeSvgXml(c.accentColor)}" fill-opacity="${c.fillOpacity}" stroke="${l.posterDark ? "rgba(255,255,255,0.24)" : "rgba(255,255,255,0.88)"}" stroke-width="2" />`,
      );
    } else if (l.cardStyle === "glass") {
      const domeW = Math.max(0, c.width - 6);
      const domeH = Math.max(12, c.height * 0.45);
      const bounceW = Math.max(0, c.width - 12);
      const bounceH = Math.max(8, c.height * 0.22);
      parts.push(
        `<rect x="${c.x.toFixed(1)}" y="${c.y.toFixed(1)}" width="${c.width.toFixed(1)}" height="${c.height.toFixed(1)}" rx="${c.rx}" ry="${c.rx}" fill="${escapeSvgXml(c.accentColor)}" fill-opacity="${c.fillOpacity}" stroke="${escapeSvgXml(c.accentColor)}" stroke-opacity="${c.strokeOpacity}" stroke-width="2.2" />`,
        `<rect x="${(c.x + 3).toFixed(1)}" y="${(c.y + 2).toFixed(1)}" width="${domeW.toFixed(1)}" height="${domeH.toFixed(1)}" rx="${Math.max(4, c.rx - 2)}" ry="${Math.max(4, c.rx - 2)}" fill="url(#wp-bubble-dome)" />`,
        `<rect x="${(c.x + 6).toFixed(1)}" y="${(c.y + c.height * 0.77).toFixed(1)}" width="${bounceW.toFixed(1)}" height="${bounceH.toFixed(1)}" rx="${Math.max(3, c.rx - 4)}" ry="${Math.max(3, c.rx - 4)}" fill="url(#wp-bubble-bounce)" />`,
      );
    } else {
      parts.push(
        `<rect x="${c.x.toFixed(1)}" y="${c.y.toFixed(1)}" width="${c.width.toFixed(1)}" height="${c.height.toFixed(1)}" rx="${c.rx}" ry="${c.rx}" fill="${escapeSvgXml(c.accentColor)}" fill-opacity="${c.fillOpacity}" stroke="${l.posterDark ? "rgba(255,255,255,0.28)" : "rgba(255,255,255,0.76)"}" stroke-width="2" />`,
        `<rect x="${c.x.toFixed(1)}" y="${c.y.toFixed(1)}" width="${c.width.toFixed(1)}" height="${c.height.toFixed(1)}" rx="${c.rx}" ry="${c.rx}" fill="url(#wp-prism-sheen)" />`,
      );
    }

    if (l.showAccentBar) {
      const barFill = isFlatStyle ? "rgba(255,255,255,0.74)" : c.accentColor;
      parts.push(
        `<rect x="${(c.x + 4).toFixed(1)}" y="${(c.y + 8).toFixed(1)}" width="5.5" height="${Math.max(12, c.height - 16).toFixed(1)}" rx="2.75" fill="${escapeSvgXml(barFill)}" />`,
      );
    }

    const textX = l.showAccentBar ? c.x + 17 : c.x + 11;
    let cursorY = c.y + 12 + c.nameFontSize;
    for (const line of c.nameLines) {
      parts.push(
        `<text x="${textX.toFixed(1)}" y="${cursorY.toFixed(1)}" fill="${escapeSvgXml(courseTextPrimary)}" font-family="${fontFamily}" font-size="${c.nameFontSize}" font-weight="700">${escapeSvgXml(line)}</text>`,
      );
      cursorY += c.nameLineHeight;
    }

    if (c.metaText) {
      cursorY += 4;
      parts.push(
        `<text x="${textX.toFixed(1)}" y="${cursorY.toFixed(1)}" fill="${escapeSvgXml(courseTextMuted)}" font-family="${fontFamily}" font-size="${c.metaFontSize}" font-weight="600">${escapeSvgXml(c.metaText)}</text>`,
      );
      cursorY += c.metaFontSize + 8;
    }

    if (c.teacherText && cursorY <= c.y + c.height - 8) {
      parts.push(
        `<text x="${textX.toFixed(1)}" y="${cursorY.toFixed(1)}" fill="${escapeSvgXml(courseTextMuted)}" font-family="${fontFamily}" font-size="${Math.max(16, c.metaFontSize - 2)}" font-weight="500">${escapeSvgXml(c.teacherText)}</text>`,
      );
    }

    parts.push("</g>");
  }

  // 页脚
  parts.push(
    `<text x="${l.card.x + 8}" y="${l.footerY}" fill="${escapeSvgXml(l.inkMuted)}" font-family="${fontFamily}" font-size="24" font-weight="600">${escapeSvgXml(l.courseCountLabel)}</text>`,
  );
  if (l.semesterRange) {
    parts.push(
      `<text x="${l.card.x + l.card.width - 8}" y="${l.footerY}" text-anchor="end" fill="${escapeSvgXml(l.inkMuted)}" font-family="${fontFamily}" font-size="24" font-weight="600">${escapeSvgXml(l.semesterRange)}</text>`,
    );
  }

  parts.push("</svg>");
  return parts.join("");
}

function captureSvgToPngBase64(
  svgInstance: SvgExportRefLike | null | undefined,
  width: number,
  height: number,
): Promise<string> {
  if (!svgInstance || typeof svgInstance.toDataURL !== "function") {
    return Promise.reject(new Error("壁纸画布尚未就绪，请稍候片刻重试"));
  }
  return new Promise<string>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error("生成壁纸 PNG 超时，请重试或使用全屏纯净预览截屏"));
    }, TO_DATA_URL_TIMEOUT_MS);

    try {
      svgInstance.toDataURL!(
        (raw) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          const cleaned =
            typeof raw === "string"
              ? raw.replace(/^data:image\/png;base64,/i, "").replace(/\s+/g, "")
              : "";
          if (!cleaned) {
            reject(new Error("壁纸画布未能输出图像数据，请重试"));
            return;
          }
          resolve(cleaned);
        },
        { width, height },
      );
    } catch (error) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(
        error instanceof Error ? error : new Error("导出壁纸 PNG 失败，请重试"),
      );
    }
  });
}

function triggerWebBlobDownload(blob: Blob, fileName: string): string {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return url;
}

async function rasterizeSvgOnWeb(
  svgMarkup: string,
  width: number,
  height: number,
): Promise<Blob | null> {
  if (
    typeof document === "undefined" ||
    typeof Blob === "undefined" ||
    typeof URL === "undefined" ||
    typeof URL.createObjectURL !== "function" ||
    typeof Image === "undefined"
  ) {
    return null;
  }

  const svgBlob = new Blob([svgMarkup], {
    type: "image/svg+xml;charset=utf-8",
  });
  const svgUrl = URL.createObjectURL(svgBlob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("SVG 图像加载失败"));
      el.src = svgUrl;
    });
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, width, height);
    return await new Promise<Blob | null>((resolve) => {
      if (typeof canvas.toBlob === "function") {
        canvas.toBlob((blob) => resolve(blob), "image/png");
      } else {
        resolve(null);
      }
    });
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

export function openAppPermissionSettings(): void {
  void Linking.openSettings();
}

/**
 * 跨平台高清课表壁纸导出：
 * - action = "save"：直接保存到系统相册（expo-media-library writeOnly 权限），Web 触发下载
 * - action = "share"：调用 expo-sharing 弹出系统社交媒体分享面板
 */
export async function exportWallpaperPng(
  options: ExportWallpaperPngOptions,
): Promise<ExportWallpaperPngResult> {
  const width = Math.max(
    540,
    Math.round(options.width ?? WALLPAPER_DEFAULT_WIDTH),
  );
  const height = Math.max(
    960,
    Math.round(options.height ?? WALLPAPER_DEFAULT_HEIGHT),
  );
  const pngFileName = options.fileName.toLowerCase().endsWith(".png")
    ? options.fileName
    : `${options.fileName.replace(/\.svg$/i, "")}.png`;
  const title = options.title || "Dark Study 课表壁纸";
  const action = options.action ?? "save";

  if (Platform.OS === "web") {
    const pngBlob = await rasterizeSvgOnWeb(options.svgMarkup, width, height);
    const WebFileCtor = globalThis.File;
    if (
      action === "share" &&
      pngBlob &&
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      typeof WebFileCtor !== "undefined"
    ) {
      try {
        const shareFile = new WebFileCtor([pngBlob], pngFileName, { type: "image/png" });
        if (!navigator.canShare || navigator.canShare({ files: [shareFile] })) {
          await navigator.share({ title, files: [shareFile] });
          return { uri: "", fileName: pngFileName, format: "png", method: "share" };
        }
      } catch {
        // 回退至下载
      }
    }
    if (pngBlob) {
      const uri = triggerWebBlobDownload(pngBlob, pngFileName);
      return { uri, fileName: pngFileName, format: "png", method: "download" };
    }
    if (
      typeof Blob !== "undefined" &&
      typeof URL !== "undefined" &&
      typeof URL.createObjectURL === "function" &&
      typeof document !== "undefined"
    ) {
      const svgFileName = pngFileName.replace(/\.png$/i, ".svg");
      const svgBlob = new Blob([options.svgMarkup], {
        type: "image/svg+xml;charset=utf-8",
      });
      const uri = triggerWebBlobDownload(svgBlob, svgFileName);
      return { uri, fileName: svgFileName, format: "svg", method: "download" };
    }
    throw new Error("当前浏览器环境不支持导出壁纸文件");
  }

  const base64 = await captureSvgToPngBase64(
    options.svgRef?.current,
    width,
    height,
  );
  const { File, Paths } = await import("expo-file-system");
  const file = new File(Paths.cache, pngFileName);
  file.create({ overwrite: true });
  await file.write(base64, { encoding: "base64" });

  if (action === "save") {
    const MediaLibrary = await import("expo-media-library");
    const perm = await MediaLibrary.requestPermissionsAsync(true, ["photo"]);
    if (!perm.granted) {
      return {
        uri: file.uri,
        fileName: pngFileName,
        format: "png",
        method: "gallery",
        permissionDenied: true,
      };
    }
    await MediaLibrary.Asset.create(file.uri);
    return {
      uri: file.uri,
      fileName: pngFileName,
      format: "png",
      method: "gallery",
    };
  }

  // 一键分享：弹出系统社交媒体分享面板
  const Sharing = await import("expo-sharing");
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, {
      mimeType: "image/png",
      dialogTitle: title,
      UTI: "public.png",
    });
    return {
      uri: file.uri,
      fileName: pngFileName,
      format: "png",
      method: "share",
    };
  }

  const shareRes = await Share.share({
    url: file.uri,
    title,
    message: title,
  });
  return {
    uri: file.uri,
    fileName: pngFileName,
    format: "png",
    method: "share",
    canceled: shareRes.action === Share.dismissedAction,
  };
}
