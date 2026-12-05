import { create } from "zustand";
import { persist } from "zustand/middleware";

import type { Course, Schedule } from "@/types";
import type { CourseTask } from "@/utils/courseTasks";
import { uid } from "@/utils/id";
import { coordinatedJSONStorage } from "@/utils/storage";

/** 操作记忆在后台保留 7 天（一周） */
export const UNDO_MEMORY_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_UNDO_RECORDS = 30;

export type ScheduleUndoKind =
  | "exception"
  | "holiday_shift"
  | "assistant"
  | "manual";

export interface CourseDiffSnapshot {
  /** 变更前被删除或修改的课程快照 */
  removedOrModifiedBefore: Course[];
  /** 变更后新增或修改产生的课程 ID */
  addedOrModifiedAfterIds: string[];
  /** 变更后新增或修改产生的课程快照（用于检测后续是否再被编辑） */
  addedOrModifiedAfter: Course[];
}

export interface ScheduleUndoRecord {
  id: string;
  createdAt: number;
  expiresAt: number;
  kind: ScheduleUndoKind;
  label: string;
  detail?: string;
  scheduleId: string;
  scheduleName: string;
  courseDiff?: CourseDiffSnapshot;
  createdScheduleId?: string;
  createdSchedulesAfter?: Schedule[];
  scheduledDiffs?: { id: string; name: string; diff: CourseDiffSnapshot }[];
  prevActiveScheduleId?: string;
  addedTaskIds?: string[];
  addedTasksAfter?: CourseTask[];
  undoneAt?: number;
}

export type RecordScheduleUndoInput = Omit<
  ScheduleUndoRecord,
  "id" | "createdAt" | "expiresAt" | "undoneAt"
> & {
  showBubble?: boolean;
  now?: number;
};

interface ScheduleUndoHistoryState {
  records: ScheduleUndoRecord[];
  activeBubbleId: string | null;
  bubbleSeq: number;
  hydrated: boolean;
  recordChange: (input: RecordScheduleUndoInput) => ScheduleUndoRecord;
  dismissBubble: (id?: string) => void;
  markUndone: (id: string) => void;
  pruneExpired: (now?: number) => void;
  getActiveRecords: (now?: number) => ScheduleUndoRecord[];
  findRecord: (
    recordId?: string,
    label?: string,
    now?: number,
  ) => ScheduleUndoRecord | undefined;
}

function cloneCourseSnapshot(course: Course): Course {
  return {
    ...course,
    weeks: Array.isArray(course.weeks) ? [...course.weeks] : [],
  };
}

function cloneDiffSnapshot(
  diff?: CourseDiffSnapshot,
): CourseDiffSnapshot | undefined {
  if (!diff) return undefined;
  return {
    removedOrModifiedBefore: diff.removedOrModifiedBefore.map(
      cloneCourseSnapshot,
    ),
    addedOrModifiedAfterIds: [...diff.addedOrModifiedAfterIds],
    addedOrModifiedAfter: diff.addedOrModifiedAfter.map(cloneCourseSnapshot),
  };
}

function isRecordActive(record: ScheduleUndoRecord, now: number): boolean {
  return !record.undoneAt && record.expiresAt > now;
}

function filterActiveRecords(
  records: readonly ScheduleUndoRecord[],
  now = Date.now(),
): ScheduleUndoRecord[] {
  return records
    .filter((r) => r && typeof r.id === "string" && isRecordActive(r, now))
    .slice(0, MAX_UNDO_RECORDS);
}

function normalizeText(text: string): string {
  return text.toLowerCase().replace(/[\s·\-_:：，,。.!！?？]/g, "");
}

/**
 * 课表操作 7 天持久化记忆仓库：
 * - 记录临时调课、节假日调休、助手改动与手动编辑的前后课程级差异，跨重启仍可撤回；
 * - 气泡状态（activeBubbleId / bubbleSeq）仅存于内存，不随持久化恢复弹出过期气泡。
 */
export const useScheduleUndoHistory = create<ScheduleUndoHistoryState>()(
  persist(
    (set, get) => ({
      records: [],
      activeBubbleId: null,
      bubbleSeq: 0,
      hydrated: false,

      recordChange: (input) => {
        const { showBubble = true, now: explicitNow, ...rest } = input;
        const now = explicitNow ?? Date.now();
        const record: ScheduleUndoRecord = {
          ...rest,
          courseDiff: cloneDiffSnapshot(rest.courseDiff),
          addedTaskIds: rest.addedTaskIds?.length
            ? [...rest.addedTaskIds]
            : undefined,
          id: uid(),
          createdAt: now,
          expiresAt: now + UNDO_MEMORY_TTL_MS,
        };
        set((state) => {
          const nextRecords = [
            record,
            ...filterActiveRecords(state.records, now),
          ].slice(0, MAX_UNDO_RECORDS);
          return {
            records: nextRecords,
            ...(showBubble
              ? {
                  activeBubbleId: record.id,
                  bubbleSeq: state.bubbleSeq + 1,
                }
              : {}),
          };
        });
        return record;
      },

      dismissBubble: (id) => {
        set((state) => {
          if (!state.activeBubbleId) return state;
          if (id && state.activeBubbleId !== id) return state;
          return { activeBubbleId: null };
        });
      },

      markUndone: (id) => {
        const now = Date.now();
        set((state) => ({
          records: state.records
            .map((r) => (r.id === id ? { ...r, undoneAt: now } : r))
            .filter((r) => isRecordActive(r, now)),
          activeBubbleId:
            state.activeBubbleId === id ? null : state.activeBubbleId,
        }));
      },

      pruneExpired: (explicitNow) => {
        const now = explicitNow ?? Date.now();
        set((state) => {
          const nextRecords = filterActiveRecords(state.records, now);
          const bubbleStillValid =
            state.activeBubbleId !== null &&
            nextRecords.some((r) => r.id === state.activeBubbleId);
          return {
            records: nextRecords,
            activeBubbleId: bubbleStillValid ? state.activeBubbleId : null,
          };
        });
      },

      getActiveRecords: (explicitNow) => {
        const now = explicitNow ?? Date.now();
        return filterActiveRecords(get().records, now);
      },

      findRecord: (recordId, label, explicitNow) => {
        const active = get().getActiveRecords(explicitNow);
        if (!active.length) return undefined;

        const cleanId = recordId?.trim();
        if (cleanId) {
          const exact = active.find((r) => r.id === cleanId);
          if (exact) return exact;
        }

        const cleanLabel = label?.trim();
        if (cleanLabel) {
          const query = normalizeText(cleanLabel);
          if (query) {
            const matched = active.find((r) => {
              const hay = normalizeText(`${r.label} ${r.detail ?? ""}`);
              return hay.includes(query) || query.includes(normalizeText(r.label));
            });
            if (matched) return matched;
          }
        }

        if (!cleanId && !cleanLabel) {
          return active[0];
        }
        return undefined;
      },
    }),
    {
      name: "dark-study-schedule-undo",
      storage: coordinatedJSONStorage("courseflow-schedule-undo"),
      merge: (saved, current) => {
        const raw = (saved ?? {}) as Partial<ScheduleUndoHistoryState>;
        const now = Date.now();
        return {
          ...current,
          records: Array.isArray(raw.records)
            ? filterActiveRecords(raw.records, now)
            : current.records,
          activeBubbleId: null,
          bubbleSeq: 0,
        };
      },
      onRehydrateStorage: () => () => {
        useScheduleUndoHistory.setState({ hydrated: true });
        useScheduleUndoHistory.getState().pruneExpired();
      },
      partialize: (state) => ({
        records: filterActiveRecords(state.records, Date.now()),
      }),
    },
  ),
);
