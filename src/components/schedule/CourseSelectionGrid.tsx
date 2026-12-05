import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Gesture, GestureDetector, type GestureTouchEvent } from "react-native-gesture-handler";

import { usePrismNestedFill } from "@/components/prism";
import { usePrismTheme } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";

const GAP = 6;
const CELL_HEIGHT = 36;
type Point = { x: number; y: number };
type Stroke = { last: Point; select: boolean; values: Set<number>; changed: boolean };

function sortedValues(values: Set<number>): number[] {
  return [...values].sort((a, b) => a - b);
}

interface Props {
  options: readonly number[];
  selected: number[];
  onChange: (values: number[]) => void;
  scrollGesture: ReturnType<typeof Gesture.Native>;
  columns: number;
  labels?: readonly string[];
}

export function CourseSelectionGrid({ options, selected, onChange, scrollGesture, columns, labels }: Props) {
  const { colorScheme } = usePrismTheme();
  const inset = usePrismNestedFill("inset");
  const [width, setWidth] = useState(0);
  const [preview, setPreview] = useState<number[] | null>(null);
  const current = useRef(selected);
  const stroke = useRef<Stroke | null>(null);
  const startPoint = useRef<Point | null>(null);
  useLayoutEffect(() => { current.current = selected; }, [selected]);

  const cellWidth = Math.max(0, Math.floor((width - GAP * (columns - 1)) / columns));
  const pitchX = cellWidth + GAP;
  const pitchY = CELL_HEIGHT + GAP;
  const optionAt = useCallback(({ x, y }: Point) => {
    const column = Math.floor(x / pitchX);
    if (x < 0 || y < 0 || column >= columns || x % pitchX >= cellWidth || y % pitchY >= CELL_HEIGHT) return undefined;
    return options[Math.floor(y / pitchY) * columns + column];
  }, [cellWidth, columns, options, pitchX, pitchY]);

  const paintTo = useCallback(({ x, y }: Point) => {
    const active = stroke.current;
    if (!active || cellWidth <= 0 || !Number.isFinite(x) || !Number.isFinite(y)) return;
    const dx = x - active.last.x;
    const dy = y - active.last.y;
    const distance = Math.max(Math.abs(dx), Math.abs(dy));
    // Interpolate coalesced events and bound the work for out-of-range coordinates.
    const steps = Math.min(256, Math.max(1, Math.ceil(distance / (Math.min(cellWidth, CELL_HEIGHT) / 4))));
    let changed = false;
    for (let i = 0; i <= steps; i++) {
      const value = optionAt({ x: active.last.x + dx * i / steps, y: active.last.y + dy * i / steps });
      if (value === undefined || active.values.has(value) === active.select) continue;
      if (active.select) active.values.add(value);
      else active.values.delete(value);
      changed = true;
    }
    active.last = { x, y };
    if (changed) {
      active.changed = true;
      setPreview(sortedValues(active.values));
    }
  }, [cellWidth, optionAt]);

  const rememberStart = useCallback(({ numberOfTouches, changedTouches }: GestureTouchEvent) => {
    const touch = changedTouches?.[0];
    if (numberOfTouches === 1 && touch) startPoint.current = { x: touch.x, y: touch.y };
  }, []);

  const beginStroke = useCallback((point: Point) => {
    const start = startPoint.current;
    if (!start) return;
    const first = optionAt(start);
    if (first === undefined) return;
    const values = new Set(current.current);
    stroke.current = { last: start, select: !values.has(first), values, changed: false };
    paintTo(point);
  }, [optionAt, paintTo]);

  const finishStroke = useCallback(() => {
    const active = stroke.current;
    stroke.current = null;
    startPoint.current = null;
    if (!active?.changed) return;
    const next = sortedValues(active.values);
    current.current = next;
    setPreview(null);
    onChange(next);
  }, [onChange]);

  /* eslint-disable react-hooks/refs -- RNGH registers the callbacks here and runs them only on gesture events. */
  const pan = useMemo(() => {
    // Keep the grid and its draft on the same JS runtime. Commit the form once per stroke.
    return Gesture.Pan()
      .enabled(cellWidth > 0)
      .activeOffsetX([-7, 7])
      .failOffsetY([-10, 10])
      .maxPointers(1)
      .blocksExternalGesture(scrollGesture)
      .runOnJS(true)
      .onTouchesDown(rememberStart)
      .onStart(beginStroke)
      .onUpdate(paintTo)
      .onEnd((point, completed) => { if (completed) paintTo(point); })
      .onFinalize(finishStroke);
  }, [beginStroke, cellWidth, finishStroke, paintTo, rememberStart, scrollGesture]);
  /* eslint-enable react-hooks/refs */

  return (
    <GestureDetector gesture={pan} touchAction="pan-y">
      <View
        collapsable={false}
        onLayout={({ nativeEvent: { layout } }) => setWidth(layout.width)}
        style={styles.grid}
      >
        {options.map((value, index) => {
          const checked = (preview ?? selected).includes(value);
          return (
            <Pressable
              key={value}
              accessibilityRole="checkbox"
              accessibilityState={{ checked }}
              accessibilityLabel={labels?.[index] ?? `第${value}周`}
              style={[styles.cell, { width: cellWidth, backgroundColor: checked ? colorScheme.primary : inset }]}
              onPress={() => {
                if (stroke.current) return;
                const previous = current.current;
                const next = previous.includes(value)
                  ? previous.filter((item) => item !== value)
                  : [...previous, value].sort((a, b) => a - b);
                current.current = next;
                onChange(next);
              }}
            >
              <Text style={[styles.label, { color: checked ? colorScheme.onPrimary : colorScheme.onSurfaceVariant }]}>
                {labels?.[index] ?? value}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: GAP },
  cell: {
    height: CELL_HEIGHT,
    borderRadius: AppCorner.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  label: { fontSize: 11.5, fontWeight: "600" },
});
