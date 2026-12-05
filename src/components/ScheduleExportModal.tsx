import { UNIFIED_SHEET_HEIGHT_RATIO } from "@/components/prism/PrismSheet";
import Ionicons from "@expo/vector-icons/Ionicons";
import React, { useCallback, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useReducedMotion } from "react-native-reanimated";
import Svg, {
  Circle,
  ClipPath,
  Defs,
  G,
  Image as SvgImage,
  Line,
  LinearGradient as SvgLinearGradient,
  RadialGradient,
  Rect,
  Stop,
  Text as SvgText,
} from "react-native-svg";

import {
  prismAlert,
  PrismButton,
  PrismDialog,
  PrismListGroup,
  PrismSegmentedControl,
  PrismSheet,
  usePrismNestedFill,
} from "@/components/prism";
import { GradeExportTab } from "@/components/grades/GradeExportTab";
import { ExportScopeGroup } from "@/components/schedule/ExportScopeGroup";
import { WallpaperStyleGroups } from "@/components/schedule/WallpaperStyleGroups";
import { pickImageForBackground } from "@/services/fileImport";
import { useSettings } from "@/store/useSettings";
import { useStore } from "@/store/useStore";
import {
  buildAppThemePosterStyle,
  useWallpaperExportSettings,
  type WallpaperPosterStyleState,
} from "@/store/useWallpaperExportSettings";
import { rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import type { Schedule } from "@/types";
import { selectHaptic, successHaptic, tapHaptic, warnHaptic } from "@/utils/haptics";
import {
  countScheduleIcsEvents,
  formatScheduleTextSummary,
  shareScheduleIcsFile,
  type ScheduleTextFormat,
} from "@/utils/scheduleExport";
import {
  buildScheduleWallpaperSvgMarkup,
  buildWallpaperFileName,
  computeScheduleWallpaperLayout,
  exportWallpaperPng,
  openAppPermissionSettings,
  WALLPAPER_DEFAULT_HEIGHT,
  WALLPAPER_DEFAULT_WIDTH,
} from "@/utils/scheduleWallpaperExport";
import { getSemesterStatus } from "@/utils/time";

export interface ScheduleExportModalProps {
  visible: boolean;
  onExited?: () => void;
  onClose: () => void;
  schedule: Schedule;
  currentWeek: number;
  isDark?: boolean;
}

type ExportTab = "schedule" | "grades";

const WallpaperPosterCard = React.memo(function WallpaperPosterCard({
  schedule,
  week,
  styleState,
  svgRef,
  borderRadius = 28,
}: {
  schedule: Schedule;
  week: number;
  styleState: WallpaperPosterStyleState;
  svgRef?: React.RefObject<Svg | null>;
  borderRadius?: number;
}) {
  const uidPrefix = useId().replace(/[^\w-]/g, "");
  const allWeeks = Boolean(styleState.showAllWeeks);
  const layout = useMemo(
    () =>
      computeScheduleWallpaperLayout({
        schedule,
        week,
        allWeeks,
        tint: styleState.posterTint,
        posterDark: styleState.posterDark,
        showWeekend: styleState.showWeekend,
        bgMode: styleState.bgMode,
        bgImageUri: styleState.bgImageUri,
        bgImageDim: styleState.bgImageDim,
        cardStyle: styleState.cardStyle,
        showAccentBar: styleState.showAccentBar,
        showClassroom: styleState.showClassroom,
        showTeacher: styleState.showTeacher,
        showPeriodTime: styleState.showPeriodTime,
        width: WALLPAPER_DEFAULT_WIDTH,
        height: WALLPAPER_DEFAULT_HEIGHT,
      }),
    [schedule, week, allWeeks, styleState],
  );

  // 包含学期/列数/风格/周次模式的签名，防止 Android react-native-svg 切换时复用旧裁切区
  const layoutSig = `${schedule.id}-${styleState.showWeekend ? "7d" : "5d"}-${layout.allWeeks ? "all" : layout.week}-${layout.cardStyle}-${layout.bgMode}-${layout.courses.length}`;
  const bgId = `wpBg-${uidPrefix}`;
  const glow1Id = `wpGlow1-${uidPrefix}`;
  const glow2Id = `wpGlow2-${uidPrefix}`;
  const glow3Id = `wpGlow3-${uidPrefix}`;
  const bubbleDomeId = `wpBubbleDome-${uidPrefix}`;
  const bubbleBounceId = `wpBubbleBounce-${uidPrefix}`;
  const prismSheenId = `wpPrismSheen-${uidPrefix}`;
  const headerBaseY = layout.badge.y + 30;
  const isFlatStyle = layout.cardStyle === "flat";
  const courseTextPrimary = isFlatStyle ? "#FFFFFF" : layout.inkPrimary;
  const courseTextMuted = isFlatStyle ? "rgba(255,255,255,0.88)" : layout.inkMuted;

  return (
    <View
      style={{
        width: "100%",
        aspectRatio: layout.width / layout.height,
        borderRadius,
        borderCurve: "continuous",
        overflow: "hidden",
        borderWidth: 1,
        borderColor: layout.surfaceBorder,
      }}
    >
      <Svg
        key={layoutSig}
        ref={svgRef}
        width="100%"
        height="100%"
        viewBox={`0 0 ${layout.width} ${layout.height}`}
      >
        <Defs>
          <SvgLinearGradient id={bgId} x1="0%" y1="0%" x2="90%" y2="100%">
            <Stop offset="0%" stopColor={layout.gradientColors[0]} />
            <Stop offset="50%" stopColor={layout.gradientColors[1]} />
            <Stop offset="100%" stopColor={layout.gradientColors[2]} />
          </SvgLinearGradient>
          <RadialGradient id={glow1Id} cx="18%" cy="14%" r="55%">
            <Stop
              offset="0%"
              stopColor={`rgb(${layout.glowRgb[0]})`}
              stopOpacity={layout.glowOpacities[0]}
            />
            <Stop
              offset="100%"
              stopColor={`rgb(${layout.glowRgb[0]})`}
              stopOpacity={0}
            />
          </RadialGradient>
          <RadialGradient id={glow2Id} cx="85%" cy="32%" r="52%">
            <Stop
              offset="0%"
              stopColor={`rgb(${layout.glowRgb[1]})`}
              stopOpacity={layout.glowOpacities[1]}
            />
            <Stop
              offset="100%"
              stopColor={`rgb(${layout.glowRgb[1]})`}
              stopOpacity={0}
            />
          </RadialGradient>
          <RadialGradient id={glow3Id} cx="50%" cy="90%" r="58%">
            <Stop
              offset="0%"
              stopColor={`rgb(${layout.glowRgb[2]})`}
              stopOpacity={layout.glowOpacities[2]}
            />
            <Stop
              offset="100%"
              stopColor={`rgb(${layout.glowRgb[2]})`}
              stopOpacity={0}
            />
          </RadialGradient>
          <SvgLinearGradient id={bubbleDomeId} x1="50%" y1="0%" x2="50%" y2="100%">
            <Stop
              offset="0%"
              stopColor="#FFFFFF"
              stopOpacity={layout.posterDark ? 0.34 : 0.76}
            />
            <Stop
              offset="48%"
              stopColor="#FFFFFF"
              stopOpacity={layout.posterDark ? 0.06 : 0.16}
            />
            <Stop offset="100%" stopColor="#FFFFFF" stopOpacity={0} />
          </SvgLinearGradient>
          <SvgLinearGradient id={bubbleBounceId} x1="50%" y1="0%" x2="50%" y2="100%">
            <Stop offset="0%" stopColor="#FFFFFF" stopOpacity={0} />
            <Stop
              offset="100%"
              stopColor="#FFFFFF"
              stopOpacity={layout.posterDark ? 0.14 : 0.44}
            />
          </SvgLinearGradient>
          <SvgLinearGradient id={prismSheenId} x1="0%" y1="0%" x2="90%" y2="90%">
            <Stop
              offset="0%"
              stopColor="#FFFFFF"
              stopOpacity={layout.posterDark ? 0.18 : 0.52}
            />
            <Stop offset="100%" stopColor="#FFFFFF" stopOpacity={0} />
          </SvgLinearGradient>
          {layout.courses.map((course) => (
            <ClipPath
              key={`${course.clipId}-${uidPrefix}`}
              id={`${course.clipId}-${uidPrefix}`}
            >
              <Rect
                x={course.x}
                y={course.y}
                width={course.width}
                height={course.height}
                rx={course.rx}
                ry={course.rx}
              />
            </ClipPath>
          ))}
        </Defs>

        {/* 背景图层 */}
        {layout.bgMode === "solid" ? (
          <Rect
            x={0}
            y={0}
            width={layout.width}
            height={layout.height}
            fill={layout.solidColor}
          />
        ) : (
          <>
            <Rect
              x={0}
              y={0}
              width={layout.width}
              height={layout.height}
              fill={`url(#${bgId})`}
            />
            {layout.bgMode === "image" && layout.bgImageUri ? (
              <>
                <SvgImage
                  href={layout.bgImageUri}
                  x={0}
                  y={0}
                  width={layout.width}
                  height={layout.height}
                  preserveAspectRatio="xMidYMid slice"
                />
                <Rect
                  x={0}
                  y={0}
                  width={layout.width}
                  height={layout.height}
                  fill={layout.bgImageDimColor}
                />
              </>
            ) : layout.bgMode === "aurora" ? (
              <>
                <Circle
                  cx={Math.round(layout.width * 0.18)}
                  cy={Math.round(layout.height * 0.14)}
                  r={Math.round(layout.width * 0.56)}
                  fill={`url(#${glow1Id})`}
                />
                <Circle
                  cx={Math.round(layout.width * 0.85)}
                  cy={Math.round(layout.height * 0.32)}
                  r={Math.round(layout.width * 0.52)}
                  fill={`url(#${glow2Id})`}
                />
                <Circle
                  cx={Math.round(layout.width * 0.5)}
                  cy={Math.round(layout.height * 0.9)}
                  r={Math.round(layout.width * 0.58)}
                  fill={`url(#${glow3Id})`}
                />
              </>
            ) : null}
          </>
        )}

        {/* 海报页眉 */}
        <SvgText
          x={layout.card.x}
          y={headerBaseY}
          fill={layout.inkMuted}
          fontSize={22}
          fontWeight="700"
          letterSpacing={3.5}
        >
          DARK STUDY · TIMETABLE
        </SvgText>
        <SvgText
          x={layout.card.x}
          y={headerBaseY + 62}
          fill={layout.inkPrimary}
          fontSize={48}
          fontWeight="800"
        >
          {layout.scheduleName}
        </SvgText>

        {/* 右上角周次徽章 */}
        <Rect
          x={layout.badge.x}
          y={layout.badge.y}
          width={layout.badge.width}
          height={layout.badge.height}
          rx={layout.badge.rx}
          ry={layout.badge.rx}
          fill={layout.surfaceBg}
          stroke={layout.surfaceBorder}
          strokeWidth={2}
        />
        <SvgText
          x={layout.badge.x + layout.badge.width - 26}
          y={layout.badge.y + 48}
          textAnchor="end"
          fill={layout.inkPrimary}
          fontSize={32}
          fontWeight="800"
        >
          {layout.badgeTitle}
        </SvgText>
        {layout.dateRange ? (
          <SvgText
            x={layout.badge.x + layout.badge.width - 26}
            y={layout.badge.y + 82}
            textAnchor="end"
            fill={layout.inkMuted}
            fontSize={22}
            fontWeight="600"
          >
            {layout.dateRange}
          </SvgText>
        ) : null}

        {/* 玻璃课表网格容器 */}
        <Rect
          x={layout.card.x}
          y={layout.card.y}
          width={layout.card.width}
          height={layout.card.height}
          rx={layout.card.rx}
          ry={layout.card.rx}
          fill={layout.surfaceBg}
          stroke={layout.surfaceBorder}
          strokeWidth={2.5}
        />
        <Line
          x1={layout.card.x}
          y1={layout.gridTopY}
          x2={layout.card.x + layout.card.width}
          y2={layout.gridTopY}
          stroke={layout.gridLine}
          strokeWidth={2}
        />
        <Line
          x1={layout.card.x + layout.axisWidth}
          y1={layout.card.y}
          x2={layout.card.x + layout.axisWidth}
          y2={layout.card.y + layout.card.height}
          stroke={layout.gridLine}
          strokeWidth={2}
        />
        <SvgText
          x={layout.card.x + layout.axisWidth / 2}
          y={layout.card.y + layout.headerRowHeight / 2 + 9}
          textAnchor="middle"
          fill={layout.inkMuted}
          fontSize={22}
          fontWeight="700"
        >
          节
        </SvgText>

        {/* 表头星期与列线 */}
        {layout.days.map((day, idx) => (
          <G key={day.weekday}>
            {idx > 0 ? (
              <Line
                x1={day.x}
                y1={layout.gridTopY}
                x2={day.x}
                y2={layout.card.y + layout.card.height}
                stroke={layout.gridLine}
                strokeWidth={1.5}
              />
            ) : null}
            <SvgText
              x={day.centerX}
              y={
                day.dateLabel
                  ? layout.card.y + 42
                  : layout.card.y + layout.headerRowHeight / 2 + 10
              }
              textAnchor="middle"
              fill={layout.inkPrimary}
              fontSize={27}
              fontWeight="800"
            >
              {day.shortLabel}
            </SvgText>
            {day.dateLabel ? (
              <SvgText
                x={day.centerX}
                y={layout.card.y + 74}
                textAnchor="middle"
                fill={layout.inkMuted}
                fontSize={20}
                fontWeight="600"
              >
                {day.dateLabel}
              </SvgText>
            ) : null}
          </G>
        ))}

        {/* 左侧节次与横线 */}
        {layout.periods.map((p, idx) => {
          const axisCx = layout.card.x + layout.axisWidth / 2;
          return (
            <G key={p.index}>
              {idx > 0 ? (
                <Line
                  x1={layout.card.x}
                  y1={p.y}
                  x2={layout.card.x + layout.card.width}
                  y2={p.y}
                  stroke={layout.gridLine}
                  strokeWidth={1.5}
                />
              ) : null}
              <SvgText
                x={axisCx}
                y={layout.showPeriodTime ? p.centerY - 4 : p.centerY + 9}
                textAnchor="middle"
                fill={layout.inkPrimary}
                fontSize={layout.showPeriodTime ? 25 : 26}
                fontWeight="800"
              >
                {String(p.index)}
              </SvgText>
              {layout.showPeriodTime ? (
                <SvgText
                  x={axisCx}
                  y={p.centerY + 23}
                  textAnchor="middle"
                  fill={layout.inkMuted}
                  fontSize={18}
                  fontWeight="600"
                >
                  {p.startTime}
                </SvgText>
              ) : null}
            </G>
          );
        })}

        {/* 课程色块 */}
        {layout.courses.map((course) => {
          const textX = layout.showAccentBar ? course.x + 17 : course.x + 11;
          const firstLineY = course.y + 12 + course.nameFontSize;
          const metaY =
            firstLineY + course.nameLines.length * course.nameLineHeight + 4;
          const teacherY = metaY + course.metaFontSize + 8;
          return (
            <G
              key={`${course.clipId}-${uidPrefix}`}
              clipPath={`url(#${course.clipId}-${uidPrefix})`}
            >
              {isFlatStyle ? (
                <Rect
                  x={course.x}
                  y={course.y}
                  width={course.width}
                  height={course.height}
                  rx={course.rx}
                  ry={course.rx}
                  fill={course.solidFill}
                  fillOpacity={0.96}
                />
              ) : layout.cardStyle === "frosted" ? (
                <>
                  <Rect
                    x={course.x}
                    y={course.y}
                    width={course.width}
                    height={course.height}
                    rx={course.rx}
                    ry={course.rx}
                    fill={
                      layout.posterDark
                        ? "rgba(24,33,49,0.68)"
                        : "rgba(255,255,255,0.68)"
                    }
                  />
                  <Rect
                    x={course.x}
                    y={course.y}
                    width={course.width}
                    height={course.height}
                    rx={course.rx}
                    ry={course.rx}
                    fill={course.accentColor}
                    fillOpacity={course.fillOpacity}
                    stroke={
                      layout.posterDark
                        ? "rgba(255,255,255,0.24)"
                        : "rgba(255,255,255,0.88)"
                    }
                    strokeWidth={2}
                  />
                </>
              ) : layout.cardStyle === "glass" ? (
                <>
                  <Rect
                    x={course.x}
                    y={course.y}
                    width={course.width}
                    height={course.height}
                    rx={course.rx}
                    ry={course.rx}
                    fill={course.accentColor}
                    fillOpacity={course.fillOpacity}
                    stroke={course.accentColor}
                    strokeOpacity={course.strokeOpacity}
                    strokeWidth={2.2}
                  />
                  <Rect
                    x={course.x + 3}
                    y={course.y + 2}
                    width={Math.max(0, course.width - 6)}
                    height={Math.max(12, course.height * 0.45)}
                    rx={Math.max(4, course.rx - 2)}
                    ry={Math.max(4, course.rx - 2)}
                    fill={`url(#${bubbleDomeId})`}
                  />
                  <Rect
                    x={course.x + 6}
                    y={course.y + course.height * 0.77}
                    width={Math.max(0, course.width - 12)}
                    height={Math.max(8, course.height * 0.22)}
                    rx={Math.max(3, course.rx - 4)}
                    ry={Math.max(3, course.rx - 4)}
                    fill={`url(#${bubbleBounceId})`}
                  />
                </>
              ) : (
                <>
                  <Rect
                    x={course.x}
                    y={course.y}
                    width={course.width}
                    height={course.height}
                    rx={course.rx}
                    ry={course.rx}
                    fill={course.accentColor}
                    fillOpacity={course.fillOpacity}
                    stroke={
                      layout.posterDark
                        ? "rgba(255,255,255,0.28)"
                        : "rgba(255,255,255,0.76)"
                    }
                    strokeWidth={2}
                  />
                  <Rect
                    x={course.x}
                    y={course.y}
                    width={course.width}
                    height={course.height}
                    rx={course.rx}
                    ry={course.rx}
                    fill={`url(#${prismSheenId})`}
                  />
                </>
              )}
              {layout.showAccentBar ? (
                <Rect
                  x={course.x + 4}
                  y={course.y + 8}
                  width={5.5}
                  height={Math.max(12, course.height - 16)}
                  rx={2.75}
                  fill={isFlatStyle ? "rgba(255,255,255,0.74)" : course.accentColor}
                />
              ) : null}
              {course.nameLines.map((line, lineIdx) => (
                <SvgText
                  key={lineIdx}
                  x={textX}
                  y={firstLineY + lineIdx * course.nameLineHeight}
                  fill={courseTextPrimary}
                  fontSize={course.nameFontSize}
                  fontWeight="700"
                >
                  {line}
                </SvgText>
              ))}
              {course.metaText ? (
                <SvgText
                  x={textX}
                  y={metaY}
                  fill={courseTextMuted}
                  fontSize={course.metaFontSize}
                  fontWeight="600"
                >
                  {course.metaText}
                </SvgText>
              ) : null}
              {course.teacherText &&
              teacherY <= course.y + course.height - 8 ? (
                <SvgText
                  x={textX}
                  y={teacherY}
                  fill={courseTextMuted}
                  fontSize={Math.max(16, course.metaFontSize - 2)}
                  fontWeight="500"
                >
                  {course.teacherText}
                </SvgText>
              ) : null}
            </G>
          );
        })}

        {/* 海报页脚 */}
        <SvgText
          x={layout.card.x + 8}
          y={layout.footerY}
          fill={layout.inkMuted}
          fontSize={24}
          fontWeight="600"
        >
          {layout.courseCountLabel}
        </SvgText>
        {layout.semesterRange ? (
          <SvgText
            x={layout.card.x + layout.card.width - 8}
            y={layout.footerY}
            textAnchor="end"
            fill={layout.inkMuted}
            fontSize={24}
            fontWeight="600"
          >
            {layout.semesterRange}
          </SvgText>
        ) : null}
      </Svg>
    </View>
  );
});

export function ScheduleExportModal(props: ScheduleExportModalProps) {
  return <ScheduleExportModalInner {...props} />;
}

function ScheduleExportModalInner({
  visible,
  onExited,
  onClose,
  schedule,
  currentWeek,
  isDark,
}: ScheduleExportModalProps) {
  const { isDark: themeDark } = usePrismTheme();
  const schedules = useStore((s) => s.schedules);
  const activeScheduleId = useStore((s) => s.activeScheduleId);

  const appBgMode = useSettings((s) => s.backgroundMode);
  const appBgTint = useSettings((s) => s.backgroundTint);
  const appBgEffect = useSettings((s) => s.backgroundEffect);
  const appBgImage = useSettings((s) => s.backgroundImage);
  const appBgDim = useSettings((s) => s.backgroundDim);
  const appMaterial = useSettings((s) => s.material);
  const appShowAccentBar = useSettings((s) => s.showCourseAccentBar);
  const appShowWeekend = useSettings((s) => s.showWeekend);

  const customized = useWallpaperExportSettings((s) => s.customized);
  const persistedStyle = useWallpaperExportSettings((s) => s.style);
  const storePatchStyle = useWallpaperExportSettings((s) => s.patchStyle);
  const syncFromAppTheme = useWallpaperExportSettings((s) => s.syncFromAppTheme);

  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const [tab, setTab] = useState<ExportTab>("schedule");
  const [textFormat, setTextFormat] = useState<ScheduleTextFormat>("agenda");
  const [selectedScheduleId, setSelectedScheduleId] = useState(schedule.id);
  const [selectedWeek, setSelectedWeek] = useState(currentWeek);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [cleanPreview, setCleanPreview] = useState(false);
  const [wallpaperBusy, setWallpaperBusy] = useState(false);
  const [wallpaperMsg, setWallpaperMsg] = useState("");
  const [saveSuccessOpen, setSaveSuccessOpen] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState(
    "高清课表壁纸已保存到系统相册，随时可设为锁屏或桌面壁纸。",
  );
  const posterSvgRef = useRef<Svg | null>(null);
  const wasVisibleRef = useRef(false);

  useEffect(() => {
    if (visible && !wasVisibleRef.current) {
      setSelectedScheduleId(schedule.id);
      setSelectedWeek(currentWeek);
      setStatusMsg("");
      setWallpaperMsg("");
    }
    wasVisibleRef.current = visible;
  }, [visible, schedule.id, currentWeek]);

  const targetSchedule = useMemo(
    () => schedules.find((s) => s.id === selectedScheduleId) ?? schedule,
    [schedules, selectedScheduleId, schedule],
  );

  const targetSemesterStatus = useMemo(
    () => getSemesterStatus(targetSchedule),
    [targetSchedule],
  );

  const totalWeeks = Math.max(1, targetSchedule.totalWeeks || 18);
  const clampedWeek = Math.min(totalWeeks, Math.max(1, selectedWeek));

  const appThemeStyle = useMemo(
    () =>
      buildAppThemePosterStyle({
        backgroundMode: appBgMode,
        backgroundTint: appBgTint,
        backgroundEffect: appBgEffect,
        backgroundImage: appBgImage,
        backgroundDim: appBgDim,
        material: appMaterial,
        showCourseAccentBar: appShowAccentBar,
        showWeekend: appShowWeekend,
        posterDark: isDark ?? themeDark,
      }),
    [
      appBgMode,
      appBgTint,
      appBgEffect,
      appBgImage,
      appBgDim,
      appMaterial,
      appShowAccentBar,
      appShowWeekend,
      isDark,
      themeDark,
    ],
  );

  const styleState = customized ? persistedStyle : appThemeStyle;
  const styleStateRef = useRef(styleState);
  useEffect(() => {
    styleStateRef.current = styleState;
  }, [styleState]);
  const isAllWeeks = Boolean(styleState.showAllWeeks);

  const icsOptions = useMemo(
    () => ({
      week: isAllWeeks ? undefined : clampedWeek,
      includeWeekend: styleState.showWeekend,
    }),
    [isAllWeeks, clampedWeek, styleState.showWeekend],
  );

  const icsEventCount = useMemo(
    () => countScheduleIcsEvents(targetSchedule, icsOptions),
    [targetSchedule, icsOptions],
  );

  const textSummary = useMemo(
    () =>
      formatScheduleTextSummary(
        targetSchedule,
        isAllWeeks ? undefined : clampedWeek,
        {
          format: textFormat,
          includeWeekend: styleState.showWeekend,
        },
      ),
    [targetSchedule, isAllWeeks, clampedWeek, textFormat, styleState.showWeekend],
  );

  const handleSelectSchedule = (nextId: string) => {
    setSelectedScheduleId(nextId);
    const nextSchedule = schedules.find((s) => s.id === nextId);
    if (nextSchedule) {
      setSelectedWeek(
        nextId === schedule.id
          ? currentWeek
          : getSemesterStatus(nextSchedule).clampedWeek,
      );
    }
    setStatusMsg("");
    setWallpaperMsg("");
  };

  const patchStyle = useCallback(
    (patch: Partial<WallpaperPosterStyleState>) => {
      storePatchStyle(patch, styleStateRef.current);
    },
    [storePatchStyle],
  );

  const handleSyncAppTheme = () => {
    selectHaptic();
    syncFromAppTheme({
      ...appThemeStyle,
      posterDark: themeDark,
    });
    setWallpaperMsg("已同步当前应用主题风格。");
  };

  const handlePickWallpaperImage = async () => {
    try {
      const picked = await pickImageForBackground();
      if (!picked?.uri) return;
      selectHaptic();
      patchStyle({ bgMode: "image", bgImageUri: picked.uri });
    } catch (error) {
      prismAlert(
        "无法选择图片",
        error instanceof Error ? error.message : "请检查相册权限后重试",
      );
    }
  };

  const handleExportWallpaperPng = async (action: "save" | "share") => {
    if (wallpaperBusy) return;
    setWallpaperBusy(true);
    setWallpaperMsg("");
    try {
      const svgMarkup = buildScheduleWallpaperSvgMarkup({
        schedule: targetSchedule,
        week: clampedWeek,
        allWeeks: isAllWeeks,
        tint: styleState.posterTint,
        posterDark: styleState.posterDark,
        showWeekend: styleState.showWeekend,
        bgMode: styleState.bgMode,
        bgImageUri: styleState.bgImageUri,
        bgImageDim: styleState.bgImageDim,
        cardStyle: styleState.cardStyle,
        showAccentBar: styleState.showAccentBar,
        showClassroom: styleState.showClassroom,
        showTeacher: styleState.showTeacher,
        showPeriodTime: styleState.showPeriodTime,
        width: WALLPAPER_DEFAULT_WIDTH,
        height: WALLPAPER_DEFAULT_HEIGHT,
      });
      const fileName = buildWallpaperFileName(
        targetSchedule.name,
        isAllWeeks ? "all" : clampedWeek,
        "png",
      );
      const result = await exportWallpaperPng({
        svgRef: posterSvgRef,
        svgMarkup,
        fileName,
        width: WALLPAPER_DEFAULT_WIDTH,
        height: WALLPAPER_DEFAULT_HEIGHT,
        title: isAllWeeks
          ? `${targetSchedule.name} 学期总课表壁纸`
          : `${targetSchedule.name} 第 ${clampedWeek} 周壁纸`,
        action,
      });
      if (result.permissionDenied) {
        warnHaptic();
        prismAlert(
          "需要相册保存权限",
          "请允许 Dark Study 将高清壁纸保存到系统相册。",
          [
            { text: "取消", style: "cancel" },
            { text: "前往设置", onPress: openAppPermissionSettings },
          ],
        );
        return;
      }
      if (result.canceled) {
        setWallpaperMsg("已取消操作。");
        return;
      }
      successHaptic();
      if (result.method === "gallery" || result.method === "download") {
        setSaveSuccessMsg("高清课表壁纸已保存到系统相册，随时可设为锁屏或桌面壁纸。");
        setSaveSuccessOpen(true);
        setWallpaperMsg(
          result.method === "gallery"
            ? "高清课表壁纸已保存到系统相册。"
            : `已下载高清壁纸 ${result.fileName}。`,
        );
      } else {
        setWallpaperMsg("已打开系统分享面板，可发送给好友或社交平台。");
      }
    } catch (error) {
      warnHaptic();
      setWallpaperMsg(
        error instanceof Error
          ? error.message
          : "导出高清壁纸 PNG 失败，可轻点预览图进入全屏截屏保存。",
      );
    } finally {
      setWallpaperBusy(false);
    }
  };

  const handleExportIcs = async () => {
    if (busy) return;
    setBusy(true);
    setStatusMsg("");
    try {
      const res = await shareScheduleIcsFile(targetSchedule, icsOptions);
      successHaptic();
      const scopeDesc = isAllWeeks ? "整学期" : `第 ${clampedWeek} 周`;
      setStatusMsg(
        `已为「${targetSchedule.name} · ${scopeDesc}」生成标准 .ics 日历文件（共 ${res.eventCount} 条日程）。`,
      );
    } catch (error) {
      warnHaptic();
      setStatusMsg(
        error instanceof Error ? error.message : "导出 .ics 文件失败，请稍后重试。",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleShareText = async () => {
    if (busy) return;
    setBusy(true);
    setStatusMsg("");
    try {
      await Share.share({
        title: `${targetSchedule.name} 课表`,
        message: textSummary,
      });
      successHaptic();
      setStatusMsg("已打开系统分享面板，可转发给好友或存为备忘录。");
    } catch (error) {
      warnHaptic();
      setStatusMsg(
        error instanceof Error ? error.message : "分享纯文本课表失败。",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleWebCopy = async () => {
    if (
      Platform.OS === "web" &&
      typeof navigator !== "undefined" &&
      navigator.clipboard?.writeText
    ) {
      try {
        await navigator.clipboard.writeText(textSummary);
        successHaptic();
        setStatusMsg("课表文本已复制到剪贴板。");
      } catch {
        setStatusMsg("复制失败，请手动选中下方文本复制。");
      }
    }
  };

  if (cleanPreview) {
    return (
      <Modal
        visible
        transparent
        statusBarTranslucent
        animationType={reducedMotion ? "none" : "fade"}
        onRequestClose={() => setCleanPreview(false)}
      >
        <Pressable
          onPress={() => {
            tapHaptic();
            setCleanPreview(false);
          }}
          style={{
            flex: 1,
            backgroundColor: styleState.posterDark ? "#050814" : "#EDF3FC",
            paddingTop: Math.max(16, insets.top + 8),
            paddingBottom: Math.max(16, insets.bottom + 8),
            paddingHorizontal: 14,
            justifyContent: "center",
          }}
        >
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }}
          >
            <WallpaperPosterCard
              schedule={targetSchedule}
              week={clampedWeek}
              styleState={styleState}
            />
          </ScrollView>
          <Text
            style={{
              textAlign: "center",
              marginTop: 10,
              fontSize: 10.5,
              color: styleState.posterDark
                ? "rgba(226,232,240,0.45)"
                : "rgba(51,65,85,0.45)",
            }}
          >
            系统截屏即可保存锁屏壁纸 · 轻点任意处返回
          </Text>
        </Pressable>
      </Modal>
    );
  }

  return (
    <>
      <PrismSheet
        fillHeight
        visible={visible}
        onExited={onExited}
        onClose={onClose}
        title="课表与成绩导出"
        maxHeightRatio={UNIFIED_SHEET_HEIGHT_RATIO}
      >
        <ScheduleExportSheetBody
          schedules={schedules}
          activeScheduleId={activeScheduleId}
          targetSchedule={targetSchedule}
          onSelectSchedule={handleSelectSchedule}
          clampedWeek={clampedWeek}
          currentRealWeek={targetSemesterStatus.clampedWeek}
          isRealWeekActive={targetSemesterStatus.phase === "active"}
          onSelectWeek={setSelectedWeek}
          tab={tab}
          setTab={setTab}
          textFormat={textFormat}
          setTextFormat={setTextFormat}
          busy={busy}
          statusMsg={statusMsg}
          icsEventCount={icsEventCount}
          textSummary={textSummary}
          styleState={styleState}
          patchStyle={patchStyle}
          onSyncAppTheme={handleSyncAppTheme}
          onPickImage={() => void handlePickWallpaperImage()}
          wallpaperBusy={wallpaperBusy}
          wallpaperMsg={wallpaperMsg}
          posterSvgRef={posterSvgRef}
          onExportIcs={() => void handleExportIcs()}
          onShareText={() => void handleShareText()}
          onWebCopy={() => void handleWebCopy()}
          onExportWallpaperPng={(action) => void handleExportWallpaperPng(action)}
          onOpenCleanPreview={() => {
            tapHaptic();
            setCleanPreview(true);
          }}
          onNotifyGradeSaveSuccess={() => {
            setSaveSuccessMsg("高清成绩单海报已保存到系统相册，可随时查看或分享。");
            setSaveSuccessOpen(true);
          }}
        />
      </PrismSheet>

      <PrismDialog
        visible={saveSuccessOpen}
        onClose={() => setSaveSuccessOpen(false)}
        title="保存成功啦~"
        message={saveSuccessMsg}
        actions={[
          {
            label: "好的",
            role: "default",
            onPress: () => setSaveSuccessOpen(false),
          },
        ]}
      />
    </>
  );
}

interface ScheduleExportSheetBodyProps {
  schedules: Schedule[];
  activeScheduleId: string;
  targetSchedule: Schedule;
  onSelectSchedule: (scheduleId: string) => void;
  clampedWeek: number;
  currentRealWeek: number;
  isRealWeekActive: boolean;
  onSelectWeek: (week: number) => void;
  tab: ExportTab;
  setTab: (next: ExportTab) => void;
  textFormat: ScheduleTextFormat;
  setTextFormat: (next: ScheduleTextFormat) => void;
  busy: boolean;
  statusMsg: string;
  icsEventCount: number;
  textSummary: string;
  styleState: WallpaperPosterStyleState;
  patchStyle: (patch: Partial<WallpaperPosterStyleState>) => void;
  onSyncAppTheme: () => void;
  onPickImage: () => void;
  wallpaperBusy: boolean;
  wallpaperMsg: string;
  posterSvgRef: React.RefObject<Svg | null>;
  onExportIcs: () => void;
  onShareText: () => void;
  onWebCopy: () => void;
  onExportWallpaperPng: (action: "save" | "share") => void;
  onOpenCleanPreview: () => void;
  onNotifyGradeSaveSuccess: () => void;
}

function ScheduleExportSheetBody({
  schedules,
  activeScheduleId,
  targetSchedule,
  onSelectSchedule,
  clampedWeek,
  currentRealWeek,
  isRealWeekActive,
  onSelectWeek,
  tab,
  setTab,
  textFormat,
  setTextFormat,
  busy,
  statusMsg,
  icsEventCount,
  textSummary,
  styleState,
  patchStyle,
  onSyncAppTheme,
  onPickImage,
  wallpaperBusy,
  wallpaperMsg,
  posterSvgRef,
  onExportIcs,
  onShareText,
  onWebCopy,
  onExportWallpaperPng,
  onOpenCleanPreview,
  onNotifyGradeSaveSuccess,
}: ScheduleExportSheetBodyProps) {
  const { isDark, colorScheme } = usePrismTheme();
  const insetSurface = usePrismNestedFill("inset");
  const titleSize = useScaledFont(15);
  const subSize = useScaledFont(12);
  const hintSize = useScaledFont(11.5);
  const deferredStyleState = useDeferredValue(styleState);
  const scopeLabel = styleState.showAllWeeks ? "学期总课表" : `第 ${clampedWeek} 周`;

  return (
    <View style={exportStyles.root}>
      <PrismSegmentedControl
        role="tab"
        size="sm"
        value={tab}
        onChange={setTab}
        style={exportStyles.tabSegment}
        options={[
          { key: "schedule" as ExportTab, label: "课表导出", icon: "calendar-outline" },
          { key: "grades" as ExportTab, label: "成绩导出", icon: "school-outline" },
        ]}
      />

      {tab === "schedule" ? (
        <View style={exportStyles.wallpaperRoot}>
          <ScrollView
            style={exportStyles.scroll}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={exportStyles.wallpaperScrollContent}
          >
            {/* 顶置居中迷你预览卡（点击进入全屏预览） */}
            <View style={exportStyles.previewStage}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="点击全屏预览高清课表壁纸"
                onPress={onOpenCleanPreview}
                style={({ pressed }) => [
                  exportStyles.previewPhoneFrame,
                  {
                    borderColor: rgba(
                      isDark ? "#FFFFFF" : "#0F172A",
                      isDark ? 0.16 : 0.1,
                    ),
                    opacity: pressed ? 0.9 : 1,
                  },
                ]}
              >
                <WallpaperPosterCard
                  schedule={targetSchedule}
                  week={clampedWeek}
                  styleState={deferredStyleState}
                  svgRef={posterSvgRef}
                  borderRadius={22}
                />
                <View
                  pointerEvents="none"
                  style={[
                    exportStyles.previewExpandBadge,
                    {
                      backgroundColor: rgba("#0F172A", 0.62),
                      borderColor: rgba("#FFFFFF", 0.22),
                    },
                  ]}
                >
                  <Ionicons name="expand-outline" size={12} color="#FFFFFF" />
                  <Text style={exportStyles.previewExpandText}>全屏</Text>
                </View>
              </Pressable>
              <Text
                style={{
                  marginTop: 8,
                  fontSize: hintSize,
                  color: colorScheme.onSurfaceVariant,
                }}
              >
                {targetSchedule.name} · {scopeLabel} ·{" "}
                {styleState.showWeekend ? "7天" : "5天"} · 1080×1920 高清 PNG
              </Text>
            </View>

            <ExportScopeGroup
              atTop
              header="导出范围"
              schedules={schedules}
              activeScheduleId={activeScheduleId}
              selectedSchedule={targetSchedule}
              onSelectSchedule={onSelectSchedule}
              showScopeModeControl
              allWeeks={Boolean(styleState.showAllWeeks)}
              onChangeAllWeeks={(showAllWeeks) => patchStyle({ showAllWeeks })}
              showWeekSelector
              selectedWeek={clampedWeek}
              currentRealWeek={currentRealWeek}
              isRealWeekActive={isRealWeekActive}
              onSelectWeek={onSelectWeek}
              showWeekendControl
              showWeekend={styleState.showWeekend}
              onChangeShowWeekend={(showWeekend) => patchStyle({ showWeekend })}
            />

            <WallpaperStyleGroups
              styleState={styleState}
              onPatchStyle={patchStyle}
              onSyncAppTheme={onSyncAppTheme}
              onPickImage={onPickImage}
            />

            {/* 日历导出模块（按上方设置的范围导出） */}
            <PrismListGroup header="标准日历导出 (.ics)">
              <View style={exportStyles.groupBlock}>
                <View style={exportStyles.icsHeaderRow}>
                  <View
                    style={[
                      exportStyles.icsIconBox,
                      { backgroundColor: colorScheme.primaryContainer },
                    ]}
                  >
                    <Ionicons
                      name="calendar-outline"
                      size={18}
                      color={colorScheme.onPrimaryContainer}
                    />
                  </View>
                  <View style={exportStyles.flexOne}>
                    <Text
                      style={{
                        fontSize: titleSize,
                        fontWeight: "700",
                        color: colorScheme.onSurface,
                      }}
                    >
                      导出标准 .ics 日历文件
                    </Text>
                    <Text
                      style={{
                        marginTop: 2,
                        fontSize: subSize,
                        color: colorScheme.onSurfaceVariant,
                      }}
                    >
                      当前范围：{scopeLabel} · {styleState.showWeekend ? "含周末" : "周一至五"} · 共{" "}
                      {icsEventCount} 条日程
                    </Text>
                  </View>
                </View>

                <PrismButton
                  label={busy ? "正在生成 .ics…" : "一键导出并分享 .ics"}
                  icon="download-outline"
                  variant="tonal"
                  size="md"
                  fullWidth
                  loading={busy}
                  disabled={busy}
                  onPress={onExportIcs}
                  style={exportStyles.actionGap}
                />
              </View>
            </PrismListGroup>

            {/* 课表文本导出模块（格式特化） */}
            <PrismListGroup header="课表文本导出">
              <View style={exportStyles.groupBlock}>
                <View style={exportStyles.textHeaderRow}>
                  <Text
                    style={{
                      fontSize: titleSize,
                      fontWeight: "700",
                      color: colorScheme.onSurface,
                    }}
                  >
                    导出格式
                  </Text>
                  <PrismSegmentedControl
                    size="sm"
                    value={textFormat}
                    onChange={setTextFormat}
                    style={exportStyles.scopeSeg}
                    options={[
                      { key: "agenda" as ScheduleTextFormat, label: "简洁日程" },
                      { key: "markdown" as ScheduleTextFormat, label: "Markdown" },
                    ]}
                  />
                </View>

                <View
                  style={[
                    exportStyles.summaryBox,
                    { backgroundColor: insetSurface },
                  ]}
                >
                  <ScrollView nestedScrollEnabled showsVerticalScrollIndicator>
                    <Text
                      selectable
                      style={[
                        exportStyles.summaryText,
                        { color: colorScheme.onSurface },
                      ]}
                    >
                      {textSummary}
                    </Text>
                  </ScrollView>
                </View>

                <View style={exportStyles.btnRow}>
                  <PrismButton
                    label="分享课表文本"
                    icon="share-social-outline"
                    variant="tonal"
                    size="md"
                    disabled={busy}
                    onPress={onShareText}
                    style={exportStyles.flexOne}
                  />
                  {Platform.OS === "web" ? (
                    <PrismButton
                      label="复制"
                      variant="tonal"
                      size="md"
                      onPress={onWebCopy}
                    />
                  ) : null}
                </View>
              </View>
            </PrismListGroup>

            {statusMsg || wallpaperMsg ? (
              <Text
                accessibilityLiveRegion="polite"
                style={[exportStyles.statusText, { color: colorScheme.primary }]}
              >
                {statusMsg || wallpaperMsg}
              </Text>
            ) : null}
          </ScrollView>

          <View
            style={[
              exportStyles.stickyFooter,
              { borderTopColor: rgba(colorScheme.onSurface, 0.08) },
            ]}
          >
            <PrismButton
              label={wallpaperBusy ? "保存中…" : "保存本地"}
              icon="download-outline"
              variant="filled"
              size="md"
              loading={wallpaperBusy}
              disabled={wallpaperBusy}
              onPress={() => onExportWallpaperPng("save")}
              style={exportStyles.flexOne}
            />
            <PrismButton
              label="一键分享"
              icon="share-social-outline"
              variant="tonal"
              size="md"
              disabled={wallpaperBusy}
              onPress={() => onExportWallpaperPng("share")}
              style={exportStyles.flexOne}
            />
          </View>
        </View>
      ) : (
        <GradeExportTab
          styleState={styleState}
          patchStyle={patchStyle}
          onSyncAppTheme={onSyncAppTheme}
          onPickImage={onPickImage}
          onNotifySaveSuccess={onNotifyGradeSaveSuccess}
        />
      )}
    </View>
  );
}

const exportStyles = StyleSheet.create({
  root: {
    flex: 1,
  },
  wallpaperRoot: {
    flex: 1,
  },
  flexOne: {
    flex: 1,
  },
  topSubtitle: {
    paddingHorizontal: 20,
    fontSize: 11.5,
    marginBottom: 10,
  },
  tabSegment: {
    marginHorizontal: 20,
    marginBottom: 12,
  },
  scroll: {
    flex: 1,
    paddingHorizontal: 20,
  },
  scrollContent: {
    gap: 14,
    paddingBottom: 20,
  },
  wallpaperScrollContent: {
    gap: 14,
    paddingBottom: 16,
  },
  groupBlock: {
    padding: 16,
  },
  previewStage: {
    alignItems: "center",
    paddingTop: 4,
    paddingBottom: 4,
  },
  previewPhoneFrame: {
    width: 196,
    borderRadius: 24,
    borderCurve: "continuous",
    borderWidth: 1,
    padding: 2,
    position: "relative",
  },
  previewExpandBadge: {
    position: "absolute",
    right: 10,
    bottom: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: AppCorner.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  previewExpandText: {
    color: "#FFFFFF",
    fontSize: 10.5,
    fontWeight: "600",
  },
  icsHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  icsIconBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  icsDesc: {
    marginTop: 10,
    lineHeight: 18,
  },
  actionGap: {
    marginTop: 12,
  },
  textHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  scopeSeg: {
    width: 168,
  },
  summaryBox: {
    marginTop: 10,
    maxHeight: 192,
    borderRadius: AppCorner.md,
    padding: 12,
  },
  summaryText: {
    fontSize: 11.5,
    lineHeight: 19,
  },
  btnRow: {
    marginTop: 12,
    flexDirection: "row",
    gap: 8,
  },
  statusText: {
    paddingHorizontal: 4,
    fontSize: 12,
    fontWeight: "500",
  },
  stickyFooter: {
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 2,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
