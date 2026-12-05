import Ionicons from "@expo/vector-icons/Ionicons";
import React, { useDeferredValue, useId, useMemo, useRef, useState } from "react";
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
  Defs,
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
  PrismChip,
  PrismListGroup,
  PrismRow,
  PrismSegmentedControl,
  PrismSwitch,
  usePrismNestedFill,
} from "@/components/prism";
import { WallpaperStyleGroups } from "@/components/schedule/WallpaperStyleGroups";
import { useSettings } from "@/store/useSettings";
import { useStore } from "@/store/useStore";
import type { WallpaperPosterStyleState } from "@/store/useWallpaperExportSettings";
import { rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import type { SemesterKind } from "@/types";
import {
  buildGradePosterSvgMarkup,
  computeGradePosterLayout,
  formatGradesExportText,
  resolveGradeExportData,
  shareGradesCsvFile,
  type GradeExportScope,
  type GradeTextFormat,
  type ResolvedGradeExportData,
} from "@/utils/gradeExport";
import { GRADE_SEMESTERS } from "@/utils/grades";
import {
  selectHaptic,
  successHaptic,
  tapHaptic,
  warnHaptic,
} from "@/utils/haptics";
import {
  exportWallpaperPng,
  openAppPermissionSettings,
  WALLPAPER_DEFAULT_WIDTH,
} from "@/utils/scheduleWallpaperExport";

interface GradePosterCardProps {
  data: ResolvedGradeExportData;
  styleState: WallpaperPosterStyleState;
  showSummary: boolean;
  showScore: boolean;
  showGpa: boolean;
  showType: boolean;
  svgRef?: React.RefObject<Svg | null>;
  borderRadius?: number;
}

const GradePosterCard = React.memo(function GradePosterCard({
  data,
  styleState,
  showSummary,
  showScore,
  showGpa,
  showType,
  svgRef,
  borderRadius = 26,
}: GradePosterCardProps) {
  const uidPrefix = useId().replace(/[^\w-]/g, "");
  const layout = useMemo(
    () =>
      computeGradePosterLayout({
        data,
        tint: styleState.posterTint,
        posterDark: styleState.posterDark,
        bgMode: styleState.bgMode,
        bgImageUri: styleState.bgImageUri,
        bgImageDim: styleState.bgImageDim,
        cardStyle: styleState.cardStyle,
        showAccentBar: styleState.showAccentBar,
        showSummary,
        showScore,
        showGpa,
        showType,
        width: WALLPAPER_DEFAULT_WIDTH,
      }),
    [data, styleState, showSummary, showScore, showGpa, showType],
  );

  const bgId = `gpBg-${uidPrefix}`;
  const glow1Id = `gpGlow1-${uidPrefix}`;
  const glow2Id = `gpGlow2-${uidPrefix}`;
  const glow3Id = `gpGlow3-${uidPrefix}`;
  const bubbleDomeId = `gpBubbleDome-${uidPrefix}`;
  const prismSheenId = `gpPrismSheen-${uidPrefix}`;
  const isFlatStyle = layout.cardStyle === "flat";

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
              stopOpacity={layout.posterDark ? 0.28 : 0.72}
            />
            <Stop
              offset="50%"
              stopColor="#FFFFFF"
              stopOpacity={layout.posterDark ? 0.05 : 0.14}
            />
            <Stop offset="100%" stopColor="#FFFFFF" stopOpacity={0} />
          </SvgLinearGradient>
          <SvgLinearGradient id={prismSheenId} x1="0%" y1="0%" x2="90%" y2="90%">
            <Stop
              offset="0%"
              stopColor="#FFFFFF"
              stopOpacity={layout.posterDark ? 0.16 : 0.48}
            />
            <Stop offset="100%" stopColor="#FFFFFF" stopOpacity={0} />
          </SvgLinearGradient>
        </Defs>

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

        <SvgText
          x={layout.listCard.x}
          y={94}
          fill={layout.inkMuted}
          fontSize={21}
          fontWeight="700"
          letterSpacing={3.5}
        >
          DARK STUDY · TRANSCRIPT
        </SvgText>
        <SvgText
          x={layout.listCard.x}
          y={152}
          fill={layout.inkPrimary}
          fontSize={42}
          fontWeight="800"
        >
          {layout.scopeLabel}
        </SvgText>
        <SvgText
          x={layout.listCard.x + layout.listCard.width}
          y={148}
          textAnchor="end"
          fill={layout.inkMuted}
          fontSize={23}
          fontWeight="700"
        >
          {layout.ruleBadge}
        </SvgText>

        {layout.showSummary ? (
          <>
            <Rect
              x={layout.summaryCard.x}
              y={layout.summaryCard.y}
              width={layout.summaryCard.width}
              height={layout.summaryCard.height}
              rx={layout.summaryCard.rx}
              ry={layout.summaryCard.rx}
              fill={layout.surfaceBg}
              stroke={layout.surfaceBorder}
              strokeWidth={2}
            />
            {layout.summaryMetrics.map((m, idx) => {
              const colW = layout.summaryCard.width / 4;
              const cx = layout.summaryCard.x + colW * (idx + 0.5);
              const lx = layout.summaryCard.x + colW * idx;
              return (
                <React.Fragment key={m.label}>
                  {idx > 0 ? (
                    <Line
                      x1={lx}
                      y1={layout.summaryCard.y + 26}
                      x2={lx}
                      y2={layout.summaryCard.y + layout.summaryCard.height - 26}
                      stroke={layout.gridLine}
                      strokeWidth={1.5}
                    />
                  ) : null}
                  <SvgText
                    x={cx}
                    y={layout.summaryCard.y + 40}
                    textAnchor="middle"
                    fill={layout.inkMuted}
                    fontSize={19}
                    fontWeight="600"
                  >
                    {m.label}
                  </SvgText>
                  <SvgText
                    x={cx}
                    y={layout.summaryCard.y + 94}
                    textAnchor="middle"
                    fill={m.accent ? layout.accentColor : layout.inkPrimary}
                    fontSize={idx === 0 ? 46 : 40}
                    fontWeight="800"
                  >
                    {m.value}
                  </SvgText>
                  <SvgText
                    x={cx}
                    y={layout.summaryCard.y + 128}
                    textAnchor="middle"
                    fill={layout.inkMuted}
                    fontSize={18}
                    fontWeight="500"
                  >
                    {m.sublabel}
                  </SvgText>
                </React.Fragment>
              );
            })}
          </>
        ) : null}

        <Rect
          x={layout.listCard.x}
          y={layout.listCard.y}
          width={layout.listCard.width}
          height={layout.listCard.height}
          rx={layout.listCard.rx}
          ry={layout.listCard.rx}
          fill={layout.surfaceBg}
          stroke={layout.surfaceBorder}
          strokeWidth={2}
        />

        {layout.rows.length === 0 ? (
          <SvgText
            x={layout.listCard.x + layout.listCard.width / 2}
            y={layout.listCard.y + layout.listCard.height / 2 + 8}
            textAnchor="middle"
            fill={layout.inkMuted}
            fontSize={25}
            fontWeight="600"
          >
            当前范围暂无成绩记录
          </SvgText>
        ) : (
          <>
            {layout.groups.map((grp) => (
              <React.Fragment key={grp.key}>
                <Rect
                  x={grp.x}
                  y={grp.y + 7}
                  width={6}
                  height={22}
                  rx={3}
                  fill={layout.accentColor}
                />
                <SvgText
                  x={grp.x + 16}
                  y={grp.y + 26}
                  fill={layout.inkPrimary}
                  fontSize={22}
                  fontWeight="800"
                >
                  {grp.title}
                </SvgText>
                <SvgText
                  x={grp.x + grp.width}
                  y={grp.y + 25}
                  textAnchor="end"
                  fill={layout.inkMuted}
                  fontSize={19}
                  fontWeight="600"
                >
                  {grp.countText}
                </SvgText>
              </React.Fragment>
            ))}

            {layout.rows.map((row) => {
              const opacity = row.included ? 1 : 0.54;
              const leftX = row.x + (layout.showAccentBar ? 22 : 16);
              const rightX = row.x + row.width - 16;
              const cardInkPrimary = isFlatStyle ? "#FFFFFF" : layout.inkPrimary;
              const cardInkMuted = isFlatStyle
                ? "rgba(255,255,255,0.84)"
                : layout.inkMuted;
              const cardGpaColor = isFlatStyle ? "#FFFFFF" : row.accentColor;

              return (
                <React.Fragment key={row.id}>
                  {isFlatStyle ? (
                    <Rect
                      x={row.x}
                      y={row.y}
                      width={row.width}
                      height={row.height}
                      rx={row.rx}
                      ry={row.rx}
                      fill={row.solidFill}
                      fillOpacity={opacity * 0.94}
                    />
                  ) : layout.cardStyle === "frosted" ? (
                    <>
                      <Rect
                        x={row.x}
                        y={row.y}
                        width={row.width}
                        height={row.height}
                        rx={row.rx}
                        ry={row.rx}
                        fill={
                          layout.posterDark
                            ? "rgba(24,33,49,0.58)"
                            : "rgba(255,255,255,0.72)"
                        }
                        fillOpacity={opacity}
                      />
                      <Rect
                        x={row.x}
                        y={row.y}
                        width={row.width}
                        height={row.height}
                        rx={row.rx}
                        ry={row.rx}
                        fill={row.accentColor}
                        fillOpacity={(layout.posterDark ? 0.14 : 0.08) * opacity}
                        stroke={
                          layout.posterDark
                            ? "rgba(255,255,255,0.18)"
                            : "rgba(255,255,255,0.9)"
                        }
                        strokeWidth={1.5}
                      />
                    </>
                  ) : layout.cardStyle === "glass" ? (
                    <>
                      <Rect
                        x={row.x}
                        y={row.y}
                        width={row.width}
                        height={row.height}
                        rx={row.rx}
                        ry={row.rx}
                        fill={row.accentColor}
                        fillOpacity={(layout.posterDark ? 0.2 : 0.12) * opacity}
                        stroke={row.accentColor}
                        strokeOpacity={(layout.posterDark ? 0.42 : 0.34) * opacity}
                        strokeWidth={1.8}
                      />
                      <Rect
                        x={row.x + 3}
                        y={row.y + 2}
                        width={row.width - 6}
                        height={row.height * 0.45}
                        rx={Math.max(4, row.rx - 2)}
                        ry={Math.max(4, row.rx - 2)}
                        fill={`url(#${bubbleDomeId})`}
                      />
                    </>
                  ) : (
                    <>
                      <Rect
                        x={row.x}
                        y={row.y}
                        width={row.width}
                        height={row.height}
                        rx={row.rx}
                        ry={row.rx}
                        fill={row.accentColor}
                        fillOpacity={(layout.posterDark ? 0.12 : 0.07) * opacity}
                        stroke={
                          layout.posterDark
                            ? "rgba(255,255,255,0.22)"
                            : "rgba(255,255,255,0.72)"
                        }
                        strokeWidth={1.5}
                      />
                      <Rect
                        x={row.x}
                        y={row.y}
                        width={row.width}
                        height={row.height}
                        rx={row.rx}
                        ry={row.rx}
                        fill={`url(#${prismSheenId})`}
                      />
                    </>
                  )}

                  {layout.showAccentBar ? (
                    <Rect
                      x={row.x + 8}
                      y={row.y + 16}
                      width={5}
                      height={row.height - 32}
                      rx={2.5}
                      fill={
                        isFlatStyle ? "rgba(255,255,255,0.76)" : row.accentColor
                      }
                      fillOpacity={opacity}
                    />
                  ) : null}

                  {row.nameLines.length >= 2 ? (
                    <>
                      <SvgText
                        x={leftX}
                        y={row.y + 33}
                        fill={cardInkPrimary}
                        fillOpacity={opacity}
                        fontSize={21}
                        fontWeight="700"
                      >
                        {row.nameLines[0] ?? ""}
                      </SvgText>
                      <SvgText
                        x={leftX}
                        y={row.y + 58}
                        fill={cardInkPrimary}
                        fillOpacity={opacity}
                        fontSize={21}
                        fontWeight="700"
                      >
                        {row.nameLines[1] ?? ""}
                      </SvgText>
                      <SvgText
                        x={leftX}
                        y={row.y + 85}
                        fill={cardInkMuted}
                        fillOpacity={opacity}
                        fontSize={16}
                        fontWeight="500"
                      >
                        {row.metaText}
                      </SvgText>
                    </>
                  ) : (
                    <>
                      <SvgText
                        x={leftX}
                        y={row.y + 44}
                        fill={cardInkPrimary}
                        fillOpacity={opacity}
                        fontSize={23}
                        fontWeight="700"
                      >
                        {row.nameLines[0] ?? ""}
                      </SvgText>
                      <SvgText
                        x={leftX}
                        y={row.y + 78}
                        fill={cardInkMuted}
                        fillOpacity={opacity}
                        fontSize={17}
                        fontWeight="500"
                      >
                        {row.metaText}
                      </SvgText>
                    </>
                  )}

                  {row.scoreText ? (
                    <SvgText
                      x={rightX}
                      y={row.y + 45}
                      textAnchor="end"
                      fill={cardInkPrimary}
                      fillOpacity={opacity}
                      fontSize={27}
                      fontWeight="800"
                    >
                      {row.scoreText}
                    </SvgText>
                  ) : null}
                  {row.gpaText ? (
                    <SvgText
                      x={rightX}
                      y={row.y + (row.scoreText ? 77 : 58)}
                      textAnchor="end"
                      fill={cardGpaColor}
                      fillOpacity={opacity}
                      fontSize={17}
                      fontWeight="700"
                    >
                      {row.gpaText}
                    </SvgText>
                  ) : null}
                </React.Fragment>
              );
            })}
            {layout.hiddenCount > 0 ? (
              <SvgText
                x={layout.listCard.x + layout.listCard.width / 2}
                y={layout.listCard.y + layout.listCard.height - 20}
                textAnchor="middle"
                fill={layout.inkMuted}
                fontSize={19}
                fontWeight="600"
              >
                另有 {layout.hiddenCount} 门课程，可通过下方文本或 CSV 导出查看完整记录
              </SvgText>
            ) : null}
          </>
        )}

        <SvgText
          x={layout.width / 2}
          y={layout.footerY}
          textAnchor="middle"
          fill={layout.inkMuted}
          fontSize={20}
          fontWeight="600"
        >
          Dark Study · 成绩单导出
        </SvgText>
      </Svg>
    </View>
  );
});

export interface GradeExportTabProps {
  styleState: WallpaperPosterStyleState;
  patchStyle: (patch: Partial<WallpaperPosterStyleState>) => void;
  onSyncAppTheme: () => void;
  onPickImage: () => void;
  onNotifySaveSuccess: () => void;
}

export function GradeExportTab({
  styleState,
  patchStyle,
  onSyncAppTheme,
  onPickImage,
  onNotifySaveSuccess,
}: GradeExportTabProps) {
  const { isDark, colorScheme } = usePrismTheme();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const insetSurface = usePrismNestedFill("inset");
  const titleSize = useScaledFont(15);
  const labelSize = useScaledFont(12);
  const hintSize = useScaledFont(11.5);

  const grades = useStore((s) => s.grades);
  const gradeYears = useStore((s) => s.gradeYears);
  const gradeTypes = useStore((s) => s.gradeTypes);
  const gradeRules = useStore((s) => s.gradeRules);
  const activeGradeRuleId = useStore((s) => s.activeGradeRuleId);
  const fallbackScale = useSettings((s) => s.gpaScale);

  const [scope, setScope] = useState<GradeExportScope>({
    yearId: "all",
    semester: "all",
  });
  const [selectedRuleId, setSelectedRuleId] = useState(activeGradeRuleId);
  const [showSummary, setShowSummary] = useState(true);
  const [showScore, setShowScore] = useState(true);
  const [showGpa, setShowGpa] = useState(true);
  const [showType, setShowType] = useState(true);
  const [textFormat, setTextFormat] = useState<GradeTextFormat>("summary");
  const [textBusy, setTextBusy] = useState(false);
  const [posterBusy, setPosterBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [cleanPreview, setCleanPreview] = useState(false);
  const posterSvgRef = useRef<Svg | null>(null);
  const deferredStyleState = useDeferredValue(styleState);
  const deferredShowSummary = useDeferredValue(showSummary);
  const deferredShowScore = useDeferredValue(showScore);
  const deferredShowGpa = useDeferredValue(showGpa);
  const deferredShowType = useDeferredValue(showType);

  const targetRule = useMemo(
    () => gradeRules.find((r) => r.id === selectedRuleId) ?? gradeRules[0],
    [gradeRules, selectedRuleId],
  );

  const exportData = useMemo(
    () =>
      resolveGradeExportData(
        grades,
        gradeYears,
        gradeTypes,
        scope,
        targetRule,
        fallbackScale,
      ),
    [grades, gradeYears, gradeTypes, scope, targetRule, fallbackScale],
  );

  const posterLayout = useMemo(
    () =>
      computeGradePosterLayout({
        data: exportData,
        tint: styleState.posterTint,
        posterDark: styleState.posterDark,
        bgMode: styleState.bgMode,
        bgImageUri: styleState.bgImageUri,
        bgImageDim: styleState.bgImageDim,
        cardStyle: styleState.cardStyle,
        showAccentBar: styleState.showAccentBar,
        showSummary,
        showScore,
        showGpa,
        showType,
        width: WALLPAPER_DEFAULT_WIDTH,
      }),
    [exportData, styleState, showSummary, showScore, showGpa, showType],
  );

  const formattedText = useMemo(
    () => formatGradesExportText(exportData, textFormat),
    [exportData, textFormat],
  );

  const handleExportPosterPng = async (action: "save" | "share") => {
    if (posterBusy) return;
    setPosterBusy(true);
    setStatusMsg("");
    try {
      const svgMarkup = buildGradePosterSvgMarkup({
        data: exportData,
        tint: styleState.posterTint,
        posterDark: styleState.posterDark,
        bgMode: styleState.bgMode,
        bgImageUri: styleState.bgImageUri,
        bgImageDim: styleState.bgImageDim,
        cardStyle: styleState.cardStyle,
        showAccentBar: styleState.showAccentBar,
        showSummary,
        showScore,
        showGpa,
        showType,
        width: WALLPAPER_DEFAULT_WIDTH,
      });
      const safeScope =
        exportData.scopeLabel.replace(/[\\/:*?"<>|\s·]+/g, "_").slice(0, 32) ||
        "grades";
      const fileName = `DarkStudy-${safeScope}.png`;
      const result = await exportWallpaperPng({
        svgRef: posterSvgRef,
        svgMarkup,
        fileName,
        width: posterLayout.width,
        height: posterLayout.height,
        title: exportData.scopeLabel,
        action,
      });
      if (result.permissionDenied) {
        warnHaptic();
        prismAlert(
          "需要相册保存权限",
          "请允许 Dark Study 将成绩单海报保存到系统相册。",
          [
            { text: "取消", style: "cancel" },
            { text: "前往设置", onPress: openAppPermissionSettings },
          ],
        );
        return;
      }
      if (result.canceled) {
        setStatusMsg("已取消操作。");
        return;
      }
      successHaptic();
      if (result.method === "gallery" || result.method === "download") {
        onNotifySaveSuccess();
        setStatusMsg(
          result.method === "gallery"
            ? "高清成绩单海报已保存到系统相册。"
            : `已下载高清成绩单 ${result.fileName}。`,
        );
      } else {
        setStatusMsg("已打开系统分享面板。");
      }
    } catch (error) {
      warnHaptic();
      setStatusMsg(
        error instanceof Error
          ? error.message
          : "导出成绩单海报失败，可点击预览图进入全屏截屏保存。",
      );
    } finally {
      setPosterBusy(false);
    }
  };

  const handleShareTextOrCsv = async () => {
    if (textBusy) return;
    setTextBusy(true);
    setStatusMsg("");
    try {
      if (textFormat === "csv") {
        await shareGradesCsvFile(exportData);
        successHaptic();
        setStatusMsg("已生成 CSV 成绩表并唤起分享/下载。");
      } else {
        await Share.share({
          title: exportData.scopeLabel,
          message: formattedText,
        });
        successHaptic();
        setStatusMsg("已打开系统分享面板。");
      }
    } catch (error) {
      warnHaptic();
      setStatusMsg(
        error instanceof Error ? error.message : "成绩文本导出失败，请稍后重试。",
      );
    } finally {
      setTextBusy(false);
    }
  };

  const handleWebCopy = async () => {
    if (
      Platform.OS === "web" &&
      typeof navigator !== "undefined" &&
      navigator.clipboard?.writeText
    ) {
      try {
        await navigator.clipboard.writeText(formattedText);
        successHaptic();
        setStatusMsg("成绩单文本已复制到剪贴板。");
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
            <GradePosterCard
              data={exportData}
              styleState={styleState}
              showSummary={showSummary}
              showScore={showScore}
              showGpa={showGpa}
              showType={showType}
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
            系统截屏即可保存成绩单 · 轻点任意处返回
          </Text>
        </Pressable>
      </Modal>
    );
  }

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* 顶部高清成绩单预览卡 */}
        <View style={styles.previewStage}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="点击全屏预览高清成绩单"
            onPress={() => {
              tapHaptic();
              setCleanPreview(true);
            }}
            style={({ pressed }) => [
              styles.previewPhoneFrame,
              {
                borderColor: rgba(
                  isDark ? "#FFFFFF" : "#0F172A",
                  isDark ? 0.16 : 0.1,
                ),
                opacity: pressed ? 0.9 : 1,
              },
            ]}
          >
            <GradePosterCard
              data={exportData}
              styleState={deferredStyleState}
              showSummary={deferredShowSummary}
              showScore={deferredShowScore}
              showGpa={deferredShowGpa}
              showType={deferredShowType}
              svgRef={posterSvgRef}
              borderRadius={20}
            />
            <View
              pointerEvents="none"
              style={[
                styles.previewExpandBadge,
                {
                  backgroundColor: rgba("#0F172A", 0.62),
                  borderColor: rgba("#FFFFFF", 0.22),
                },
              ]}
            >
              <Ionicons name="expand-outline" size={12} color="#FFFFFF" />
              <Text style={styles.previewExpandText}>全屏</Text>
            </View>
          </Pressable>
          <Text
            style={{
              marginTop: 8,
              fontSize: hintSize,
              color: colorScheme.onSurfaceVariant,
            }}
          >
            {exportData.scopeLabel} · {exportData.ruleName} · 共{" "}
            {exportData.rows.length} 门
          </Text>
        </View>

        {/* 导出范围与规则 */}
        <PrismListGroup header="导出范围与规则" atTop>
          <View style={styles.groupBlock}>
            <Text
              style={[
                styles.fieldLabel,
                { fontSize: labelSize, color: colorScheme.onSurfaceVariant },
              ]}
            >
              学年范围
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsRow}
            >
              <PrismChip
                label="全部学年"
                size="sm"
                selected={scope.yearId === "all"}
                onPress={() => setScope({ yearId: "all", semester: "all" })}
              />
              {gradeYears.map((y) => (
                <PrismChip
                  key={y.id}
                  label={y.name}
                  size="sm"
                  selected={scope.yearId === y.id}
                  onPress={() => setScope({ yearId: y.id, semester: "all" })}
                />
              ))}
            </ScrollView>

            {scope.yearId !== "all" ? (
              <View style={{ marginTop: 12 }}>
                <Text
                  style={[
                    styles.fieldLabel,
                    { fontSize: labelSize, color: colorScheme.onSurfaceVariant },
                  ]}
                >
                  学期筛选
                </Text>
                <PrismSegmentedControl
                  size="sm"
                  value={scope.semester}
                  onChange={(next) =>
                    setScope((prev) => ({
                      ...prev,
                      semester: next as "all" | SemesterKind,
                    }))
                  }
                  options={[
                    { key: "all" as const, label: "整学年" },
                    ...GRADE_SEMESTERS.map((s) => ({
                      key: s.kind,
                      label: s.label,
                    })),
                  ]}
                />
              </View>
            ) : null}

            <Text
              style={[
                styles.fieldLabel,
                {
                  marginTop: 12,
                  fontSize: labelSize,
                  color: colorScheme.onSurfaceVariant,
                },
              ]}
            >
              计算规则（含对应绩点制式）
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsRow}
            >
              {gradeRules.map((r) => (
                <PrismChip
                  key={r.id}
                  label={r.name}
                  size="sm"
                  selected={r.id === targetRule?.id}
                  onPress={() => setSelectedRuleId(r.id)}
                />
              ))}
            </ScrollView>
          </View>
        </PrismListGroup>

        {/* 海报样式（复用主题配色与背景能力） */}
        <WallpaperStyleGroups
          styleState={styleState}
          onPatchStyle={patchStyle}
          onSyncAppTheme={onSyncAppTheme}
          onPickImage={onPickImage}
          hideCourseFields
          cardStyleHeader="条目风格"
        />

        {/* 成绩单海报显示字段 */}
        <PrismListGroup header="显示内容">
          <PrismRow
            title="加权绩点与均分总览"
            haptic={false}
            onPress={() => {
              selectHaptic();
              setShowSummary((v) => !v);
            }}
            trailing={
              <PrismSwitch
                value={showSummary}
                accessibilityLabel="显示加权绩点与均分总览"
                onValueChange={setShowSummary}
              />
            }
          />
          <PrismRow
            title="原始分数"
            haptic={false}
            onPress={() => {
              selectHaptic();
              setShowScore((v) => !v);
            }}
            trailing={
              <PrismSwitch
                value={showScore}
                accessibilityLabel="显示原始分数"
                onValueChange={setShowScore}
              />
            }
          />
          <PrismRow
            title="单科绩点"
            haptic={false}
            onPress={() => {
              selectHaptic();
              setShowGpa((v) => !v);
            }}
            trailing={
              <PrismSwitch
                value={showGpa}
                accessibilityLabel="显示单科绩点"
                onValueChange={setShowGpa}
              />
            }
          />
          <PrismRow
            title="课程类型"
            haptic={false}
            onPress={() => {
              selectHaptic();
              setShowType((v) => !v);
            }}
            trailing={
              <PrismSwitch
                value={showType}
                accessibilityLabel="显示课程类型"
                onValueChange={setShowType}
              />
            }
          />
        </PrismListGroup>

        {/* 特化文本导出 */}
        <PrismListGroup header="成绩文本导出">
          <View style={styles.groupBlock}>
            <View style={styles.textHeaderRow}>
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
                style={styles.formatSeg}
                options={[
                  { key: "summary" as GradeTextFormat, label: "简洁" },
                  { key: "markdown" as GradeTextFormat, label: "Markdown" },
                  { key: "csv" as GradeTextFormat, label: "CSV" },
                ]}
              />
            </View>

            <View
              style={[styles.summaryBox, { backgroundColor: insetSurface }]}
            >
              <ScrollView nestedScrollEnabled showsVerticalScrollIndicator>
                <Text
                  selectable
                  style={[
                    styles.summaryText,
                    { color: colorScheme.onSurface },
                  ]}
                >
                  {formattedText}
                </Text>
              </ScrollView>
            </View>

            <View style={styles.btnRow}>
              <PrismButton
                label={textFormat === "csv" ? "导出 CSV 文件" : "分享文本成绩单"}
                icon={
                  textFormat === "csv"
                    ? "document-outline"
                    : "share-social-outline"
                }
                variant="filled"
                size="md"
                loading={textBusy}
                disabled={textBusy}
                onPress={() => void handleShareTextOrCsv()}
                style={styles.flexOne}
              />
              {Platform.OS === "web" ? (
                <PrismButton
                  label="复制"
                  variant="tonal"
                  size="md"
                  onPress={() => void handleWebCopy()}
                />
              ) : null}
            </View>
          </View>
        </PrismListGroup>

        {statusMsg ? (
          <Text
            accessibilityLiveRegion="polite"
            style={[styles.statusText, { color: colorScheme.primary }]}
          >
            {statusMsg}
          </Text>
        ) : null}
      </ScrollView>

      <View
        style={[
          styles.stickyFooter,
          { borderTopColor: rgba(colorScheme.onSurface, 0.08) },
        ]}
      >
        <PrismButton
          label={posterBusy ? "保存中…" : "保存本地"}
          icon="download-outline"
          variant="filled"
          size="md"
          loading={posterBusy}
          disabled={posterBusy}
          onPress={() => void handleExportPosterPng("save")}
          style={styles.flexOne}
        />
        <PrismButton
          label="一键分享"
          icon="share-social-outline"
          variant="tonal"
          size="md"
          disabled={posterBusy}
          onPress={() => void handleExportPosterPng("share")}
          style={styles.flexOne}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  flexOne: {
    flex: 1,
  },
  scroll: {
    flex: 1,
    paddingHorizontal: 20,
  },
  scrollContent: {
    gap: 14,
    paddingBottom: 16,
  },
  previewStage: {
    alignItems: "center",
    paddingTop: 4,
    paddingBottom: 4,
  },
  previewPhoneFrame: {
    width: 224,
    maxHeight: 320,
    borderRadius: 24,
    borderCurve: "continuous",
    borderWidth: 1,
    padding: 2,
    overflow: "hidden",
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
  groupBlock: {
    padding: 16,
  },
  fieldLabel: {
    fontWeight: "600",
    marginBottom: 8,
  },
  chipsRow: {
    gap: 6,
    paddingRight: 8,
  },
  textHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  formatSeg: {
    width: 196,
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
