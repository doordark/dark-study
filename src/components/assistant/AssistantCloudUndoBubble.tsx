import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  FadeIn,
  FadeOut,
  useReducedMotion,
} from "react-native-reanimated";

import {
  finalizeUndoRecordBubble,
  undoScheduleRecordById,
} from "@/services/assistantSchedule";
import {
  useScheduleUndoHistory,
  type ScheduleUndoRecord,
} from "@/store/useScheduleUndoHistory";
import { rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import { selectHaptic, successHaptic } from "@/utils/haptics";

export const CLOUD_UNDO_BUBBLE_WIDTH = 216;
const AUTO_DISMISS_MS = 20_000;

export interface AssistantCloudUndoBubbleProps {
  record: ScheduleUndoRecord;
  bubbleSeq: number;
  tailSide: "left" | "right";
  whaleActive?: boolean;
}

/**
 * 助手侧云朵淡色撤销气泡：
 * - 贴合当前主题生成轻盈柔和的云朵质感；
 * - 展示最近一次变更摘要并询问是否撤销，支持「撤销」与「确定」，20 秒后自动消失；
 * - 消失后操作记忆仍会在后台保留 7 天，可供自然语言随时撤回。
 */
export function AssistantCloudUndoBubble(
  props: AssistantCloudUndoBubbleProps,
) {
  return (
    <AssistantCloudUndoBubbleInner
      key={`${props.record.id}-${props.bubbleSeq}`}
      {...props}
    />
  );
}

function AssistantCloudUndoBubbleInner({
  record,
  bubbleSeq,
  tailSide,
  whaleActive = false,
}: AssistantCloudUndoBubbleProps) {
  const { colorScheme, isDark } = usePrismTheme();
  const reducedMotion = useReducedMotion();
  const labelSize = useScaledFont(12.5);
  const subSize = useScaledFont(11.5);
  const btnSize = useScaledFont(12);

  const dismissBubble = useScheduleUndoHistory((s) => s.dismissBubble);
  const [status, setStatus] = useState<"idle" | "done" | "error">("idle");
  const [feedback, setFeedback] = useState("");
  const autoDismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingFinalizeRef = useRef(false);
  const pendingErrorDismissRef = useRef(false);

  useEffect(() => {
    autoDismissTimerRef.current = setTimeout(() => {
      dismissBubble(record.id);
    }, AUTO_DISMISS_MS);

    return () => {
      if (autoDismissTimerRef.current) {
        clearTimeout(autoDismissTimerRef.current);
        autoDismissTimerRef.current = null;
      }
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      if (pendingFinalizeRef.current) {
        pendingFinalizeRef.current = false;
        finalizeUndoRecordBubble(record.id);
      }
      if (pendingErrorDismissRef.current) {
        pendingErrorDismissRef.current = false;
        dismissBubble(record.id);
      }
    };
  }, [record.id, bubbleSeq, dismissBubble]);

  const handleConfirm = () => {
    if (status !== "idle") return;
    if (autoDismissTimerRef.current) {
      clearTimeout(autoDismissTimerRef.current);
      autoDismissTimerRef.current = null;
    }
    selectHaptic();
    dismissBubble(record.id);
  };

  const handleUndo = () => {
    if (status !== "idle") return;
    if (autoDismissTimerRef.current) {
      clearTimeout(autoDismissTimerRef.current);
      autoDismissTimerRef.current = null;
    }
    const res = undoScheduleRecordById(record.id, { keepBubbleVisible: true });
    if (res.ok) {
      successHaptic();
      pendingFinalizeRef.current = true;
      setStatus("done");
      setFeedback(res.warning ? "已撤回（已还原变更前内容）" : "已撤回 ✓");
      closeTimerRef.current = setTimeout(() => {
        pendingFinalizeRef.current = false;
        finalizeUndoRecordBubble(record.id);
      }, 950);
    } else {
      pendingErrorDismissRef.current = true;
      setStatus("error");
      setFeedback(res.message);
      closeTimerRef.current = setTimeout(() => {
        pendingErrorDismissRef.current = false;
        dismissBubble(record.id);
      }, 2200);
    }
  };

  const cloudFill = isDark ? "#1C2636" : "#FFFFFF";
  const cloudBorder = rgba(colorScheme.primary, isDark ? 0.34 : 0.22);
  const gradColors: readonly [string, string] = isDark
    ? [rgba(colorScheme.primaryContainer, 0.28), rgba(colorScheme.primary, 0.08)]
    : [rgba("#FFFFFF", 0.92), rgba(colorScheme.primaryContainer, 0.48)];

  return (
    <Animated.View
      entering={reducedMotion ? undefined : FadeIn.duration(180)}
      exiting={reducedMotion ? undefined : FadeOut.duration(150)}
      style={styles.root}
      accessibilityRole="alert"
    >
      {/* 顶部云朵蓬松轮廓（用与主体一致的云朵底色无缝融合） */}
      <View
        pointerEvents="none"
        style={[
          styles.puffLeft,
          {
            backgroundColor: cloudFill,
            borderColor: cloudBorder,
          },
        ]}
      />
      <View
        pointerEvents="none"
        style={[
          styles.puffRight,
          {
            backgroundColor: cloudFill,
            borderColor: cloudBorder,
          },
        ]}
      />

      {/* 云朵主体 */}
      <View
        style={[
          styles.cloudCard,
          {
            backgroundColor: cloudFill,
            borderColor: cloudBorder,
            boxShadow: [
              {
                offsetX: 0,
                offsetY: 8,
                blurRadius: 20,
                color: rgba(colorScheme.primary, isDark ? 0.26 : 0.16),
              },
            ],
          },
        ]}
      >
        <LinearGradient
          pointerEvents="none"
          colors={gradColors}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />

        <View style={styles.content}>
          <View style={styles.titleRow}>
            <Ionicons
              name="cloud-outline"
              size={13}
              color={colorScheme.primary}
              style={styles.titleIcon}
            />
            <Text
              numberOfLines={2}
              style={[
                styles.titleText,
                { fontSize: labelSize, color: colorScheme.onSurface },
              ]}
            >
              {record.label}
            </Text>
          </View>

          {status === "idle" ? (
            <>
              <Text
                style={[
                  styles.askText,
                  {
                    fontSize: subSize,
                    color: colorScheme.onSurfaceVariant,
                  },
                ]}
              >
                {whaleActive
                  ? "要帮你撤回刚才的操作吗？"
                  : "是否撤销刚才的操作？"}
              </Text>

              <View style={styles.actionsRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="撤销刚才的操作"
                  onPress={handleUndo}
                  style={({ pressed }) => [
                    styles.pillBtn,
                    {
                      backgroundColor: rgba(
                        colorScheme.primary,
                        isDark ? (pressed ? 0.36 : 0.24) : pressed ? 0.22 : 0.14,
                      ),
                      borderColor: rgba(
                        colorScheme.primary,
                        isDark ? 0.44 : 0.28,
                      ),
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.undoBtnText,
                      { fontSize: btnSize, color: colorScheme.primary },
                    ]}
                  >
                    撤销
                  </Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="确定并关闭提示"
                  onPress={handleConfirm}
                  style={({ pressed }) => [
                    styles.pillBtn,
                    {
                      backgroundColor: rgba(
                        colorScheme.onSurface,
                        isDark ? (pressed ? 0.18 : 0.1) : pressed ? 0.11 : 0.06,
                      ),
                      borderColor: rgba(
                        colorScheme.onSurface,
                        isDark ? 0.12 : 0.08,
                      ),
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.confirmBtnText,
                      {
                        fontSize: btnSize,
                        color: colorScheme.onSurfaceVariant,
                      },
                    ]}
                  >
                    确定
                  </Text>
                </Pressable>
              </View>
            </>
          ) : (
            <Text
              accessibilityLiveRegion="polite"
              style={[
                styles.feedbackText,
                {
                  fontSize: subSize,
                  color:
                    status === "done"
                      ? colorScheme.primary
                      : colorScheme.warning,
                },
              ]}
            >
              {feedback}
            </Text>
          )}
        </View>
      </View>

      {/* 指向助手的双圆点云朵尾巴（○ ·） */}
      <View
        pointerEvents="none"
        style={[
          styles.tailDotLg,
          tailSide === "right" ? styles.tailDotLgRight : styles.tailDotLgLeft,
          { backgroundColor: cloudFill, borderColor: cloudBorder },
        ]}
      />
      <View
        pointerEvents="none"
        style={[
          styles.tailDotSm,
          tailSide === "right" ? styles.tailDotSmRight : styles.tailDotSmLeft,
          { backgroundColor: cloudFill, borderColor: cloudBorder },
        ]}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    width: CLOUD_UNDO_BUBBLE_WIDTH,
    position: "relative",
  },
  puffLeft: {
    position: "absolute",
    top: -7,
    left: 22,
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1,
  },
  puffRight: {
    position: "absolute",
    top: -5,
    left: 43,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1,
  },
  cloudCard: {
    borderRadius: 22,
    borderWidth: 1,
    overflow: "hidden",
  },
  content: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 6,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 5,
  },
  titleIcon: {
    marginTop: 2,
  },
  titleText: {
    flex: 1,
    fontWeight: "600",
    lineHeight: 17,
  },
  askText: {
    lineHeight: 16,
  },
  actionsRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 8,
    marginTop: 2,
  },
  pillBtn: {
    borderRadius: AppCorner.full,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  undoBtnText: {
    fontWeight: "700",
  },
  confirmBtnText: {
    fontWeight: "600",
  },
  feedbackText: {
    fontWeight: "600",
    paddingVertical: 2,
  },
  tailDotLg: {
    position: "absolute",
    bottom: 16,
    width: 9,
    height: 9,
    borderRadius: 4.5,
    borderWidth: 1,
  },
  tailDotSm: {
    position: "absolute",
    bottom: 12,
    width: 5.5,
    height: 5.5,
    borderRadius: 2.75,
    borderWidth: 1,
  },
  tailDotLgRight: {
    right: -11,
  },
  tailDotSmRight: {
    right: -19,
  },
  tailDotLgLeft: {
    left: -11,
  },
  tailDotSmLeft: {
    left: -19,
  },
});
