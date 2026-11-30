import Ionicons from "@expo/vector-icons/Ionicons";
import React, { useEffect, useMemo, useRef } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Easing,
  FadeInDown,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CourseCard, EmptySlotCard } from "@/components/CourseCard";
import { GlassContainer } from "@/components/GlassContainer";
import {
  PrismButton,
  PrismCard,
  getDockBottomClearance,
} from "@/components/prism";
import { GravityCard } from "@/components/ZeroG";
import { WEEKDAY_LABELS } from "@/constants/palette";
import { useSettings } from "@/store/useSettings";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner, resolveSurfaceColor } from "@/theme/prismTokens";
import type { Course, Period } from "@/types";
import { getCourseTime, isCourseActive, isCourseFinished } from "@/utils/time";

export interface ScheduleDayState {
  weekday: number;
  dir: number;
}

export interface ScheduleDayViewProps {
  dayState: ScheduleDayState;
  activeWeek: number;
  totalWeeks: number;
  isCurrentRealWeek: boolean;
  todayWeekIndex: number;
  todayWeekday: number;
  /** 仅当正在查看真实今天时传入当前时间，其他日期传 null 以避免无意义重渲染 */
  todayNow: Date | null;
  courses: Course[];
  periods: Period[];
  conflicts: Map<string, string[]>;
  taskCountByCourseId: Map<string, number>;
  gravityToken: number;
  onSelectWeekday: (day: number) => void;
  onGoToDay: (day: number, week: number | undefined, dir: number) => void;
  onAfterHoursCoffee: () => void;
  onCreateCourse: () => void;
  onEditCourse: (course: Course) => void;
  onQuickActions: (course: Course) => void;
}

function formatMinutesDelta(mins: number): string {
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m ? `${h}时${m}分` : `${h}小时`;
  }
  return `${mins}分`;
}

export const ScheduleDayView = React.memo(function ScheduleDayView({
  dayState,
  activeWeek,
  totalWeeks,
  isCurrentRealWeek,
  todayWeekIndex,
  todayWeekday,
  todayNow,
  courses,
  periods,
  conflicts,
  taskCountByCourseId,
  gravityToken,
  onSelectWeekday,
  onGoToDay,
  onAfterHoursCoffee,
  onCreateCourse,
  onEditCourse,
  onQuickActions,
}: ScheduleDayViewProps) {
  const { colorScheme, floatingNavBar, useLegacyBackdrop } = usePrismTheme();
  const material = useSettings((s) => s.material);
  const useGlassSurface =
    useLegacyBackdrop ||
    material === "glass" ||
    material === "frosted" ||
    material === "clear";
  const insets = useSafeAreaInsets();
  const bottomClearance = getDockBottomClearance(floatingNavBar, insets.bottom);

  const dayLabelSize = useScaledFont(11.5);
  const emptyTitleSize = useScaledFont(15);
  const emptySubSize = useScaledFont(12);

  const reducedMotion = useReducedMotion();
  const { width: winW, height: winH } = useWindowDimensions();
  const weekday = dayState.weekday;
  const isViewingRealToday = todayNow !== null;
  const nowMinutes = todayNow
    ? todayNow.getHours() * 60 + todayNow.getMinutes()
    : 0;

  // 日视图课程按真实开始分钟稳定排序（同节次不同精确时间顺序明确）
  const dayCourses = useMemo(
    () =>
      courses
        .filter((c) => c.weekday === weekday && c.weeks.includes(activeWeek))
        .sort((a, b) => {
          const ta = getCourseTime(periods, a.startPeriod, a.endPeriod, a);
          const tb = getCourseTime(periods, b.startPeriod, b.endPeriod, b);
          return (
            ta.startMinutes - tb.startMinutes ||
            ta.endMinutes - tb.endMinutes ||
            a.startPeriod - b.startPeriod
          );
        }),
    [courses, periods, weekday, activeWeek],
  );

  /* ---------------- 日视图：左右滑动切换星期 ---------------- */
  const liftDistance = Math.round(Math.min(winH * 0.07, 64));
  const dayTx = useSharedValue(0);
  const winWRef = useRef(winW);
  useEffect(() => {
    winWRef.current = winW;
  }, [winW]);

  const dayGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-20, 20])
        .failOffsetY([-12, 12])
        .onUpdate((e) => {
          let t = e.translationX;
          const atStart = weekday === 1 && activeWeek <= 1;
          const atEnd = weekday === 7 && activeWeek >= totalWeeks;
          if ((atStart && t > 0) || (atEnd && t < 0)) t *= 0.25;
          dayTx.set(t);
        })
        .onEnd((e, success) => {
          if (!success) {
            dayTx.set(
              withSpring(0, { damping: 26, stiffness: 240, mass: 1 }),
            );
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
          const next = weekday + dir;
          let target = 0;
          let targetWeek: number | undefined;
          if (next >= 1 && next <= 7) {
            target = next;
          } else if (next === 8 && activeWeek < totalWeeks) {
            target = 1;
            targetWeek = activeWeek + 1;
          } else if (next === 0 && activeWeek > 1) {
            target = 7;
            targetWeek = activeWeek - 1;
          }
          const go = (Math.abs(e.translationX) > 60 || fast) && target > 0;
          if (go) {
            if (reducedMotion) {
              dayTx.set(0);
              runOnJS(onGoToDay)(target, targetWeek, dir);
            } else {
              dayTx.set(
                withTiming(-dir * winW, { duration: 170 }, (fin) => {
                  if (fin) runOnJS(onGoToDay)(target, targetWeek, dir);
                }),
              );
            }
          } else {
            dayTx.set(
              withSpring(0, {
                damping: 26,
                stiffness: 240,
                mass: 1,
              }),
            );
          }
        }),
    [weekday, activeWeek, totalWeeks, winW, dayTx, onGoToDay, reducedMotion],
  );

  useEffect(() => {
    if (dayState.dir === 0 || reducedMotion) {
      dayTx.set(0);
      return;
    }
    dayTx.set(dayState.dir * winWRef.current);
    dayTx.set(
      withTiming(0, {
        duration: 200,
        easing: Easing.out(Easing.cubic),
      }),
    );
  }, [dayState, reducedMotion, dayTx]);

  const daySlideStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: dayTx.value }],
  }));

  const weekdayBarContent = (
    <View style={styles.weekdayRow}>
      {WEEKDAY_LABELS.map((label, i) => {
        const day = i + 1;
        // 仅在「处于本学期且正在浏览真实本周」时点亮今日指示圆点
        const isToday = isCurrentRealWeek && day === todayWeekday;
        const isSel = day === weekday;
        return (
          <Pressable
            key={label}
            onPress={() => onSelectWeekday(day)}
            onLongPress={day === 7 ? onAfterHoursCoffee : undefined}
            delayLongPress={1200}
            style={styles.weekdayItem}
          >
            <View
              style={[
                styles.weekdayPill,
                isSel ? { backgroundColor: colorScheme.primary } : null,
              ]}
            >
              <Text
                style={[
                  styles.weekdayText,
                  {
                    fontSize: dayLabelSize,
                    color: isSel
                      ? colorScheme.onPrimary
                      : isToday
                        ? colorScheme.primary
                        : colorScheme.onSurfaceVariant,
                  },
                ]}
              >
                {label}
              </Text>
              <View
                style={[
                  styles.todayDot,
                  {
                    backgroundColor: isToday
                      ? isSel
                        ? colorScheme.onPrimary
                        : colorScheme.primary
                      : "transparent",
                  },
                ]}
              />
            </View>
          </Pressable>
        );
      })}
    </View>
  );

  const emptyDayContent = (
    <View style={styles.emptyCardBody}>
      <View
        style={[
          styles.emptyIconBox,
          { backgroundColor: resolveSurfaceColor(colorScheme, "block") },
        ]}
      >
        <Ionicons
          name="cafe-outline"
          size={22}
          color={colorScheme.onSurfaceVariant}
        />
      </View>
      <Text
        style={[
          styles.emptyTitle,
          { fontSize: emptyTitleSize, color: colorScheme.onSurface },
        ]}
      >
        这一天没有课
      </Text>
      <Text
        style={[
          styles.emptySub,
          { fontSize: emptySubSize, color: colorScheme.onSurfaceVariant },
        ]}
      >
        放松一下，或者用 AI 助手规划自习
      </Text>
      <View style={styles.emptyBtnWrap}>
        <PrismButton
          label="添加课程"
          variant="filled"
          size="section"
          onPress={onCreateCourse}
        />
      </View>
    </View>
  );

  return (
    <>
      {/* ---------- 星期选择（仅日视图） ---------- */}
      <View style={styles.weekdayBarOuter}>
        {useGlassSurface ? (
          <GlassContainer radius={16} intensity={42} borderOpacity={0.2}>
            {weekdayBarContent}
          </GlassContainer>
        ) : (
          <PrismCard radius={AppCorner.md}>{weekdayBarContent}</PrismCard>
        )}
      </View>

      {/* ---------- 日课表卡片流 ---------- */}
      <View style={styles.listWrap}>
        <GestureDetector gesture={dayGesture}>
          <Animated.View style={[styles.listWrapInner, daySlideStyle]}>
            <ScrollView
              style={styles.listWrapInner}
              contentContainerStyle={{
                paddingHorizontal: 16,
                paddingBottom: bottomClearance + 20,
              }}
              showsVerticalScrollIndicator={false}
            >
              {dayCourses.length === 0 ? (
                <Animated.View
                  entering={
                    reducedMotion
                      ? undefined
                      : FadeInDown.duration(220).easing(
                          Easing.out(Easing.cubic),
                        )
                  }
                >
                  {useGlassSurface ? (
                    <GlassContainer
                      radius={22}
                      intensity={40}
                      borderOpacity={0.2}
                    >
                      {emptyDayContent}
                    </GlassContainer>
                  ) : (
                    <PrismCard radius={AppCorner.xl}>
                      {emptyDayContent}
                    </PrismCard>
                  )}
                </Animated.View>
              ) : (
                <View style={styles.cardsColumn}>
                  {dayCourses.map((course, i) => {
                    const courseActive =
                      todayNow !== null &&
                      isCourseActive(
                        course,
                        periods,
                        todayWeekIndex,
                        todayWeekday,
                        todayNow,
                      );
                    const courseFinished =
                      todayNow !== null &&
                      !courseActive &&
                      isCourseFinished(
                        course,
                        periods,
                        todayWeekIndex,
                        todayWeekday,
                        todayNow,
                      );
                    let countdownLabel: string | undefined;
                    if (todayNow !== null) {
                      const ct = getCourseTime(
                        periods,
                        course.startPeriod,
                        course.endPeriod,
                        course,
                      );
                      if (courseActive && ct.endMinutes > nowMinutes) {
                        countdownLabel = `剩 ${formatMinutesDelta(
                          ct.endMinutes - nowMinutes,
                        )}`;
                      } else if (
                        !courseFinished &&
                        ct.startMinutes > nowMinutes &&
                        ct.startMinutes - nowMinutes <= 120
                      ) {
                        countdownLabel = `${formatMinutesDelta(
                          ct.startMinutes - nowMinutes,
                        )}后`;
                      }
                    }

                    return (
                      <GravityCard
                        key={course.id}
                        token={gravityToken}
                        index={i}
                        lift={liftDistance}
                      >
                        <CourseCard
                          course={course}
                          periods={periods}
                          index={i}
                          conflict={conflicts.has(course.id)}
                          conflictWith={conflicts.get(course.id)}
                          active={courseActive}
                          finished={courseFinished}
                          countdownLabel={countdownLabel}
                          taskBadgeCount={taskCountByCourseId.get(course.id)}
                          onPress={onEditCourse}
                          onLongPress={onQuickActions}
                        />
                      </GravityCard>
                    );
                  })}

                  <Animated.View
                    entering={
                      reducedMotion
                        ? undefined
                        : FadeInDown.delay(
                            Math.min(dayCourses.length, 6) * 42,
                          ).duration(220)
                    }
                  >
                    <EmptySlotCard
                      label={
                        isViewingRealToday
                          ? "今天没有其他安排了 · 长按卡片可快捷调课"
                          : "这一天没有其他安排了 · 长按卡片可快捷调课"
                      }
                    />
                  </Animated.View>
                </View>
              )}
            </ScrollView>
          </Animated.View>
        </GestureDetector>
      </View>
    </>
  );
});

const styles = StyleSheet.create({
  weekdayBarOuter: {
    marginTop: 8,
    flexShrink: 0,
    paddingHorizontal: 16,
  },
  weekdayRow: {
    flexDirection: "row",
    padding: 4,
  },
  weekdayItem: {
    flex: 1,
  },
  weekdayPill: {
    alignItems: "center",
    borderRadius: 11,
    paddingVertical: 6,
  },
  weekdayText: {
    fontWeight: "600",
  },
  todayDot: {
    marginTop: 4,
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  listWrap: {
    marginTop: 8,
    flex: 1,
  },
  listWrapInner: {
    flex: 1,
  },
  cardsColumn: {
    rowGap: 10,
  },
  emptyCardBody: {
    alignItems: "center",
    paddingHorizontal: 24,
    paddingVertical: 32,
  },
  emptyIconBox: {
    width: 48,
    height: 48,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyTitle: {
    marginTop: 12,
    fontWeight: "700",
  },
  emptySub: {
    marginTop: 4,
    textAlign: "center",
  },
  emptyBtnWrap: {
    marginTop: 14,
  },
});
