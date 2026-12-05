import React, { useEffect, useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { PrismButton } from "@/components/prism/PrismButton";
import { PrismChip } from "@/components/prism/PrismChip";
import { usePrismNestedFill } from "@/components/prism/PrismLiquidGlass";
import { PrismSheet, useSheetPresence } from "@/components/prism/PrismSheet";
import { rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import { selectHaptic, tapHaptic } from "@/utils/haptics";

export interface PrismTimePickerSheetProps {
  visible: boolean;
  value: string;
  title?: string;
  onConfirm: (time: string) => void;
  onClose: () => void;
}

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTES = Array.from({ length: 60 }, (_, i) => i);
const QUICK_MINUTES = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55] as const;
const ITEM_HEIGHT = 40;

function parseClock(value: string): { hour: number; minute: number } {
  const m = value.trim().match(/^(\d{1,2})[:：](\d{1,2})$/);
  if (!m) return { hour: 8, minute: 0 };
  const hour = Math.max(0, Math.min(23, Number(m[1]) || 0));
  const minute = Math.max(0, Math.min(59, Number(m[2]) || 0));
  return { hour, minute };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * 主题同款液态玻璃时间选择器：
 * 双栏小时/分钟滚动列表 + 常用整 5 分钟快捷点选，风格与课程主题一致。
 */
export function PrismTimePickerSheet(props: PrismTimePickerSheetProps) {
  const sheet = useSheetPresence(props.visible);
  if (!sheet.present) return null;
  return <PrismTimePickerSheetBody {...props} onExited={sheet.onExited} />;
}

function PrismTimePickerSheetBody({
  visible,
  value,
  title = "选择时间",
  onConfirm,
  onClose,
  onExited,
}: PrismTimePickerSheetProps & { onExited: () => void }) {
  const { isDark, colorScheme } = usePrismTheme();
  const blockFill = usePrismNestedFill("block");
  const insetFill = usePrismNestedFill("inset");
  const clockFontSize = useScaledFont(32);
  const colLabelSize = useScaledFont(11.5);
  const cellFontSize = useScaledFont(15);

  const initial = parseClock(value);
  const [prevVisible, setPrevVisible] = useState(visible);
  const [hour, setHour] = useState<number>(initial.hour);
  const [minute, setMinute] = useState<number>(initial.minute);

  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (visible) {
      const next = parseClock(value);
      setHour(next.hour);
      setMinute(next.minute);
    }
  }

  const hourScrollRef = useRef<ScrollViewInstance>(null);
  const minuteScrollRef = useRef<ScrollViewInstance>(null);

  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => {
      hourScrollRef.current?.scrollTo({
        y: Math.max(0, (hour - 1.5) * ITEM_HEIGHT),
        animated: false,
      });
      minuteScrollRef.current?.scrollTo({
        y: Math.max(0, (minute - 1.5) * ITEM_HEIGHT),
        animated: false,
      });
    }, 60);
    return () => clearTimeout(timer);
    // 仅在打开弹窗时定位到当前已选时刻
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const handleConfirm = () => {
    tapHaptic();
    onConfirm(`${pad2(hour)}:${pad2(minute)}`);
    onClose();
  };

  return (
    <PrismSheet visible={visible} onClose={onClose} onExited={onExited} title={title}>
      <View style={styles.root}>
        {/* 当前选择时刻预览 */}
        <View
          style={[
            styles.previewCard,
            {
              backgroundColor: rgba(
                colorScheme.primary,
                isDark ? 0.16 : 0.1,
              ),
              borderColor: rgba(
                colorScheme.primary,
                isDark ? 0.28 : 0.18,
              ),
            },
          ]}
        >
          <Text
            style={[
              styles.previewDigits,
              { fontSize: clockFontSize, color: colorScheme.primary },
            ]}
          >
            {pad2(hour)} : {pad2(minute)}
          </Text>
          <View style={styles.stepperRow}>
            <PrismButton
              label="-5分"
              variant="tonal"
              size="compact"
              onPress={() => {
                selectHaptic();
                const total = (hour * 60 + minute - 5 + 1440) % 1440;
                setHour(Math.floor(total / 60));
                setMinute(total % 60);
              }}
            />
            <PrismButton
              label="+5分"
              variant="tonal"
              size="compact"
              onPress={() => {
                selectHaptic();
                const total = (hour * 60 + minute + 5) % 1440;
                setHour(Math.floor(total / 60));
                setMinute(total % 60);
              }}
            />
          </View>
        </View>

        {/* 双栏小时 / 分钟选择器 */}
        <View style={styles.columnsRow}>
          <View style={[styles.columnBox, { backgroundColor: insetFill }]}>
            <Text
              style={[
                styles.columnHeader,
                { fontSize: colLabelSize, color: colorScheme.onSurfaceVariant },
              ]}
            >
              小时
            </Text>
            <ScrollView
              ref={hourScrollRef}
              showsVerticalScrollIndicator={false}
              style={styles.wheelScroll}
              contentContainerStyle={styles.wheelContent}
            >
              {HOURS.map((h) => {
                const selected = h === hour;
                return (
                  <Pressable
                    key={h}
                    accessibilityRole="button"
                    accessibilityLabel={`${pad2(h)}时`}
                    onPress={() => {
                      selectHaptic();
                      setHour(h);
                    }}
                    style={[
                      styles.wheelItem,
                      {
                        backgroundColor: selected
                          ? colorScheme.primary
                          : "transparent",
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.wheelText,
                        {
                          fontSize: cellFontSize,
                          fontWeight: selected ? "800" : "500",
                          color: selected
                            ? colorScheme.onPrimary
                            : colorScheme.onSurface,
                        },
                      ]}
                    >
                      {pad2(h)}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          <View style={[styles.columnBox, { backgroundColor: insetFill }]}>
            <Text
              style={[
                styles.columnHeader,
                { fontSize: colLabelSize, color: colorScheme.onSurfaceVariant },
              ]}
            >
              分钟
            </Text>
            <ScrollView
              ref={minuteScrollRef}
              showsVerticalScrollIndicator={false}
              style={styles.wheelScroll}
              contentContainerStyle={styles.wheelContent}
            >
              {MINUTES.map((m) => {
                const selected = m === minute;
                return (
                  <Pressable
                    key={m}
                    accessibilityRole="button"
                    accessibilityLabel={`${pad2(m)}分`}
                    onPress={() => {
                      selectHaptic();
                      setMinute(m);
                    }}
                    style={[
                      styles.wheelItem,
                      {
                        backgroundColor: selected
                          ? colorScheme.primary
                          : "transparent",
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.wheelText,
                        {
                          fontSize: cellFontSize,
                          fontWeight: selected ? "800" : "500",
                          color: selected
                            ? colorScheme.onPrimary
                            : colorScheme.onSurface,
                        },
                      ]}
                    >
                      {pad2(m)}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>

        {/* 整 5 分钟快捷栏 */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.quickMinRow, { borderColor: blockFill }]}
        >
          {QUICK_MINUTES.map((qm) => (
            <PrismChip
              key={qm}
              label={`:${pad2(qm)}`}
              size="sm"
              selected={minute === qm}
              onPress={() => {
                selectHaptic();
                setMinute(qm);
                minuteScrollRef.current?.scrollTo({
                  y: Math.max(0, (qm - 1.5) * ITEM_HEIGHT),
                  animated: true,
                });
              }}
            />
          ))}
        </ScrollView>

        <View style={styles.footerRow}>
          <PrismButton
            label="取消"
            variant="tonal"
            size="md"
            onPress={onClose}
            style={styles.footerBtn}
          />
          <PrismButton
            label="确定"
            variant="filled"
            size="md"
            onPress={handleConfirm}
            style={styles.footerBtn}
          />
        </View>
      </View>
    </PrismSheet>
  );
}

const styles = StyleSheet.create({
  root: {
    paddingHorizontal: 16,
    paddingBottom: 6,
    gap: 12,
  },
  previewCard: {
    borderRadius: AppCorner.lg,
    borderCurve: "continuous",
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  previewDigits: {
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  stepperRow: {
    flexDirection: "row",
    gap: 8,
  },
  columnsRow: {
    flexDirection: "row",
    gap: 10,
  },
  columnBox: {
    flex: 1,
    borderRadius: AppCorner.lg,
    borderCurve: "continuous",
    paddingTop: 10,
    paddingBottom: 6,
    paddingHorizontal: 6,
  },
  columnHeader: {
    textAlign: "center",
    fontWeight: "600",
    marginBottom: 6,
  },
  wheelScroll: {
    height: 192,
  },
  wheelContent: {
    paddingVertical: 4,
    gap: 2,
  },
  wheelItem: {
    height: ITEM_HEIGHT,
    borderRadius: AppCorner.md,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
  },
  wheelText: {
    fontVariant: ["tabular-nums"],
  },
  quickMinRow: {
    gap: 6,
    paddingVertical: 2,
  },
  footerRow: {
    flexDirection: "row",
    gap: 10,
  },
  footerBtn: {
    flex: 1,
  },
});
