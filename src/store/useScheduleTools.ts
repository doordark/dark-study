import { create } from "zustand";

import type { Course } from "@/types";

export interface HolidayUndoNotice {
  scheduleId: string;
  prevCourses: Course[];
  summary: string;
}

interface ScheduleToolsState {
  holidayUndo: HolidayUndoNotice | null;
  setHolidayUndo: (notice: HolidayUndoNotice | null) => void;
  clearHolidayUndo: () => void;
}

/** 课表工具共享轻量状态：同步「编辑」半屏触发的节假日调休撤销提示到课表主页 */
export const useScheduleTools = create<ScheduleToolsState>()((set) => ({
  holidayUndo: null,
  setHolidayUndo: (holidayUndo) => set({ holidayUndo }),
  clearHolidayUndo: () => set({ holidayUndo: null }),
}));
