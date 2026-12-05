import { sameBackupValue } from "@/utils/backupMerge";
import { createStore } from "zustand/vanilla";
import { create } from "zustand";
import {
  MAX_UNDO_RECORDS,
  useScheduleUndoHistory,
  type CourseDiffSnapshot,
  type ScheduleUndoRecord,
} from "@/store/useScheduleUndoHistory";
import { createAppState, useStore } from "@/store/useStore";
import {
  EXAM_MODES,
  normalizeTaskDraft,
  TASK_TYPES,
  type CourseTask,
  type CourseTaskDraft,
} from "@/utils/courseTasks";
import { clampPeriods, findConflicts } from "@/utils/time";
import type { Course, Schedule, ScheduleAction } from "@/types";

/**
 * AI 返回的课表操作 → 真正写库，并统一维护 7 天可撤回记忆与云朵气泡。
 *
 * 助手页、桌宠小对话框与手动/调休/临时调课都走这一份撤销引擎，避免校验规则漂移。
 */

const WEEKDAY_NAMES = ["", "一", "二", "三", "四", "五", "六", "日"] as const;

function cloneCourse(course: Course): Course {
  return {
    ...course,
    weeks: Array.isArray(course.weeks) ? [...course.weeks] : [],
  };
}

function coursesEqual(a: Course, b: Course): boolean {
  return (
    a.id === b.id &&
    a.name === b.name &&
    a.teacher === b.teacher &&
    a.classroom === b.classroom &&
    a.weekday === b.weekday &&
    a.startPeriod === b.startPeriod &&
    a.endPeriod === b.endPeriod &&
    a.startTime === b.startTime &&
    a.endTime === b.endTime &&
    a.color === b.color &&
    a.credits === b.credits &&
    a.note === b.note &&
    a.weeks.length === b.weeks.length &&
    a.weeks.every((w, i) => w === b.weeks[i])
  );
}

/** 计算变更前后课程列表的精准差异快照（值对比，跨重启安全） */
export function computeCourseDiff(
  beforeCourses: readonly Course[],
  afterCourses: readonly Course[],
): CourseDiffSnapshot | undefined {
  const beforeMap = new Map(beforeCourses.map((c) => [c.id, c]));
  const afterMap = new Map(afterCourses.map((c) => [c.id, c]));

  const removedOrModifiedBefore: Course[] = [];
  const addedOrModifiedAfterIds: string[] = [];
  const addedOrModifiedAfter: Course[] = [];

  for (const prev of beforeCourses) {
    const next = afterMap.get(prev.id);
    if (!next || !coursesEqual(prev, next)) {
      removedOrModifiedBefore.push(cloneCourse(prev));
    }
  }

  for (const next of afterCourses) {
    const prev = beforeMap.get(next.id);
    if (!prev || !coursesEqual(prev, next)) {
      addedOrModifiedAfterIds.push(next.id);
      addedOrModifiedAfter.push(cloneCourse(next));
    }
  }

  if (!removedOrModifiedBefore.length && !addedOrModifiedAfter.length) {
    return undefined;
  }

  return {
    removedOrModifiedBefore,
    addedOrModifiedAfterIds,
    addedOrModifiedAfter,
  };
}

function summarizeCourseDiff(diff: CourseDiffSnapshot | undefined): string {
  if (!diff) return "";
  const parts: string[] = [];
  const beforeMap = new Map(
    diff.removedOrModifiedBefore.map((c) => [c.id, c]),
  );
  const afterMap = new Map(diff.addedOrModifiedAfter.map((c) => [c.id, c]));

  for (const next of diff.addedOrModifiedAfter) {
    const old = beforeMap.get(next.id);
    if (old) {
      parts.push(`${describeCourse(old)} → ${describeCourse(next)}`);
    } else {
      parts.push(`新增 ${describeCourse(next)}`);
    }
  }
  for (const prev of diff.removedOrModifiedBefore) {
    if (!afterMap.has(prev.id)) {
      parts.push(`移除 ${describeCourse(prev)}`);
    }
  }
  return parts.slice(0, 4).join("；");
}

/** 校验并规范化模型返回的课程草稿（节次钳位、周次默认整学期） */
function normalizeDraft(
  draft: Omit<Course, "id">,
  schedule: Schedule,
): Omit<Course, "id"> | null {
  const clamped = clampPeriods(
    schedule.periods,
    Number(draft.startPeriod) || 1,
    Number(draft.endPeriod) || 1,
  );
  if (!clamped) return null;
  const totalWeeks = Math.max(1, schedule.totalWeeks ?? 18);
  const weeks =
    Array.isArray(draft.weeks) && draft.weeks.length
      ? [
          ...new Set(
            draft.weeks.filter(
              (w) => Number.isInteger(w) && w >= 1 && w <= totalWeeks,
            ),
          ),
        ].sort((a, b) => a - b)
      : Array.from({ length: totalWeeks }, (_, i) => i + 1);
  const rawWeekday = Number(draft.weekday);
  const weekday = Number.isFinite(rawWeekday)
    ? Math.min(Math.max(Math.round(rawWeekday), 1), 7)
    : 1;
  return {
    ...draft,
    name: String(draft.name ?? "").trim() || "未命名课程",
    weekday,
    startPeriod: clamped.startPeriod,
    endPeriod: clamped.endPeriod,
    weeks: weeks.length ? weeks : [1],
  };
}

/** 按 id 定位课程，找不到时按名称兜底（模型给的 id 可能不准） */
function resolveCourse(
  schedule: Schedule,
  courseId: string,
  courseName?: string,
  weeks?: number[],
  weekday?: number,
): Course | undefined {
  const candidates = schedule.courses.filter(
    (c) =>
      (!courseName || c.name === courseName) &&
      (weekday === undefined || c.weekday === weekday) &&
      (!weeks || weeks.every((w) => c.weeks.includes(w))),
  );
  const byId = candidates.find((c) => c.id === courseId);
  return (
    byId ??
    (candidates.length === 1 && courseName ? candidates[0] : undefined)
  );
}

function formatTaskDueClock(dueAt: number): string {
  const d = new Date(dueAt);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${d.getMonth() + 1}月${d.getDate()}日 ${hh}:${mm}`;
}

function formatTaskPreview(task: CourseTaskDraft): string {
  const typeLabel = TASK_TYPES[task.type];
  const meta: string[] = [];
  if (task.course?.courseName && !task.title.includes(task.course.courseName)) {
    meta.push(task.course.courseName);
  }
  if (task.location) meta.push(task.location);
  if (task.seat) meta.push(`座位${task.seat}`);
  if (task.examMode) meta.push(EXAM_MODES[task.examMode]);
  meta.push(formatTaskDueClock(task.dueAt));
  return `新增${typeLabel}待办：${task.title}（${meta.join(" · ")}）`;
}

function describeTaskDetails(task: CourseTaskDraft): string[] {
  const details: string[] = [];
  if (task.reminder > 0) {
    const label =
      task.reminder === 1440
        ? "提前 1 天"
        : task.reminder === 60
          ? "提前 1 小时"
          : `提前 ${task.reminder} 分钟`;
    details.push(`提醒：${label}`);
  }
  if (task.course?.courseName) {
    details.push(`关联课程：${task.course.courseName}`);
  }
  if (task.note) {
    details.push(`备注：${task.note}`);
  }
  return details;
}

type UndoStoreHandle = Pick<
  ReturnType<typeof useStore.getState>,
  "schedules" | "activeScheduleId" | "courseTasks"
>;

function applyUndoRecordToStore(
  record: ScheduleUndoRecord,
  stateStore: {
    getState: () => UndoStoreHandle;
    setState: (
      partial: Partial<
        Pick<
          ReturnType<typeof useStore.getState>,
          "schedules" | "activeScheduleId" | "courseTasks"
        >
      >,
    ) => void;
  },
): { ok: boolean; message: string; warning?: string } {
  const state = stateStore.getState();
  let schedules = state.schedules;
  let activeScheduleId = state.activeScheduleId;
  const created = record.createdSchedulesAfter ?? [];
  const createdIds = new Set(created.map(schedule => schedule.id));
  if (record.createdScheduleId) createdIds.add(record.createdScheduleId);
  const fail = (message: string) => ({ ok: false, message });
  if (createdIds.size) {
    for (const schedule of schedules) {
      if (!createdIds.has(schedule.id)) continue;
      const expected = created.find(item => item.id === schedule.id);
      if (!expected || !sameBackupValue(schedule, expected)) {
        return fail("新建课表已变更或缺少原始记录，请在课表管理中确认后处理");
      }
    }
    schedules = schedules.filter(schedule => !createdIds.has(schedule.id));
    if (!schedules.length) return fail("这是当前唯一课表，无法通过撤回删除");
    if (createdIds.has(activeScheduleId)) {
      activeScheduleId = schedules.find(schedule => schedule.id === record.prevActiveScheduleId)?.id ?? schedules[0].id;
    }
  }

  const diffs = record.scheduledDiffs ??
    (record.courseDiff ? [{ id: record.scheduleId, name: record.scheduleName, diff: record.courseDiff }] : []);
  for (const { id, name, diff } of diffs) {
    const schedule = schedules.find(item => item.id === id);
    if (!schedule) return fail("原课表「" + name + "」已被删除，无法撤回");
    const previous = new Map(diff.removedOrModifiedBefore.map(course => [course.id, course]));
    const after = new Map(diff.addedOrModifiedAfter.map(course => [course.id, course]));
    const live = new Map(schedule.courses.map(course => [course.id, course]));
    for (const courseId of new Set([...previous.keys(), ...diff.addedOrModifiedAfterIds])) {
      const beforeCourse = previous.get(courseId);
      const afterCourse = after.get(courseId);
      const current = live.get(courseId);
      const courseName = beforeCourse?.name ?? afterCourse?.name ?? current?.name ?? name;
      const conflict = () => fail("课程「" + courseName + "」的相关内容后来有改动，已保留当前课表");
      if (!beforeCourse) {
        if (current && (!afterCourse || !coursesEqual(current, afterCourse))) return conflict();
        live.delete(courseId);
      } else if (!afterCourse) {
        if (current && !coursesEqual(current, beforeCourse)) return conflict();
        live.set(courseId, current ?? cloneCourse(beforeCourse));
      } else {
        if (!current) return conflict();
        const next = cloneCourse(current);
        for (const field of new Set([...Object.keys(beforeCourse), ...Object.keys(afterCourse)])) {
          const key = field as keyof Course;
          if (sameBackupValue(beforeCourse[key], afterCourse[key])) continue;
          if (!sameBackupValue(current[key], afterCourse[key]) &&
              !sameBackupValue(current[key], beforeCourse[key])) return conflict();
          if (beforeCourse[key] === undefined) Reflect.deleteProperty(next, key);
          else Object.assign(next, { [key]: beforeCourse[key] });
        }
        live.set(courseId, next);
      }
    }
    schedules = schedules.map(item => item.id === id ? { ...item, courses: [...live.values()] } : item);
  }

  const taskIds = new Set(record.addedTaskIds ?? []);
  for (const task of state.courseTasks) {
    if (taskIds.has(task.id) &&
        !sameBackupValue(task, record.addedTasksAfter?.find(item => item.id === task.id))) {
      return fail("新增待办已变更或缺少原始记录，请在待办列表中确认后处理");
    }
  }
  stateStore.setState({
    schedules,
    activeScheduleId,
    courseTasks: state.courseTasks.filter(task => !taskIds.has(task.id)),
  });
  return { ok: true, message: "已撤回「" + record.label + "」" };
}

/** 执行一条课表操作，返回给人看的结果文案 */
export function applyScheduleAction(
  action: ScheduleAction,
  schedule: Schedule,
  stateStore: Pick<typeof useStore, "getState" | "setState"> = useStore,
): string {
  const store = stateStore.getState();
  if (action.type !== "undo_schedule_change" && store.activeScheduleId !== schedule.id) {
    return "课表已切换，请在当前课表重新确认操作";
  }
  // Earlier operations in this batch may have edited or deleted a course.
  schedule = store.schedules.find((s) => s.id === schedule.id) ?? schedule;
  switch (action.type) {
    case "add": {
      const draft = normalizeDraft(action.course, schedule);
      if (!draft) return "添加失败：节次数据无效";
      try {
        store.addCourse(draft);
      } catch (error) {
        return `添加失败：${error instanceof Error ? error.message : "课程数据无效"}`;
      }
      return `已添加「${draft.name}」`;
    }
    case "remove": {
      const target = resolveCourse(schedule, action.courseId, action.courseName);
      if (!target)
        return `未找到课程「${action.courseName ?? action.courseId}」`;
      store.removeCourse(target.id);
      return `已删除「${target.name}」`;
    }
    case "update": {
      if (
        !action.patch ||
        typeof action.patch !== "object" ||
        Array.isArray(action.patch)
      )
        return "修改失败：缺少有效的课程修改内容";
      if (
        action.targetWeeks !== undefined &&
        (!Array.isArray(action.targetWeeks) ||
          !action.targetWeeks.length ||
          action.targetWeeks.some((w) => !Number.isInteger(w)))
      )
        return "修改失败：请选择有效的修改周次";
      const target = resolveCourse(
        schedule,
        action.courseId,
        action.courseName,
        action.targetWeeks,
        action.targetWeekday,
      );
      if (!target)
        return `课程定位不唯一或不存在，请确认原课程的星期、周次和节次后重试`;
      try {
        store.updateCourse(target.id, action.patch, action.targetWeeks);
      } catch (error) {
        return `修改失败：${error instanceof Error ? error.message : "课程数据无效"}`;
      }
      const latest = stateStore
        .getState()
        .schedules.find((s) => s.id === schedule.id);
      const updated = latest?.courses.find(
        (c) =>
          c.name === (action.patch.name ?? target.name) &&
          c.weekday === (action.patch.weekday ?? target.weekday) &&
          (action.targetWeeks ?? target.weeks).some((w) =>
            c.weeks.includes(w),
          ),
      );
      return `已更新「${target.name}」${action.targetWeeks ? `（第${action.targetWeeks.join("、")}周）` : ""}${updated ? `，周${updated.weekday} 第${updated.startPeriod}–${updated.endPeriod}节${updated.startTime ? ` ${updated.startTime}–${updated.endTime}` : ""}` : ""}`;
    }
    case "create_schedule": {
      const name = String(action.scheduleName ?? "").trim();
      if (!name) return "新建失败：缺少课表名称";
      if (store.schedules.some((s) => s.name === name))
        return `课表「${name}」已存在，无需重复新建`;
      store.addSchedule(name);
      return `已新建课表「${name}」并切换为当前`;
    }
    case "merge_schedule": {
      const report = store.mergeSchedule(action.sourceScheduleName);
      if (!report.added && !report.skipped)
        return `未找到可合并的课表「${action.sourceScheduleName}」`;
      return (
        `已合并 ${report.added} 门课` +
        (report.skipped ? `，跳过 ${report.skipped} 门` : "") +
        (report.conflicts.length
          ? `，⚠ 时间冲突：${report.conflicts.join("；")}`
          : "，无时间冲突")
      );
    }
    case "add_task": {
      const normalized = normalizeTaskDraft(action.task);
      if (!normalized)
        return "新增待办失败：待办标题、截止时间或考试信息无效";
      try {
        store.addCourseTask(normalized);
      } catch (error) {
        return `新增待办失败：${error instanceof Error ? error.message : "待办数据无效"}`;
      }
      return formatTaskPreview(normalized);
    }
    case "undo_schedule_change": {
      const { record: target } = findUndoRecordExcluding(
        action.recordId,
        action.label,
      );
      if (!target) {
        return "未找到近 7 天内对应的可撤回操作记录";
      }
      const res = applyUndoRecordToStore(target, stateStore);
      if (!res.ok) return res.message;
      return res.warning ? `${res.message}（${res.warning}）` : res.message;
    }
  }
}

/** 批量执行，返回每条操作的结果文案 */
export function applyScheduleActions(
  actions: ScheduleAction[],
  schedule: Schedule,
): string[] {
  if (useStore.getState().activeScheduleId !== schedule.id) {
    return actions.map(() => "课表已切换，请在当前课表重新确认操作");
  }
  return actions.map((action) => {
    const state = useStore.getState();
    const current = state.schedules.find(
      (s) => s.id === state.activeScheduleId,
    );
    return current
      ? applyScheduleAction(action, current)
      : "当前课表不存在，请重新选择课表";
  });
}

type ScheduleSnapshot = Pick<
  ReturnType<typeof useStore.getState>,
  "schedules" | "activeScheduleId"
> & {
  courseTasks?: CourseTask[];
};

const pendingBubbleUndoIds = new Set<string>();

export function finalizeUndoRecordBubble(recordId: string): void {
  pendingBubbleUndoIds.delete(recordId);
  useScheduleUndoHistory.getState().markUndone(recordId);
}

function flushPendingBubbleUndos(): void {
  if (!pendingBubbleUndoIds.size) return;
  const ids = [...pendingBubbleUndoIds];
  pendingBubbleUndoIds.clear();
  const undoStore = useScheduleUndoHistory.getState();
  for (const id of ids) {
    undoStore.markUndone(id);
  }
}

function cloneCourseDiff(
  diff?: CourseDiffSnapshot,
): CourseDiffSnapshot | undefined {
  if (!diff) return undefined;
  return {
    removedOrModifiedBefore: diff.removedOrModifiedBefore.map(cloneCourse),
    addedOrModifiedAfterIds: [...diff.addedOrModifiedAfterIds],
    addedOrModifiedAfter: diff.addedOrModifiedAfter.map(cloneCourse),
  };
}

function cloneScheduleSnapshot(schedule: Schedule): Schedule {
  return {
    ...schedule,
    periods: schedule.periods.map((p) => ({ ...p })),
    courses: schedule.courses.map(cloneCourse),
  };
}

function cloneTaskSnapshot(task: CourseTask): CourseTask {
  return {
    ...task,
    course: task.course ? { ...task.course } : undefined,
  };
}

function cloneUndoRecord(record: ScheduleUndoRecord): ScheduleUndoRecord {
  return {
    ...record,
    courseDiff: cloneCourseDiff(record.courseDiff),
    createdSchedulesAfter: record.createdSchedulesAfter?.map(
      cloneScheduleSnapshot,
    ),
    scheduledDiffs: record.scheduledDiffs?.map((entry) => ({
      id: entry.id,
      name: entry.name,
      diff: cloneCourseDiff(entry.diff)!,
    })),
    addedTaskIds: record.addedTaskIds ? [...record.addedTaskIds] : undefined,
    addedTasksAfter: record.addedTasksAfter?.map(cloneTaskSnapshot),
  };
}

function normalizeUndoLabel(text: string): string {
  return text.toLowerCase().replace(/[\s·\-_:：，,。.!！?？]/g, "");
}

function findUndoRecordExcluding(
  recordId?: string,
  label?: string,
  excludedIds?: ReadonlySet<string>,
): { record?: ScheduleUndoRecord; duplicate?: boolean } {
  const active = useScheduleUndoHistory
    .getState()
    .getActiveRecords()
    .filter((r) => !pendingBubbleUndoIds.has(r.id));
  if (!active.length) return {};

  const cleanId = recordId?.trim();
  if (cleanId) {
    if (excludedIds?.has(cleanId)) return { duplicate: true };
    const exact = active.find((r) => r.id === cleanId);
    if (exact) return { record: exact };
  }

  const remaining = excludedIds?.size
    ? active.filter((r) => !excludedIds.has(r.id))
    : active;

  const cleanLabel = label?.trim();
  if (cleanLabel) {
    const query = normalizeUndoLabel(cleanLabel);
    if (query) {
      const matched = remaining.find((r) => {
        const hay = normalizeUndoLabel(`${r.label} ${r.detail ?? ""}`);
        return hay.includes(query) || query.includes(normalizeUndoLabel(r.label));
      });
      if (matched) return { record: matched };
      if (excludedIds?.size) {
        const seenMatch = active.find((r) => {
          if (!excludedIds.has(r.id)) return false;
          const hay = normalizeUndoLabel(`${r.label} ${r.detail ?? ""}`);
          return (
            hay.includes(query) || query.includes(normalizeUndoLabel(r.label))
          );
        });
        if (seenMatch) return { duplicate: true };
      }
    }
  }

  if (!cleanId && !cleanLabel) {
    if (remaining.length) return { record: remaining[0] };
    if (excludedIds?.size && active.length) return { duplicate: true };
  }
  return {};
}

function describeCourse(course: Course): string {
  const weekday = WEEKDAY_NAMES[course.weekday] ?? String(course.weekday);
  return (
    `「${course.name}」周${weekday} 第${course.startPeriod}–${course.endPeriod}节` +
    (course.startTime ? ` ${course.startTime}–${course.endTime}` : "") +
    `，第${course.weeks.join("、")}周` +
    (course.classroom ? `，${course.classroom}` : "") +
    (course.teacher ? `，${course.teacher}` : "") +
    (course.credits != null ? `，${course.credits} 学分` : "") +
    (course.note ? `，备注 ${course.note}` : "")
  );
}

export function previewScheduleActions(
  actions: ScheduleAction[],
  schedule: Schedule,
) {
  const { schedules, activeScheduleId, courseTasks } = useStore.getState();
  const before: ScheduleSnapshot = { schedules, activeScheduleId, courseTasks };
  const draft = createStore(createAppState);
  draft.setState({ schedules, activeScheduleId, courseTasks });
  const pendingTasks: CourseTaskDraft[] = [];
  const undoneRecordIds: string[] = [];
  const seenUndoIds = new Set<string>();
  let hasNonUndoChanges = false;

  const changes = actions.map((action) => {
    const initial = draft.getState();
    const current = initial.schedules.find(
      (s) => s.id === initial.activeScheduleId,
    );
    if (
      !current ||
      (action.type !== "undo_schedule_change" &&
        activeScheduleId !== schedule.id)
    ) {
      return {
        result: "课表已切换，请在当前课表重新确认操作",
        details: [],
      };
    }

    if (action.type === "undo_schedule_change") {
      const { record: target, duplicate } = findUndoRecordExcluding(
        action.recordId,
        action.label,
        seenUndoIds,
      );
      if (duplicate) {
        return {
          result: "该条操作记录已在本次批量撤回中处理",
          details: [],
        };
      }
      if (!target) {
        return {
          result: "未找到近 7 天内对应的可撤回操作记录",
          details: [],
        };
      }
      const prevSchedule = initial.schedules.find(
        (s) => s.id === target.scheduleId,
      );
      const prevTaskCount = initial.courseTasks.length;
      const undoRes = applyUndoRecordToStore(target, draft);
      const result = undoRes.ok
        ? undoRes.warning
          ? `${undoRes.message}（${undoRes.warning}）`
          : undoRes.message
        : undoRes.message;
      const nextState = draft.getState();
      const details: string[] = [];
      if (target.detail) {
        details.push(`原操作内容：${target.detail}`);
      }
      if (target.createdScheduleId) {
        const stillExists = nextState.schedules.some(
          (s) => s.id === target.createdScheduleId,
        );
        if (!stillExists) {
          details.push(`移除新建课表「${target.scheduleName}」`);
        }
      }
      const nextSchedule = nextState.schedules.find(
        (s) => s.id === target.scheduleId,
      );
      if (prevSchedule && nextSchedule && prevSchedule.courses !== nextSchedule.courses) {
        const diff = computeCourseDiff(prevSchedule.courses, nextSchedule.courses);
        const summary = summarizeCourseDiff(diff);
        if (summary) details.push(summary);
        const conflicts = findConflicts(
          nextSchedule.courses,
          undefined,
          nextSchedule.periods,
        );
        for (const c of diff?.addedOrModifiedAfter ?? []) {
          const overlap = conflicts.get(c.id);
          if (overlap?.length) {
            details.push(
              `时间冲突：${c.name} 与 ${[...new Set(overlap)].join("、")}`,
            );
          }
        }
      }
      if (nextState.courseTasks.length < prevTaskCount) {
        details.push(
          `同步移除关联新增的 ${prevTaskCount - nextState.courseTasks.length} 项待办`,
        );
      }
      if (undoRes.ok) {
        seenUndoIds.add(target.id);
        undoneRecordIds.push(target.id);
      }
      return { result, details };
    }

    const prevTaskCount = initial.courseTasks.length;
    const result = applyScheduleAction(action, current, draft);
    const nextState = draft.getState();
    const latest = nextState.schedules.find((s) => s.id === current.id);
    const details: string[] = [];
    if (
      action.type === "add_task" &&
      nextState.courseTasks.length > prevTaskCount
    ) {
      const added = nextState.courseTasks[nextState.courseTasks.length - 1];
      if (added) {
        const { id: _id, completedAt: _completedAt, ...taskDraft } = added;
        pendingTasks.push(taskDraft);
        hasNonUndoChanges = true;
        details.push(...describeTaskDetails(taskDraft));
      }
    }
    if (latest && latest.courses !== current.courses) {
      hasNonUndoChanges = true;
      const previous = new Map(current.courses.map((course) => [course.id, course]));
      const updated = new Map(latest.courses.map((course) => [course.id, course]));
      const conflicts = findConflicts(latest.courses, undefined, latest.periods);
      for (const course of latest.courses) {
        const old = previous.get(course.id);
        if (JSON.stringify(old) === JSON.stringify(course)) continue;
        details.push(
          old
            ? `${describeCourse(old)} → ${describeCourse(course)}`
            : `新增 ${describeCourse(course)}`,
        );
        const overlap = conflicts.get(course.id);
        if (overlap?.length)
          details.push(
            `时间冲突：${course.name} 与 ${[...new Set(overlap)].join("、")}`,
          );
      }
      for (const course of current.courses) {
        if (!updated.has(course.id))
          details.push(`移除 ${describeCourse(course)}`);
      }
    }
    if (nextState.schedules.length !== initial.schedules.length) {
      hasNonUndoChanges = true;
    }
    return { result, details };
  });

  const after: ScheduleSnapshot = {
    schedules: draft.getState().schedules,
    activeScheduleId: draft.getState().activeScheduleId,
    courseTasks: draft.getState().courseTasks,
  };
  const hasScheduleChanges =
    before.schedules !== after.schedules ||
    before.activeScheduleId !== after.activeScheduleId;
  const addedTaskIds: string[] = [];
  const addedTasksAfter: CourseTask[] = [];
  const removedTasks: CourseTask[] = [];
  const undoneRecords: ScheduleUndoRecord[] = [];
  return {
    before,
    after,
    changes,
    pendingTasks,
    addedTaskIds,
    addedTasksAfter,
    removedTasks,
    undoneRecordIds,
    undoneRecords,
    hasNonUndoChanges,
    hasChanges:
      hasScheduleChanges ||
      pendingTasks.length > 0 ||
      undoneRecordIds.length > 0,
  };
}

export type ScheduleActionPreview = ReturnType<typeof previewScheduleActions>;
export interface ScheduleChange {
  before: ScheduleSnapshot;
  after: ScheduleSnapshot;
  /** 本次提交新创建的课程待办 ID（撤销时同步删除） */
  addedTaskIds?: string[];
  /** 本次提交新创建待办的提交后快照（二次撤销并发校验） */
  addedTasksAfter?: CourseTask[];
  /** 本次撤回历史操作时同步删除的待办（二次撤销恢复） */
  removedTasks?: CourseTask[];
  undoneRecordIds?: string[];
  /** 本次撤回的历史记录原始快照（二次撤销恢复） */
  undoneRecords?: ScheduleUndoRecord[];
  hasNonUndoChanges?: boolean;
}
export const useLastScheduleChange = create<{
  change: ScheduleChange | null;
  label: string;
}>(() => ({ change: null, label: "" }));
const committedPreviews = new WeakSet<ScheduleActionPreview>();
const previewRecordIds = new WeakMap<ScheduleChange, string>();

function matches(snapshot: ScheduleSnapshot) {
  const current = useStore.getState();
  return (
    current.schedules === snapshot.schedules &&
    current.activeScheduleId === snapshot.activeScheduleId &&
    (snapshot.courseTasks === undefined ||
      current.courseTasks === snapshot.courseTasks)
  );
}

function recordAssistantPreviewHistory(
  preview: ScheduleActionPreview,
  label: string,
  addedTaskIds: string[],
) {
  const beforeSchedules = preview.before.schedules;
  const afterSchedules = preview.after.schedules;
  const beforeIds = new Set(beforeSchedules.map((s) => s.id));
  const createdSchedules = afterSchedules.filter(schedule => !beforeIds.has(schedule.id));
  const createdSchedule = createdSchedules[0];
  const scheduledDiffs = beforeSchedules.flatMap(previous => {
    const current = afterSchedules.find(schedule => schedule.id === previous.id);
    const diff = current && computeCourseDiff(previous.courses, current.courses);
    return diff ? [{ id: previous.id, name: previous.name, diff }] : [];
  });

  const targetScheduleBefore =
    beforeSchedules.find((s) => s.id === preview.before.activeScheduleId) ??
    beforeSchedules[0];
  const targetScheduleAfter = targetScheduleBefore
    ? afterSchedules.find((s) => s.id === targetScheduleBefore.id)
    : undefined;

  const courseDiff =
    targetScheduleBefore && targetScheduleAfter
      ? computeCourseDiff(
          targetScheduleBefore.courses,
          targetScheduleAfter.courses,
        )
      : undefined;

  const detailParts: string[] = [];
  const diffSummary = summarizeCourseDiff(courseDiff);
  if (diffSummary) detailParts.push(diffSummary);
  if (createdSchedule) detailParts.push(`新建课表「${createdSchedule.name}」`);
  if (addedTaskIds.length) detailParts.push(`新增 ${addedTaskIds.length} 项待办`);

  const targetSchedule = createdSchedule ?? targetScheduleBefore;
  if (!targetSchedule) return;

  const rec = useScheduleUndoHistory.getState().recordChange({
    kind: "assistant",
    label,
    detail: detailParts.join("；") || label,
    scheduleId: targetSchedule.id,
    scheduleName: targetSchedule.name,
    courseDiff,
    createdScheduleId: createdSchedule?.id,
    createdSchedulesAfter: createdSchedules,
    scheduledDiffs,
    prevActiveScheduleId: createdSchedule
      ? preview.before.activeScheduleId
      : undefined,
    addedTaskIds,
    addedTasksAfter: useStore.getState().courseTasks.filter(task => addedTaskIds.includes(task.id)),
    showBubble: true,
  });
  previewRecordIds.set(preview, rec.id);
}

export function commitSchedulePreview(preview: ScheduleActionPreview): boolean {
  if (
    !preview.hasChanges ||
    committedPreviews.has(preview) ||
    !matches(preview.before)
  ) {
    return false;
  }

  const undoStore = useScheduleUndoHistory.getState();
  const currentTasks = useStore.getState().courseTasks;
  const resolvedUndoneRecords: ScheduleUndoRecord[] = [];
  const tasksToRemoveIds = new Set<string>();

  if (preview.undoneRecordIds?.length) {
    for (const id of preview.undoneRecordIds) {
      if (pendingBubbleUndoIds.has(id)) return false;
      const rec = undoStore.findRecord(id);
      if (!rec) return false;
      for (const taskId of rec.addedTaskIds ?? []) {
        const liveTask = currentTasks.find((t) => t.id === taskId);
        if (!liveTask) continue;
        const expected = rec.addedTasksAfter?.find((item) => item.id === taskId);
        if (!expected || !sameBackupValue(liveTask, expected)) {
          return false;
        }
        tasksToRemoveIds.add(taskId);
      }
      resolvedUndoneRecords.push(cloneUndoRecord(rec));
    }
  }

  const removedTasks = currentTasks
    .filter((t) => tasksToRemoveIds.has(t.id))
    .map(cloneTaskSnapshot);

  committedPreviews.add(preview);
  flushPendingBubbleUndos();

  if (tasksToRemoveIds.size) {
    for (const taskId of tasksToRemoveIds) {
      if (useStore.getState().courseTasks.some((t) => t.id === taskId)) {
        useStore.getState().removeCourseTask(taskId);
      }
    }
  }
  if (preview.undoneRecordIds?.length) {
    for (const id of preview.undoneRecordIds) {
      useScheduleUndoHistory.getState().markUndone(id);
    }
  }

  const hasScheduleChanges =
    preview.before.schedules !== preview.after.schedules ||
    preview.before.activeScheduleId !== preview.after.activeScheduleId;
  if (hasScheduleChanges) {
    useStore.setState({
      schedules: preview.after.schedules,
      activeScheduleId: preview.after.activeScheduleId,
    });
  }
  const addedTaskIds: string[] = [];
  for (const task of preview.pendingTasks) {
    const id = useStore.getState().addCourseTask(task);
    addedTaskIds.push(id);
  }
  const latestTasks = useStore.getState().courseTasks;
  preview.addedTaskIds = addedTaskIds;
  preview.addedTasksAfter = latestTasks
    .filter((t) => addedTaskIds.includes(t.id))
    .map(cloneTaskSnapshot);
  preview.removedTasks = removedTasks;
  preview.undoneRecords = resolvedUndoneRecords;
  preview.after = {
    ...preview.after,
    courseTasks: latestTasks,
  };

  const label = preview.hasNonUndoChanges
    ? hasScheduleChanges
      ? addedTaskIds.length
        ? "助手修改了课表与待办"
        : "助手修改了课表"
      : "助手新增了课程待办"
    : "已撤回历史操作";

  if (preview.hasNonUndoChanges) {
    recordAssistantPreviewHistory(preview, label, addedTaskIds);
  }

  useLastScheduleChange.setState({ change: preview, label });
  return true;
}

function commitScheduleChange(
  change: ScheduleChange,
  label: string,
  meta?: { kind: "exception" | "holiday_shift"; detail?: string },
): boolean {
  if (!matches(change.before)) return false;
  flushPendingBubbleUndos();
  useStore.setState({
    schedules: change.after.schedules,
    activeScheduleId: change.after.activeScheduleId,
  });
  useLastScheduleChange.setState({ change, label });

  const scheduleBefore =
    change.before.schedules.find(
      (s) => s.id === change.before.activeScheduleId,
    ) ?? change.before.schedules[0];
  const scheduleAfter = scheduleBefore
    ? change.after.schedules.find((s) => s.id === scheduleBefore.id)
    : undefined;
  const courseDiff =
    scheduleBefore && scheduleAfter
      ? computeCourseDiff(scheduleBefore.courses, scheduleAfter.courses)
      : undefined;

  if (scheduleBefore && courseDiff) {
    const rec = useScheduleUndoHistory.getState().recordChange({
      kind: meta?.kind ?? "exception",
      label,
      detail: meta?.detail || summarizeCourseDiff(courseDiff) || label,
      scheduleId: scheduleBefore.id,
      scheduleName: scheduleBefore.name,
      courseDiff,
      showBubble: true,
    });
    previewRecordIds.set(change, rec.id);
  }
  return true;
}

export function commitCourseException(
  plan: { base: Schedule; schedule: Schedule },
  label: string,
  detail?: string,
): boolean {
  const { schedules, activeScheduleId } = useStore.getState();
  if (
    activeScheduleId !== plan.base.id ||
    !schedules.includes(plan.base) ||
    plan.schedule.id !== plan.base.id
  )
    return false;
  return commitScheduleChange(
    {
      before: { schedules, activeScheduleId },
      after: {
        schedules: schedules.map((schedule) =>
          schedule === plan.base ? plan.schedule : schedule,
        ),
        activeScheduleId,
      },
    },
    label,
    { kind: "exception", detail },
  );
}

/** 节假日调休提交：替换当前课表课程，写入 7 天记忆并触发助手云朵气泡 */
export function commitHolidayShift(
  schedule: Schedule,
  nextCourses: Course[],
  summary: string,
): boolean {
  const state = useStore.getState();
  if (state.activeScheduleId !== schedule.id) return false;
  const current = state.schedules.find((s) => s.id === schedule.id);
  if (!current) return false;
  const beforeCourses = current.courses.map(cloneCourse);
  state.replaceActiveCourses(nextCourses);
  const updated = useStore
    .getState()
    .schedules.find((s) => s.id === schedule.id);
  if (!updated) return false;
  const courseDiff = computeCourseDiff(beforeCourses, updated.courses);
  if (courseDiff) {
    flushPendingBubbleUndos();
    useScheduleUndoHistory.getState().recordChange({
      kind: "holiday_shift",
      label: summary,
      detail: summarizeCourseDiff(courseDiff) || summary,
      scheduleId: schedule.id,
      scheduleName: schedule.name,
      courseDiff,
      showBubble: true,
    });
  }
  return true;
}

/**
 * 静默记录常规手动编辑/新增/删除课程（不弹气泡打扰，后台保留 7 天供自然语言撤回）
 */
export function recordManualCourseChange(
  scheduleBefore: Schedule,
  label: string,
  detail?: string,
): void {
  const updated = useStore
    .getState()
    .schedules.find((s) => s.id === scheduleBefore.id);
  if (!updated) return;
  const courseDiff = computeCourseDiff(scheduleBefore.courses, updated.courses);
  if (!courseDiff) return;
  flushPendingBubbleUndos();
  useScheduleUndoHistory.getState().recordChange({
    kind: "manual",
    label,
    detail: detail || summarizeCourseDiff(courseDiff) || label,
    scheduleId: scheduleBefore.id,
    scheduleName: scheduleBefore.name,
    courseDiff,
    showBubble: false,
  });
}

/** 通过记忆 ID 执行撤销（供云朵气泡点击「撤销」或直接撤回使用） */
export function undoScheduleRecordById(
  recordId: string,
  opts?: { keepBubbleVisible?: boolean },
): {
  ok: boolean;
  message: string;
  warning?: string;
} {
  const store = useScheduleUndoHistory.getState();
  if (pendingBubbleUndoIds.has(recordId)) {
    if (!opts?.keepBubbleVisible) {
      finalizeUndoRecordBubble(recordId);
    }
    return {
      ok: false,
      message: "该操作记录已过期或已被撤回",
    };
  }
  const record = store.findRecord(recordId);
  if (!record) {
    if (!opts?.keepBubbleVisible) {
      store.dismissBubble(recordId);
    }
    return {
      ok: false,
      message: "该操作记录已过期或已被撤回",
    };
  }
  const result = applyUndoRecordToStore(record, useStore);
  if (!result.ok) return result;
  if (opts?.keepBubbleVisible) {
    pendingBubbleUndoIds.add(recordId);
  } else {
    store.markUndone(recordId);
  }
  const currentChange = useLastScheduleChange.getState().change;
  if (currentChange && previewRecordIds.get(currentChange) === recordId) {
    useLastScheduleChange.setState({ change: null, label: "" });
  }
  return result;
}

/** 格式化最近 7 天可撤回操作记忆，注入助手提示词以支持自然语言撤回 */
export function formatRecentUndoMemoryPrompt(now = Date.now()): string {
  const records = useScheduleUndoHistory
    .getState()
    .getActiveRecords(now)
    .filter((r) => !pendingBubbleUndoIds.has(r.id))
    .slice(0, 10);
  if (!records.length) return "";
  const lines = records.map((r) => {
    const d = new Date(r.createdAt);
    const stamp = `${d.getMonth() + 1}-${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    return `- [${r.id}] ${stamp} | 课表「${r.scheduleName}」| ${r.label}${r.detail && r.detail !== r.label ? ` | 明细：${r.detail}` : ""}`;
  });
  return `\n\n【最近 7 天可撤回的课表操作记忆（用户说“撤回刚才的操作/把那次调课还原”等时，输出 undo_schedule_change 并填入对应 recordId；若未指明哪条则默认最新一条）】\n${lines.join("\n")}`;
}

export function undoSchedulePreview(preview: ScheduleChange): boolean {
  if (useLastScheduleChange.getState().change !== preview) return false;
  const recordId = previewRecordIds.get(preview);
  const hasRestorableUndoneState = Boolean(
    preview.undoneRecords?.length || preview.removedTasks?.length,
  );
  if (recordId && preview.addedTaskIds?.length && !hasRestorableUndoneState) {
    return undoScheduleRecordById(recordId).ok;
  }
  const current = useStore.getState();
  const before = new Map(
    preview.before.schedules.map((schedule) => [schedule.id, schedule]),
  );
  const affected = new Map(
    preview.after.schedules
      .filter((schedule) => before.get(schedule.id) !== schedule)
      .map((schedule) => [schedule.id, schedule]),
  );
  const hasScheduleRollback =
    affected.size > 0 ||
    preview.after.activeScheduleId !== preview.before.activeScheduleId;

  if (
    [...affected].some(
      ([id, expected]) =>
        current.schedules.find((schedule) => schedule.id === id) !== expected,
    )
  ) {
    return recordId && !hasRestorableUndoneState
      ? undoScheduleRecordById(recordId).ok
      : false;
  }

  const addedTaskIds = preview.addedTaskIds ?? [];
  const removedTasks = preview.removedTasks ?? [];
  const hasTaskRollback = addedTaskIds.length > 0 || removedTasks.length > 0;
  if (hasTaskRollback) {
    for (const taskId of addedTaskIds) {
      const liveTask = current.courseTasks.find((t) => t.id === taskId);
      if (!liveTask) continue;
      const expected = preview.addedTasksAfter?.find((t) => t.id === taskId);
      if (expected && !sameBackupValue(liveTask, expected)) {
        return false;
      }
    }
    for (const removed of removedTasks) {
      if (current.courseTasks.some((t) => t.id === removed.id)) {
        return false;
      }
    }
  }

  if (
    !hasScheduleRollback &&
    !hasTaskRollback &&
    !preview.undoneRecords?.length
  ) {
    return false;
  }

  if (hasScheduleRollback) {
    const schedules = current.schedules.flatMap((schedule) => {
      if (!affected.has(schedule.id)) return [schedule];
      const original = before.get(schedule.id);
      return original ? [original] : [];
    });
    const activeScheduleId = schedules.some(
      (schedule) => schedule.id === current.activeScheduleId,
    )
      ? current.activeScheduleId
      : (schedules.find(
          (schedule) => schedule.id === preview.before.activeScheduleId,
        )?.id ?? schedules[0]?.id);
    if (!activeScheduleId) return false;
    useStore.setState({ schedules, activeScheduleId });
  }

  if (hasTaskRollback) {
    const latestTasks = useStore.getState().courseTasks;
    if (
      preview.after.courseTasks &&
      latestTasks === preview.after.courseTasks &&
      preview.before.courseTasks
    ) {
      useStore.setState({ courseTasks: preview.before.courseTasks });
    } else {
      const addedSet = new Set(addedTaskIds);
      const nextTasks = latestTasks.filter((t) => !addedSet.has(t.id));
      for (const removed of removedTasks) {
        nextTasks.push(cloneTaskSnapshot(removed));
      }
      useStore.setState({ courseTasks: nextTasks });
    }
    preview.addedTaskIds = [];
    preview.removedTasks = [];
  }

  if (preview.undoneRecords?.length) {
    const now = Date.now();
    const toRestore = preview.undoneRecords
      .filter((r) => r.expiresAt > now)
      .map((r) => cloneUndoRecord({ ...r, undoneAt: undefined }));
    if (toRestore.length) {
      useScheduleUndoHistory.setState((state) => {
        const existingIds = new Set(state.records.map((r) => r.id));
        const merged = [
          ...toRestore.filter((r) => !existingIds.has(r.id)),
          ...state.records,
        ]
          .sort((a, b) => b.createdAt - a.createdAt)
          .slice(0, MAX_UNDO_RECORDS);
        return { records: merged };
      });
    }
    preview.undoneRecords = [];
  }

  if (recordId) useScheduleUndoHistory.getState().markUndone(recordId);
  useLastScheduleChange.setState({ change: null, label: "" });
  return true;
}
