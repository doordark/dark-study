import { DEFAULT_GRADE_RULES, DEFAULT_GRADE_TYPES, DEFAULT_GRADE_YEARS } from "@/constants/sample";
import type { GpaScaleId, GradeRecord, GradeRule, GradeType, GradeYear, SemesterKind } from "@/types";
import { deriveGpa, gradeDuplicateKey } from "@/utils/grades";
import { resolveSemester } from "@/utils/time";

interface GradeData {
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
}

export interface GradeState extends GradeData {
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
}

type GradeUpdate = Partial<GradeData> | ((state: GradeState) => Partial<GradeData>);

function removeGradeRecords(state: GradeData, ids: ReadonlySet<string>) {
  return {
    grades: state.grades.filter(grade => !ids.has(grade.id)),
    gradeRules: state.gradeRules.map(rule => {
      if (!rule.excludedCourseIds.some(id => ids.has(id))) return rule;
      return { ...rule, excludedCourseIds: rule.excludedCourseIds.filter(id => !ids.has(id)) };
    }),
  };
}

export function createGradeDefaults(): GradeData {
  return {
    grades: [],
    gradeYears: DEFAULT_GRADE_YEARS.map((y) => ({ ...y })),
    activeGradeYearId: DEFAULT_GRADE_YEARS[0].id,
    gradeTypes: DEFAULT_GRADE_TYPES,
    gradeRules: DEFAULT_GRADE_RULES,
    activeGradeRuleId: DEFAULT_GRADE_RULES[0].id,
    activeGradeSemester: resolveSemester().kind,
  };
}

export function createGradeState(
  set: (update: GradeUpdate) => void,
  get: () => GradeState,
  uid: () => string,
): GradeState {
  return {
    ...createGradeDefaults(),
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

    removeGrade: id => set(state => removeGradeRecords(state, new Set([id]))),

    removeGrades: ids => set(state => removeGradeRecords(state, new Set(ids))),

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
          ...removeGradeRecords(s, removedIds),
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
  };
}
