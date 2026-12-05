import { FarmCloseButton, FarmModalFrame, FarmText as Text } from './FarmSkin';
import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef, useState } from "react";
import { Image, Pressable, View, useWindowDimensions } from "react-native";
import Animated, { FadeIn, useReducedMotion } from "react-native-reanimated";

import { FarmToolSprite } from "./CropSprite";
import { playSfx, risingRate } from "@/services/soundEffects";
import { compostReward } from "@/utils/farmProgress";

export interface BugGameProps {
  visible: boolean;
  onClose: () => void;
  /** 结算：抓到几只虫 + 这次游戏折合多少农场时间 */
  onFinish: (score: number, jumpMs: number) => void;
}

const GAME_MS = 20_000;
const SPAWN_MS = 620;
const BUG_LIFE = 1450;
const MINUTE = 60_000;
export const BUG_PASS_SCORE = 6;

interface Bug {
  id: number;
  x: number;
  y: number;
}

/**
 * 抓虫小游戏：消磨 20 秒，顺手帮顾把菜叶上的虫子抓掉。
 * 抓到的虫越多，游戏结束折算的农场时间越长，作物也跟着长一截。
 */
export function BugGame({ visible, onClose, onFinish }: BugGameProps) {
  const reducedMotion = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const [phase, setPhase] = useState<"playing" | "result">("playing");
  const [score, setScore] = useState(0);
  const [left, setLeft] = useState(GAME_MS);
  const [bugs, setBugs] = useState<Bug[]>([]);
  const [round, setRound] = useState(0);
  const [claimed, setClaimed] = useState(false);

  const idRef = useRef(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    if (!visible) return;

    const started = Date.now();
    let spawn: ReturnType<typeof setInterval> | null = null;

    const tick = setInterval(() => {
      const elapsed = Date.now() - started;
      setLeft(Math.max(0, GAME_MS - elapsed));
      if (elapsed >= GAME_MS) {
        clearInterval(tick);
        if (spawn) clearInterval(spawn);
        setBugs([]);
        setPhase("result");
        playSfx("farm_level_up", { volume: 0.68 });
      }
    }, 200);

    spawn = setInterval(() => {
      idRef.current += 1;
      const bug: Bug = {
        id: idRef.current,
        x: 6 + Math.random() * 80,
        y: 8 + Math.random() * 66,
      };
      setBugs((prev) => [...prev.slice(-4), bug]);
      const timer = setTimeout(() => {
        setBugs((prev) => prev.filter((b) => b.id !== bug.id));
      }, BUG_LIFE);
      timers.current.push(timer);
    }, SPAWN_MS);

    return () => {
      clearInterval(tick);
      if (spawn) clearInterval(spawn);
      timers.current.forEach(clearTimeout);
      timers.current = [];
    };
  }, [visible, round]);

  const catchBug = (id: number) => {
    if (phase !== "playing") return;
    setScore((s) => {
      const next = s + 1;
      playSfx("bug_catch", { rate: risingRate(next - 1, 0.045, 0.92, 1.55), ignoreCooldown: true });
      return next;
    });
    setBugs((prev) => prev.filter((b) => b.id !== id));
  };

  const restart = () => {
    setScore(0);
    setLeft(GAME_MS);
    setBugs([]);
    setClaimed(false);
    setPhase("playing");
    setRound((r) => r + 1);
  };

  const passed = score >= BUG_PASS_SCORE;
  const jumpMs = passed ? MINUTE + score * 30_000 : 0;
  const areaH = Math.max(200, Math.min(420, Math.round(height * 0.48)));
  const areaW = Math.min(width - 56, 360);

  const claim = () => {
    if (claimed) return;
    setClaimed(true);
    onFinish(score, passed ? jumpMs : 0);
    onClose();
  };

  return (
    <FarmModalFrame
      visible={visible}
      onClose={onClose}
      dismissible={phase !== "playing"}
      backdropColor="rgba(6,12,8,0.76)"
      dismissLabel="关闭抓虫小游戏"
      maxWidth={areaW + 24}
      cardStyle={{ borderRadius: 24, backgroundColor: "#FAF2DF", borderWidth: 1, borderColor: "rgba(246,238,220,0.12)" }}
    >

          {/* 顶部 */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              paddingHorizontal: 14,
              paddingTop: 12,
              paddingBottom: 10,
            }}
          >
            <View style={{ flex: 1 }}>
              <Text variant="title"
                style={{
                  color: "#59432E",
                  fontSize: 14.5,
                  fontWeight: "800",
                  letterSpacing: 1,
                }}
              >
                抓虫
              </Text>
              <Text
                style={{
                  color: "#8A785E",
                  fontSize: 9.5,
                  marginTop: 2,
                }}
              >
                {`20 秒内抓满 ${BUG_PASS_SCORE} 只才算除虫成功，未达标会损失品质`}
              </Text>
            </View>
            <FarmCloseButton onPress={onClose} label="关闭抓虫小游戏" />
          </View>

          {/* 数据 */}
          <View
            style={{
              flexDirection: "row",
              gap: 8,
              paddingHorizontal: 14,
              paddingBottom: 10,
            }}
          >
            <View
              style={{
                flex: 1,
                flexDirection: "row",
                alignItems: "center",
                borderRadius: 12,
                paddingHorizontal: 10,
                paddingVertical: 7,
                backgroundColor: "#EFE4CD",
                borderWidth: 1,
                borderColor: "rgba(246,238,220,0.08)",
              }}
            >
              <Ionicons name="bug" size={13} color="#A4B887" />
              <Text
                style={{
                  marginLeft: 6,
                  color: passed ? "#43612B" : "#685338",
                  fontSize: 12,
                  fontWeight: "700",
                }}
              >
                {`抓到 ${score}/${BUG_PASS_SCORE} 只`}
              </Text>
            </View>
            <View
              style={{
                width: 88,
                alignItems: "flex-end",
                justifyContent: "center",
                borderRadius: 12,
                paddingHorizontal: 10,
                paddingVertical: 7,
                backgroundColor: "#EEE0BC",
                borderWidth: 1,
                borderColor: "rgba(245,196,102,0.24)",
              }}
            >
              <Text
                style={{
                  color: "#926B35",
                  fontSize: 12,
                  fontWeight: "800",
                }}
              >
                {`${(left / 1000).toFixed(1)}s`}
              </Text>
            </View>
          </View>

          {phase === "playing" ? (
            <>
              {/* 菜地 */}
              <View
                style={{
                  marginHorizontal: 12,
                  height: areaH,
                  borderRadius: 16,
                  overflow: "hidden",
                  backgroundColor: "#4C8A3F",
                }}
              >
                <Image pointerEvents="none" source={require('../../../assets/images/farm-bug-garden-v7.webp')} resizeMode="cover" style={{ position: 'absolute', width: '100%', height: '100%' }} />
                {/* 虫子 */}
                {bugs.map((bug) => (
                  <Animated.View
                    key={bug.id}
                    entering={reducedMotion ? undefined : FadeIn.duration(110)}
                    style={{
                      position: "absolute",
                      left: `${bug.x}%`,
                      top: `${bug.y}%`,
                      zIndex: 3,
                    }}
                  >
                    <Pressable
                      onPress={() => catchBug(bug.id)}
                      hitSlop={10}
                      style={{ padding: 6 }}
                    >
                      <FarmToolSprite kind="bug" size={36} />
                    </Pressable>
                  </Animated.View>
                ))}
              </View>

              <Text
                style={{
                  paddingVertical: 10,
                  textAlign: "center",
                  color: "#8A785E",
                  fontSize: 9.5,
                }}
              >
                点在虫子上就行，别踩到菜
              </Text>
            </>
          ) : (
            <Animated.View
              entering={reducedMotion ? undefined : FadeIn.duration(220)}
              style={{ paddingHorizontal: 18, paddingBottom: 18 }}
            >
              <View
                style={{
                  alignItems: "center",
                  paddingVertical: 14,
                }}
              >
                <Ionicons
                  name={passed ? "checkmark-circle" : "alert-circle"}
                  size={30}
                  color={passed ? "#A4B887" : "#D36A5E"}
                />
                <Text
                  style={{
                    marginTop: 8,
                    color: passed ? "#59432E" : "#9A342B",
                    fontSize: 13,
                    fontWeight: "700",
                  }}
                >
                  {passed ? `抓到 ${score} 只虫 · 除虫成功！` : `只抓到 ${score}/${BUG_PASS_SCORE} 只 · 除虫失败`}
                </Text>
                <Text
                  style={{
                    marginTop: 5,
                    color: passed ? "#8A785E" : "#A14B42",
                    fontSize: 10.5,
                    textAlign: "center",
                    lineHeight: 16,
                  }}
                >
                  {passed
                    ? `作物生长加速 ${Math.max(1, Math.round(jumpMs / MINUTE))} 分钟 · 肥料 +${compostReward(score)}`
                    : "除虫未达标，虫害仍留在田里且该株将失去优质品资格！"}
                </Text>
              </View>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Pressable
                  onPress={restart}
                  style={{
                    flex: 1,
                    alignItems: "center",
                    paddingVertical: 10,
                    borderRadius: 14,
                    borderWidth: 1,
                    borderColor: "rgba(246,238,220,0.14)",
                    backgroundColor: "#EFE4CD",
                  }}
                >
                  <Text
                    style={{
                      color: "#6B573E",
                      fontSize: 12,
                      fontWeight: "700",
                    }}
                  >
                    再玩一次
                  </Text>
                </Pressable>
                <Pressable
                  onPress={claim}
                  style={{
                    flex: 1.2,
                    alignItems: "center",
                    paddingVertical: 10,
                    borderRadius: 14,
                    backgroundColor: passed ? "#A4B887" : "#D7928A",
                  }}
                >
                  <Text
                    style={{
                      color: passed ? "#435532" : "#5F221C",
                      fontSize: 12,
                      fontWeight: "800",
                    }}
                  >
                    {passed ? "收下奖励" : "确认返回"}
                  </Text>
                </Pressable>
              </View>
            </Animated.View>
          )}
    </FarmModalFrame>
  );
}
