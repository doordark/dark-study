import { useCallback, useLayoutEffect, useMemo, type ReactNode } from "react";
import { StyleSheet, Text } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  scrollTo,
  useAnimatedRef,
  useAnimatedStyle,
  useDerivedValue,
  useFrameCallback,
  useReducedMotion,
  useScrollOffset,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { PrismListGroup } from "@/components/prism";
import { rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import type { Schedule } from "@/types";
import { selectHaptic } from "@/utils/haptics";

const ROW_SEPARATOR_HEIGHT = StyleSheet.hairlineWidth;

type RowLayout = { y: number; height: number };
type Drag = {
  id: string;
  from: number;
  startFingerY: number;
  startScrollY: number;
  translationY: number;
};
type DropPosition = {
  to: number;
  offset: number;
  rowSpan: number;
};

interface ScheduleOrderListProps {
  schedules: readonly Schedule[];
  onMove: (id: string, targetId: string) => void;
  renderRow: (item: Schedule) => ReactNode;
  footer: ReactNode;
}

export function ScheduleOrderList({
  schedules,
  onMove,
  renderRow,
  footer,
}: ScheduleOrderListProps) {
  const { colorScheme } = usePrismTheme();
  const hintSize = useScaledFont(12);
  const ids = useMemo(() => schedules.map((schedule) => schedule.id), [schedules]);
  const nativeScroll = useMemo(() => Gesture.Native(), []);
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const scrollY = useScrollOffset(scrollRef);
  const viewportHeight = useSharedValue(0);
  const contentHeight = useSharedValue(0);
  const rowLayouts = useSharedValue<Record<string, RowLayout>>({});
  const drag = useSharedValue<Drag | null>(null);

  const drop = useDerivedValue<DropPosition | null>(() => {
    const active = drag.get();
    if (!active || ids[active.from] !== active.id) return null;
    const rows = rowLayouts.get();
    const row = rows[active.id];
    const first = rows[ids[0]];
    const last = rows[ids[ids.length - 1]];
    if (!row || !first || !last) return null;

    const fingerY = active.startFingerY + active.translationY + scrollY.get();
    const movement = active.translationY + scrollY.get() - active.startScrollY;
    const top = Math.max(first.y, Math.min(last.y + last.height - row.height, row.y + movement));
    let to = active.from;
    while (to > 0) {
      const previous = rows[ids[to - 1]];
      if (!previous || fingerY >= previous.y + previous.height / 2) break;
      to--;
    }
    while (to < ids.length - 1) {
      const next = rows[ids[to + 1]];
      if (!next || fingerY <= next.y + next.height / 2) break;
      to++;
    }
    return { to, offset: top - row.y, rowSpan: row.height + ROW_SEPARATOR_HEIGHT };
  });

  const scrollClock = useFrameCallback(({ timeSincePreviousFrame }) => {
    const active = drag.get();
    if (!active || timeSincePreviousFrame === null) return;
    const height = viewportHeight.get();
    if (height <= 0) return;
    const edge = Math.min(52, height / 4);
    const fingerY = active.startFingerY + active.translationY;
    const edgeDistance = Math.max(0, edge - fingerY) - Math.max(0, fingerY - height + edge);
    if (edgeDistance === 0) return;

    const speed = Math.max(-1, Math.min(1, edgeDistance / edge)) * 480;
    const current = scrollY.get();
    const limit = Math.max(0, contentHeight.get() - height);
    const next = Math.max(0, Math.min(limit, current - speed * timeSincePreviousFrame / 1000));
    if (next !== current) scrollTo(scrollRef, 0, next, false);
  }, false);

  const startScrollClock = useCallback(() => {
    selectHaptic();
    scrollClock.setActive(true);
  }, [scrollClock]);
  const finishDrag = useCallback((id: string, targetId: string) => {
    scrollClock.setActive(false);
    if (drag.get()?.id !== id) return;
    if (id !== targetId) onMove(id, targetId);
    drag.set(null);
  }, [drag, onMove, scrollClock]);

  useLayoutEffect(() => {
    drag.set(null);
    return () => scrollClock.setActive(false);
  }, [drag, ids, scrollClock]);

  return (
    <GestureDetector gesture={nativeScroll}>
      <Animated.ScrollView
        ref={scrollRef}
        bounces={false}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        onLayout={({ nativeEvent }) => viewportHeight.set(nativeEvent.layout.height)}
        onContentSizeChange={(_width, height) => contentHeight.set(height)}
        contentContainerStyle={styles.body}
      >
        <PrismListGroup atTop>
          {schedules.map((item, index) => (
            <ScheduleOrderRow
              key={item.id}
              ids={ids}
              index={index}
              nativeScroll={nativeScroll}
              scrollY={scrollY}
              rowLayouts={rowLayouts}
              drag={drag}
              drop={drop}
              onStart={startScrollClock}
              onFinish={finishDrag}
              highlight={rgba(colorScheme.primary, 0.18)}
            >
              {renderRow(item)}
            </ScheduleOrderRow>
          ))}
        </PrismListGroup>
        {schedules.length > 1 ? (
          <Text style={{ color: colorScheme.onSurfaceVariant, fontSize: hintSize }}>
            长按课表可拖动排序
          </Text>
        ) : null}
        {footer}
      </Animated.ScrollView>
    </GestureDetector>
  );
}

interface ScheduleOrderRowProps {
  ids: readonly string[];
  index: number;
  nativeScroll: ReturnType<typeof Gesture.Native>;
  scrollY: SharedValue<number>;
  rowLayouts: SharedValue<Record<string, RowLayout>>;
  drag: SharedValue<Drag | null>;
  drop: SharedValue<DropPosition | null>;
  onStart: () => void;
  onFinish: (id: string, targetId: string) => void;
  highlight: string;
  children: ReactNode;
}

function ScheduleOrderRow({
  ids,
  index,
  nativeScroll,
  scrollY,
  rowLayouts,
  drag,
  drop,
  onStart,
  onFinish,
  highlight,
  children,
}: ScheduleOrderRowProps) {
  const id = ids[index];
  const reducedMotion = useReducedMotion();
  const pan = useMemo(() => Gesture.Pan()
    .enabled(ids.length > 1)
    .maxPointers(1)
    .activateAfterLongPress(350)
    .blocksExternalGesture(nativeScroll)
    .onTouchesDown((_event, state) => {
      const rows = rowLayouts.get();
      if (drag.get() || ids.some((rowId) => !rows[rowId])) state.fail();
    })
    .onStart((event) => {
      const startScrollY = scrollY.get();
      drag.set({
        id,
        from: index,
        startFingerY: rowLayouts.get()[id].y + event.y - startScrollY,
        startScrollY,
        translationY: 0,
      });
      scheduleOnRN(onStart);
    })
    .onUpdate((event) => {
      const active = drag.get();
      if (active?.id === id) drag.set({ ...active, translationY: event.translationY });
    })
    .onFinalize((_event, success) => {
      if (drag.get()?.id !== id) return;
      const target = success ? drop.get()?.to : undefined;
      scheduleOnRN(onFinish, id, target === undefined ? id : ids[target]);
    }), [drag, drop, id, ids, index, nativeScroll, onFinish, onStart, rowLayouts, scrollY]);

  const shift = useDerivedValue(() => {
    const active = drag.get();
    const position = drop.get();
    if (!active || !position) return 0;
    const { from } = active;
    const { to, rowSpan } = position;
    if (index > from && index <= to) return -rowSpan;
    if (index < from && index >= to) return rowSpan;
    return 0;
  });
  const animatedShift = useDerivedValue(() => reducedMotion ? shift.get() : withTiming(shift.get(), { duration: 150 }));
  const positionStyle = useAnimatedStyle(() => {
    const active = drag.get()?.id === id;
    return {
      transform: [{ translateY: active ? drop.get()?.offset ?? 0 : animatedShift.get() }],
      zIndex: active ? 1 : 0,
      backgroundColor: active ? highlight : "transparent",
    };
  });

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        collapsable={false}
        style={positionStyle}
        onLayout={({ nativeEvent: { layout: { y, height } } }) => {
          rowLayouts.modify((rows) => {
            "worklet";
            rows[id] = { y, height };
            return rows;
          });
        }}
      >
        {children}
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 16, paddingBottom: 16, gap: 12 },
});
