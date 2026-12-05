import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import {
  FARM_BODY_FONT,
  FARM_INK,
  FarmButton,
  FarmCloseButton,
  FarmModalFrame,
  FarmParchmentCard,
  FarmText as Text,
} from "@/components/farm/FarmSkin";

export interface FarmResetSummary {
  day: number;
  level: number;
  coins: number;
  plantedCount: number;
}

export function FarmResetModal({
  visible,
  summary,
  onCancel,
  onConfirmReset,
}: {
  visible: boolean;
  summary: FarmResetSummary;
  onCancel: () => void;
  onConfirmReset: () => void | Promise<void>;
}) {
  const [step, setStep] = useState<1 | 2>(1);
  const [countdown, setCountdown] = useState(3);
  const [busy, setBusy] = useState(false);
  const [prevVisible, setPrevVisible] = useState(visible);

  if (visible !== prevVisible) {
    setPrevVisible(visible);
    setStep(1);
    setCountdown(3);
  }

  useEffect(() => {
    if (!visible || step !== 2) return;
    const timer = setInterval(() => {
      setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [visible, step]);

  const handleConfirm = async () => {
    if (countdown > 0 || busy) return;
    setBusy(true);
    try {
      await onConfirmReset();
    } finally {
      setBusy(false);
    }
  };

  return (
    <FarmModalFrame
      visible={visible}
      onClose={() => {
        if (!busy) onCancel();
      }}
      dismissible={!busy}
      backdropColor="rgba(20, 14, 10, 0.72)"
      dismissLabel="关闭重置弹窗"
      cardStyle={[styles.card, step === 2 ? styles.cardDanger : styles.cardWarm]}
    >
      <View style={styles.headerRow}>
        <View
          style={[
            styles.badge,
            step === 2 ? styles.badgeDanger : styles.badgeWarm,
          ]}
        >
          <Ionicons
            name={step === 2 ? "warning" : "refresh"}
            size={12}
            color={step === 2 ? "#8D3428" : "#8E5E16"}
          />
          <Text
            style={[
              styles.badgeText,
              step === 2 ? styles.badgeTextDanger : styles.badgeTextWarm,
            ]}
          >
            {step === 1 ? "农场重置 · 第一步确认" : "最终确认 · 不可撤销"}
          </Text>
        </View>

        <FarmCloseButton
          onPress={() => {
            if (!busy) onCancel();
          }}
          label="关闭重置弹窗"
        />
      </View>

          {step === 1 ? (
            <>
              <Text variant="title" style={styles.title}>
                要把农场回到最初的起点吗？
              </Text>

              <FarmParchmentCard tone="warm" style={styles.summaryBox}>
                <Text style={styles.summaryTitle}>当前农场进度</Text>
                <Text style={styles.summaryLine}>
                  第 {summary.day} 天 · Lv.{summary.level} · {summary.coins} dark币 · {summary.plantedCount} 块在种田地
                </Text>
              </FarmParchmentCard>

              <View style={styles.listBox}>
                <Text style={styles.listLabel}>将回到第 1 天开局状态：</Text>
                <Text style={styles.listItem}>
                  • 16 块田地清空，等级归回 Lv.1，dark币重置为 120
                </Text>
                <Text style={styles.listItem}>
                  • 背包恢复为初始皮革背包（白萝卜种子 ×3、小麦种子 ×2、有机肥 ×2）
                </Text>
                <Text style={styles.listItem}>
                  • 清空商店升级、厨房与装饰、图鉴明信片、小镇事件、居民/商贩好感记忆及聊天与偶遇记录
                </Text>
              </View>

              <View style={styles.keepBox}>
                <Text style={styles.keepText}>
                  保留项：AI 开关、生活节奏预设、音效、画质及你的课表/学习数据不受影响（历史学习奖励不会重复发放）。
                </Text>
              </View>

              <View style={styles.btnRow}>
                <FarmButton
                  label="先留着"
                  tone="paper"
                  onPress={onCancel}
                  style={styles.flexBtn}
                />
                <FarmButton
                  label="继续重置"
                  tone="rose"
                  onPress={() => {
                    setCountdown(3);
                    setStep(2);
                  }}
                  style={styles.flexBtn}
                />
              </View>
            </>
          ) : (
            <>
              <Text variant="title" style={[styles.title, styles.titleDanger]}>
                确定彻底重置农场？
              </Text>

              <FarmParchmentCard tone="cream" style={styles.dangerBox}>
                <Text style={styles.dangerText}>
                  点下确认后将立即清空上述全部农场进度与居民回忆，并直接回到第 1 天开局。此操作无法撤销。
                </Text>
              </FarmParchmentCard>

              <View style={styles.btnRow}>
                <FarmButton
                  label="返回上一步"
                  tone="paper"
                  disabled={busy}
                  onPress={() => {
                    setCountdown(3);
                    setStep(1);
                  }}
                  style={styles.flexBtn}
                />
                <FarmButton
                  label={
                    countdown > 0
                      ? `请稍候 (${countdown}s)`
                      : busy
                        ? "正在重置..."
                        : "确认回到起点"
                  }
                  tone="rose"
                  disabled={countdown > 0 || busy}
                  onPress={() => {
                    void handleConfirm();
                  }}
                  style={styles.flexBtn}
                />
              </View>
            </>
          )}
    </FarmModalFrame>
  );
}

const styles = StyleSheet.create({
  card: {
    width: "100%",
    maxWidth: 400,
    borderRadius: 22,
    backgroundColor: "#FFF8EB",
    borderWidth: 2,
    padding: 16,
    gap: 12,
  },
  cardWarm: {
    borderColor: "#D6BC8D",
  },
  cardDanger: {
    borderColor: "#C98276",
    backgroundColor: "#FFF6F2",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 99,
    borderWidth: 1,
  },
  badgeWarm: {
    backgroundColor: "#F5E2B8",
    borderColor: "#DFBF7E",
  },
  badgeDanger: {
    backgroundColor: "#F9DDD6",
    borderColor: "#DCA094",
  },
  badgeText: {
    fontSize: 11,
    fontWeight: "800",
  },
  badgeTextWarm: {
    color: "#7D5112",
  },
  badgeTextDanger: {
    color: "#8A2F23",
  },
  title: {
    fontFamily: FARM_BODY_FONT,
    fontSize: 17,
    fontWeight: "800",
    color: FARM_INK,
  },
  titleDanger: {
    color: "#7E2B20",
  },
  summaryBox: {
    padding: 10,
    gap: 3,
  },
  summaryTitle: {
    fontSize: 11.5,
    fontWeight: "800",
    color: "#7A5D3B",
  },
  summaryLine: {
    fontSize: 12.5,
    fontWeight: "700",
    color: FARM_INK,
  },
  listBox: {
    gap: 5,
  },
  listLabel: {
    fontSize: 12,
    fontWeight: "800",
    color: FARM_INK,
  },
  listItem: {
    fontSize: 12,
    lineHeight: 18,
    color: "#6C583E",
  },
  keepBox: {
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: "#EEF4E4",
    borderWidth: 1,
    borderColor: "#C9D7B3",
  },
  keepText: {
    fontSize: 11.5,
    lineHeight: 17,
    color: "#435C2D",
  },
  dangerBox: {
    borderColor: "#E2AFA6",
    backgroundColor: "#FDEEE9",
  },
  dangerText: {
    fontSize: 12.5,
    lineHeight: 19,
    color: "#7F3428",
    fontWeight: "600",
  },
  btnRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 2,
  },
  flexBtn: {
    flex: 1,
  },
});
