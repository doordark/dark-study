import { create, type StateCreator } from "zustand";
import { persist } from "zustand/middleware";
import {
  normalizeCourseTasks,
  normalizeTaskDraft,
  type CourseTask,
  type CourseTaskDraft,
} from "@/utils/courseTasks";

import { DEFAULT_GRADE_RULES, DEFAULT_GRADE_TYPES, DEFAULT_GRADE_YEARS, SAMPLE_SCHEDULE } from "@/constants/sample";
import type {
  Course,
  GpaScaleId,
  GradeRecord,
  GradeRule,
  GradeType,
  GradeYear,
  MergeReport,
  Period,
  PeriodPreset,
  Schedule,
  SemesterKind,
} from "@/types";
import {
  addDays,
  findConflicts,
  getCourseTime,
  mapWeeks,
  mondayOf,
  parseIsoDate,
  periodAtTime,
  periodEndingAtTime,
  resolveSemester,
  timeToMinutes,
  toIsoDate,
  weeksFromDates,
} from "@/utils/time";
import { coordinatedJSONStorage } from "@/utils/storage";
import {
  deriveGpa,
  gradeDuplicateKey,
  normalizeGradeInput,
} from "@/utils/grades";

import { editCourseWeeks, normalizeCoursePatch, sameCourseIdentity, validatePeriods } from "@/utils/courseEditing";

const uid = () =>
  `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/**
 * 保证课程 id 唯一且非空。
 * AI 识别产出的课程 id 为空串，直接入库会让列表 key 全部重复
 * （React 每次渲染都报 key 错误，且编辑/冲突标记会错乱），入库前统一补齐。
 */
const rekeyCourses = (courses: Course[]): Course[] => {
  const seen = new Set<string>();
  return courses.map((c) => {
    const id = c.id && !seen.has(c.id) ? c.id : uid();
    seen.add(id);
    return id === c.id ? c : { ...c, id };
  });
};

/** 同一门课的共享字段：改动需同步到该课的全部上课时间记录 */
const SHARED_FIELDS = [
  "name",
  "teacher",
  "classroom",
  "color",
  "credits",
  "note",
] as const;

/** 从 patch 中挑出共享字段（时间字段 weekday/节次/周次 不同步，仅改本条；显式清空如 credits: undefined 也会同步） */
const pickShared = (patch: Partial<Course>): Partial<Course> => {
  const out: Partial<Course> = {};
  for (const k of SHARED_FIELDS) {
    if (Object.hasOwn(patch, k)) {
      (out as Record<string, unknown>)[k] = patch[k];
    }
  }
  return out;
};

/** 只更新当前选中课表 */
const mapActive = (
  s: AppState,
  fn: (schedule: Schedule) => Schedule,
): Partial<AppState> => ({
  schedules: s.schedules.map((x) => (x.id === s.activeScheduleId ? fn(x) : x)),
});

function minsToClock(total: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, total));
  return `${String(Math.floor(clamped / 60)).padStart(2, "0")}:${String(clamped % 60).padStart(2, "0")}`;
}

/** 若导入课程或兼容场景需要更多节次，沿最后一节规律自动顺延补齐，不覆盖原有自定义作息 */
export function extendPeriodsToCount(
  periods: Period[],
  targetCount: number,
): Period[] {
  const base = periods.map((p, idx) => ({ ...p, index: idx + 1 }));
  if (targetCount <= base.length) return base;
  const out = [...base];
  while (out.length < targetCount) {
    const last = out[out.length - 1];
    let startMin = 8 * 60;
    let duration = 45;
    if (last && /^\d{1,2}:\d{2}$/.test(last.startTime) && /^\d{1,2}:\d{2}$/.test(last.endTime)) {
      const s = timeToMinutes(last.startTime);
      const e = timeToMinutes(last.endTime);
      duration = Math.max(30, Math.min(90, e - s || 45));
      startMin = Math.min(23 * 60 + 58 - 1, e + 10);
    }
    const endMin = Math.min(23 * 60 + 59, startMin + duration);
    const safeStart = endMin > startMin ? startMin : Math.max(0, endMin - 1);
    const idx = out.length + 1;
    out.push({
      index: idx,
      label: `第${idx}节`,
      startTime: minsToClock(safeStart),
      endTime: minsToClock(endMin),
    });
  }
  return out;
}

function periodsMatch(a: Period[], b: Period[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (
      a[i].index !== b[i].index ||
      a[i].startTime !== b[i].startTime ||
      a[i].endTime !== b[i].endTime
    ) {
      return false;
    }
  }
  return true;
}

const DEFAULT_PERIOD_PRESET_ID = "default-periods";

function clonePeriods(periods: readonly Period[]): Period[] {
  return periods.map((p, idx) => ({
    index: idx + 1,
    label: p.label?.trim() || `第${idx + 1}节`,
    startTime: p.startTime,
    endTime: p.endTime,
  }));
}

function buildDefaultPeriodPresets(
  schedules: readonly Schedule[],
  existingPresets?: readonly PeriodPreset[],
  existingDefaultId?: string,
): {
  periodPresets: PeriodPreset[];
  defaultPeriodPresetId: string;
  schedules: Schedule[];
} {
  const presets: PeriodPreset[] = Array.isArray(existingPresets)
    ? existingPresets
        .filter(
          (p) =>
            p &&
            typeof p.id === "string" &&
            p.id.trim() &&
            typeof p.name === "string" &&
            Array.isArray(p.periods) &&
            p.periods.length > 0,
        )
        .map((p) => ({
          id: p.id,
          name: p.name.trim() || "未命名作息",
          periods: clonePeriods(p.periods),
        }))
    : [];

  if (!presets.length) {
    const first = schedules[0]?.periods ?? SAMPLE_SCHEDULE.periods;
    presets.push({
      id: DEFAULT_PERIOD_PRESET_ID,
      name: "默认作息",
      periods: clonePeriods(first),
    });
  }

  const nextSchedules = schedules.map((sched) => {
    const matched =
      (sched.periodPresetId &&
        presets.find((p) => p.id === sched.periodPresetId)) ||
      presets.find((p) => periodsMatch(p.periods, sched.periods));
    if (matched) {
      return sched.periodPresetId === matched.id
        ? sched
        : { ...sched, periodPresetId: matched.id };
    }
    const presetId = `pp-${sched.id}`;
    presets.push({
      id: presetId,
      name: `${sched.name || "课表"}作息`,
      periods: clonePeriods(
        sched.periods.length ? sched.periods : presets[0].periods,
      ),
    });
    return { ...sched, periodPresetId: presetId };
  });

  const defaultId =
    existingDefaultId && presets.some((p) => p.id === existingDefaultId)
      ? existingDefaultId
      : presets[0].id;

  return {
    periodPresets: presets,
    defaultPeriodPresetId: defaultId,
    schedules: nextSchedules,
  };
}

function applyPeriodsToSchedule(
  sched: Schedule,
  periods: Period[],
  presetId?: string,
): { next?: Schedule; error?: string } {
  const err = validatePeriods(periods, sched.courses);
  if (err) return { error: `${sched.name}（${err}）` };
  try {
    const candidate: Schedule = {
      ...sched,
      periods: clonePeriods(periods),
      ...(presetId ? { periodPresetId: presetId } : {}),
    };
    const remapped = sched.courses.map((c) =>
      c.startTime || c.endTime
        ? { ...c, ...normalizeCoursePatch(c, {}, candidate) }
        : c,
    );
    return { next: { ...candidate, courses: remapped } };
  } catch (cause) {
    return {
      error: `${sched.name}（${cause instanceof Error ? cause.message : "时间范围不兼容"}）`,
    };
  }
}

/**
 * 融合计划（纯计算）：把 src 的课程换算进 dst 的作息节次与周数，
 * 同作息直接保节次避免时刻换算错位；异作息按真实时刻映射、周数按真实日期对齐，合并后全量冲突检测。
 */
function planMerge(
  dst: Schedule,
  src: Schedule,
): { merged: Course[]; periods: Period[]; report: MergeReport } {
  let skipped = 0;
  const added: Course[] = [];
  const sameBells = periodsMatch(dst.periods, src.periods);
  let maxNeededPeriod = dst.periods.length;

  for (const c of src.courses) {
    let startP: number | null;
    let endP: number | null;
    if (sameBells && !c.startTime && !c.endTime) {
      startP = Math.max(1, c.startPeriod);
      endP = Math.max(startP, c.endPeriod);
      if (endP > maxNeededPeriod) maxNeededPeriod = endP;
    } else {
      // 时间换算：源节次的真实时刻 -> 目标作息的节次
      const { startTime, endTime } = getCourseTime(
        src.periods,
        c.startPeriod,
        c.endPeriod,
        c,
      );
      startP = periodAtTime(dst.periods, startTime);
      endP = periodEndingAtTime(dst.periods, endTime);
    }
    if (startP == null || endP == null) {
      skipped++;
      continue;
    }
    // 周数换算：开学日期相同时直接沿用，否则按真实日期对齐
    const weeks =
      src.startDate === dst.startDate
        ? [
            ...new Set(c.weeks.filter((w) => w >= 1 && w <= dst.totalWeeks)),
          ].sort((a, b) => a - b)
        : mapWeeks(
            c.weeks,
            c.weekday,
            src.startDate,
            dst.startDate,
            dst.totalWeeks,
          );
    if (!weeks.length) {
      skipped++;
      continue;
    }
    added.push({
      ...c,
      id: uid(),
      startPeriod: startP,
      endPeriod: Math.max(startP, endP),
      weeks,
    });
  }

  const nextPeriods = extendPeriodsToCount(dst.periods, maxNeededPeriod);
  // 冲突检测（合并后的全量课程）
  const merged = [...dst.courses, ...added];
  const conflictMap = findConflicts(merged, undefined, nextPeriods);
  const pairs = new Set<string>();
  for (const [id, names] of conflictMap) {
    const me = merged.find((x) => x.id === id);
    if (!me) continue;
    for (const n of names) pairs.add([me.name, n].sort().join(" × "));
  }

  return {
    merged,
    periods: nextPeriods,
    report: { added: added.length, skipped, conflicts: [...pairs] },
  };
}

export type ScheduleMetaPatch = Partial<
  Pick<Schedule, "name" | "kind" | "startDate" | "endDate">
>;

interface AppState {
  /** 全部课表（如 "大二下"、"大三上"），可自由命名、切换 */
  schedules: Schedule[];
  /** 课程作业、考试与复习待办 */
  courseTasks: CourseTask[];
  /** 当前选中的课表 id */
  activeScheduleId: string;
  /** 多套命名作息时间表方案 */
  periodPresets: PeriodPreset[];
  /** 所有学期默认作息方案 id */
  defaultPeriodPresetId: string;
  grades: GradeRecord[];
  /** 学年分组（如「大一」「大二」），可自由命名、删除，内部再分上 / 下 / 短 */
  gradeYears: GradeYear[];
  /** 当前选中的学年 id（导入成绩时作为默认归属学年） */
  activeGradeYearId: string;
  /** 课程类型（必修 / 选修 / 通识选修 / 自定义） */
  gradeTypes: GradeType[];
  /** 成绩计算规则（如「保研绩点」） */
  gradeRules: GradeRule[];
  /** 当前使用的计算规则 */
  activeGradeRuleId: string;
  /** 当前浏览的学期（总成绩页不写入，导入成绩时作为归属学期） */
  activeGradeSemester: SemesterKind;

  /* ---------------- 课表管理 ---------------- */
  setActiveSchedule: (id: string) => void;
  /** 新建课表（复制当前作息，课程为空），并切换为当前 */
  addSchedule: (name: string) => void;
  /** 复制指定课表（保留作息、学期日期和全部课程，自动生成新课程 ID），并切换为当前 */
  duplicateSchedule: (id: string) => string | null;
  /** 仅清空当前课表的全部课程，保留作息、学期与其他课表/成绩 */
  clearActiveCourses: () => void;
  /** 整表替换当前课表的课程列表（用于节假日调休与一键撤销） */
  replaceActiveCourses: (courses: Course[]) => void;
  removeSchedule: (id: string) => void;
  moveSchedule: (id: string, targetId: string) => void;
  /** 更新课表信息（命名 / 开学、放假日期），日期变更后自动重算总周数 */
  updateScheduleMeta: (id: string, patch: ScheduleMetaPatch) => void;
  /** 将当前课表的作息时间同步到所有课表（校验无法兼容的课表将被跳过并返回结果） */
  applyPeriodsToAllSchedules: () => { updated: number; skipped: string[] };
  /**
   * 把另一份课表（id 或名称）合并进当前课表：
   * 课程时间按真实时刻换算到当前作息，周数按真实日期换算，冲突在报告中列出。
   */
  mergeSchedule: (sourceIdOrName: string) => MergeReport;
  /**
   * 把识别出的课表融合进当前课表（时间/周数换算同 mergeSchedule）。
   * opts.dryRun 为 true 时只做冲突预检，不写库。
   */
  mergeIncoming: (
    incoming: Schedule,
    opts?: { dryRun?: boolean },
  ) => MergeReport;

  /* ---------------- 当前课表内容 ---------------- */
  /** 应用识别出的课表（替换当前课表的课程，默认保留自定义作息与学期日期；课程节次超出时自动补齐末节） */
  importSchedule: (schedule: Schedule, opts?: { replacePeriods?: boolean }) => void;
  /** 把识别出的课表存为一份新课表，并切换为当前 */
  addScheduleWithData: (incoming: Schedule) => string;
  addCourse: (course: Omit<Course, "id">) => string;
  updateCourse: (id: string, patch: Partial<Course>, targetWeeks?: number[]) => void;
  removeCourse: (id: string) => void;
  /** 删除当前记录的指定周次，省略周次时删除整条记录；保留同课程其他时段 */
  removeCourseOnce: (id: string, targetWeeks?: number[]) => void;
  setPeriods: (periods: Schedule["periods"]) => void;
  /** 新建命名作息时间表方案，返回方案 id */
  addPeriodPreset: (name: string, periods?: Period[]) => string;
  /** 重命名作息时间表方案 */
  renamePeriodPreset: (id: string, name: string) => void;
  /** 删除作息时间表方案（至少保留 1 套） */
  removePeriodPreset: (id: string) => void;
  /** 更新指定作息方案的节次，并立即同步到「所有学期」或指定课表 */
  updatePeriodPreset: (
    id: string,
    periods: Period[],
    scope?: "all" | string,
  ) => { updated: number; skipped: string[] };
  /** 将指定作息方案应用到「所有学期」（同步为默认并应用全部兼容课表）或指定课表 */
  applyPeriodPreset: (
    presetId: string,
    scope: "all" | string,
  ) => { updated: number; skipped: string[] };

  /* ---------------- 课程作业与考试待办 ---------------- */
  addCourseTask: (draft: CourseTaskDraft) => string;
  updateCourseTask: (id: string, patch: Partial<CourseTaskDraft>) => void;
  toggleCourseTask: (id: string) => void;
  removeCourseTask: (id: string) => void;
  clearCompletedCourseTasks: () => void;

  /* ---------------- 成绩与绩点 ---------------- */
  addGrade: (grade: Omit<GradeRecord, "id">) => string;
  /** 批量入库成绩，支持去重跳过或覆盖已有同名记录 */
  upsertGrades: (
    items: Omit<GradeRecord, "id">[],
    mode?: "append" | "skipDuplicates" | "overwriteDuplicates",
  ) => { added: number; updated: number; skipped: number };
  /** 按指定绩点制重算所有可由原始分数换算的成绩绩点 */
  recalculateGradesGpa: (scale: GpaScaleId) => number;
  updateGrade: (id: string, patch: Partial<GradeRecord>) => void;
  removeGrade: (id: string) => void;
  /** 批量删除成绩（勾选删除 / 清空学期） */
  removeGrades: (ids: string[]) => void;
  /** 新建学年并切换为当前，返回学年 id */
  addGradeYear: (name: string) => string;
  /** 重命名学年 */
  updateGradeYear: (id: string, name: string) => void;
  /** 删除学年：该学年下的成绩一并移除，至少保留一个学年 */
  removeGradeYear: (id: string) => void;
  setActiveGradeYear: (id: string) => void;
  /** 添加课程类型，返回类型 id（同名的直接复用） */
  addGradeType: (name: string) => string;
  /** 删除课程类型：相关成绩归入剩余的第一个类型，并从规则排除项中移除 */
  removeGradeType: (id: string) => void;
  /** 新建计算规则并切换为当前，返回规则 id */
  addGradeRule: (name: string) => string;
  updateGradeRule: (id: string, patch: Partial<GradeRule>) => void;
  removeGradeRule: (id: string) => void;
  setActiveGradeRule: (id: string) => void;
  setActiveGradeSemester: (semester: SemesterKind) => void;
  resetToSample: () => void;
}

export const createAppState: StateCreator<AppState> = (set, get) => ({
      schedules: [{ ...SAMPLE_SCHEDULE, periodPresetId: DEFAULT_PERIOD_PRESET_ID }],
      courseTasks: [],
      activeScheduleId: SAMPLE_SCHEDULE.id,
      periodPresets: [
        {
          id: DEFAULT_PERIOD_PRESET_ID,
          name: "默认作息",
          periods: clonePeriods(SAMPLE_SCHEDULE.periods),
        },
      ],
      defaultPeriodPresetId: DEFAULT_PERIOD_PRESET_ID,
      grades: [],
      gradeYears: DEFAULT_GRADE_YEARS.map((y) => ({ ...y })),
      activeGradeYearId: DEFAULT_GRADE_YEARS[0].id,
      gradeTypes: DEFAULT_GRADE_TYPES,
      gradeRules: DEFAULT_GRADE_RULES,
      activeGradeRuleId: DEFAULT_GRADE_RULES[0].id,
      activeGradeSemester: resolveSemester().kind,

      setActiveSchedule: (id) => set({ activeScheduleId: id }),

      moveSchedule: (id, targetId) => {
        const { schedules } = get();
        const from = schedules.findIndex((schedule) => schedule.id === id);
        const to = schedules.findIndex((schedule) => schedule.id === targetId);
        if (from < 0 || to < 0 || from === to) return;

        const ordered = schedules.slice();
        const [schedule] = ordered.splice(from, 1);
        ordered.splice(to, 0, schedule);
        set({ schedules: ordered });
      },

      addSchedule: (name) =>
        set((s) => {
          const cur =
            s.schedules.find((x) => x.id === s.activeScheduleId) ??
            s.schedules[0];
          const defaultPreset =
            s.periodPresets.find((p) => p.id === s.defaultPeriodPresetId) ??
            s.periodPresets[0];
          const sem = resolveSemester();
          const id = uid();
          return {
            schedules: [
              ...s.schedules,
              {
                id,
                name,
                kind: sem.kind,
                startDate: sem.startDate,
                endDate: sem.endDate,
                totalWeeks: sem.totalWeeks,
                periodPresetId: defaultPreset?.id ?? cur.periodPresetId,
                periods: clonePeriods(defaultPreset?.periods ?? cur.periods),
                courses: [],
              },
            ],
            activeScheduleId: id,
          };
        }),

      duplicateSchedule: (sourceId) => {
        const state = get();
        const src = state.schedules.find((x) => x.id === sourceId);
        if (!src) return null;
        const id = uid();
        const existingNames = new Set(state.schedules.map((x) => x.name));
        let copyName = `${src.name} 副本`;
        let suffix = 2;
        while (existingNames.has(copyName)) {
          copyName = `${src.name} 副本 ${suffix++}`;
        }
        set((s) => ({
          schedules: [
            ...s.schedules,
            {
              ...src,
              id,
              name: copyName,
              periods: src.periods.map((p) => ({ ...p })),
              courses: src.courses.map((c) => ({
                ...c,
                id: uid(),
                weeks: [...c.weeks],
              })),
            },
          ],
          activeScheduleId: id,
        }));
        return id;
      },

      clearActiveCourses: () =>
        set((s) => mapActive(s, (cur) => ({ ...cur, courses: [] }))),

      replaceActiveCourses: (courses) =>
        set((s) =>
          mapActive(s, (cur) => {
            const nextCourses = rekeyCourses(courses);
            const maxPeriod = nextCourses.reduce(
              (max, c) => Math.max(max, c.endPeriod),
              cur.periods.length,
            );
            return {
              ...cur,
              courses: nextCourses,
              periods: extendPeriodsToCount(cur.periods, maxPeriod),
            };
          }),
        ),

      applyPeriodsToAllSchedules: () => {
        const state = get();
        const active =
          state.schedules.find((x) => x.id === state.activeScheduleId) ??
          state.schedules[0];
        if (!active) return { updated: 0, skipped: [] };
        let updated = 0;
        const skipped: string[] = [];
        const nextSchedules = state.schedules.map((sched) => {
          if (sched.id === active.id) return sched;
          const err = validatePeriods(active.periods, sched.courses);
          if (err) {
            skipped.push(`${sched.name}（${err}）`);
            return sched;
          }
          try {
            const candidate = {
              ...sched,
              periods: active.periods.map((p) => ({ ...p })),
            };
            const remapped = sched.courses.map((c) =>
              c.startTime || c.endTime
                ? { ...c, ...normalizeCoursePatch(c, {}, candidate) }
                : c,
            );
            updated++;
            return { ...candidate, courses: remapped };
          } catch (cause) {
            skipped.push(
              `${sched.name}（${cause instanceof Error ? cause.message : "时间范围不兼容"}）`,
            );
            return sched;
          }
        });
        if (updated > 0) set({ schedules: nextSchedules });
        return { updated, skipped };
      },

      removeSchedule: (id) =>
        set((s) => {
          // 至少保留一份课表
          if (s.schedules.length <= 1) return {};
          const schedules = s.schedules.filter((x) => x.id !== id);
          return {
            schedules,
            activeScheduleId:
              s.activeScheduleId === id ? schedules[0].id : s.activeScheduleId,
          };
        }),

      updateScheduleMeta: (id, patch) =>
        set((s) => ({
          schedules: s.schedules.map((x) => {
            if (x.id !== id) return x;
            // 开学日期自动吸附到所在周的周一
            const startDate = patch.startDate
              ? toIsoDate(mondayOf(parseIsoDate(patch.startDate)))
              : x.startDate;
            let endDate = patch.endDate ?? x.endDate;
            // 放假必须晚于开学，至少留一周
            if (parseIsoDate(endDate) <= parseIsoDate(startDate)) {
              endDate = toIsoDate(addDays(parseIsoDate(startDate), 6));
            }
            return {
              ...x,
              ...patch,
              startDate,
              endDate,
              totalWeeks: weeksFromDates(startDate, endDate),
            };
          }),
        })),

      mergeSchedule: (sourceIdOrName) => {
        const s = get();
        const src = s.schedules.find(
          (x) => x.id === sourceIdOrName || x.name === sourceIdOrName,
        );
        const dst =
          s.schedules.find((x) => x.id === s.activeScheduleId) ??
          s.schedules[0];
        const empty: MergeReport = { added: 0, skipped: 0, conflicts: [] };
        if (!src || !dst || src.id === dst.id) return empty;

        const { merged, periods, report } = planMerge(dst, src);
        set({
          schedules: s.schedules.map((x) =>
            x.id === dst.id ? { ...x, courses: merged, periods } : x,
          ),
        });
        return report;
      },

      mergeIncoming: (incoming, opts) => {
        const s = get();
        const dst =
          s.schedules.find((x) => x.id === s.activeScheduleId) ??
          s.schedules[0];
        const empty: MergeReport = { added: 0, skipped: 0, conflicts: [] };
        if (!dst || !incoming?.courses?.length) return empty;

        const { merged, periods, report } = planMerge(dst, incoming);
        if (!opts?.dryRun) {
          set({
            schedules: s.schedules.map((x) =>
              x.id === dst.id ? { ...x, courses: merged, periods } : x,
            ),
          });
        }
        return report;
      },

      importSchedule: (incoming, opts) =>
        set((s) =>
          mapActive(s, (cur) => {
            const courses = rekeyCourses(incoming.courses);
            const basePeriods =
              opts?.replacePeriods && incoming.periods.length
                ? incoming.periods
                : cur.periods;
            const maxPeriod = courses.reduce(
              (max, c) => Math.max(max, c.endPeriod),
              basePeriods.length,
            );
            return {
              ...cur,
              courses,
              periods: extendPeriodsToCount(basePeriods, maxPeriod),
            };
          }),
        ),

      addScheduleWithData: (incoming) => {
        const id = uid();
        set((s) => {
          const cur =
            s.schedules.find((x) => x.id === s.activeScheduleId) ??
            s.schedules[0];
          const courses = rekeyCourses(incoming.courses);
          const basePeriods = incoming.periods.length
            ? incoming.periods
            : cur.periods;
          const maxPeriod = courses.reduce(
            (max, c) => Math.max(max, c.endPeriod),
            basePeriods.length,
          );
          return {
            schedules: [
              ...s.schedules,
              {
                ...incoming,
                id,
                periods: extendPeriodsToCount(basePeriods, maxPeriod),
                courses,
                name:
                  incoming.name?.trim() || `导入课表 ${s.schedules.length + 1}`,
              },
            ],
            activeScheduleId: id,
          };
        });
        return id;
      },

      addCourse: (course) => {
        const id = uid();
        set((s) =>
          mapActive(s, (cur) => ({
            ...cur,
            courses: [...cur.courses, { ...course, ...normalizeCoursePatch({ ...course, id }, course, cur), id }],
          })),
        );
        return id;
      },

      updateCourse: (id, patch, targetWeeks) =>
        set((s) =>
          mapActive(s, (cur) => {
            const target = cur.courses.find((c) => c.id === id);
            if (!target) throw new Error("课程已不存在，请重新打开编辑");
            patch = normalizeCoursePatch(target, patch, cur, true);
            if (targetWeeks) return { ...cur, courses: editCourseWeeks(cur.courses, id, patch, targetWeeks, uid()) };
            // 共享字段（名称/教师/教室/颜色/学分/备注）同步到同一门课的
            // 全部上课时间记录，保证日视图/周视图/AI 修改看到同一份数据；
            // 时间字段（星期/节次/周次）只改本条记录
            const shared = pickShared(patch);
            return {
              ...cur,
              courses: cur.courses.map((c) => {
                if (c.id === id) return { ...c, ...patch };
                return sameCourseIdentity(c, target) ? { ...c, ...shared } : c;
              }),
            };
          }),
        ),

      removeCourse: (id) =>
        set((s) =>
          mapActive(s, (cur) => {
            const target = cur.courses.find((c) => c.id === id);
            if (!target) return cur;
            // 「删除课程」= 删除整门课（含其全部上课时间记录）
            return {
              ...cur,
              courses: cur.courses.filter((c) => !sameCourseIdentity(c, target)),
            };
          }),
        ),

      removeCourseOnce: (id, targetWeeks) =>
        set((s) =>
          mapActive(s, (cur) => {
            const target = cur.courses.find(c => c.id === id);
            if (!target) return cur;
            if (targetWeeks && (!targetWeeks.length || targetWeeks.some(w => !target.weeks.includes(w)))) throw new Error("请选择原课程中的有效删除周次");
            return {
              ...cur,
              courses: cur.courses.flatMap(c => {
                if (c.id !== id) return [c];
                const weeks = targetWeeks ? c.weeks.filter(w => !targetWeeks.includes(w)) : [];
                return weeks.length ? [{ ...c, weeks }] : [];
              }),
            };
          }),
        ),

      setPeriods: (periods) =>
        set((s) => mapActive(s, (cur) => {
          const error = validatePeriods(periods, cur.courses);
          if (error) throw new Error(error);
          const next = { ...cur, periods };
          return { ...next, courses: cur.courses.map(c => (c.startTime || c.endTime) ? { ...c, ...normalizeCoursePatch(c, {}, next) } : c) };
        })),

      addPeriodPreset: (name, periods) => {
        const state = get();
        const fallback =
          state.periodPresets.find((p) => p.id === state.defaultPeriodPresetId)
            ?.periods ??
          state.schedules[0]?.periods ??
          SAMPLE_SCHEDULE.periods;
        const cleanPeriods = clonePeriods(
          periods?.length ? periods : fallback,
        );
        const err = validatePeriods(cleanPeriods, []);
        if (err) throw new Error(err);
        const id = `pp-${uid()}`;
        const cleanName =
          name.trim().slice(0, 32) || `作息方案 ${state.periodPresets.length + 1}`;
        set((s) => ({
          periodPresets: [
            ...s.periodPresets,
            { id, name: cleanName, periods: cleanPeriods },
          ],
        }));
        return id;
      },

      renamePeriodPreset: (id, name) => {
        const cleanName = name.trim().slice(0, 32);
        if (!cleanName) return;
        set((s) => ({
          periodPresets: s.periodPresets.map((p) =>
            p.id === id ? { ...p, name: cleanName } : p,
          ),
        }));
      },

      removePeriodPreset: (id) => {
        set((s) => {
          if (s.periodPresets.length <= 1) return {};
          const nextPresets = s.periodPresets.filter((p) => p.id !== id);
          if (nextPresets.length === s.periodPresets.length) return {};
          const nextDefault =
            s.defaultPeriodPresetId === id
              ? nextPresets[0].id
              : s.defaultPeriodPresetId;
          return {
            periodPresets: nextPresets,
            defaultPeriodPresetId: nextDefault,
            schedules: s.schedules.map((sched) =>
              sched.periodPresetId === id
                ? { ...sched, periodPresetId: undefined }
                : sched,
            ),
          };
        });
      },

      updatePeriodPreset: (id, periods, scope) => {
        const cleanPeriods = clonePeriods(periods);
        const baseErr = validatePeriods(cleanPeriods, []);
        if (baseErr) throw new Error(baseErr);

        const state = get();
        if (!state.periodPresets.some((p) => p.id === id)) {
          throw new Error("作息方案不存在");
        }

        let updated = 0;
        const skipped: string[] = [];
        const nextPresets = state.periodPresets.map((p) =>
          p.id === id ? { ...p, periods: cleanPeriods } : p,
        );

        const nextSchedules = state.schedules.map((sched) => {
          const shouldApply =
            scope === "all"
              ? true
              : scope
                ? sched.id === scope
                : sched.periodPresetId === id;
          if (!shouldApply) return sched;
          const res = applyPeriodsToSchedule(sched, cleanPeriods, id);
          if (res.next) {
            updated++;
            return res.next;
          }
          if (res.error) skipped.push(res.error);
          return sched;
        });

        set({
          periodPresets: nextPresets,
          ...(scope === "all" ? { defaultPeriodPresetId: id } : {}),
          schedules: nextSchedules,
        });
        return { updated, skipped };
      },

      applyPeriodPreset: (presetId, scope) => {
        const state = get();
        const preset = state.periodPresets.find((p) => p.id === presetId);
        if (!preset) return { updated: 0, skipped: [] };

        let updated = 0;
        const skipped: string[] = [];
        const nextSchedules = state.schedules.map((sched) => {
          if (scope !== "all" && sched.id !== scope) return sched;
          const res = applyPeriodsToSchedule(sched, preset.periods, preset.id);
          if (res.next) {
            updated++;
            return res.next;
          }
          if (res.error) skipped.push(res.error);
          return sched;
        });

        set({
          ...(scope === "all" ? { defaultPeriodPresetId: preset.id } : {}),
          schedules: nextSchedules,
        });
        return { updated, skipped };
      },

      addCourseTask: (draft) => {
        const normalized = normalizeTaskDraft(draft);
        if (!normalized) throw new Error("任务标题、截止时间或考试信息无效");
        const id = `task-${uid()}`;
        set((s) => ({
          courseTasks: [...s.courseTasks, { ...normalized, id }],
        }));
        return id;
      },

      updateCourseTask: (id, patch) =>
        set((s) => {
          const target = s.courseTasks.find((t) => t.id === id);
          if (!target) return {};
          const merged = { ...target, ...patch };
          const normalized = normalizeTaskDraft(merged);
          if (!normalized) throw new Error("任务标题、截止时间或考试信息无效");
          const updated: CourseTask = {
            ...normalized,
            id: target.id,
            ...(target.completedAt ? { completedAt: target.completedAt } : {}),
          };
          return {
            courseTasks: s.courseTasks.map((t) => (t.id === id ? updated : t)),
          };
        }),

      toggleCourseTask: (id) =>
        set((s) => ({
          courseTasks: s.courseTasks.map((t) => {
            if (t.id !== id) return t;
            if (t.completedAt) {
              const { completedAt: _done, ...rest } = t;
              return rest;
            }
            return { ...t, completedAt: Date.now() };
          }),
        })),

      removeCourseTask: (id) =>
        set((s) => ({
          courseTasks: s.courseTasks.filter((t) => t.id !== id),
        })),

      clearCompletedCourseTasks: () =>
        set((s) => ({
          courseTasks: s.courseTasks.filter((t) => !t.completedAt),
        })),

      addGrade: (grade) => {
        const id = uid();
        set((s) => ({ grades: [...s.grades, { ...grade, id }] }));
        return id;
      },

      upsertGrades: (items, mode = "skipDuplicates") => {
        let added = 0;
        let updated = 0;
        let skipped = 0;
        set((s) => {
          const next = [...s.grades];
          const indexByKey = new Map<string, number>();
          next.forEach((g, idx) => {
            const key = gradeDuplicateKey(g.yearId, g.semester, g.name);
            if (!indexByKey.has(key)) indexByKey.set(key, idx);
          });
          for (const item of items) {
            const key = gradeDuplicateKey(item.yearId, item.semester, item.name);
            const existingIdx = indexByKey.get(key);
            if (existingIdx !== undefined && mode !== "append") {
              if (mode === "skipDuplicates") {
                skipped += 1;
                continue;
              }
              const existing = next[existingIdx];
              next[existingIdx] = {
                ...existing,
                ...item,
                credit: item.credit ?? existing.credit,
                gpa: item.gpa ?? existing.gpa,
                id: existing.id,
              };
              updated += 1;
              continue;
            }
            const created: GradeRecord = { ...item, id: uid() };
            indexByKey.set(key, next.length);
            next.push(created);
            added += 1;
          }
          return { grades: next };
        });
        return { added, updated, skipped };
      },

      recalculateGradesGpa: (scale) => {
        let changed = 0;
        set((s) => ({
          grades: s.grades.map((g) => {
            if (!g.score.trim()) return g;
            const nextGpa = deriveGpa(g.scoreType, g.score, scale);
            if (nextGpa === null || nextGpa === g.gpa) return g;
            changed += 1;
            return { ...g, gpa: nextGpa };
          }),
        }));
        return changed;
      },

      updateGrade: (id, patch) =>
        set((s) => ({
          grades: s.grades.map((g) => (g.id === id ? { ...g, ...patch } : g)),
        })),

      removeGrade: (id) =>
        set((s) => ({
          grades: s.grades.filter((g) => g.id !== id),
          gradeRules: s.gradeRules.map((r) =>
            r.excludedCourseIds.includes(id)
              ? {
                  ...r,
                  excludedCourseIds: r.excludedCourseIds.filter(
                    (cid) => cid !== id,
                  ),
                }
              : r,
          ),
        })),

      removeGrades: (ids) =>
        set((s) => {
          const drop = new Set(ids);
          return {
            grades: s.grades.filter((g) => !drop.has(g.id)),
            gradeRules: s.gradeRules.map((r) => ({
              ...r,
              excludedCourseIds: r.excludedCourseIds.filter(
                (cid) => !drop.has(cid),
              ),
            })),
          };
        }),

      addGradeYear: (name) => {
        const id = `year-${uid()}`;
        set((s) => ({
          gradeYears: [
            ...s.gradeYears,
            { id, name: name.trim() || `学年 ${s.gradeYears.length + 1}` },
          ],
          activeGradeYearId: id,
        }));
        return id;
      },

      updateGradeYear: (id, name) =>
        set((s) => ({
          gradeYears: s.gradeYears.map((y) =>
            y.id === id ? { ...y, name: name.trim() || y.name } : y,
          ),
        })),

      removeGradeYear: (id) =>
        set((s) => {
          // 至少保留一个学年，避免成绩无处归属
          if (s.gradeYears.length <= 1) return {};
          const gradeYears = s.gradeYears.filter((y) => y.id !== id);
          const removedIds = new Set(
            s.grades.filter((g) => g.yearId === id).map((g) => g.id),
          );
          return {
            gradeYears,
            activeGradeYearId:
              s.activeGradeYearId === id
                ? gradeYears[0].id
                : s.activeGradeYearId,
            grades: s.grades.filter((g) => g.yearId !== id),
            gradeRules: s.gradeRules.map((r) => ({
              ...r,
              excludedCourseIds: r.excludedCourseIds.filter(
                (cid) => !removedIds.has(cid),
              ),
            })),
          };
        }),

      setActiveGradeYear: (id) => set({ activeGradeYearId: id }),

      addGradeType: (name) => {
        const trimmed = name.trim();
        if (!trimmed) return "";
        const existing = get().gradeTypes.find((t) => t.name === trimmed);
        if (existing) return existing.id;
        const id = `type-${uid()}`;
        set((s) => ({
          gradeTypes: [...s.gradeTypes, { id, name: trimmed }],
        }));
        return id;
      },

      removeGradeType: (id) =>
        set((s) => {
          const gradeTypes = s.gradeTypes.filter((t) => t.id !== id);
          // 至少保留一个类型
          if (!gradeTypes.length) return {};
          const fallbackId = gradeTypes[0].id;
          return {
            gradeTypes,
            grades: s.grades.map((g) =>
              g.type === id ? { ...g, type: fallbackId } : g,
            ),
            gradeRules: s.gradeRules.map((r) => ({
              ...r,
              excludedTypes: r.excludedTypes.filter((t) => t !== id),
            })),
          };
        }),

      addGradeRule: (name) => {
        const id = uid();
        set((s) => ({
          gradeRules: [
            ...s.gradeRules,
            {
              id,
              name: name.trim() || `规则 ${s.gradeRules.length + 1}`,
              excludedTypes: [],
              excludedCourseIds: [],
            },
          ],
          activeGradeRuleId: id,
        }));
        return id;
      },

      updateGradeRule: (id, patch) =>
        set((s) => ({
          gradeRules: s.gradeRules.map((r) =>
            r.id === id ? { ...r, ...patch } : r,
          ),
        })),

      removeGradeRule: (id) =>
        set((s) => {
          // 至少保留一条规则
          if (s.gradeRules.length <= 1) return {};
          const gradeRules = s.gradeRules.filter((r) => r.id !== id);
          return {
            gradeRules,
            activeGradeRuleId:
              s.activeGradeRuleId === id
                ? gradeRules[0].id
                : s.activeGradeRuleId,
          };
        }),

      setActiveGradeRule: (id) => set({ activeGradeRuleId: id }),

      setActiveGradeSemester: (semester) =>
        set({ activeGradeSemester: semester }),

      resetToSample: () =>
        set({
          schedules: [
            { ...SAMPLE_SCHEDULE, periodPresetId: DEFAULT_PERIOD_PRESET_ID },
          ],
          courseTasks: [],
          activeScheduleId: SAMPLE_SCHEDULE.id,
          periodPresets: [
            {
              id: DEFAULT_PERIOD_PRESET_ID,
              name: "默认作息",
              periods: clonePeriods(SAMPLE_SCHEDULE.periods),
            },
          ],
          defaultPeriodPresetId: DEFAULT_PERIOD_PRESET_ID,
          grades: [],
          gradeYears: DEFAULT_GRADE_YEARS.map((y) => ({ ...y })),
          activeGradeYearId: DEFAULT_GRADE_YEARS[0].id,
          gradeTypes: DEFAULT_GRADE_TYPES,
          gradeRules: DEFAULT_GRADE_RULES,
          activeGradeRuleId: DEFAULT_GRADE_RULES[0].id,
          activeGradeSemester: resolveSemester().kind,
        }),
    });

export const useStore = create<AppState>()(
  persist(
    createAppState,
    {
      name: "dark-study-storage",
      version: 7,
      storage: coordinatedJSONStorage("courseflow-storage"),
      merge: (persisted, current) => {
        const saved = persisted as Partial<AppState> | undefined;
        const baseSchedules = Array.isArray(saved?.schedules) && saved.schedules.length
          ? saved.schedules
          : current.schedules;
        const normalizedPeriods = buildDefaultPeriodPresets(
          baseSchedules,
          saved?.periodPresets,
          saved?.defaultPeriodPresetId,
        );
        return {
          ...current,
          ...saved,
          schedules: normalizedPeriods.schedules,
          periodPresets: normalizedPeriods.periodPresets,
          defaultPeriodPresetId: normalizedPeriods.defaultPeriodPresetId,
          courseTasks: normalizeCourseTasks(saved?.courseTasks),
        };
      },
      migrate: (persisted, version) => {
        const s = (persisted ?? {}) as Record<string, any>;
        let legacy = s.schedule as Schedule | undefined;

        // v<1：旧版本无学期字段，按当前日期补全（上/下/短三种学期）
        if (legacy && (version < 1 || legacy.kind === undefined)) {
          const sem = resolveSemester();
          legacy = {
            ...legacy,
            kind: sem.kind,
            totalWeeks: sem.totalWeeks,
            name: legacy.name ?? sem.name,
            startDate: legacy.startDate ?? sem.startDate,
          };
        }

        // v<2：单课表 -> 多课表（补 id / endDate）
        if (version < 2 || (!s.schedules && legacy)) {
          const base = legacy ?? SAMPLE_SCHEDULE;
          const startDate = base.startDate ?? SAMPLE_SCHEDULE.startDate;
          const endDate =
            base.endDate ??
            toIsoDate(
              addDays(parseIsoDate(startDate), (base.totalWeeks ?? 18) * 7 - 1),
            );
          const full: Schedule = {
            id: base.id ?? "default",
            name: base.name ?? SAMPLE_SCHEDULE.name,
            kind: base.kind ?? SAMPLE_SCHEDULE.kind,
            startDate,
            endDate,
            totalWeeks: weeksFromDates(startDate, endDate),
            periods: base.periods ?? SAMPLE_SCHEDULE.periods,
            courses: base.courses ?? [],
          };
          s.schedules = [full];
          s.activeScheduleId = full.id;
          delete s.schedule;
        }

        // v<4：强制修复课程空 id / 重复 id（v3 存量与新导入统一覆盖，
        // 否则列表 key 重复、编辑错乱、同一门课无法同步）
        if (version < 4 && Array.isArray(s.schedules)) {
          s.schedules = (s.schedules as Schedule[]).map((x) => ({
            ...x,
            courses: rekeyCourses(x.courses ?? []),
          }));
        }

        // v<5：成绩升级为「学期 + 课程类型 + 命名计算规则」结构。
        // 旧版百分制分数 / 等第 / includedInGpa 统一迁移，绩点按分数换算补齐。
        if (version < 5) {
          s.gradeTypes = DEFAULT_GRADE_TYPES.map((t) => ({ ...t }));
          s.gradeRules = DEFAULT_GRADE_RULES.map((r) => ({
            ...r,
            excludedTypes: [],
            excludedCourseIds: [],
          }));
          s.activeGradeRuleId = s.gradeRules[0].id;
          s.activeGradeSemester = resolveSemester().kind;
          s.grades = (Array.isArray(s.grades) ? s.grades : [])
            .map((g: any) => {
              const normalized = normalizeGradeInput({
                ...g,
                semester: g?.semester ?? resolveSemester().kind,
              });
              if (!normalized) return null;
              return { id: g?.id || uid(), ...normalized };
            })
            .filter(Boolean);
          delete s.gpaRules;
        }

        // v<6：成绩新增「学年」分组，存量成绩统一归入默认学年
        if (version < 6) {
          if (!Array.isArray(s.gradeYears) || !s.gradeYears.length) {
            s.gradeYears = DEFAULT_GRADE_YEARS.map((y) => ({ ...y }));
          }
          if (
            !s.activeGradeYearId ||
            !(s.gradeYears as GradeYear[]).some(
              (y) => y.id === s.activeGradeYearId,
            )
          ) {
            s.activeGradeYearId = (s.gradeYears as GradeYear[])[0].id;
          }
          const fallbackYearId = (s.gradeYears as GradeYear[])[0].id;
          s.grades = (Array.isArray(s.grades) ? s.grades : []).map(
            (g: GradeRecord) => ({ ...g, yearId: g.yearId || fallbackYearId }),
          );
        }

        // v<7：补齐多作息方案库 periodPresets 与 defaultPeriodPresetId
        if (version < 7 && Array.isArray(s.schedules)) {
          const normalized = buildDefaultPeriodPresets(
            s.schedules as Schedule[],
            s.periodPresets as PeriodPreset[] | undefined,
            typeof s.defaultPeriodPresetId === "string"
              ? s.defaultPeriodPresetId
              : undefined,
          );
          s.schedules = normalized.schedules;
          s.periodPresets = normalized.periodPresets;
          s.defaultPeriodPresetId = normalized.defaultPeriodPresetId;
        }

        return s as unknown as AppState;
      },
    },
  ),
);

/** 当前选中的课表 */
export const useActiveSchedule = (): Schedule =>
  useStore(
    (s) =>
      s.schedules.find((x) => x.id === s.activeScheduleId) ??
      s.schedules[0] ??
      SAMPLE_SCHEDULE,
  );
