import type { CourseColor, Schedule } from "@/types";
import type { WidgetAccentPalette } from "@/constants/widgetPalette";
import { widgetAccent } from "@/constants/widgetPalette";
import {
  generatePrismColorScheme,
  rgba,
  shiftColorTone,
  type ColorStyle,
} from "@/theme/hct";
import { addDays, mondayOf, parseIsoDate, toIsoDate } from "@/utils/time";

export type WidgetShape = "square" | "rectangle" | "large";
export type WidgetTheme = "system" | "dark" | "light";
/** 卡片表面质感：与课程卡片 4 种样式完全统一（玻璃 / 气泡 / 柔雾 / 扁平） */
export type WidgetSurfaceStyle = "prism" | "glass" | "frosted" | "flat";
/** 兼容历史持久化键值 */
export type LegacyWidgetSurfaceStyle =
  | WidgetSurfaceStyle
  | "porcelain"
  | "tinted";
/** 展示内容模式：智能预告（今日及后续） / 仅看今日（今日无课显示可爱空态） / 本周一览（周一至周日紧凑全览） */
export type WidgetDisplayMode = "upcoming" | "today" | "week";

export function resolveWidgetSurfaceStyle(value: unknown): WidgetSurfaceStyle {
  if (
    value === "glass" ||
    value === "frosted" ||
    value === "flat" ||
    value === "prism"
  ) {
    return value;
  }
  if (value === "porcelain") return "frosted";
  if (value === "tinted") return "prism";
  return "prism";
}

export const WIDGET_SHAPES = [
  {
    key: "square",
    label: "小方卡",
    size: "2 × 2",
    capacity: 2,
  },
  {
    key: "rectangle",
    label: "宽卡片",
    size: "4 × 2",
    capacity: 2,
  },
  {
    key: "large",
    label: "大卡片",
    size: "4 × 4",
    capacity: 5,
  },
] as const;

export const WIDGET_SURFACE_STYLES = [
  { key: "prism", label: "玻璃" },
  { key: "glass", label: "气泡" },
  { key: "frosted", label: "柔雾" },
  { key: "flat", label: "扁平" },
] as const;

export const WIDGET_DISPLAY_MODES = [
  { key: "upcoming", label: "智能预告" },
  { key: "today", label: "仅看今日" },
  {
    key: "week",
    label: "本周一览",
  },
] as const;

export interface WeekWidgetDayCourse {
  id: string;
  name: string;
  startTime: string;
  classroom: string;
  color: CourseColor;
}

export interface WeekWidgetDay {
  weekday: number;
  dayLabel: string;
  isToday: boolean;
  courses: WeekWidgetDayCourse[];
}

const WEEK_DAY_LABELS = [
  "周一",
  "周二",
  "周三",
  "周四",
  "周五",
  "周六",
  "周日",
] as const;

export interface WidgetCourse {
  id: string;
  name: string;
  classroom: string;
  teacher: string;
  start: number;
  end: number;
  time: string;
  /** 课程主题色，跟随课表里为课程设置的主题色 */
  color: CourseColor;
}

function clock(value: string | undefined): number | null {
  const match = value?.match(/^(\d{1,2}):(\d{2})$/);
  if (!match || +match[1] > 23 || +match[2] > 59) return null;
  return +match[1] * 60 + +match[2];
}

function hexToRgba(hex: string, alpha: number): string {
  const cleaned = hex.replace("#", "");
  if (cleaned.length !== 6) return hex;
  const r = parseInt(cleaned.slice(0, 2), 16);
  const g = parseInt(cleaned.slice(2, 4), 16);
  const b = parseInt(cleaned.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Expand actual teaching weeks, retaining ongoing lessons and future occurrences. */
export function upcomingWidgetCourses(
  schedule: Schedule | undefined,
  now = new Date(),
): WidgetCourse[] {
  if (!schedule) return [];
  const monday = mondayOf(parseIsoDate(schedule.startDate));
  if (!Number.isFinite(monday.getTime())) return [];
  const result: WidgetCourse[] = [];
  for (const course of schedule.courses) {
    const first = schedule.periods.find((p) => p.index === course.startPeriod);
    const last = schedule.periods.find((p) => p.index === course.endPeriod);
    const from = clock(course.startTime ?? first?.startTime);
    const to = clock(course.endTime ?? last?.endTime);
    if (
      from === null ||
      to === null ||
      to <= from ||
      !Number.isInteger(course.weekday) ||
      course.weekday < 1 ||
      course.weekday > 7
    )
      continue;
    for (const week of new Set(course.weeks)) {
      if (!Number.isInteger(week) || week < 1 || week > schedule.totalWeeks)
        continue;
      const day = addDays(monday, (week - 1) * 7 + course.weekday - 1);
      const iso = toIsoDate(day);
      if (iso < schedule.startDate || iso > schedule.endDate) continue;
      const start = new Date(day);
      const end = new Date(day);
      start.setHours(Math.floor(from / 60), from % 60, 0, 0);
      end.setHours(Math.floor(to / 60), to % 60, 0, 0);
      if (end.getTime() <= now.getTime()) continue;
      result.push({
        id: `${course.id}-${iso}`,
        name: course.name,
        classroom: course.classroom,
        teacher: course.teacher,
        start: start.getTime(),
        end: end.getTime(),
        time: `${course.startTime ?? first!.startTime}–${course.endTime ?? last!.endTime}`,
        color: course.color,
      });
    }
  }
  return result.sort(
    (a, b) => a.start - b.start || a.name.localeCompare(b.name),
  );
}

/** Filter upcoming courses to today only (still ongoing or later today). */
export function todayWidgetCourses(
  courses: WidgetCourse[],
  now = new Date(),
): WidgetCourse[] {
  const todayIso = toIsoDate(now);
  return courses.filter((item) => toIsoDate(new Date(item.start)) === todayIso);
}

/** 按周一至周日汇总当前教学周的课程列表，供「本周一览」小组件预览与测试使用 */
export function weekWidgetDays(
  schedule: Schedule | undefined,
  now = new Date(),
): WeekWidgetDay[] {
  if (!schedule) return [];
  const monday = mondayOf(parseIsoDate(schedule.startDate));
  if (!Number.isFinite(monday.getTime())) return [];

  const diffDays = Math.floor(
    (Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) -
      Date.UTC(monday.getFullYear(), monday.getMonth(), monday.getDate())) /
      86400000,
  );
  const activeWeek = Math.floor(diffDays / 7) + 1;
  const todayWeekday = now.getDay() === 0 ? 7 : now.getDay();
  const buckets: { startMin: number; course: WeekWidgetDayCourse }[][] =
    Array.from({ length: 7 }, () => []);

  if (activeWeek >= 1 && activeWeek <= schedule.totalWeeks) {
    for (const course of schedule.courses) {
      if (
        !Number.isInteger(course.weekday) ||
        course.weekday < 1 ||
        course.weekday > 7
      )
        continue;
      if (!course.weeks.includes(activeWeek)) continue;
      const first = schedule.periods.find(
        (p) => p.index === course.startPeriod,
      );
      const last = schedule.periods.find((p) => p.index === course.endPeriod);
      const startTime = course.startTime?.trim() || first?.startTime?.trim();
      const endTime = course.endTime?.trim() || last?.endTime?.trim();
      const from = clock(startTime);
      const to = clock(endTime);
      if (from === null || to === null || to <= from || !startTime) continue;

      const day = addDays(monday, (activeWeek - 1) * 7 + course.weekday - 1);
      const iso = toIsoDate(day);
      if (iso < schedule.startDate || iso > schedule.endDate) continue;

      buckets[course.weekday - 1].push({
        startMin: from,
        course: {
          id: course.id,
          name: course.name,
          startTime,
          classroom: course.classroom,
          color: course.color,
        },
      });
    }
  }

  return WEEK_DAY_LABELS.map((dayLabel, idx) => {
    const weekday = idx + 1;
    const courses = buckets[idx]
      .sort(
        (a, b) =>
          a.startMin - b.startMin || a.course.name.localeCompare(b.course.name),
      )
      .map((entry) => entry.course);
    return {
      weekday,
      dayLabel,
      isToday: weekday === todayWeekday,
      courses,
    };
  });
}

export function widgetDayLabel(start: number, now = new Date()): string {
  const date = new Date(start);
  if (toIsoDate(date) === toIsoDate(now)) return "今天";
  if (toIsoDate(date) === toIsoDate(addDays(now, 1))) return "明天";
  return `${date.getMonth() + 1}/${date.getDate()} 周${"日一二三四五六"[date.getDay()]}`;
}

/** 组件右上角的日期信息：11.4 第8周 周三（不在学期内或紧凑尺寸时可省略周次） */
export function widgetMeta(
  schedule: Schedule | undefined,
  now = new Date(),
  compact = false,
): string {
  const weekday = `周${"日一二三四五六"[now.getDay()]}`;
  const dateLabel = `${now.getMonth() + 1}.${now.getDate()}`;
  if (!schedule || compact) return `${dateLabel} ${weekday}`;
  const monday = mondayOf(parseIsoDate(schedule.startDate));
  if (!Number.isFinite(monday.getTime())) return `${dateLabel} ${weekday}`;
  const diffDays = Math.floor(
    (Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) -
      Date.UTC(monday.getFullYear(), monday.getMonth(), monday.getDate())) /
      86400000,
  );
  const week = Math.floor(diffDays / 7) + 1;
  if (week < 1 || week > schedule.totalWeeks) return `${dateLabel} ${weekday}`;
  return `${dateLabel} 第${week}周 ${weekday}`;
}

export interface WidgetThemeColors {
  color: string;
  bgDark: string;
  bgDarkEnd: string;
  borderDark: string;
  brandDark: string;
  bgLight: string;
  bgLightEnd: string;
  borderLight: string;
  brandLight: string;
  porcelainDark: string;
  porcelainDarkEnd: string;
  porcelainLight: string;
  porcelainLightEnd: string;
}

export function buildWidgetThemeColors(
  primaryColor: string,
  colorStyle: ColorStyle = "vivid",
): WidgetThemeColors {
  const light = generatePrismColorScheme({
    seedColor: primaryColor,
    brightness: "light",
    style: colorStyle,
  });
  const dark = generatePrismColorScheme({
    seedColor: primaryColor,
    brightness: "dark",
    style: colorStyle,
  });
  return {
    color: light.primary,
    bgDark: dark.surfaceContainer,
    bgDarkEnd: dark.surfaceContainerLow,
    borderDark: shiftColorTone(dark.primary, -8),
    brandDark: dark.primary,
    bgLight: light.surfaceContainerLow,
    bgLightEnd: light.primaryContainer,
    borderLight: light.primary,
    brandLight: light.primary,
    porcelainDark: dark.surfaceContainerHigh,
    porcelainDarkEnd: dark.surfaceContainer,
    porcelainLight: light.surfaceBright,
    porcelainLightEnd: light.surfaceContainerLow,
  };
}

export interface ResolvedWidgetColors {
  background: string;
  backgroundEnd: string;
  border: string;
  brand: string;
  ink: string;
  muted: string;
  weekdayHighlight: string;
  emptyKaomoji: string;
}

export const WIDGET_COURSE_DEEP: Record<CourseColor, string> = {
  sky: "#0284C7",
  violet: "#7C3AED",
  emerald: "#059669",
  amber: "#B45309",
  rose: "#E11D48",
  cyan: "#0891B2",
};

const SOLID_TO_DEEP: Record<string, string> = {
  "#38BDF8": WIDGET_COURSE_DEEP.sky,
  "#A78BFA": WIDGET_COURSE_DEEP.violet,
  "#34D399": WIDGET_COURSE_DEEP.emerald,
  "#FBBF24": WIDGET_COURSE_DEEP.amber,
  "#FB7185": WIDGET_COURSE_DEEP.rose,
  "#22D3EE": WIDGET_COURSE_DEEP.cyan,
};

export interface WidgetRowSkin {
  radius: number;
  baseColor: string;
  tintColors: readonly [string, string];
  highlightColors: readonly string[] | null;
  borderColor: string;
  borderWidth: number;
  solidRow: boolean;
  deepHex: string;
  bar: {
    width: number;
    height: number | null;
    radius: number;
    colors: readonly [string, string];
  };
  badge: {
    bg: string;
    border: string | null;
    radius: number;
  };
}

/** 外层底板右上角径向柔光颜色（flat 不叠加，返回 null） */
export function widgetGlowColor(
  style: LegacyWidgetSurfaceStyle,
  brand: string,
  dark: boolean,
): string | null {
  const normalized = resolveWidgetSurfaceStyle(style);
  if (normalized === "flat") return null;
  if (normalized === "glass") return rgba(brand, dark ? 0.2 : 0.25);
  if (normalized === "prism") return rgba(brand, dark ? 0.16 : 0.2);
  return rgba(brand, dark ? 0.1 : 0.12);
}

/** 根据 4 种质感、课程主色、深浅与高亮态生成课程行预览皮肤（与原生 XML/Kotlin 严格对齐） */
export function widgetRowSkin(
  style: LegacyWidgetSurfaceStyle,
  solidHex: string,
  dark: boolean,
  highlight: boolean,
): WidgetRowSkin {
  const normalized = resolveWidgetSurfaceStyle(style);
  const deepHex =
    SOLID_TO_DEEP[solidHex.toUpperCase()] ?? shiftColorTone(solidHex, -18);

  if (normalized === "prism") {
    return {
      radius: 14,
      baseColor: highlight
        ? rgba("#FFFFFF", dark ? 0.12 : 0.65)
        : rgba("#FFFFFF", dark ? 0.08 : 0.55),
      tintColors: [
        rgba(solidHex, highlight ? (dark ? 0.25 : 0.22) : dark ? 0.15 : 0.12),
        rgba(solidHex, highlight ? (dark ? 0.04 : 0.03) : 0),
      ],
      highlightColors: [
        rgba("#FFFFFF", dark ? 0.1 : 0.35),
        "rgba(255,255,255,0)",
      ],
      borderColor: highlight
        ? rgba(solidHex, dark ? 0.5 : 0.4)
        : rgba("#FFFFFF", dark ? 0.16 : 0.8),
      borderWidth: 1,
      solidRow: false,
      deepHex,
      bar: { width: 3, height: null, radius: 2, colors: [solidHex, solidHex] },
      badge: {
        bg: rgba("#FFFFFF", dark ? 0.12 : 0.65),
        border: rgba(solidHex, 0.25),
        radius: 8,
      },
    };
  }

  if (normalized === "glass") {
    return {
      radius: 18,
      baseColor: "transparent",
      tintColors: [
        rgba(solidHex, highlight ? (dark ? 0.35 : 0.3) : dark ? 0.25 : 0.2),
        rgba(solidHex, highlight ? (dark ? 0.2 : 0.15) : dark ? 0.14 : 0.1),
      ],
      highlightColors: [
        rgba("#FFFFFF", dark ? 0.2 : 0.6),
        rgba("#FFFFFF", dark ? 0.02 : 0.08),
        "rgba(255,255,255,0)",
      ],
      borderColor: highlight
        ? dark
          ? rgba(solidHex, 0.6)
          : "#FFFFFF"
        : rgba("#FFFFFF", dark ? 0.3 : 0.9),
      borderWidth: 1.5,
      solidRow: false,
      deepHex,
      bar: { width: 6, height: 16, radius: 3, colors: [solidHex, solidHex] },
      badge: {
        bg: rgba(solidHex, 0.25),
        border: rgba("#FFFFFF", dark ? 0.2 : 0.8),
        radius: 10,
      },
    };
  }

  if (normalized === "frosted") {
    return {
      radius: 16,
      baseColor: dark ? rgba("#2A3140", 0.85) : rgba("#FFFFFF", 0.92),
      tintColors: [
        rgba(solidHex, highlight ? (dark ? 0.3 : 0.28) : dark ? 0.2 : 0.18),
        rgba(solidHex, highlight ? (dark ? 0.06 : 0.05) : 0),
      ],
      highlightColors: null,
      borderColor: highlight
        ? rgba("#FFFFFF", dark ? 0.2 : 1)
        : rgba("#FFFFFF", dark ? 0.12 : 0.7),
      borderWidth: 2,
      solidRow: false,
      deepHex,
      bar: {
        width: 5,
        height: null,
        radius: 3,
        colors: [solidHex, rgba(solidHex, 0.5)],
      },
      badge: {
        bg: rgba("#FFFFFF", dark ? 0.2 : 0.95),
        border: null,
        radius: 8,
      },
    };
  }

  // flat：纯色无渐变无描边，高亮行采用课程深色实底 + 白字
  const solidRow = highlight;
  const flatBg = solidRow ? deepHex : rgba(solidHex, dark ? 0.16 : 0.12);
  return {
    radius: 14,
    baseColor: flatBg,
    tintColors: [flatBg, flatBg],
    highlightColors: null,
    borderColor: "transparent",
    borderWidth: 0,
    solidRow,
    deepHex,
    bar: {
      width: 3.5,
      height: null,
      radius: 4,
      colors: solidRow
        ? ["rgba(255,255,255,0.74)", "rgba(255,255,255,0.74)"]
        : [solidHex, solidHex],
    },
    badge: {
      bg: solidRow
        ? "rgba(255,255,255,0.20)"
        : rgba(solidHex, dark ? 0.19 : 0.14),
      border: null,
      radius: 8,
    },
  };
}

/** 根据深浅模式与 4 种卡片质感取小组件主题色对应的完整配色（与原生 XML/Canvas 同步） */
export function widgetAccentColors(
  accent: string | undefined,
  theme: WidgetTheme,
  systemDark = true,
  style: LegacyWidgetSurfaceStyle = "prism",
  themeColors?: WidgetThemeColors,
): ResolvedWidgetColors {
  const normalizedStyle = resolveWidgetSurfaceStyle(style);
  const palette: WidgetAccentPalette | WidgetThemeColors =
    accent === "theme"
      ? (themeColors ?? buildWidgetThemeColors("#007AFF"))
      : widgetAccent(accent);
  const dark = theme === "dark" || (theme === "system" && systemDark);
  const ink = dark ? "#F8FAFC" : "#172033";
  const muted = dark ? "#9EB0C9" : "#64748B";
  const brand = dark ? palette.brandDark : palette.brandLight;
  const emptyKaomoji = dark ? "#94A3B8" : "#7B879B";

  if (normalizedStyle === "prism") {
    return dark
      ? {
          background: hexToRgba(palette.porcelainDark, 0.72),
          backgroundEnd: hexToRgba(palette.bgDark, 0.78),
          border: rgba("#FFFFFF", 0.24),
          brand,
          ink,
          muted,
          weekdayHighlight: brand,
          emptyKaomoji,
        }
      : {
          background: rgba("#FFFFFF", 0.68),
          backgroundEnd: hexToRgba(palette.porcelainLight, 0.74),
          border: rgba("#FFFFFF", 0.88),
          brand,
          ink,
          muted,
          weekdayHighlight: brand,
          emptyKaomoji,
        };
  }

  if (normalizedStyle === "glass") {
    return dark
      ? {
          background: hexToRgba(palette.bgDark, 0.68),
          backgroundEnd: hexToRgba(palette.bgDarkEnd, 0.78),
          border: hexToRgba(palette.borderDark, 0.72),
          brand,
          ink,
          muted,
          weekdayHighlight: brand,
          emptyKaomoji,
        }
      : {
          background: hexToRgba(palette.bgLight, 0.76),
          backgroundEnd: hexToRgba(palette.bgLightEnd, 0.82),
          border: rgba("#FFFFFF", 0.92),
          brand,
          ink,
          muted,
          weekdayHighlight: brand,
          emptyKaomoji,
        };
  }

  if (normalizedStyle === "frosted") {
    return dark
      ? {
          background: hexToRgba(palette.porcelainDark, 0.92),
          backgroundEnd: hexToRgba(palette.bgDark, 0.94),
          border: hexToRgba(palette.borderDark, 0.48),
          brand,
          ink,
          muted,
          weekdayHighlight: brand,
          emptyKaomoji,
        }
      : {
          background: hexToRgba(palette.porcelainLight, 0.92),
          backgroundEnd: hexToRgba(palette.porcelainLightEnd, 0.94),
          border: hexToRgba(palette.borderLight, 0.62),
          brand,
          ink,
          muted,
          weekdayHighlight: brand,
          emptyKaomoji,
        };
  }

  // flat：纯色简洁清晰（100% 不透明实色）
  return dark
    ? {
        background: palette.bgDark,
        backgroundEnd: palette.bgDarkEnd,
        border: palette.borderDark,
        brand,
        ink,
        muted,
        weekdayHighlight: brand,
        emptyKaomoji,
      }
    : {
        background: palette.bgLight,
        backgroundEnd: palette.bgLightEnd,
        border: palette.borderLight,
        brand,
        ink,
        muted,
        weekdayHighlight: brand,
        emptyKaomoji,
      };
}
