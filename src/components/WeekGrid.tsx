import { LinearGradient } from "expo-linear-gradient";
import React, { useMemo, useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type ScrollViewProps,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  scrollTo,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useScrollOffset,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";

import { getDockBottomClearance } from "@/components/prism";
import { PrismPill } from "@/components/prism/PrismPill";
import { PrismSelectionTrack } from "@/components/prism/PrismSelectionTrack";
import { coursePalette, WEEKDAY_LABELS } from "@/constants/palette";
import { useSettings } from "@/store/useSettings";
import { getColorTone, hctToHex, hexToHct, rgba } from "@/theme/hct";
import { usePrismTheme } from "@/theme/PrismThemeProvider";
import type { Course, Period } from "@/types";
import {
  addDays,
  getCourseTime,
  isCourseActive,
  mondayOf,
  parseIsoDate,
  timeToMinutes,
} from "@/utils/time";

/** zoom=1 时所有星期列恰好铺满容器宽度（自适应屏幕，无需横向滚动） */
const AXIS_W_BASE = 42;
/** 真实时间比例模式下每分钟像素高度（基准） */
const PPM_BASE = 1.05;
/** 紧凑节次模式下每节课高度（基准） */
const COMPACT_SLOT_BASE = 54;
/** 紧凑节次模式下大课间（如午休/晚饭 ≥45 分钟）分隔条高度 */
const COMPACT_BREAK_BASE = 12;
const MIN_ZOOM = 0.72;
const MAX_ZOOM = 2.4;
const WEEK_SWIPE_MAX_ZOOM = 1.02;
const ZOOM_RESET_DISTANCE = 0.04;
/** 手指松开后的归位弹簧：接近临界阻尼，只回位不来回晃 */
const SLIDE_SPRING = { damping: 26, stiffness: 240, mass: 1 };
/** 翻页动画：纯缓动进入，观感利落 */
const SLIDE_IN = { duration: 200, easing: Easing.out(Easing.cubic) };

function resolveLiveBlockFill(hex: string): string {
  const tone = getColorTone(hex);
  if (tone <= 46) return hex;
  const hct = hexToHct(hex);
  return hctToHex(hct.hue, hct.chroma, 46);
}

export interface WeekGridProps {
  courses: Course[];
  periods: Period[];
  /** 当前学期开学日 ISO（用于展示表头日期 M/D） */
  startDate: string;
  weekIndex: number;
  /** 总周数：左右滑动切换周数的边界 */
  weekCount: number;
  selectedWeekday: number;
  /** 真实本周周次（仅在学期中传入），用于高亮今天列与绘制当前时间线 */
  todayWeek?: number;
  todayWeekday?: number;
  now?: Date;
  /** 是否显示周六、周日（默认 true；false 时展示周一~周五 5 列） */
  showWeekend?: boolean;
  /** 是否以低透明虚线显示非本周课程（默认 false） */
  showOtherWeeks?: boolean;
  /** 是否按节次等高紧凑排布，折叠大段午休/晚休留白 */
  compact?: boolean;
  /** 冲突检测结果：courseId -> 与之冲突的课程名 */
  conflicts?: Map<string, string[]>;
  onPickDay: (weekday: number) => void;
  onPickCourse: (course: Course) => void;
  onLongPressCourse?: (course: Course) => void;
  /** 点空白格快速添加课程 */
  onPickEmptySlot?: (weekday: number, periodIndex: number) => void;
  /** 左右滑动切换周数 */
  onWeekChange: (week: number) => void;
}

/**
 * 现代课表周视图网格：
 * - 星期表头吸顶固定，标记今天并突出选中列，放大横向滚动时与网格 1:1 同步
 * - 支持「真实时间比例」与「节次等高紧凑排布」双模式
 * - 本周自动绘制当前时间指示线与进行中课程高亮
 * - 两指捏合缩放（0.72x ~ 2.4x）+ 一键复位胶囊；zoom=1 左右滑切周
 * - 点空白格可直接带入星期与节次快速新建课程
 */
export const WeekGrid = React.memo(function WeekGrid({
  courses,
  periods,
  startDate,
  weekIndex,
  weekCount,
  selectedWeekday,
  todayWeek,
  todayWeekday,
  now,
  showWeekend = true,
  showOtherWeeks = false,
  compact = false,
  conflicts,
  onPickDay,
  onPickCourse,
  onLongPressCourse,
  onPickEmptySlot,
  onWeekChange,
}: WeekGridProps) {
  const { isDark, colorScheme, floatingNavBar, minimalMode } = usePrismTheme();
  const material = useSettings((s) => s.material);
  const showCourseAccentBar = useSettings((s) => s.showCourseAccentBar);
  const insets = useSafeAreaInsets();
  const bottomClearance = getDockBottomClearance(floatingNavBar, insets.bottom);
  const winW = useWindowDimensions().width;
  const reducedMotion = useReducedMotion();
  const [baseW, setBaseW] = useState(winW - 16);
  const zoom = useSharedValue(1);
  const settledZoom = useSharedValue(1);
  const pinchStartZoom = useSharedValue(1);
  const pinching = useSharedValue(false);
  const resetting = useSharedValue(false);
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const scrollX = useScrollOffset(scrollRef);
  const headerHeight = useSharedValue(38);
  const tx = useSharedValue(0);
  const prevWeekRef = React.useRef(weekIndex);

  const resetZoom = () => {
    scheduleOnUI(() => {
      "worklet";
      if (pinching.get() || resetting.get()) return;
      resetting.set(true);
      zoom.set(withTiming(
        1,
        { duration: reducedMotion ? 0 : 180, easing: Easing.out(Easing.cubic) },
        (finished) => {
          resetting.set(false);
          if (finished) settledZoom.set(1);
        },
      ));
    });
  };

  React.useEffect(() => {
    if (prevWeekRef.current === weekIndex) return;
    const dir = weekIndex > prevWeekRef.current ? 1 : -1;
    prevWeekRef.current = weekIndex;
    if (reducedMotion) {
      tx.set(0);
      return;
    }
    tx.set(dir * baseW);
    tx.set(withTiming(0, SLIDE_IN));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekIndex]);

  const dayCount = showWeekend ? 7 : 5;
  const visibleDays = useMemo(
    () => Array.from({ length: dayCount }, (_, i) => i + 1),
    [dayCount],
  );
  const isCurrentWeek = todayWeek !== undefined && todayWeek === weekIndex;

  /** 本周每天的真实日期标签（M/D） */
  const weekDates = useMemo(() => {
    const monday = mondayOf(parseIsoDate(startDate));
    const weekStart = addDays(monday, (weekIndex - 1) * 7);
    return visibleDays.map((day) => {
      const d = addDays(weekStart, day - 1);
      return `${d.getMonth() + 1}/${d.getDate()}`;
    });
  }, [startDate, weekIndex, visibleDays]);

  /* ---------------- 布局几何：支持真实比例 / 紧凑等高两种坐标系 ---------------- */
  // Course layout stays at 100%. The header and body share one UI-thread scale.
  const axisW = AXIS_W_BASE;
  const colW = (baseW - axisW) / dayCount;

  const { periodLayout, gridHeight, yOfMinutes, dayStartMin, dayEndMin } =
    useMemo(() => {
      const startMin = timeToMinutes(periods[0]?.startTime ?? "08:00");
      const endMin = timeToMinutes(
        periods[periods.length - 1]?.endTime ?? "22:30",
      );

      if (!compact || !periods.length) {
        const yFn = (mins: number) => (mins - startMin) * PPM_BASE;
        const layout = periods.map((p) => {
          const s = timeToMinutes(p.startTime);
          const e = timeToMinutes(p.endTime);
          const top = yFn(s);
          const height = Math.max(24, yFn(e) - top);
          return {
            period: p,
            top,
            height,
            startMin: s,
            endMin: e,
            breakBefore: false,
          };
        });
        const last = layout[layout.length - 1];
        const h = Math.max(
          yFn(endMin) + 4,
          last ? last.top + last.height + 4 : 200,
        );
        return {
          periodLayout: layout,
          gridHeight: h,
          yOfMinutes: yFn,
          dayStartMin: startMin,
          dayEndMin: endMin,
        };
      }

      // 紧凑模式：每节等高，大课间（≥45 分钟，如午休/晚饭）插入紧凑分隔带
      const slotH = COMPACT_SLOT_BASE;
      const breakH = COMPACT_BREAK_BASE;
      let cursor = 0;
      const layout = periods.map((p, i) => {
        const s = timeToMinutes(p.startTime);
        const e = timeToMinutes(p.endTime);
        const prevEnd = i > 0 ? timeToMinutes(periods[i - 1].endTime) : s;
        const breakBefore = i > 0 && s - prevEnd >= 45;
        if (breakBefore) cursor += breakH;
        const top = cursor;
        cursor += slotH;
        return {
          period: p,
          top,
          height: slotH,
          startMin: s,
          endMin: e,
          breakBefore,
        };
      });

      // 把任意分钟数分段线性映射到紧凑坐标，保证精确时间与当前时间线也精准对齐
      const yFn = (mins: number): number => {
        if (!layout.length) return 0;
        if (mins <= layout[0].startMin) return layout[0].top;
        for (let i = 0; i < layout.length; i++) {
          const cur = layout[i];
          if (mins <= cur.endMin) {
            const span = Math.max(1, cur.endMin - cur.startMin);
            const ratio = Math.max(
              0,
              Math.min(1, (mins - cur.startMin) / span),
            );
            return cur.top + ratio * cur.height;
          }
          const next = layout[i + 1];
          if (next && mins < next.startMin) {
            const gapSpan = Math.max(1, next.startMin - cur.endMin);
            const ratio = (mins - cur.endMin) / gapSpan;
            const curBottom = cur.top + cur.height;
            return curBottom + ratio * (next.top - curBottom);
          }
        }
        const last = layout[layout.length - 1];
        return last.top + last.height;
      };

      return {
        periodLayout: layout,
        gridHeight: cursor + 6,
        yOfMinutes: yFn,
        dayStartMin: startMin,
        dayEndMin: endMin,
      };
    }, [compact, periods]);

  /* ---------------- 手势：两指缩放 + 单指切周 ---------------- */
  const pinch = useMemo(
    () =>
      Gesture.Pinch()
        .onStart(() => {
          cancelAnimation(zoom);
          cancelAnimation(tx);
          tx.set(0);
          pinchStartZoom.set(zoom.get());
          pinching.set(true);
        })
        .onUpdate((e) => {
          zoom.set(Math.min(Math.max(pinchStartZoom.get() * e.scale, MIN_ZOOM), MAX_ZOOM));
        })
        .onEnd((e, success) => {
          pinching.set(false);
          const target = success
            ? Math.min(Math.max(pinchStartZoom.get() * e.scale, MIN_ZOOM), MAX_ZOOM)
            : pinchStartZoom.get();
          zoom.set(target);
          settledZoom.set(target);
        }),
    [pinchStartZoom, pinching, settledZoom, tx, zoom],
  );

  const weekPan = useMemo(
    () =>
      Gesture.Pan()
        .maxPointers(1)
        .activeOffsetX([-14, 14])
        .failOffsetY([-36, 36])
        .onTouchesDown((e, state) => {
          if (e.numberOfTouches > 1 || zoom.get() > WEEK_SWIPE_MAX_ZOOM || resetting.get()) {
            state.fail();
          }
        })
        .onUpdate((e) => {
          if (pinching.get()) return;
          let t = e.translationX;
          if ((weekIndex <= 1 && t > 0) || (weekIndex >= weekCount && t < 0)) {
            t *= 0.25;
          }
          tx.set(t);
        })
        .onEnd((e, success) => {
          if (pinching.get()) return;
          if (!success) {
            tx.set(withSpring(0, SLIDE_SPRING));
            return;
          }
          const fast = Math.abs(e.velocityX) > 500;
          const dir = fast
            ? e.velocityX < 0
              ? 1
              : -1
            : e.translationX < 0
              ? 1
              : -1;
          const next = weekIndex + dir;
          const go =
            (Math.abs(e.translationX) > 60 || fast) &&
            next >= 1 &&
            next <= weekCount;
          if (go) {
            if (reducedMotion) {
              tx.set(0);
              runOnJS(onWeekChange)(next);
            } else {
              tx.set(withTiming(-dir * baseW, { duration: 170 }, (fin) => {
                if (fin) runOnJS(onWeekChange)(next);
              }));
            }
          } else {
            tx.set(withSpring(0, SLIDE_SPRING));
          }
        }),
    [weekIndex, weekCount, baseW, tx, onWeekChange, pinching, reducedMotion, resetting, zoom],
  );

  const gesture = useMemo(
    () => Gesture.Simultaneous(pinch, weekPan),
    [pinch, weekPan],
  );

  const slideStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.get() }],
  }));
  const canvasScale = useAnimatedStyle(() => ({
    transform: [{ scale: zoom.get() }],
  }));
  // The scroll views use the scaled extents while their contents keep stable Yoga layout.
  const scrollWidth = useAnimatedStyle(() => ({
    width: baseW * Math.max(1, zoom.get()),
  }));
  // Android's horizontal ScrollView may retain its old offset when its child shrinks.
  useAnimatedReaction(
    () => baseW * Math.max(0, zoom.get() - 1),
    (maxX, previousMaxX) => {
      if (previousMaxX !== null && maxX < previousMaxX && scrollX.get() > maxX) {
        scrollTo(scrollRef, maxX, 0, false);
      }
    },
  );
  const headerViewport = useAnimatedStyle(() => ({
    height: headerHeight.get() * zoom.get(),
  }));
  const bodyExtent = useAnimatedStyle(() => ({
    height: gridHeight * zoom.get(),
  }));
  const horizontalScroll = useAnimatedProps<ScrollViewProps>(() => ({
    scrollEnabled: !pinching.get() && !resetting.get() && zoom.get() > WEEK_SWIPE_MAX_ZOOM,
  }));
  const verticalScroll = useAnimatedProps<ScrollViewProps>(() => ({
    scrollEnabled: !pinching.get() && !resetting.get(),
  }));

  /* ---------------- 课程块几何：本周课程 + 可选非本周虚线课程 ---------------- */
  const { activeBlocks, ghostBlocks } = useMemo(() => {
    const curBlocks: {
      course: Course;
      top: number;
      height: number;
      lane: number;
      lanes: number;
    }[] = [];
    const otherBlocks: {
      course: Course;
      top: number;
      height: number;
    }[] = [];

    const activeByDay: Course[][] = visibleDays.map(() => []);
    const otherByDay: Course[][] | null = showOtherWeeks
      ? visibleDays.map(() => [])
      : null;
    for (const course of courses) {
      if (!Number.isInteger(course.weekday) || course.weekday < 1 || course.weekday > dayCount) continue;
      const byDay = course.weeks.includes(weekIndex) ? activeByDay : otherByDay;
      byDay?.[course.weekday - 1].push(course);
    }

    for (const day of visibleDays) {
      const items = activeByDay[day - 1]
        .map((course) => {
          const { startMinutes, endMinutes } = getCourseTime(
            periods,
            course.startPeriod,
            course.endPeriod,
            course,
          );
          const top = yOfMinutes(startMinutes) + 2;
          const height = Math.max(
            24,
            yOfMinutes(endMinutes) - yOfMinutes(startMinutes) - 4,
          );
          return { course, top, height, bottom: top + height, lane: 0 };
        })
        .sort((a, b) => a.top - b.top || a.bottom - b.bottom);

      let cluster: typeof items = [];
      let clusterEnd = -Infinity;
      const flush = () => {
        if (!cluster.length) return;
        const lanes = Math.max(...cluster.map((i) => i.lane)) + 1;
        for (const item of cluster) curBlocks.push({ ...item, lanes });
        cluster = [];
      };
      for (const item of items) {
        if (cluster.length && item.top >= clusterEnd - 0.5) {
          flush();
          clusterEnd = -Infinity;
        }
        let lane = 0;
        while (
          cluster.some((i) => i.lane === lane && i.bottom > item.top + 0.5)
        ) {
          lane++;
        }
        item.lane = lane;
        cluster.push(item);
        clusterEnd = Math.max(clusterEnd, item.bottom);
      }
      flush();

      // 非本周课程仅在未与本周课程重叠的空槽展示，避免界面杂乱
      const dayOthers = otherByDay?.[day - 1];
      if (dayOthers?.length) {
        const occupied = items.map((it) => [it.top, it.bottom] as const);
        for (const course of dayOthers) {
          const { startMinutes, endMinutes } = getCourseTime(
            periods,
            course.startPeriod,
            course.endPeriod,
            course,
          );
          const top = yOfMinutes(startMinutes) + 2;
          const height = Math.max(
            24,
            yOfMinutes(endMinutes) - yOfMinutes(startMinutes) - 4,
          );
          const bottom = top + height;
          const overlapsCurrent = occupied.some(
            ([ot, ob]) => top < ob - 2 && bottom > ot + 2,
          );
          if (!overlapsCurrent) {
            otherBlocks.push({ course, top, height });
            occupied.push([top, bottom]);
          }
        }
      }
    }
    return { activeBlocks: curBlocks, ghostBlocks: otherBlocks };
  }, [
    courses,
    dayCount,
    periods,
    showOtherWeeks,
    visibleDays,
    weekIndex,
    yOfMinutes,
  ]);

  /* ---------------- 当前时间指示线坐标 ---------------- */
  const nowLineY = useMemo(() => {
    if (!isCurrentWeek || !now) return null;
    const mins = now.getHours() * 60 + now.getMinutes();
    if (mins < dayStartMin || mins > dayEndMin) return null;
    return yOfMinutes(mins);
  }, [dayEndMin, dayStartMin, isCurrentWeek, now, yOfMinutes]);

  const gridLineColor = rgba(colorScheme.outlineVariant, isDark ? 0.34 : 0.6);
  const headerBorderColor = rgba(
    colorScheme.outlineVariant,
    isDark ? 0.42 : 0.7,
  );
  const selectedColumnWash = rgba(colorScheme.onSurface, isDark ? 0.09 : 0.055);
  const selectedDayIndex = visibleDays.indexOf(selectedWeekday);
  const markedDayIndex =
    isCurrentWeek && todayWeekday ? visibleDays.indexOf(todayWeekday) : -1;

  return (
    <View style={styles.root}>
      <Animated.View
        style={[styles.root, slideStyle]}
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width;
          if (w > 0 && Math.abs(w - baseW) > 1) setBaseW(w);
        }}
      >
        <GestureDetector gesture={gesture}>
          <View collapsable={false} style={styles.root}>
            <Animated.ScrollView
              ref={scrollRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              removeClippedSubviews={false}
              animatedProps={horizontalScroll}
              contentContainerStyle={styles.horizontalContent}
            >
              <Animated.View style={scrollWidth}>
                <Animated.View style={headerViewport}>
                  <Animated.View
                    onLayout={({ nativeEvent }) => headerHeight.set(nativeEvent.layout.height)}
                    style={[
                      styles.canvas,
                      { width: baseW },
                      canvasScale,
                      styles.headerRow,
                      {
                        paddingBottom: 4,
                        borderBottomWidth: StyleSheet.hairlineWidth,
                        borderBottomColor: headerBorderColor,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.axisHeader,
                        { width: axisW, paddingRight: 6 },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 9,
                          fontWeight: "700",
                          color: colorScheme.onSurfaceVariant,
                        }}
                      >
                        节次
                      </Text>
                    </View>
                    <PrismSelectionTrack
                      selectedIndex={selectedDayIndex}
                      markedIndex={markedDayIndex >= 0 ? markedDayIndex : undefined}
                      itemWidth={colW}
                      insetX={6}
                      insetY={3}
                      radius={10}
                      itemStyle={{ paddingVertical: 6 }}
                      onSelect={(index) => onPickDay(visibleDays[index])}
                      options={visibleDays.map((day, index) => {
                        const emphasized = day === selectedWeekday || (isCurrentWeek && day === todayWeekday);
                        const label = WEEKDAY_LABELS[day - 1];
                        return {
                          label: `${label}，${weekDates[index]}`,
                          content: <>
                            <Text
                              style={{
                                fontSize: 10.5,
                                fontWeight: "700",
                                textAlign: "center",
                                color: emphasized ? colorScheme.primary : colorScheme.onSurface,
                              }}
                            >
                              {label}
                            </Text>
                            <Text
                              style={{
                                fontSize: 8,
                                textAlign: "center",
                                marginTop: 1,
                                color: emphasized ? colorScheme.primary : colorScheme.onSurfaceVariant,
                              }}
                            >
                              {weekDates[index]}
                            </Text>
                          </>,
                        };
                      })}
                    />
                  </Animated.View>
                </Animated.View>

                <Animated.ScrollView
                  style={styles.root}
                  showsVerticalScrollIndicator={false}
                  removeClippedSubviews={false}
                  animatedProps={verticalScroll}
                  contentContainerStyle={{ paddingBottom: bottomClearance + 16 }}
                >
                  <Animated.View style={bodyExtent}>
                    <Animated.View
                      style={[styles.canvas, { width: baseW, height: gridHeight }, canvasScale]}
                    >
                      {selectedDayIndex >= 0 ? (
                        <View
                          pointerEvents="none"
                          style={{
                            position: "absolute",
                            top: 0,
                            bottom: 0,
                            left: axisW + selectedDayIndex * colW,
                            width: colW,
                            backgroundColor: selectedColumnWash,
                          }}
                        />
                      ) : null}

                      {/* 背景网格线 + 左侧时间轴 + 可点击空白格 */}
                      {periodLayout.map(
                        ({ period: p, top, height, breakBefore }) => (
                          <React.Fragment key={p.index}>
                            {breakBefore ? (
                              <View
                                pointerEvents="none"
                                style={{
                                  position: "absolute",
                                  top: top - COMPACT_BREAK_BASE,
                                  left: axisW,
                                  right: 0,
                                  height: COMPACT_BREAK_BASE,
                                  justifyContent: "center",
                                  alignItems: "center",
                                }}
                              >
                                <View
                                  style={{
                                    height: StyleSheet.hairlineWidth,
                                    width: "92%",
                                    backgroundColor: headerBorderColor,
                                  }}
                                />
                              </View>
                            ) : null}
                            <View
                              style={{
                                position: "absolute",
                                top,
                                left: 0,
                                right: 0,
                                height,
                                flexDirection: "row",
                              }}
                            >
                              <View
                                pointerEvents="none"
                                style={{
                                  width: axisW,
                                  paddingRight: 6,
                                  alignItems: "flex-end",
                                  justifyContent: "center",
                                }}
                              >
                                <Text
                                  style={{
                                    fontSize: 10,
                                    fontWeight: "700",
                                    color: colorScheme.onSurface,
                                  }}
                                >
                                  {p.index}
                                </Text>
                                <Text
                                  style={{
                                    fontSize: 7.8,
                                    color: colorScheme.onSurfaceVariant,
                                  }}
                                >
                                  {p.startTime}
                                </Text>
                              </View>
                              <View
                                style={{
                                  width: dayCount * colW,
                                  height: "100%",
                                  flexDirection: "row",
                                  borderBottomWidth: StyleSheet.hairlineWidth,
                                  borderBottomColor: gridLineColor,
                                }}
                              >
                                {visibleDays.map((day) => (
                                  <Pressable
                                    key={day}
                                    onPress={
                                      onPickEmptySlot
                                        ? () => onPickEmptySlot(day, p.index)
                                        : undefined
                                    }
                                    style={({ pressed }) => [
                                      {
                                        width: colW,
                                        height: "100%",
                                        borderRightWidth: StyleSheet.hairlineWidth,
                                        borderRightColor: gridLineColor,
                                        backgroundColor: pressed
                                          ? rgba(colorScheme.primary, 0.1)
                                          : "transparent",
                                      },
                                    ]}
                                  />
                                ))}
                              </View>
                            </View>
                          </React.Fragment>
                        ),
                      )}

                      {/* 非本周课程（虚线淡显，便于排课避重） */}
                      {ghostBlocks.map(({ course, top, height }) => {
                        const palette =
                          coursePalette[course.color] ?? coursePalette.sky;
                        return (
                          <Pressable
                            key={`ghost-${course.id}`}
                            onPress={() => onPickCourse(course)}
                            style={{
                              position: "absolute",
                              top,
                              left:
                                axisW + (course.weekday - 1) * colW + 2.5,
                              width: Math.max(12, colW - 5),
                              height,
                              borderRadius: 11,
                              borderWidth: 1,
                              borderStyle: "dashed",
                              borderColor: rgba(palette.solid, 0.55),
                              backgroundColor: rgba(palette.solid, 0.08),
                              opacity: 0.62,
                              paddingHorizontal: 3.5,
                              paddingVertical: 2.5,
                              overflow: "hidden",
                            }}
                          >
                            <Text
                              numberOfLines={2}
                              style={{
                                fontSize: 8.5,
                                fontWeight: "600",
                                includeFontPadding: false,
                                color: colorScheme.onSurfaceVariant,
                              }}
                            >
                              [非本周] {course.name}
                            </Text>
                          </Pressable>
                        );
                      })}

                      {/* 本周课程块（按实际时间跨度定位；重叠课程等宽并排） */}
                      {activeBlocks.map(({ course, top, height, lane, lanes }) => {
                        const palette =
                          coursePalette[course.color] ?? coursePalette.sky;
                        const isConflict = conflicts?.has(course.id) ?? false;
                        const isLive =
                          isCurrentWeek &&
                          todayWeekday === course.weekday &&
                          !!now &&
                          isCourseActive(
                            course,
                            periods,
                            weekIndex,
                            course.weekday,
                            now,
                          );
                        const laneW = colW / lanes;
                        const narrow = lanes > 1;

                        const padY = 3;
                        const contentH = Math.max(0, height - padY * 2);
                        const nameSize = narrow ? 8.5 : showWeekend ? 10 : 11;
                        const nameLineH = nameSize * 1.32;
                        const metaLineH = 8 * 1.34;
                        const teacherLineH = 7.5 * 1.34;

                        const hasTeacher = !!course.teacher;
                        const showTeacher = hasTeacher && contentH >= 70;
                        const showRoom =
                          !!course.classroom && contentH >= 36;
                        const roomLines = contentH >= 60 ? 2 : 1;

                        const metaH =
                          (isConflict ? 7.5 * 1.35 + 2 : 0) +
                          (showRoom ? roomLines * metaLineH + 2 : 0) +
                          (showTeacher ? teacherLineH + 1 : 0);
                        const nameLines = Math.max(
                          1,
                          Math.min(7, Math.floor((contentH - metaH) / nameLineH)),
                        );

                        const isSolidBlock = isLive || (!minimalMode && material === "flat");
                        const blockBg = isSolidBlock
                          ? resolveLiveBlockFill(palette.solid)
                          : minimalMode
                            ? rgba(palette.solid, isDark ? 0.14 : 0.09)
                            : material === "frosted"
                              ? isDark
                                ? "rgba(24,33,49,0.68)"
                                : "rgba(255,255,255,0.68)"
                              : material === "glass"
                                ? rgba(palette.solid, isDark ? 0.26 : 0.18)
                                : rgba(palette.solid, isDark ? 0.15 : 0.1);
                        const blockBorderWidth = isConflict
                          ? 1.2
                          : isLive
                            ? 1
                            : minimalMode || material === "flat"
                              ? 0
                              : 0.9;
                        const blockBorderColor = isConflict
                          ? colorScheme.warning
                          : isLive
                            ? "#FFFFFF"
                            : material === "frosted"
                              ? isDark
                                ? "rgba(255,255,255,0.22)"
                                : "rgba(255,255,255,0.84)"
                              : material === "glass"
                                ? rgba(palette.solid, isDark ? 0.52 : 0.44)
                                : rgba("#FFFFFF", isDark ? 0.24 : 0.7);
                        const padLeft = showCourseAccentBar
                          ? narrow
                            ? 6.5
                            : 8
                          : narrow
                            ? 3
                            : 5;
                        const padRight = narrow ? 2.5 : 4.5;

                        return (
                          <Pressable
                            key={course.id}
                            onPress={() => onPickCourse(course)}
                            onLongPress={
                              onLongPressCourse
                                ? () => onLongPressCourse(course)
                                : undefined
                            }
                            delayLongPress={360}
                            style={{
                              position: "absolute",
                              top,
                              left:
                                axisW +
                                (course.weekday - 1) * colW +
                                lane * laneW +
                                2,
                              width: Math.max(12, laneW - 4),
                              height,
                              borderRadius: 12,
                              borderCurve: "continuous",
                              overflow: "hidden",
                              backgroundColor: blockBg,
                              paddingLeft: padLeft,
                              paddingRight: padRight,
                              paddingVertical: padY,
                              borderWidth: blockBorderWidth,
                              borderColor: blockBorderColor,
                            }}
                          >
                            {!isSolidBlock && !minimalMode && material === "frosted" ? (
                              <LinearGradient
                                pointerEvents="none"
                                colors={[
                                  rgba(palette.solid, isDark ? 0.28 : 0.18),
                                  rgba(palette.solid, isDark ? 0.14 : 0.09),
                                ]}
                                start={{ x: 0, y: 0 }}
                                end={{ x: 1, y: 1 }}
                                style={StyleSheet.absoluteFill}
                              />
                            ) : !isSolidBlock && !minimalMode && material === "glass" ? (
                              <>
                                <LinearGradient
                                  pointerEvents="none"
                                  colors={[
                                    isDark
                                      ? "rgba(255,255,255,0.34)"
                                      : "rgba(255,255,255,0.74)",
                                    isDark
                                      ? "rgba(255,255,255,0.06)"
                                      : "rgba(255,255,255,0.14)",
                                    "rgba(255,255,255,0)",
                                  ]}
                                  locations={[0, 0.45, 1]}
                                  start={{ x: 0.5, y: 0 }}
                                  end={{ x: 0.5, y: 1 }}
                                  style={{
                                    position: "absolute",
                                    top: 0.5,
                                    left: 1.5,
                                    right: 1.5,
                                    height: "46%",
                                    borderTopLeftRadius: 10,
                                    borderTopRightRadius: 10,
                                    borderBottomLeftRadius: 12,
                                    borderBottomRightRadius: 12,
                                  }}
                                />
                                <LinearGradient
                                  pointerEvents="none"
                                  colors={[
                                    "rgba(255,255,255,0)",
                                    isDark
                                      ? "rgba(255,255,255,0.14)"
                                      : "rgba(255,255,255,0.44)",
                                  ]}
                                  start={{ x: 0.5, y: 0 }}
                                  end={{ x: 0.5, y: 1 }}
                                  style={{
                                    position: "absolute",
                                    bottom: 0.5,
                                    left: 3,
                                    right: 3,
                                    height: "22%",
                                    borderBottomLeftRadius: 10,
                                    borderBottomRightRadius: 10,
                                  }}
                                />
                              </>
                            ) : !isSolidBlock && !minimalMode && material === "prism" ? (
                              <LinearGradient
                                pointerEvents="none"
                                colors={[
                                  isDark
                                    ? "rgba(255,255,255,0.16)"
                                    : "rgba(255,255,255,0.52)",
                                  "rgba(255,255,255,0)",
                                ]}
                                start={{ x: 0, y: 0 }}
                                end={{ x: 0.9, y: 0.9 }}
                                style={StyleSheet.absoluteFill}
                              />
                            ) : null}

                            {showCourseAccentBar ? (
                              <View
                                pointerEvents="none"
                                style={{
                                  position: "absolute",
                                  left: 2.5,
                                  top: 4,
                                  bottom: 4,
                                  width: narrow ? 2.5 : 3,
                                  borderRadius: 1.5,
                                  backgroundColor: isSolidBlock
                                    ? "rgba(255,255,255,0.74)"
                                    : palette.solid,
                                }}
                              />
                            ) : null}

                            <Text
                              numberOfLines={nameLines}
                              style={{
                                fontSize: nameSize,
                                fontWeight: "700",
                                includeFontPadding: false,
                                color: isSolidBlock
                                  ? "#FFFFFF"
                                  : colorScheme.onSurface,
                              }}
                            >
                              {course.name}
                            </Text>
                            {isConflict ? (
                              <Text
                                numberOfLines={1}
                                style={{
                                  fontSize: 7.5,
                                  fontWeight: "700",
                                  marginTop: 2,
                                  color: isSolidBlock
                                    ? "#FEF3C7"
                                    : colorScheme.warning,
                                }}
                              >
                                {narrow ? "⚠" : "⚠ 冲突"}
                              </Text>
                            ) : null}
                            {showRoom ? (
                              <Text
                                numberOfLines={roomLines}
                                style={{
                                  fontSize: 8,
                                  marginTop: 2,
                                  color: isSolidBlock
                                    ? "rgba(255,255,255,0.92)"
                                    : colorScheme.onSurfaceVariant,
                                }}
                              >
                                {course.classroom}
                              </Text>
                            ) : null}
                            {showTeacher ? (
                              <Text
                                numberOfLines={1}
                                style={{
                                  fontSize: 7.5,
                                  marginTop: 1,
                                  color: isSolidBlock
                                    ? "rgba(255,255,255,0.82)"
                                    : colorScheme.onSurfaceVariant,
                                }}
                              >
                                {course.teacher}
                              </Text>
                            ) : null}
                          </Pressable>
                        );
                      })}

                      {/* 当前时间指示线（仅本周且当前在作息时间范围内显示） */}
                      {nowLineY !== null ? (
                        <View
                          pointerEvents="none"
                          style={{
                            position: "absolute",
                            top: nowLineY - 3,
                            left: axisW - 3,
                            right: 0,
                            flexDirection: "row",
                            alignItems: "center",
                          }}
                        >
                          <View
                            style={{
                              width: 7,
                              height: 7,
                              borderRadius: 3.5,
                              backgroundColor: colorScheme.primary,
                            }}
                          />
                          <View
                            style={{
                              flex: 1,
                              height: 1.5,
                              backgroundColor: colorScheme.primary,
                              opacity: 0.88,
                            }}
                          />
                        </View>
                      ) : null}
                    </Animated.View>
                  </Animated.View>
                </Animated.ScrollView>
              </Animated.View>
            </Animated.ScrollView>
          </View>
        </GestureDetector>
      </Animated.View>

      <WeekGridZoomReset
        zoom={zoom}
        settledZoom={settledZoom}
        headerHeight={headerHeight}
        textColor={colorScheme.primary}
        onReset={resetZoom}
      />
    </View>
  );
});

function WeekGridZoomReset({
  zoom,
  settledZoom,
  headerHeight,
  textColor,
  onReset,
}: {
  zoom: SharedValue<number>;
  settledZoom: SharedValue<number>;
  headerHeight: SharedValue<number>;
  textColor: string;
  onReset: () => void;
}) {
  const [scale, setScale] = useState(1);
  useAnimatedReaction(
    () => settledZoom.get(),
    (next, previous) => {
      if (next !== previous) scheduleOnRN(setScale, next);
    },
  );
  const position = useAnimatedStyle(() => ({
    top: headerHeight.get() * zoom.get() + 8,
  }));

  if (Math.abs(scale - 1) <= ZOOM_RESET_DISTANCE) return null;
  return (
    <Animated.View style={[styles.zoomResetPosition, position]}>
      <PrismPill
        onPress={onReset}
        accessibilityLabel="恢复默认缩放"
        contentStyle={styles.zoomResetPill}
      >
        <Text style={[styles.zoomResetText, { color: textColor }]}>
          {Math.round(scale * 100)}% · 重置
        </Text>
      </PrismPill>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  horizontalContent: {
    height: "100%",
  },
  canvas: {
    position: "absolute",
    top: 0,
    left: 0,
    transformOrigin: "left top",
  },
  headerRow: {
    flexDirection: "row",
  },
  axisHeader: {
    alignItems: "flex-end",
    justifyContent: "center",
  },
  zoomResetPosition: {
    position: "absolute",
    right: 12,
  },
  zoomResetPill: {
    minHeight: 32,
    justifyContent: "center",
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  zoomResetText: {
    fontSize: 11,
    fontWeight: "700",
  },
});
