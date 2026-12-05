import { router } from "expo-router";

import { CourseScheduleScreen } from "@/screens/CourseScheduleScreen";
import { useActiveSchedule } from "@/store/useStore";

function openFarm(handoff?: string) {
  router.push(handoff ? { pathname: "/farm", params: { handoff } } : "/farm");
}

export default function ScheduleTab() {
  const schedule = useActiveSchedule();
  return (
    <CourseScheduleScreen
      inTabBar
      // 切换课表或调整开学日期后重置浏览状态（回到当前周）
      key={`${schedule.id}:${schedule.startDate}`}
      onImport={() => router.push("/import")}
      onFarm={openFarm}
    />
  );
}
