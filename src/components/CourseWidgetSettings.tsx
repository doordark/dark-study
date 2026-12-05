import { rgba } from "@/theme/hct";
import { PrismButton, PrismCard, PrismChip, PrismListGroup } from "@/components/prism";
import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { useColorScheme } from "nativewind";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AppState,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { usePrismNestedFill } from "@/components/prism/PrismLiquidGlass";
import { PrismSegmentedControl } from "@/components/prism/PrismSegmentedControl";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import { coursePalette } from "@/constants/palette";
import { WIDGET_ACCENTS, widgetAccent } from "@/constants/widgetPalette";
import { useForegroundClock } from "@/hooks/useForegroundClock";
import { selectHaptic } from "@/utils/haptics";
import {
  courseWidgetsAvailable,
  getCourseWidgetStatus,
  pinCourseWidget,
  syncCourseWidgets,
  type WidgetStatus,
} from "@/services/courseWidget";
import { useActiveSchedule } from "@/store/useStore";
import { useSettings } from "@/store/useSettings";
import { useWidgetSettings } from "@/store/useWidgetSettings";
import {
  buildWidgetThemeColors,
  resolveWidgetSurfaceStyle,
  todayWidgetCourses,
  upcomingWidgetCourses,
  weekWidgetDays,
  WIDGET_DISPLAY_MODES,
  WIDGET_SHAPES,
  WIDGET_SURFACE_STYLES,
  widgetAccentColors,
  widgetDayLabel,
  widgetGlowColor,
  widgetMeta,
  widgetRowSkin,
  type WeekWidgetDay,
  type WidgetCourse,
  type WidgetDisplayMode,
  type WidgetRowSkin,
  type WidgetShape,
  type WidgetSurfaceStyle,
} from "@/utils/courseWidget";

const THEME_OPTIONS = [
  { key: "system", label: "跟随系统", icon: "phone-portrait-outline" as const },
  { key: "dark", label: "深色", icon: "moon-outline" as const },
  { key: "light", label: "浅色", icon: "sunny-outline" as const },
] as const;

type PreviewLens = "live" | "demo" | "empty";

const LIGHT_BADGE_TEXT: Record<string, string> = {
  sky: "#0284C7",
  violet: "#7C3AED",
  emerald: "#059669",
  amber: "#B45309",
  rose: "#E11D48",
  cyan: "#0891B2",
};

function buildDemoCourses(now: Date): WidgetCourse[] {
  const base = now.getTime();
  return [
    {
      id: "demo-1",
      name: "高等数学 (上)",
      classroom: "教三-201",
      teacher: "林教授",
      start: base - 18 * 60_000,
      end: base + 42 * 60_000,
      time: "08:00–09:45",
      color: "sky",
    },
    {
      id: "demo-2",
      name: "数据结构与算法",
      classroom: "信息楼 B305",
      teacher: "陈老师",
      start: base + 90 * 60_000,
      end: base + 195 * 60_000,
      time: "10:05–11:50",
      color: "violet",
    },
    {
      id: "demo-3",
      name: "大学物理实验",
      classroom: "实验楼 A402",
      teacher: "周老师",
      start: base + 270 * 60_000,
      end: base + 375 * 60_000,
      time: "14:00–15:45",
      color: "emerald",
    },
    {
      id: "demo-4",
      name: "计算机组成原理",
      classroom: "教一-108",
      teacher: "王教授",
      start: base + 24 * 60 * 60_000,
      end: base + 25.75 * 60 * 60_000,
      time: "08:00–09:45",
      color: "amber",
    },
  ];
}

function buildDemoWeekDays(now: Date): WeekWidgetDay[] {
  const todayWeekday = now.getDay() === 0 ? 7 : now.getDay();
  return [
    {
      weekday: 1,
      dayLabel: "周一",
      isToday: todayWeekday === 1,
      courses: [
        { id: "demo-w1", name: "高等数学", startTime: "08:00", classroom: "教三-201", color: "sky" },
        { id: "demo-w2", name: "线性代数", startTime: "10:05", classroom: "教二-104", color: "cyan" },
      ],
    },
    {
      weekday: 2,
      dayLabel: "周二",
      isToday: todayWeekday === 2,
      courses: [
        { id: "demo-w3", name: "数据结构与算法", startTime: "10:05", classroom: "信息楼 B305", color: "violet" },
      ],
    },
    {
      weekday: 3,
      dayLabel: "周三",
      isToday: todayWeekday === 3,
      courses: [
        { id: "demo-w4", name: "大学物理实验", startTime: "14:00", classroom: "实验楼 A402", color: "emerald" },
        { id: "demo-w5", name: "形势与政策", startTime: "16:00", classroom: "博学楼 302", color: "rose" },
      ],
    },
    {
      weekday: 4,
      dayLabel: "周四",
      isToday: todayWeekday === 4,
      courses: [
        { id: "demo-w6", name: "计算机组成原理", startTime: "08:00", classroom: "教一-108", color: "amber" },
      ],
    },
    {
      weekday: 5,
      dayLabel: "周五",
      isToday: todayWeekday === 5,
      courses: [
        { id: "demo-w7", name: "软件工程导论", startTime: "14:00", classroom: "信息楼 A201", color: "sky" },
      ],
    },
    { weekday: 6, dayLabel: "周六", isToday: todayWeekday === 6, courses: [] },
    { weekday: 7, dayLabel: "周日", isToday: todayWeekday === 7, courses: [] },
  ];
}

function ShapeMiniDiagram({
  shapeKey,
  active,
}: {
  shapeKey: WidgetShape;
  active: boolean;
}) {
  const { colorScheme } = usePrismTheme();
  const blockFill = usePrismNestedFill("block");
  const accentHex = active ? colorScheme.onPrimary : colorScheme.primary;
  const frameBg = active ? rgba(colorScheme.onPrimary, 0.16) : blockFill;
  const frameBorder = active ? rgba(colorScheme.onPrimary, 0.85) : colorScheme.outlineVariant;
  const pillMuted = active ? rgba(colorScheme.onPrimary, 0.36) : rgba(colorScheme.onSurfaceVariant, 0.24);
  const width = shapeKey === "square" ? 30 : 48;
  const height = shapeKey === "rectangle" ? 24 : 30;
  const bars = shapeKey === "large" ? 3 : 2;

  return (
    <View
      style={{
        width,
        height,
        borderRadius: 7,
        borderWidth: 1.5,
        borderColor: frameBorder,
        backgroundColor: frameBg,
        padding: 3.5,
        justifyContent: "space-between",
      }}
    >
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <View
          style={{
            width: shapeKey === "square" ? 11 : 18,
            height: 2.5,
            borderRadius: 2,
            backgroundColor: active ? accentHex : pillMuted,
          }}
        />
        <View
          style={{
            width: 5,
            height: 2.5,
            borderRadius: 2,
            backgroundColor: pillMuted,
          }}
        />
      </View>
      <View style={{ gap: 2.2 }}>
        {Array.from({ length: bars }).map((_, idx) => (
          <View
            key={idx}
            style={{
              height: shapeKey === "large" ? 4.2 : 5,
              borderRadius: 2.5,
              backgroundColor:
                idx === 0
                  ? active
                    ? `${accentHex}55`
                    : pillMuted
                  : colorScheme.divider,
              flexDirection: "row",
              alignItems: "center",
              paddingHorizontal: 2,
            }}
          >
            <View
              style={{
                width: 2,
                height: "65%",
                borderRadius: 1,
                backgroundColor: idx === 0 ? accentHex : pillMuted,
              }}
            />
          </View>
        ))}
      </View>
    </View>
  );
}

/** 预览课程行外壳：按 4 种质感渲染底色/晕染/高光/描边、变形色条与进行中进度条 */
function PreviewRowShell({
  surfaceStyle,
  skin,
  compactCard,
  paddingVertical,
  solidHex,
  ongoing = false,
  progressPct = 0,
  children,
}: {
  surfaceStyle: WidgetSurfaceStyle;
  skin: WidgetRowSkin;
  compactCard: boolean;
  paddingVertical: number;
  solidHex: string;
  ongoing?: boolean;
  progressPct?: number;
  children: React.ReactNode;
}) {
  const barWidth = compactCard
    ? Math.max(2.5, skin.bar.width - 0.5)
    : skin.bar.width;
  const barHeight = skin.bar.height
    ? compactCard
      ? skin.bar.height - 2
      : skin.bar.height
    : undefined;
  const barStyle = {
    width: barWidth,
    ...(barHeight
      ? { height: barHeight, alignSelf: "center" as const }
      : { alignSelf: "stretch" as const, marginVertical: compactCard ? 1.5 : 2 }),
    borderRadius: skin.bar.radius,
  };
  const isVerticalGradient = surfaceStyle === "glass";

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        borderRadius: skin.radius,
        overflow: "hidden",
        paddingHorizontal: compactCard ? 7 : 9,
        paddingVertical,
        backgroundColor: skin.baseColor,
        borderWidth: skin.borderWidth,
        borderColor: skin.borderColor,
      }}
    >
      {surfaceStyle !== "flat" ? (
        <LinearGradient
          pointerEvents="none"
          colors={[skin.tintColors[0], skin.tintColors[1]]}
          start={isVerticalGradient ? { x: 0.5, y: 0 } : { x: 0, y: 0.5 }}
          end={isVerticalGradient ? { x: 0.5, y: 1 } : { x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      {skin.highlightColors ? (
        <LinearGradient
          pointerEvents="none"
          colors={skin.highlightColors as [string, string, ...string[]]}
          locations={skin.highlightColors.length === 3 ? [0, 0.45, 1] : [0, 1]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      {skin.bar.colors[0] !== skin.bar.colors[1] ? (
        <LinearGradient
          colors={[skin.bar.colors[0], skin.bar.colors[1]]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={barStyle}
        />
      ) : (
        <View style={[barStyle, { backgroundColor: skin.bar.colors[0] }]} />
      )}
      <View style={{ flex: 1, paddingLeft: compactCard ? 6 : 8 }}>
        {children}
        {ongoing ? (
          <View
            style={{
              height: 2.5,
              marginTop: 3,
              borderRadius: 2,
              overflow: "hidden",
              backgroundColor: skin.solidRow
                ? "rgba(255,255,255,0.25)"
                : rgba(solidHex, 0.25),
            }}
          >
            <View
              style={{
                height: "100%",
                width: `${progressPct}%`,
                borderRadius: 2,
                backgroundColor: skin.solidRow ? "#FFFFFF" : solidHex,
              }}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}

export function CourseWidgetSettings() {
  const { colorScheme } = usePrismTheme();
  const sectionLabelSize = useScaledFont(13);
  const segBg = usePrismNestedFill("block");
  const { colorScheme: systemScheme } = useColorScheme();
  const systemDark = systemScheme !== "light";
  const schedule = useActiveSchedule();
  const primaryColor = useSettings((s) => s.primaryColor);
  const { effectiveColorStyle } = usePrismTheme();
  const shape = useWidgetSettings((s) => s.shape);
  const theme = useWidgetSettings((s) => s.theme);
  const accent = useWidgetSettings((s) => s.accent);
  const rawStyle = useWidgetSettings((s) => s.style);
  const style = resolveWidgetSurfaceStyle(rawStyle);
  const mode = useWidgetSettings((s) => s.mode ?? "upcoming");
  const count = useWidgetSettings((s) => s.count);
  const setShape = useWidgetSettings((s) => s.setShape);
  const setTheme = useWidgetSettings((s) => s.setTheme);
  const setAccent = useWidgetSettings((s) => s.setAccent);
  const setStyle = useWidgetSettings((s) => s.setStyle);
  const setMode = useWidgetSettings((s) => s.setMode);
  const setCount = useWidgetSettings((s) => s.setCount);

  const themeColors = useMemo(
    () => buildWidgetThemeColors(primaryColor, effectiveColorStyle),
    [primaryColor, effectiveColorStyle],
  );

  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<WidgetStatus | null>(null);
  const [message, setMessage] = useState<{ tone: "info" | "success" | "warn"; text: string } | null>(null);
  const [previewLens, setPreviewLens] = useState<PreviewLens>("live");
  const mountedRef = useRef(true);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refreshStatus = useCallback(async () => {
    try {
      const value = await getCourseWidgetStatus();
      if (mountedRef.current) setStatus(value);
      return value;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const run = () => {
      void getCourseWidgetStatus()
        .then((value) => {
          if (mountedRef.current) setStatus(value);
        })
        .catch(() => {});
    };
    run();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") run();
    });
    return () => {
      mountedRef.current = false;
      if (pollTimerRef.current) {
        clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      sub.remove();
    };
  }, []);

  const syncExtraNow = useCallback(
    (nextStyle: WidgetSurfaceStyle, nextMode: WidgetDisplayMode) => {
      void syncCourseWidgets(schedule, count, theme, accent, {
        style: nextStyle,
        mode: nextMode,
        themeColors,
      }).catch(() => {});
    },
    [schedule, count, theme, accent, themeColors],
  );

  const now = useForegroundClock();
  const selectedShape = WIDGET_SHAPES.find((s) => s.key === shape) ?? WIDGET_SHAPES[1];
  const selectedStyleMeta =
    WIDGET_SURFACE_STYLES.find((s) => s.key === style) ?? WIDGET_SURFACE_STYLES[0];
  const selectedAccentColor =
    accent === "theme" ? colorScheme.primary : widgetAccent(accent).color;
  const widgetDark = theme === "dark" || (theme === "system" && systemDark);
  const colors = widgetAccentColors(accent, theme, systemDark, style, themeColors);
  const glowColor = widgetGlowColor(style, colors.brand, widgetDark);

  const upcoming = useMemo(() => upcomingWidgetCourses(schedule, now), [schedule, now]);
  const todayList = useMemo(() => todayWidgetCourses(upcoming, now), [upcoming, now]);
  const demoList = useMemo(() => buildDemoCourses(now), [now]);
  const liveWeekDays = useMemo(() => weekWidgetDays(schedule, now), [schedule, now]);
  const demoWeekDays = useMemo(() => buildDemoWeekDays(now), [now]);

  const effectivePreviewCourses = useMemo(() => {
    if (previewLens === "empty") return [];
    if (previewLens === "demo") return demoList.slice(0, Math.min(count, selectedShape.capacity));
    const source = mode === "today" ? todayList : upcoming;
    return source.slice(0, Math.min(count, selectedShape.capacity));
  }, [previewLens, demoList, mode, todayList, upcoming, count, selectedShape.capacity]);

  const effectiveWeekDays = useMemo(() => {
    if (previewLens === "empty") return [];
    return previewLens === "demo" ? demoWeekDays : liveWeekDays;
  }, [previewLens, demoWeekDays, liveWeekDays]);

  const activeWeekDays = useMemo(
    () =>
      effectiveWeekDays
        .filter((d) => d.courses.length > 0)
        .slice(0, selectedShape.capacity),
    [effectiveWeekDays, selectedShape.capacity],
  );

  const compactCard = shape === "square";
  const fullMeta = useMemo(() => widgetMeta(schedule, now, false), [schedule, now]);
  const compactMeta = useMemo(() => widgetMeta(schedule, now, true), [schedule, now]);
  const metaParts = useMemo(() => {
    const raw = compactCard ? compactMeta : fullMeta;
    const pieces = raw.split(" ");
    const weekday = pieces.pop() ?? "";
    return { left: pieces.join(" "), weekday };
  }, [compactCard, compactMeta, fullMeta]);

  const nextHint = useMemo(() => {
    if (previewLens === "empty") {
      return "下节 · 明天 08:00 高等数学 (上)";
    }
    if ((mode === "today" || mode === "week") && upcoming.length > 0) {
      const next = upcoming[0];
      const startClock = next.time.split("–")[0] ?? next.time;
      return `下节 · ${widgetDayLabel(next.start, now)} ${startClock} ${next.name}`;
    }
    return null;
  }, [previewLens, mode, upcoming, now]);

  const timeString = useMemo(() => {
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    return `${hh}:${mm}`;
  }, [now]);

  const handleAdd = async () => {
    selectHaptic();
    setBusy(true);
    setMessage({ tone: "info", text: "正在同步课表并唤起系统添加弹窗…" });
    try {
      const before = await refreshStatus();
      if (before && before.registered !== 3) {
        setMessage({
          tone: "warn",
          text: `系统当前仅识别 ${before.registered}/3 种组件，请安装最新完整 APK 后重试。`,
        });
        return;
      }
      await syncCourseWidgets(schedule, count, theme, accent, { style, mode });
      const pinned = await pinCourseWidget(shape);
      if (!pinned) {
        setMessage({
          tone: "warn",
          text: "当前桌面未响应应用内一键添加，请长按桌面空白处在「小部件 / 小组件」中添加。",
        });
        return;
      }
      if (!mountedRef.current) return;
      setMessage({ tone: "info", text: "已向桌面发起添加请求，请在系统弹窗中确认…" });
      if (before) {
        for (let i = 0; i < 6; i++) {
          if (!mountedRef.current) return;
          await new Promise<void>((resolve) => {
            pollTimerRef.current = setTimeout(() => {
              pollTimerRef.current = null;
              resolve();
            }, 900);
          });
          if (!mountedRef.current) return;
          const after = await refreshStatus();
          if (!mountedRef.current) return;
          if (after && after.installed > before.installed) {
            setMessage({
              tone: "success",
              text: `已成功添加「${selectedShape.label}」，返回桌面即可查看！`,
            });
            return;
          }
        }
      }
      if (!mountedRef.current) return;
      setMessage({
        tone: "info",
        text: "若未弹出系统确认框，请检查系统「桌面快捷方式」权限，或长按桌面手动添加。",
      });
    } catch (error) {
      if (!mountedRef.current) return;
      setMessage({
        tone: "warn",
        text: `添加未完成：${error instanceof Error ? error.message : "请检查系统权限后重试"}`,
      });
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  const statusLabel = Platform.OS !== "android" ? "仅限预览"
    : !courseWidgetsAvailable ? "需安装 APK"
    : !status ? "检测中"
    : status.registered < 3 ? `已识别 ${status.registered}/3`
    : status.installed > 0 ? `桌面已放 ${status.installed} 个`
    : "3 款组件就绪";

  const messageColor = message?.tone === "success" ? colorScheme.success
    : message?.tone === "warn" ? colorScheme.warning : colorScheme.primary;

  const stageGradient: readonly [string, string, string] = widgetDark
    ? ["#0D1829", "#182843", "#121C30"]
    : ["#9FB9C9", "#B9C6B8", "#9DB0BD"];

  const sectionLabelStyle = {
    fontSize: sectionLabelSize,
    fontWeight: "600" as const,
    color: colorScheme.onSurfaceVariant,
    marginBottom: 8,
  };

  const canAdd = Platform.OS === "android" && courseWidgetsAvailable;
  const unsupportedText = Platform.OS === "android"
    ? "需安装完整版 APK 才能添加到桌面，Expo Go 仅支持预览。"
    : "桌面课表小组件仅支持 Android。";

  return (
    <View style={{ gap: 14 }}>
      <PrismListGroup
        header="桌面小组件"
        headerTrailing={
          <PrismChip
            label={statusLabel}
            icon="refresh-outline"
            size="sm"
            tone="neutral"
            onPress={() => { void refreshStatus(); }}
          />
        }
      >
        <View style={{ padding: 16 }}>
          {/* 顶部实时预览舞台（模拟真实澎湃 OS 桌面/负一屏壁纸光影） */}
          <View
            style={{
              borderRadius: 22,
              overflow: "hidden",
              borderWidth: 1,
              borderColor: systemDark ? "rgba(255,255,255,0.10)" : "rgba(15,23,42,0.08)",
            }}
          >
            <LinearGradient
              colors={stageGradient}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={{ paddingHorizontal: 14, paddingTop: 10, paddingBottom: 12 }}
            >
              {/* 柔和背景光斑，还原负一屏/桌面高斯模糊壁纸氛围 */}
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  top: -28,
                  right: -20,
                  width: 120,
                  height: 120,
                  borderRadius: 60,
                  backgroundColor: `${selectedAccentColor}30`,
                }}
              />
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  bottom: -36,
                  left: -18,
                  width: 110,
                  height: 110,
                  borderRadius: 55,
                  backgroundColor: widgetDark ? "rgba(129,140,248,0.20)" : "rgba(251,191,36,0.22)",
                }}
              />

              {/* 模拟顶部迷你状态栏 + 预览镜头切换 */}
              <View className="mb-3 flex-row items-center justify-between">
                <View className="flex-row items-center gap-1.5">
                  <Text
                    style={{
                      fontSize: 10.5,
                      fontWeight: "700",
                      color: "rgba(255,255,255,0.88)",
                      letterSpacing: 0.3,
                    }}
                  >
                    {timeString}
                  </Text>
                  <Text
                    style={{
                      fontSize: 9.5,
                      color: "rgba(255,255,255,0.68)",
                    }}
                  >
                    · {selectedShape.size} {selectedStyleMeta.label}
                  </Text>
                </View>

                <PrismSegmentedControl
                  style={{ width: 119 }}
                  value={previewLens}
                  onChange={setPreviewLens}
                  options={[
                    { key: "live", label: "实时" },
                    { key: "demo", label: "样例" },
                    { key: "empty", label: "无课" },
                  ]}
                />
              </View>

              {/* 真实比例卡片预览 */}
              <View
                style={{
                  width: shape === "square" ? 172 : "100%",
                  minHeight: shape === "large" ? 248 : 148,
                  alignSelf: "center",
                  borderRadius: 24,
                  overflow: "hidden",
                  borderWidth: 1,
                  borderColor: colors.border,
                  shadowColor: "#000000",
                  shadowOpacity: widgetDark ? 0.36 : 0.14,
                  shadowRadius: 14,
                  shadowOffset: { width: 0, height: 6 },
                }}
              >
                <LinearGradient
                  colors={[colors.background, colors.backgroundEnd]}
                  start={{ x: 0.5, y: 0 }}
                  end={{ x: 0.5, y: 1 }}
                  style={{
                    flex: 1,
                    paddingHorizontal: compactCard ? 12 : 15,
                    paddingVertical: compactCard ? 11 : 12,
                  }}
                >
                  {style === "glass" ? (
                    <LinearGradient
                      pointerEvents="none"
                      colors={
                        widgetDark
                          ? ["rgba(255,255,255,0.16)", "rgba(255,255,255,0.02)", "rgba(255,255,255,0.08)"]
                          : ["rgba(255,255,255,0.52)", "rgba(255,255,255,0.06)", "rgba(255,255,255,0.22)"]
                      }
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={StyleSheet.absoluteFill}
                    />
                  ) : null}
                  {glowColor ? (
                    <View
                      pointerEvents="none"
                      style={{
                        position: "absolute",
                        right: -50,
                        top: -60,
                        width: 160,
                        height: 160,
                        borderRadius: 80,
                        backgroundColor: glowColor,
                        opacity: 0.72,
                      }}
                    />
                  ) : null}
                  {/* 单行清爽顶栏（与澎湃 OS 负一屏卡片同级排版） */}
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      marginBottom: 8,
                    }}
                  >
                    <Text
                      numberOfLines={1}
                      style={{
                        flex: 1,
                        color: colors.ink,
                        fontSize: compactCard ? 12 : 13.5,
                        fontWeight: "700",
                      }}
                    >
                      {schedule?.name?.trim() || "我的课表"}
                    </Text>
                    {!!metaParts.left ? (
                      <Text
                        numberOfLines={1}
                        style={{
                          marginLeft: 6,
                          color: colors.muted,
                          fontSize: compactCard ? 10 : 11,
                          fontWeight: "500",
                        }}
                      >
                        {metaParts.left}
                      </Text>
                    ) : null}
                    <Text
                      numberOfLines={1}
                      style={{
                        marginLeft: 4,
                        color: colors.weekdayHighlight,
                        fontSize: compactCard ? 10.5 : 11,
                        fontWeight: "700",
                      }}
                    >
                      {metaParts.weekday}
                    </Text>
                    <Text
                      style={{
                        marginLeft: 5,
                        color: colors.brand,
                        fontSize: 11.5,
                        fontWeight: "700",
                      }}
                    >
                      ↻
                    </Text>
                  </View>

                  {/* 课程列表 / 本周一览 / 可爱空态 */}
                  {mode === "week" ? (
                    activeWeekDays.length > 0 ? (
                      <View style={{ flex: 1, gap: 5, justifyContent: "center" }}>
                        {!compactCard && effectiveWeekDays.length === 7 ? (
                          <View
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              justifyContent: "space-between",
                              marginBottom: 1,
                              paddingHorizontal: 2,
                            }}
                          >
                            {effectiveWeekDays.map((day) => {
                              const hasClass = day.courses.length > 0;
                              return (
                                <View
                                  key={day.weekday}
                                  style={{
                                    flex: 1,
                                    alignItems: "center",
                                    paddingVertical: 2,
                                    borderRadius: 7,
                                    backgroundColor: day.isToday
                                      ? `${colors.brand}${widgetDark ? "2B" : "1F"}`
                                      : "transparent",
                                  }}
                                >
                                  <Text
                                    style={{
                                      fontSize: 9,
                                      fontWeight: day.isToday ? "800" : "600",
                                      color: day.isToday ? colors.brand : colors.muted,
                                    }}
                                  >
                                    {day.dayLabel.replace("周", "")}
                                  </Text>
                                  <View
                                    style={{
                                      marginTop: 2,
                                      width: 4,
                                      height: 4,
                                      borderRadius: 2,
                                      backgroundColor: hasClass
                                        ? day.isToday
                                          ? colors.brand
                                          : (coursePalette[day.courses[0].color] ?? coursePalette.sky).solid
                                        : widgetDark
                                          ? "rgba(255,255,255,0.14)"
                                          : "rgba(15,23,42,0.12)",
                                    }}
                                  />
                                </View>
                              );
                            })}
                          </View>
                        ) : null}

                        {activeWeekDays.map((day) => {
                          const primary = day.courses[0];
                          const solid = (coursePalette[primary.color] ?? coursePalette.sky).solid;
                          const skin = widgetRowSkin(style, solid, widgetDark, day.isToday);
                          const readableBadgeInk = widgetDark
                            ? solid
                            : (LIGHT_BADGE_TEXT[primary.color] ?? solid);
                          const joined = day.courses.map((c) => c.name).join(" / ");
                          const badgeText = day.isToday
                            ? day.courses.length > 1
                              ? `今天 · ${day.courses.length}节`
                              : "今天"
                            : day.courses.length > 1
                              ? `${day.courses.length}节`
                              : day.dayLabel;
                          const rowInk = skin.solidRow ? "#FFFFFF" : colors.ink;
                          const rowSubColor = skin.solidRow
                            ? "rgba(255,255,255,0.95)"
                            : day.isToday
                              ? readableBadgeInk
                              : colors.muted;

                          return (
                            <PreviewRowShell
                              key={day.weekday}
                              surfaceStyle={style}
                              skin={skin}
                              compactCard={compactCard}
                              paddingVertical={compactCard ? 5.5 : 6}
                              solidHex={solid}
                            >
                              <View style={{ flexDirection: "row", alignItems: "center" }}>
                                <Text
                                  numberOfLines={1}
                                  style={{
                                    flex: 1,
                                    color: rowInk,
                                    fontSize: compactCard ? 11 : 12,
                                    fontWeight: "700",
                                  }}
                                >
                                  {compactCard || day.courses.length > 1
                                    ? `${day.dayLabel} · ${joined}`
                                    : primary.name}
                                </Text>
                                {!compactCard ? (
                                  <View
                                    style={{
                                      marginLeft: 6,
                                      paddingHorizontal: 6,
                                      paddingVertical: 1.5,
                                      borderRadius: skin.badge.radius,
                                      backgroundColor: skin.solidRow
                                        ? "rgba(255,255,255,0.20)"
                                        : day.isToday
                                          ? skin.deepHex
                                          : skin.badge.bg,
                                      borderWidth:
                                        !skin.solidRow && !day.isToday && skin.badge.border ? 1 : 0,
                                      borderColor: skin.badge.border ?? "transparent",
                                    }}
                                  >
                                    <Text
                                      style={{
                                        fontSize: 8.5,
                                        fontWeight: "700",
                                        color:
                                          skin.solidRow || day.isToday
                                            ? "#FFFFFF"
                                            : readableBadgeInk,
                                      }}
                                    >
                                      {badgeText}
                                    </Text>
                                  </View>
                                ) : null}
                              </View>
                              <Text
                                numberOfLines={1}
                                style={{
                                  marginTop: 2,
                                  fontSize: compactCard ? 9.5 : 10,
                                  color: rowSubColor,
                                  fontWeight: day.isToday ? "600" : "500",
                                }}
                              >
                                {day.courses.length === 1
                                  ? `${compactCard ? "" : `${day.dayLabel} `}${primary.startTime} · ${primary.classroom || "教室待定"}`
                                  : `${primary.startTime} 起 · 共 ${day.courses.length} 门课`}
                              </Text>
                            </PreviewRowShell>
                          );
                        })}
                      </View>
                    ) : (
                      <View
                        style={{
                          flex: 1,
                          alignItems: "center",
                          justifyContent: "center",
                          paddingVertical: 10,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: compactCard ? 14 : 16.5,
                            color: colors.emptyKaomoji,
                            letterSpacing: 0.5,
                          }}
                        >
                          {previewLens === "live" && schedule.courses.length === 0
                            ? "(っ˘ω˘ς)"
                            : "(〃'▽'〃)"}
                        </Text>
                        <Text
                          style={{
                            marginTop: 6,
                            fontSize: 12,
                            fontWeight: "500",
                            color: colors.muted,
                            textAlign: "center",
                          }}
                        >
                          {previewLens === "live" && schedule.courses.length === 0
                            ? "还没有课程 · 先导入课表吧"
                            : "本周没有课啦"}
                        </Text>
                        {nextHint && !compactCard ? (
                          <View
                            style={{
                              marginTop: 7,
                              paddingHorizontal: 9,
                              paddingVertical: 3,
                              borderRadius: 10,
                              backgroundColor: widgetDark
                                ? "rgba(255,255,255,0.10)"
                                : "rgba(15,23,42,0.06)",
                            }}
                          >
                            <Text
                              numberOfLines={1}
                              style={{ fontSize: 10, color: colors.muted }}
                            >
                              {nextHint}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    )
                  ) : effectivePreviewCourses.length > 0 ? (
                    <View style={{ flex: 1, gap: 6, justifyContent: "center" }}>
                      {effectivePreviewCourses.map((course, idx) => {
                        const solid = (coursePalette[course.color] ?? coursePalette.sky).solid;
                        const nowMs = now.getTime();
                        const ongoing = course.start <= nowMs && course.end > nowMs;
                        const remain = ongoing
                          ? Math.max(1, Math.ceil((course.end - nowMs) / 60_000))
                          : 0;
                        const progressPct =
                          ongoing && course.end > course.start
                            ? Math.min(
                                100,
                                Math.max(
                                  0,
                                  Math.round(((nowMs - course.start) * 100) / (course.end - course.start)),
                                ),
                              )
                            : 0;
                        const isToday = widgetDayLabel(course.start, now) === "今天";
                        const highlightRow = idx === 0 && (ongoing || isToday);
                        const skin = widgetRowSkin(style, solid, widgetDark, highlightRow);
                        const badgeText = ongoing
                          ? `还剩${remain}分`
                          : idx === 0 && isToday
                            ? "下节课"
                            : widgetDayLabel(course.start, now);
                        const readableBadgeInk = widgetDark
                          ? solid
                          : (LIGHT_BADGE_TEXT[course.color] ?? solid);
                        const rowInk = skin.solidRow ? "#FFFFFF" : colors.ink;
                        const rowMuted = skin.solidRow ? "rgba(255,255,255,0.95)" : colors.muted;
                        const rowDot = skin.solidRow ? "rgba(255,255,255,0.95)" : solid;

                        return (
                          <PreviewRowShell
                            key={course.id}
                            surfaceStyle={style}
                            skin={skin}
                            compactCard={compactCard}
                            paddingVertical={compactCard ? 6 : 7}
                            solidHex={solid}
                            ongoing={ongoing}
                            progressPct={progressPct}
                          >
                            <View style={{ flexDirection: "row", alignItems: "center" }}>
                              <Text
                                numberOfLines={1}
                                style={{
                                  flex: 1,
                                  color: rowInk,
                                  fontSize: compactCard ? 11.5 : 12.5,
                                  fontWeight: "700",
                                }}
                              >
                                {course.name}
                              </Text>
                              {!compactCard ? (
                                <View
                                  style={{
                                    marginLeft: 6,
                                    paddingHorizontal: 6,
                                    paddingVertical: 2,
                                    borderRadius: skin.badge.radius,
                                    backgroundColor: skin.solidRow
                                      ? "rgba(255,255,255,0.20)"
                                      : ongoing
                                        ? skin.deepHex
                                        : skin.badge.bg,
                                    borderWidth:
                                      !skin.solidRow && !ongoing && skin.badge.border ? 1 : 0,
                                    borderColor: skin.badge.border ?? "transparent",
                                  }}
                                >
                                  <Text
                                    style={{
                                      fontSize: 9,
                                      fontWeight: "700",
                                      color:
                                        skin.solidRow || ongoing ? "#FFFFFF" : readableBadgeInk,
                                    }}
                                  >
                                    {badgeText}
                                  </Text>
                                </View>
                              ) : null}
                            </View>

                            {compactCard ? (
                              <Text
                                numberOfLines={1}
                                style={{
                                  marginTop: 2.5,
                                  fontSize: 9.5,
                                  color: skin.solidRow
                                    ? "#FFFFFF"
                                    : ongoing
                                      ? readableBadgeInk
                                      : colors.muted,
                                  fontWeight: ongoing ? "700" : "500",
                                }}
                              >
                                {ongoing
                                  ? `还剩${remain}分 · ${course.classroom || "教室待定"}`
                                  : isToday
                                    ? `${course.time.split("–")[0] ?? course.time} · ${course.classroom || "教室待定"}`
                                    : `${badgeText} ${course.time.split("–")[0] ?? course.time}`}
                              </Text>
                            ) : (
                              <View
                                style={{
                                  flexDirection: "row",
                                  alignItems: "center",
                                  marginTop: 3,
                                }}
                              >
                                <Text style={{ fontSize: 10, color: rowMuted }}>
                                  {course.time}
                                </Text>
                                <Text
                                  style={{
                                    marginHorizontal: 5,
                                    fontSize: 10,
                                    fontWeight: "700",
                                    color: rowDot,
                                  }}
                                >
                                  ·
                                </Text>
                                <Text
                                  numberOfLines={1}
                                  style={{ flex: 1, fontSize: 10, color: rowMuted }}
                                >
                                  {course.classroom || "教室待定"}
                                </Text>
                              </View>
                            )}
                          </PreviewRowShell>
                        );
                      })}
                    </View>
                  ) : (
                    <View
                      style={{
                        flex: 1,
                        alignItems: "center",
                        justifyContent: "center",
                        paddingVertical: 10,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: compactCard ? 14 : 16.5,
                          color: colors.emptyKaomoji,
                          letterSpacing: 0.5,
                        }}
                      >
                        {previewLens === "live" && schedule.courses.length === 0
                          ? "(っ˘ω˘ς)"
                          : "(〃'▽'〃)"}
                      </Text>
                      <Text
                        style={{
                          marginTop: 6,
                          fontSize: 12,
                          fontWeight: "500",
                          color: colors.muted,
                          textAlign: "center",
                        }}
                      >
                        {previewLens === "live" && schedule.courses.length === 0
                          ? "还没有课程 · 先导入课表吧"
                          : "今天没有课啦"}
                      </Text>
                      {nextHint && !compactCard ? (
                        <View
                          style={{
                            marginTop: 7,
                            paddingHorizontal: 9,
                            paddingVertical: 3,
                            borderRadius: 10,
                            backgroundColor: widgetDark
                              ? "rgba(255,255,255,0.10)"
                              : "rgba(15,23,42,0.06)",
                          }}
                        >
                          <Text
                            numberOfLines={1}
                            style={{ fontSize: 10, color: colors.muted }}
                          >
                            {nextHint}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  )}
                </LinearGradient>
              </View>
            </LinearGradient>
          </View>
        </View>
      </PrismListGroup>

      <PrismListGroup header="外观">
        {/* 尺寸选择（带缩略布局示意） */}
        <View style={{ padding: 16 }}>
          <Text style={sectionLabelStyle}>卡片尺寸</Text>
          <View style={{ flexDirection: "row", gap: 6 }}>
            {WIDGET_SHAPES.map((item) => {
              const selected = shape === item.key;
              return (
                <PrismCard
                  key={item.key}
                  isSelected={selected}
                  fillsSelection
                  fill={selected ? undefined : segBg}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  accessibilityLabel={`${item.label} ${item.size}`}
                  onPress={() => setShape(item.key)}
                  haptic
                  style={{ flex: 1 }}
                  contentStyle={{ alignItems: "center", gap: 3, padding: 8 }}
                >
                  <ShapeMiniDiagram shapeKey={item.key} active={selected} />
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "700",
                      color: selected ? colorScheme.onPrimary : colorScheme.onSurface,
                    }}
                  >
                    {item.label}
                  </Text>
                  <Text
                    style={{
                      fontSize: 10,
                      color: selected
                        ? rgba(colorScheme.onPrimary, 0.84)
                        : colorScheme.onSurfaceVariant,
                    }}
                  >
                    {item.size}
                  </Text>
                </PrismCard>
              );
            })}
          </View>
        </View>

        {/* 卡片质感（与课程卡片 4 种样式完全统一：玻璃 / 气泡 / 柔雾 / 扁平） */}
        <View style={{ padding: 16 }}>
          <Text style={sectionLabelStyle}>卡片质感</Text>
          <PrismSegmentedControl
            options={WIDGET_SURFACE_STYLES}
            value={style}
            onChange={(next) => {
              setStyle(next);
              syncExtraNow(next, mode);
            }}
          />
        </View>

        {/* 深浅外观 */}
        <View style={{ padding: 16 }}>
          <Text style={sectionLabelStyle}>深浅外观</Text>
          <PrismSegmentedControl
            options={THEME_OPTIONS}
            value={theme}
            onChange={setTheme}
          />
        </View>

        {/* 主题色板（首位「跟随应用主题」，其后为预设色调） */}
        <View style={{ padding: 16 }}>
          <Text style={sectionLabelStyle}>主题色调</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 10, paddingTop: 0, paddingBottom: 4, paddingHorizontal: 2 }}
          >
            <PrismChip
              key="theme"
              label="跟随应用主题"
              leading={
                <View
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: AppCorner.full,
                    backgroundColor: colorScheme.primary,
                    borderColor: accent === "theme" ? colorScheme.onPrimary : colorScheme.divider,
                    borderWidth: accent === "theme" ? 1.5 : StyleSheet.hairlineWidth,
                  }}
                />
              }
              selected={accent === "theme"}
              accessibilityRole="radio"
              onPress={() => setAccent("theme")}
            />
            {WIDGET_ACCENTS.map((item) => {
              const isSelected = accent === item.key;
              return (
                <PrismChip
                  key={item.key}
                  label={item.label}
                  leading={
                    <View
                      style={{
                        width: 12,
                        height: 12,
                        borderRadius: AppCorner.full,
                        backgroundColor: item.color,
                        borderColor: isSelected ? colorScheme.onPrimary : colorScheme.divider,
                        borderWidth: isSelected ? 1.5 : StyleSheet.hairlineWidth,
                      }}
                    />
                  }
                  selected={isSelected}
                  accessibilityRole="radio"
                  onPress={() => setAccent(item.key)}
                />
              );
            })}
          </ScrollView>
        </View>
      </PrismListGroup>

      <PrismListGroup header="内容" footer={canAdd ? undefined : unsupportedText}>
        {/* 展示策略（智能预告 / 仅看今日 / 本周一览） */}
        <View style={{ padding: 16 }}>
          <Text style={sectionLabelStyle}>展示模式</Text>
          <PrismSegmentedControl
            options={WIDGET_DISPLAY_MODES}
            value={mode}
            onChange={(next) => {
              setMode(next);
              syncExtraNow(style, next);
            }}
          />
        </View>

        {/* 最多显示课程数 */}
        <View style={{ padding: 16 }}>
          <Text style={sectionLabelStyle}>最多显示课程</Text>
          <PrismSegmentedControl
            options={[1, 2, 3, 4, 5].map((n) => ({
              key: n, label: String(n), accessibilityLabel: `${n} 门课`,
            }))}
            value={count}
            onChange={setCount}
          />
        </View>

        {/* 反馈提示条 + 主操作按钮 */}
        {canAdd ? (
          <View style={{ padding: 16, gap: 12 }}>
            {message ? (
              <View
                accessibilityLiveRegion="polite"
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  borderRadius: 14,
                  paddingHorizontal: 12,
                  paddingVertical: 9,
                  backgroundColor: segBg,
                }}
              >
                <Ionicons
                  name={
                    message.tone === "success"
                      ? "checkmark-circle"
                      : message.tone === "warn"
                        ? "alert-circle"
                        : "information-circle"
                  }
                  size={16}
                  color={messageColor}
                />
                <Text
                  className="flex-1 text-[11.5px] leading-4"
                  style={{ color: colorScheme.onSurface }}
                >
                  {message.text}
                </Text>
              </View>
            ) : null}

            <PrismButton
              label={`添加「${selectedShape.label} ${selectedShape.size}」到桌面`}
              icon="add-circle-outline"
              loading={busy}
              fullWidth
              onPress={() => { void handleAdd(); }}
            />
          </View>
        ) : null}
      </PrismListGroup>
    </View>
  );
}
