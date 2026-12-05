import { useEffect, useMemo, useState } from "react";
import { AppState, DeviceEventEmitter } from "react-native";
import { syncCourseWidgets } from "@/services/courseWidget";
import { useDataSession } from "@/store/useDataSession";
import { useSettings } from "@/store/useSettings";
import { useActiveSchedule, useStore } from "@/store/useStore";
import { useWidgetSettings } from "@/store/useWidgetSettings";
import { usePrismTheme } from "@/theme/PrismThemeProvider";
import { buildWidgetThemeColors, resolveWidgetSurfaceStyle } from "@/utils/courseWidget";

export function CourseWidgetSync() {
  const schedule = useActiveSchedule();
  const count = useWidgetSettings((s) => s.count);
  const theme = useWidgetSettings((s) => s.theme);
  const accent = useWidgetSettings((s) => s.accent);
  const rawStyle = useWidgetSettings((s) => s.style);
  const style = resolveWidgetSurfaceStyle(rawStyle);
  const mode = useWidgetSettings((s) => s.mode);
  const primaryColor = useSettings((s) => s.primaryColor);
  const { effectiveColorStyle } = usePrismTheme();

  const themeColors = useMemo(
    () => buildWidgetThemeColors(primaryColor, effectiveColorStyle),
    [primaryColor, effectiveColorStyle],
  );

  const [ready, setReady] = useState(false);
  const restoring = useDataSession(s => s.restoring);
  const revision = useDataSession(s => s.revision);
  const [resume, setResume] = useState(0);
  useEffect(() => {
    const check = () =>
      setReady(useStore.persist.hasHydrated() && useWidgetSettings.persist.hasHydrated());
    const a = useStore.persist.onFinishHydration(check);
    const b = useWidgetSettings.persist.onFinishHydration(check);
    check();
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") setResume((v) => v + 1);
    });
    const timeSub = DeviceEventEmitter?.addListener?.("CourseSystemTimeChanged", () => {
      setResume((v) => v + 1);
    });
    return () => {
      a();
      b();
      listener.remove();
      timeSub?.remove();
    };
  }, []);

  useEffect(() => {
    if (!ready || restoring) return;
    // Debounce edits; the native module serially persists the latest full schedule.
    const timer = setTimeout(() => {
      void syncCourseWidgets(schedule, count, theme, accent, {
        style,
        mode,
        themeColors,
      }).catch((error) => console.warn("桌面课表同步失败", error));
    }, 250);
    return () => clearTimeout(timer);
  }, [ready, restoring, revision, schedule, count, theme, accent, style, mode, themeColors, resume]);
  return null;
}
