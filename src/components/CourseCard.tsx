import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import React, { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  Easing,
  FadeInDown,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import { AmbientCraftModal } from "@/components/AmbientCraft";
import { GlassContainer } from "@/components/GlassContainer";
import { PrismCard } from "@/components/prism";
import { PrismLiquidGlass, resolvePrismCardFallbackStyle, usePrismGlassMode } from "@/components/prism/PrismLiquidGlass";
import { coursePalette } from "@/constants/palette";
import { useAnimationActive } from "@/hooks/useAnimationActive";
import { useReducedTransparency } from "@/hooks/useReducedTransparency";
import { playSfx } from "@/services/soundEffects";
import { useSettings } from "@/store/useSettings";
import { getColorTone, hctToHex, hexToHct, rgba } from "@/theme/hct";
import {
  SurfaceScope,
  usePrismTheme,
  useScaledFont,
} from "@/theme/PrismThemeProvider";
import { AppCorner, resolveSurfaceColor } from "@/theme/prismTokens";
import type { Course, Period } from "@/types";
import { thumpHaptic } from "@/utils/haptics";
import { appRenderQuality } from "@/utils/renderQuality";
import { formatWeeksCompact, getCourseTime } from "@/utils/time";

export interface CourseCardProps {
  course: Course;
  periods: Period[];
  /** 当前正在进行中（带呼吸光效 + 胶囊标签） */
  active?: boolean;
  /** 今日该课程是否已结束（轻度弱化视觉层级） */
  finished?: boolean;
  /** 进行中剩余时间或即将上课倒计时文案 */
  countdownLabel?: string;
  /** 与其他课程时间冲突（显示琥珀色警示徽标） */
  conflict?: boolean;
  /** 与之冲突的具体课程名列表 */
  conflictWith?: string[];
  /** 本卡片在列表中的序号，用于交错弹入 */
  index?: number;
  skipEntering?: boolean;
  refreshToken?: number;
  /** 关联到该课程的未完成作业/考试数量（缺省或 0 时不显示） */
  taskBadgeCount?: number;
  onPress?: (course: Course) => void;
  onLongPress?: (course: Course) => void;
}

/** 澎湃 OS 风格微弹按压：跟手缩放到 0.965，松手干净回位 */
const PRESS_SPRING = { damping: 18, stiffness: 220, mass: 0.65 };

function resolveSolidCourseFill(hex: string): string {
  const tone = getColorTone(hex);
  if (tone <= 46) return hex;
  const hct = hexToHct(hex);
  return hctToHex(hct.hue, hct.chroma, 46);
}

export const CourseCard = React.memo(function CourseCard({
  course,
  periods,
  active = false,
  finished = false,
  countdownLabel,
  conflict = false,
  conflictWith,
  index = 0,
  skipEntering = false,
  refreshToken,
  taskBadgeCount,
  onPress,
  onLongPress,
}: CourseCardProps) {
  const palette = coursePalette[course.color] ?? coursePalette.sky;
  const { isDark, colorScheme, liquidGlassMode, minimalMode } = usePrismTheme();
  const material = useSettings((s) => s.material);
  const showCourseAccentBar = useSettings((s) => s.showCourseAccentBar);
  const prismMode = usePrismGlassMode(liquidGlassMode === "ultra" ? "ultra" : "standard");
  const prismGlass = !minimalMode && material === "prism" && prismMode !== "none";
  const ultraPrism = prismGlass && prismMode === "ultra";
  const reduceTransparency = useReducedTransparency();
  const translucent = minimalMode || prismGlass || (!reduceTransparency && (
    material === "frosted" || (material === "glass" && appRenderQuality(liquidGlassMode).blur)
  ));
  const useGlassSurface = !minimalMode && (material === "glass" || material === "frosted");
  const reducedMotion = useReducedMotion();
  const animActive = useAnimationActive(active);
  const solidActive = active && !translucent;
  const dimmed = finished && !active;

  const titleSize = useScaledFont(15.5);
  const timeSize = useScaledFont(12);
  const badgeSize = useScaledFont(10);
  const metaSize = useScaledFont(11.5);
  const noteSize = useScaledFont(10.5);

  const time = useMemo(
    () => getCourseTime(periods, course.startPeriod, course.endPeriod, course),
    [periods, course],
  );
  const periodLabel =
    course.startPeriod === course.endPeriod
      ? `第${course.startPeriod}节`
      : `第${course.startPeriod}–${course.endPeriod}节`;
  const weeksSummary = useMemo(
    () => formatWeeksCompact(course.weeks),
    [course.weeks],
  );
  const conflictText = useMemo(() => {
    if (!conflict && !conflictWith?.length) return "";
    if (conflictWith?.length) {
      const names = [...new Set(conflictWith)].slice(0, 2).join("、");
      return `与 ${names} 冲突`;
    }
    return "时间冲突";
  }, [conflict, conflictWith]);

  const solidFill = useMemo(
    () => (solidActive ? resolveSolidCourseFill(palette.solid) : palette.solid),
    [solidActive, palette.solid],
  );

  /* ---------------- 按压跟手缩放（UI 线程弹簧） ---------------- */
  const scale = useSharedValue(1);

  const gesture = useMemo(() => {
    const tap = Gesture.Tap()
      .onBegin(() => {
        scale.value = withSpring(0.965, PRESS_SPRING);
      })
      .onFinalize(() => {
        scale.value = withSpring(1, PRESS_SPRING);
      })
      .onEnd((_e, success) => {
        if (success && onPress) runOnJS(onPress)(course);
      });

    if (!onLongPress) return tap;

    const longPress = Gesture.LongPress()
      .minDuration(360)
      .onBegin(() => {
        scale.value = withSpring(0.965, PRESS_SPRING);
      })
      .onFinalize(() => {
        scale.value = withSpring(1, PRESS_SPRING);
      })
      .onStart(() => {
        runOnJS(onLongPress)(course);
      });

    return Gesture.Race(longPress, tap);
  }, [course, onLongPress, onPress, scale]);

  const pressStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  /* ---------------- 进行中呼吸光效（后台/流畅画质/减少动态自动停表） ---------------- */
  const glow = useSharedValue(0);
  const allowPulse =
    active &&
    animActive &&
    !reducedMotion &&
    appRenderQuality(liquidGlassMode).idleAnimation;
  useEffect(() => {
    if (allowPulse) {
      glow.value = 0.32;
      glow.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 1500, easing: Easing.inOut(Easing.sin) }),
          withTiming(0.32, {
            duration: 1500,
            easing: Easing.inOut(Easing.sin),
          }),
        ),
        -1,
        true,
      );
    } else if (active) {
      cancelAnimation(glow);
      glow.value = 0.7;
    } else {
      cancelAnimation(glow);
      glow.value = 0;
    }
    return () => {
      cancelAnimation(glow);
      glow.value = 0;
    };
  }, [active, allowPulse, glow]);

  const glowStyle = useAnimatedStyle(() => ({
    opacity: glow.value,
  }));

  const statusPill = active
    ? countdownLabel || "进行中"
    : dimmed
      ? "已结束"
      : countdownLabel || "";

  const containsGlass = minimalMode || liquidGlassMode !== "none" || material !== "flat";
  const entering = reducedMotion || containsGlass || skipEntering
    ? undefined
    : FadeInDown.delay(Math.min(index, 6) * 42)
        .duration(240)
        .easing(Easing.out(Easing.cubic));

  const blockSurface = resolveSurfaceColor(colorScheme, "block");
  const primaryTextColor = solidActive ? "#FFFFFF" : colorScheme.onSurface;
  const secondaryTextColor = solidActive
    ? "rgba(255,255,255,0.95)"
    : colorScheme.onSurfaceVariant;

  const cardInner = (
    <>
      {translucent ? (
        <LinearGradient
          pointerEvents="none"
          colors={[
            rgba(palette.solid, active ? (isDark ? 0.20 : 0.14) : 0.04),
            rgba(palette.solid, active ? (isDark ? 0.04 : 0.02) : 0),
          ]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0.85 }}
          style={StyleSheet.absoluteFill}
        />
      ) : null}

      {showCourseAccentBar ? (
        <View
          pointerEvents="none"
          style={[
            styles.accentBar,
            {
              backgroundColor: solidActive
                ? "rgba(255,255,255,0.74)"
                : palette.solid,
              opacity: solidActive ? 1 : active ? 0.95 : dimmed ? 0.45 : 0.85,
            },
          ]}
        />
      ) : null}

      <View
        style={[
          styles.body,
          !showCourseAccentBar ? styles.bodyNoBar : undefined,
        ]}
      >
        {/* 课程名 + 状态胶囊 */}
        <View style={styles.headerRow}>
          <Text
            numberOfLines={2}
            style={[
              styles.courseTitle,
              {
                fontSize: titleSize,
                color: primaryTextColor,
              },
            ]}
          >
            {course.name}
          </Text>

          {statusPill ? (
            <View
              style={[
                styles.statusPill,
                active
                  ? translucent
                    ? {
                        backgroundColor: rgba(palette.solid, isDark ? 0.20 : 0.12),
                        borderWidth: 1,
                        borderColor: rgba(palette.solid, isDark ? 0.38 : 0.22),
                      }
                    : {
                        backgroundColor: "rgba(255,255,255,0.2)",
                        borderWidth: 1,
                        borderColor: "rgba(255,255,255,0.28)",
                      }
                  : dimmed
                    ? { backgroundColor: blockSurface }
                    : translucent
                      ? {
                          backgroundColor: isDark
                            ? "rgba(255,255,255,0.14)"
                            : "rgba(255,255,255,0.68)",
                        }
                      : {
                          backgroundColor: rgba(
                            colorScheme.primary,
                            isDark ? 0.2 : 0.12,
                          ),
                        },
              ]}
            >
              {active ? (
                <View
                  style={[
                    styles.statusDot,
                    {
                      backgroundColor: translucent ? palette.solid : "#FFFFFF",
                    },
                  ]}
                />
              ) : null}
              <Text
                numberOfLines={1}
                style={[
                  styles.statusText,
                  {
                    fontSize: badgeSize,
                    color: solidActive
                      ? "#FFFFFF"
                      : active
                        ? colorScheme.onSurface
                        : dimmed
                          ? colorScheme.onSurfaceVariant
                          : colorScheme.primary,
                  },
                ]}
              >
                {statusPill}
              </Text>
            </View>
          ) : null}
        </View>

        {/* 时间 + 节次 + 周次 + 待办角标 */}
        <View style={styles.metaWrap}>
          <Text
            style={[
              styles.timeText,
              {
                fontSize: timeSize,
                color: solidActive
                  ? "rgba(255,255,255,0.92)"
                  : colorScheme.onSurface,
              },
            ]}
          >
            {time.startTime}–{time.endTime}
          </Text>

          <View
            style={[
              styles.periodChip,
              {
                backgroundColor: solidActive
                  ? "rgba(255,255,255,0.2)"
                  : blockSurface,
              },
            ]}
          >
            <Text
              style={[
                styles.periodText,
                {
                  fontSize: badgeSize,
                  color: solidActive
                    ? "rgba(255,255,255,0.95)"
                    : colorScheme.onSurfaceVariant,
                },
              ]}
            >
              {periodLabel}
            </Text>
          </View>

          {weeksSummary ? (
            <Text
              style={[
                styles.weeksText,
                { fontSize: noteSize, color: secondaryTextColor },
              ]}
            >
              {weeksSummary}
            </Text>
          ) : null}

          {taskBadgeCount && taskBadgeCount > 0 ? (
            <View
              style={[
                styles.taskBadge,
                {
                  backgroundColor: solidActive
                    ? "rgba(255,255,255,0.2)"
                    : rgba(colorScheme.destructive, isDark ? 0.2 : 0.12),
                },
              ]}
            >
              <View
                style={[
                  styles.taskDot,
                  {
                    backgroundColor: solidActive
                      ? "#FFFFFF"
                      : colorScheme.destructive,
                  },
                ]}
              />
              <Text
                style={[
                  styles.taskText,
                  {
                    fontSize: badgeSize,
                    color: solidActive ? "#FFFFFF" : colorScheme.destructive,
                  },
                ]}
              >
                {taskBadgeCount}项待办
              </Text>
            </View>
          ) : null}
        </View>

        {/* 冲突提示（直接展示具体冲突课程名） */}
        {conflictText ? (
          <View
            style={[
              styles.conflictBadge,
              {
                backgroundColor: solidActive
                  ? "rgba(255,255,255,0.2)"
                  : colorScheme.warningContainer,
              },
            ]}
          >
            <Ionicons
              name="warning"
              size={11}
              color={solidActive ? "#FEF3C7" : colorScheme.warning}
            />
            <Text
              numberOfLines={1}
              style={[
                styles.conflictText,
                {
                  fontSize: badgeSize,
                  color: solidActive
                    ? "#FFFFFF"
                    : colorScheme.onWarningContainer,
                },
              ]}
            >
              {conflictText}
            </Text>
          </View>
        ) : null}

        {/* 教室 / 教师 */}
        {course.classroom || course.teacher ? (
          <View style={styles.locationRow}>
            {course.classroom ? (
              <View style={styles.classroomWrap}>
                <View
                  style={[
                    styles.classroomDot,
                    {
                      backgroundColor: solidActive
                        ? "rgba(255,255,255,0.9)"
                        : palette.solid,
                    },
                  ]}
                />
                <Text
                  numberOfLines={1}
                  style={[
                    styles.classroomText,
                    { fontSize: metaSize, color: primaryTextColor },
                  ]}
                >
                  {course.classroom}
                </Text>
              </View>
            ) : null}
            {course.teacher ? (
              <View style={styles.teacherWrap}>
                <Ionicons
                  name="person-outline"
                  size={11}
                  color={secondaryTextColor}
                />
                <Text
                  numberOfLines={1}
                  style={[
                    styles.teacherText,
                    { fontSize: metaSize, color: secondaryTextColor },
                  ]}
                >
                  {course.teacher}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* 课程备注（若有） */}
        {course.note?.trim() ? (
          <View style={styles.noteRow}>
            <Ionicons
              name="document-text-outline"
              size={11}
              color={secondaryTextColor}
            />
            <Text
              numberOfLines={1}
              style={[
                styles.noteText,
                { fontSize: noteSize, color: secondaryTextColor },
              ]}
            >
              {course.note.trim()}
            </Text>
          </View>
        ) : null}
      </View>
    </>
  );

  return (
    /* 玻璃卡片通过文字和色条弱化已结束课程，避免整卡透明合成。 */
    <Animated.View entering={entering}>
      <View style={dimmed && !containsGlass ? { opacity: 0.72 } : undefined}>
        <Animated.View style={pressStyle}>
          <GestureDetector gesture={gesture}>
            <View>
              {minimalMode ? (
                <View style={styles.prismMaterial}>
                  <SurfaceScope level="card">{cardInner}</SurfaceScope>
                </View>
              ) : prismGlass ? (
                <View style={[
                  styles.prismMaterial,
                  !ultraPrism && resolvePrismCardFallbackStyle(colorScheme, "standard"),
                ]}>
                  {ultraPrism ? (
                    <PrismLiquidGlass preset="card" mode="ultra" radius={AppCorner.xl}
                      pointerEvents="none" refreshToken={refreshToken} style={StyleSheet.absoluteFill} />
                  ) : null}
                  <SurfaceScope level="card">{cardInner}</SurfaceScope>
                </View>
              ) : useGlassSurface && !solidActive ? (
                <GlassContainer
                  material={material}
                  accentColor={palette.solid}
                  radius={AppCorner.xl}
                  borderOpacity={active ? 0.28 : 0.2}
                  refreshToken={refreshToken}
                >
                  <SurfaceScope level="card">{cardInner}</SurfaceScope>
                </GlassContainer>
              ) : (
                <PrismCard
                  glass={false}
                  radius={AppCorner.xl}
                  fill={solidActive ? solidFill : undefined}
                >
                  {cardInner}
                </PrismCard>
              )}

              {/* 呼吸光晕描边：不用 Android elevation，避免缩放光栅化灰块 */}
              {active ? (
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.glowBorder,
                    {
                      borderColor: translucent
                        ? `${palette.solid}88`
                        : "#FFFFFF",
                    },
                    glowStyle,
                  ]}
                />
              ) : null}
            </View>
          </GestureDetector>
        </Animated.View>
      </View>
    </Animated.View>
  );
});

/** 极简占位卡片（空闲时段） */
export const EmptySlotCard = React.memo(function EmptySlotCard({
  label,
}: {
  label: string;
}) {
  const { colorScheme, minimalMode } = usePrismTheme();
  const useGlass = usePrismGlassMode() !== "none";
  const labelSize = useScaledFont(11.5);
  const [ambientOpen, setAmbientOpen] = useState(false);

  return (
    <>
      <PrismCard
        radius={22}
        style={
          useGlass || minimalMode
            ? undefined
            : [styles.emptySlotOutline, { borderColor: rgba(colorScheme.outlineVariant, 0.6) }]
        }
      >
        <Pressable
          delayLongPress={720}
          onLongPress={() => {
            thumpHaptic();
            playSfx("owl_hoot", { volume: 0.52 });
            setAmbientOpen(true);
          }}
          style={styles.emptySlot}
        >
          <Text
            style={[
              styles.emptySlotText,
              { fontSize: labelSize, color: colorScheme.onSurfaceVariant },
            ]}
          >
            {label}
          </Text>
        </Pressable>
      </PrismCard>
      {ambientOpen ? (
        <AmbientCraftModal
          visible
          kind="lantern"
          onClose={() => setAmbientOpen(false)}
        />
      ) : null}
    </>
  );
});

const styles = StyleSheet.create({
  prismMaterial: { borderRadius: AppCorner.xl, borderCurve: "continuous", overflow: "hidden" },
  accentBar: {
    position: "absolute",
    left: 6,
    top: 14,
    bottom: 14,
    width: 3.5,
    borderRadius: 2,
  },
  body: {
    paddingLeft: 18,
    paddingRight: 16,
    paddingVertical: 14,
  },
  bodyNoBar: {
    paddingLeft: 16,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  courseTitle: {
    flex: 1,
    minWidth: 0,
    fontWeight: "700",
  },
  statusPill: {
    marginTop: 2,
    flexShrink: 0,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: AppCorner.full,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 6,
  },
  statusText: {
    fontWeight: "600",
    letterSpacing: 0.3,
  },
  metaWrap: {
    marginTop: 6,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: 8,
    rowGap: 4,
  },
  timeText: {
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  periodChip: {
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  periodText: {
    fontWeight: "600",
  },
  weeksText: {
    fontWeight: "500",
  },
  taskBadge: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: AppCorner.full,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  taskDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginRight: 4,
  },
  taskText: {
    fontWeight: "700",
  },
  conflictBadge: {
    marginTop: 6,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    borderRadius: AppCorner.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  conflictText: {
    marginLeft: 4,
    fontWeight: "700",
  },
  locationRow: {
    marginTop: 8,
    flexDirection: "row",
    alignItems: "center",
    columnGap: 12,
  },
  classroomWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  classroomDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 6,
  },
  classroomText: {
    flex: 1,
    fontWeight: "500",
  },
  teacherWrap: {
    flexDirection: "row",
    alignItems: "center",
  },
  teacherText: {
    marginLeft: 4,
  },
  noteRow: {
    marginTop: 6,
    flexDirection: "row",
    alignItems: "center",
  },
  noteText: {
    marginLeft: 4,
    flex: 1,
  },
  glowBorder: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    borderRadius: AppCorner.xl,
    borderWidth: 1.4,
  },
  emptySlot: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
    paddingVertical: 16,
  },
  emptySlotOutline: {
    borderWidth: 1,
    borderStyle: "dashed",
  },
  emptySlotText: {
    fontWeight: "500",
  },
});
