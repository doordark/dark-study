import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect } from "expo-router";
import React, { useCallback, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut, useReducedMotion } from "react-native-reanimated";

import { PrismCard } from "@/components/prism";
import { useAnimationActive } from "@/hooks/useAnimationActive";
import {
  cancelFocusCompletionNotification,
  scheduleFocusCompletionNotification,
} from "@/services/courseReminders";
import { playSfx, type SfxId } from "@/services/soundEffects";
import {
  useStudyProgress,
  type FocusSessionCompletion,
} from "@/store/useStudyProgress";
import { rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import { successHaptic, tapHaptic } from "@/utils/haptics";
import {
  computeFocusRemainingSec,
  formatFocusCountdown,
  type ActiveFocusSession,
} from "@/utils/studyProgress";

export interface FocusMiniBannerProps {
  isDark: boolean;
  onOpenModal: () => void;
  onSessionFinished?: (completion: FocusSessionCompletion) => void;
}

const AMBIENT_CHIME_NOTES: readonly SfxId[] = [
  "star_note_1",
  "star_note_3",
  "star_note_5",
  "star_note_6",
];
const AMBIENT_CHIME_INTERVAL_MS = 45_000;

export function FocusMiniBanner({
  isDark,
  onOpenModal,
  onSessionFinished,
}: FocusMiniBannerProps) {
  const { colorScheme } = usePrismTheme();
  const statusFontSize = useScaledFont(10);
  const courseFontSize = useScaledFont(12);
  const timerFontSize = useScaledFont(13);

  const activeFocusSession = useStudyProgress((s) => s.activeFocusSession);
  const pauseFocusSession = useStudyProgress((s) => s.pauseFocusSession);
  const resumeFocusSession = useStudyProgress((s) => s.resumeFocusSession);
  const tickOrSyncFocusSession = useStudyProgress(
    (s) => s.tickOrSyncFocusSession,
  );
  const completeActiveFocusSession = useStudyProgress(
    (s) => s.completeActiveFocusSession,
  );
  const setFocusNotificationId = useStudyProgress(
    (s) => s.setFocusNotificationId,
  );

  const reducedMotion = useReducedMotion();
  const foreground = useAnimationActive();
  const [clockNow, setClockNow] = useState<number>(() => Date.now());
  const ambientIdxRef = useRef(0);

  const activeId = activeFocusSession?.id ?? null;
  const isRunning = activeFocusSession?.running ?? false;
  const ambientOn = activeFocusSession?.ambientOn ?? false;

  const scheduleForSession = useCallback(
    async (session: ActiveFocusSession) => {
      if (!session.running || !session.endAt) return;
      const mins = Math.max(1, Math.round(session.totalSec / 60));
      const title =
        session.mode === "break"
          ? "短休结束 · 准备回到学习"
          : `${session.courseName} 专注完成`;
      const body =
        session.mode === "break"
          ? `${mins} 分钟短休已结束，回来开启下一轮番茄钟吧！`
          : `已完成 ${mins} 分钟专注，doordoor农场 dark币 已存入奖励箱！`;
      const notifId = await scheduleFocusCompletionNotification(
        session.endAt,
        title,
        body,
      );
      if (!notifId) return;
      const latest = useStudyProgress.getState().activeFocusSession;
      if (latest && latest.id === session.id && latest.running) {
        setFocusNotificationId(session.id, notifId);
      } else {
        await cancelFocusCompletionNotification(notifId);
      }
    },
    [setFocusNotificationId],
  );

  const handleNaturalFinish = useCallback(() => {
    const current = useStudyProgress.getState().activeFocusSession;
    if (!current) return;
    const prevNotifId = current.notificationId;
    const result = completeActiveFocusSession({ early: false });
    if (!result) return;
    void cancelFocusCompletionNotification(prevNotifId);
    successHaptic();
    playSfx(
      result.mode === "break" ? "whale_ui_ripple" : "star_constellation",
      {
        volume: result.mode === "break" ? 0.45 : 0.56,
        ignoreCooldown: true,
        bypassToggle: true,
      },
    );
    onSessionFinished?.(result);
  }, [completeActiveFocusSession, onSessionFinished]);

  useFocusEffect(
    useCallback(() => {
      if (!foreground || !activeId) return;
      const syncOnce = () => {
        const now = Date.now();
        setClockNow(now);
        const synced = tickOrSyncFocusSession(now);
        if (synced.completed) {
          handleNaturalFinish();
        }
      };
      const initTimer = setTimeout(syncOnce, 0);
      const interval = isRunning ? setInterval(syncOnce, 500) : null;
      return () => {
        clearTimeout(initTimer);
        if (interval) clearInterval(interval);
      };
    }, [activeId, foreground, handleNaturalFinish, isRunning, tickOrSyncFocusSession]),
  );

  // 弹窗关闭后，若开启轻音伴读仍在前台轻柔提示，停止/卸载即清理
  useFocusEffect(
    useCallback(() => {
      if (!foreground || !isRunning || !ambientOn) return;
      const timer = setInterval(() => {
        const note =
          AMBIENT_CHIME_NOTES[ambientIdxRef.current % AMBIENT_CHIME_NOTES.length];
        ambientIdxRef.current += 1;
        playSfx(note, {
          volume: 0.2,
          ignoreCooldown: true,
          bypassToggle: true,
        });
      }, AMBIENT_CHIME_INTERVAL_MS);
      return () => clearInterval(timer);
    }, [ambientOn, foreground, isRunning]),
  );

  if (!activeFocusSession) return null;

  const remainingSec = computeFocusRemainingSec(activeFocusSession, clockNow);
  const progressRatio = Math.min(
    1,
    Math.max(
      0,
      (activeFocusSession.totalSec - remainingSec) /
        Math.max(1, activeFocusSession.totalSec),
    ),
  );
  const isBreak = activeFocusSession.mode === "break";
  const modeLabel = isRunning
    ? isBreak
      ? "短休中"
      : "专注中"
    : isBreak
      ? "短休暂停"
      : "已暂停";

  const statusColor = !isRunning
    ? colorScheme.warning
    : isBreak
      ? colorScheme.success
      : colorScheme.primary;

  const toggleColor = isRunning
    ? colorScheme.warning
    : isBreak
      ? colorScheme.success
      : colorScheme.primary;

  const handleTogglePause = () => {
    tapHaptic();
    if (activeFocusSession.running) {
      const prevNotifId = activeFocusSession.notificationId;
      pauseFocusSession();
      void cancelFocusCompletionNotification(prevNotifId);
    } else {
      const resumed = resumeFocusSession();
      if (resumed) {
        setClockNow(Date.now());
        void scheduleForSession(resumed);
      }
    }
  };

  return (
    <Animated.View
      entering={reducedMotion ? undefined : FadeIn.duration(180)}
      exiting={reducedMotion ? undefined : FadeOut.duration(150)}
      style={styles.outerWrap}
    >
      <PrismCard radius={AppCorner.lg}>
        <View style={styles.row}>
          <Pressable
            onPress={() => {
              tapHaptic();
              onOpenModal();
            }}
            accessibilityRole="button"
            accessibilityLabel={`打开${modeLabel}：${activeFocusSession.courseName}，剩余 ${formatFocusCountdown(remainingSec)}`}
            style={({ pressed }) => [
              styles.mainPress,
              { opacity: pressed ? 0.76 : 1 },
            ]}
          >
            <View
              style={[
                styles.statusPill,
                {
                  borderColor: rgba(statusColor, 0.45),
                  backgroundColor: rgba(statusColor, isDark ? 0.2 : 0.14),
                },
              ]}
            >
              <Ionicons
                name={isBreak ? "cafe-outline" : "timer-outline"}
                size={11}
                color={statusColor}
              />
              <Text
                style={[
                  styles.statusText,
                  { fontSize: statusFontSize, color: statusColor },
                ]}
              >
                {modeLabel}
              </Text>
            </View>

            <Text
              numberOfLines={1}
              style={[
                styles.courseName,
                { fontSize: courseFontSize, color: colorScheme.onSurface },
              ]}
            >
              {activeFocusSession.courseName}
            </Text>

            {ambientOn ? (
              <Ionicons
                name="musical-notes"
                size={11.5}
                color={colorScheme.tertiary}
                style={styles.ambientIcon}
              />
            ) : null}

            <Text
              style={[
                styles.timerText,
                { fontSize: timerFontSize, color: statusColor },
              ]}
            >
              {formatFocusCountdown(remainingSec)}
            </Text>
          </Pressable>

          <Pressable
            onPress={handleTogglePause}
            accessibilityRole="button"
            accessibilityLabel={isRunning ? "暂停计时" : "继续计时"}
            hitSlop={8}
            style={({ pressed }) => [
              styles.toggleBtn,
              {
                backgroundColor: rgba(toggleColor, isDark ? 0.22 : 0.16),
                opacity: pressed ? 0.72 : 1,
              },
            ]}
          >
            <Ionicons
              name={isRunning ? "pause" : "play"}
              size={13}
              color={toggleColor}
            />
          </Pressable>
        </View>

        {/* 底部极细进度条 */}
        <View
          style={[
            styles.progressTrack,
            { backgroundColor: rgba(colorScheme.onSurface, isDark ? 0.1 : 0.08) },
          ]}
        >
          <View
            style={[
              styles.progressFill,
              {
                width: `${Math.round(progressRatio * 100)}%`,
                backgroundColor: statusColor,
              },
            ]}
          />
        </View>
      </PrismCard>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  outerWrap: {
    marginTop: 8,
    flexShrink: 0,
    paddingHorizontal: 16,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  mainPress: {
    minWidth: 0,
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  statusPill: {
    marginRight: 8,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: AppCorner.full,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  statusText: {
    marginLeft: 4,
    fontWeight: "700",
  },
  courseName: {
    flex: 1,
    fontWeight: "700",
  },
  ambientIcon: {
    marginLeft: 4,
  },
  timerText: {
    marginLeft: 8,
    flexShrink: 0,
    fontWeight: "800",
    letterSpacing: 0.6,
    fontVariant: ["tabular-nums"],
  },
  toggleBtn: {
    marginLeft: 8,
    width: 28,
    height: 28,
    borderRadius: AppCorner.full,
    alignItems: "center",
    justifyContent: "center",
  },
  progressTrack: {
    height: 2.5,
    width: "100%",
  },
  progressFill: {
    height: "100%",
  },
});
