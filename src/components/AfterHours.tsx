import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle, G, Path, Rect } from "react-native-svg";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
  ZoomIn,
  type SharedValue,
} from "react-native-reanimated";

import { EasterEggGlassModal } from "@/components/prism/EasterEggGlassModal";
import { PrismButton } from "@/components/prism/PrismButton";
import { rgba } from "@/theme/hct";
import { usePrismTheme } from "@/theme/PrismThemeProvider";

import { playSfx, risingRate } from "@/services/soundEffects";
import { errorHaptic, selectHaptic, successHaptic, vibrateOnce, warnHaptic } from "@/utils/haptics";
import { makeSky, remainingRoute, SKY_ROUTES, turnSky } from "@/utils/afterHours";

export type AfterHoursKind = "platform" | "coffee" | "permission";

const STOPS = ["把晚风叫醒", "给月亮接电", "让明天慢一点"];
const FORTUNES = [
  "今日隐藏运气：刚好赶上。\n包括公交，也包括好事。",
  "知识正在缓慢溶解。\n建议配一块小饼干，耐心等候。",
  "你不是电量不足。\n你只是需要找个喜欢的插座。",
  "本杯不含内卷。\n含一点勇气，和很多很多奶泡。",
];

function SecretButton({ label, onPress, primary = false }: {
  label: string;
  onPress: () => void;
  primary?: boolean;
}) {
  return <PrismButton label={label} variant={primary ? "filled" : "tonal"} size="bar"
    onPress={onPress} haptic={false} fullWidth />;
}

function Platform() {
  const s = useAfterHoursStyles();
  const [stage, setStage] = useState(0);
  const [board, setBoard] = useState(() => makeSky(0));
  const [route, setRoute] = useState<number[]>([...SKY_ROUTES[0]]);
  const [moves, setMoves] = useState(0);
  const [hint, setHint] = useState<number | null>(null);
  const [arrived, setArrived] = useState(false);
  const complete = board.every(Boolean);

  function turn(cell: number) {
    if (complete || arrived) return;
    const next = turnSky(board, cell);
    setBoard(next);
    setRoute(remainingRoute(route, cell));
    setMoves(moves + 1);
    setHint(null);
    if (next.every(Boolean)) {
      successHaptic();
      playSfx("farm_level_up", { volume: 0.72 });
    } else {
      selectHaptic();
      playSfx("after_star_flip", { rate: risingRate(next.filter(Boolean).length % 8, 0.035, 0.92) });
    }
  }

  function nextStop() {
    if (stage === 2) {
      setArrived(true);
      playSfx("star_constellation", { volume: 0.74 });
      return;
    }
    const next = stage + 1;
    setStage(next);
    setBoard(makeSky(next));
    setRoute([...SKY_ROUTES[next]]);
    setHint(null);
    playSfx("farm_event", { volume: 0.66 });
  }

  return <>
    <Text style={s.eyebrow}>THE EXTRA DAY · 08</Text>
    <Text style={s.title}>{arrived ? "欢迎来到星期八" : "末班星光列车"}</Text>
    <Text style={s.body}>{arrived ? "这里没有早八，没有截止日期。\n只有一整天，属于你自己。" : "课表以外，还有一班开往星期八的车。\n帮列车点亮三片星空，就能领到车票。"}</Text>
    <View style={s.stops}>
      {STOPS.map((stop, i) => <View key={stop} style={s.stop}>
        <Text style={[s.stopDot, (i < stage || arrived || (i === stage && complete)) && s.gold]}>●</Text>
        <Text style={s.stopText}>{stop}</Text>
      </View>)}
    </View>
    {arrived ? <View style={s.ticket}>
      <Text style={s.ticketLabel}>不定期休息专列 · 单程票</Text>
      <Text style={s.ticketTitle}>此刻 → 星期八</Text>
      <Text style={s.ticketBody}>{"乘客：认真生活的你\n座位：靠窗，能看见月亮\n行李额度：放下一点点焦虑"}</Text>
      <View style={s.ticketRule} />
      <Text style={s.ticketLabel}>全程 {moves} 次星光拨动 · 永久允许快乐</Text>
      <Text style={s.ticketBody}>{"列车长留言：\n「休息也是旅程的一部分。」"}</Text>
    </View> : <>
      <Text style={s.chapter}>0{stage + 1} / 03　{STOPS[stage]}</Text>
      <View style={s.board}>
        {board.map((lit, cell) => <Pressable key={cell}
          accessibilityRole="button" accessibilityLabel={`第${Math.floor(cell / 4) + 1}行第${cell % 4 + 1}列，${lit ? "亮" : "暗"}${hint === cell ? "，列车长提示" : ""}`}
          disabled={complete} onPress={() => turn(cell)}
          style={[s.cell, lit && s.cellLit, hint === cell && s.cellHint]}>
          <Text style={[s.star, lit && s.starLit]}>{hint === cell ? "✦" : lit ? "✧" : "·"}</Text>
        </Pressable>)}
      </View>
      <Text accessibilityLiveRegion="polite" style={s.caption}>{complete ? "星空接通了，列车可以出发了。" : "轻点一颗星，会翻转它和上下左右的光。\n让十六颗星同时亮起。"}</Text>
      {complete ? <SecretButton primary label={stage === 2 ? "领取星期八车票 →" : "驶向下一站 →"} onPress={nextStop} /> : <View style={s.controls}>
        <SecretButton label="列车长，借一点灵感" onPress={() => setHint(route[0] ?? null)} />
        <Pressable accessibilityRole="button" onPress={() => {
          setBoard(makeSky(stage)); setRoute([...SKY_ROUTES[stage]]); setHint(null);
        }} style={s.reset}><Text style={s.caption}>重整这片星空</Text></Pressable>
      </View>}
    </>}
  </>;
}

function Coffee() {
  const s = useAfterHoursStyles();
  const { colorScheme, isDark } = usePrismTheme();
  const [stirs, setStirs] = useState(0);
  const [cup, setCup] = useState(0);
  return <>
    <Text style={s.eyebrow}>OFF THE SYLLABUS · CAFÉ</Text>
    <Text style={s.title}>云朵冲泡处</Text>
    <Text style={s.body}>本店只收一种货币：发一小会儿呆。</Text>
    <Pressable accessibilityRole="button" accessibilityLabel="搅拌云朵咖啡" onPress={() => {
      if (stirs < 3) {
        const nextStirs = stirs + 1;
        setStirs(nextStirs);
        selectHaptic();
        if (nextStirs >= 3) playSfx("farm_event", { volume: 0.7 });
        else playSfx("after_coffee_stir", { rate: risingRate(nextStirs - 1, 0.09, 0.96) });
      }
    }} style={s.coffee}>
      <Text style={s.steam}>{stirs % 2 ? "﹏　﹏　﹏" : "　∿　∿　"}</Text>
      <LinearGradient
        colors={isDark
          ? [rgba("#E8C49B", 0.36), rgba(colorScheme.surfaceContainerHighest, 0.92)]
          : [rgba("#FFFAEF", 0.94), rgba("#D5AE89", 0.65)]}
        style={s.cup}
      >
        <Text style={s.foam}>{stirs >= 3 ? "♡" : "☁"}</Text>
      </LinearGradient>
      <View style={s.saucer} />
    </Pressable>
    <Text accessibilityLiveRegion="polite" style={s.fortune}>{stirs >= 3 ? FORTUNES[cup % FORTUNES.length] : `搅拌三下，看看奶泡想说什么。\n${"● ".repeat(stirs)}${"○ ".repeat(3 - stirs)}`}</Text>
    {stirs >= 3 ? <SecretButton label="再续一杯云朵" onPress={() => { setCup(cup + 1); setStirs(0); }} /> : null}
  </>;
}

interface ShardSpec {
  id: number;
  row: number;
  col: number;
  vx: number;
  vy: number;
  rot: number;
}

const REJECT_SHARDS: readonly ShardSpec[] = [
  { id: 0, row: 0, col: 0, vx: -58, vy: -42, rot: -115 },
  { id: 1, row: 0, col: 1, vx: -22, vy: -64, rot: 75 },
  { id: 2, row: 0, col: 2, vx: 26, vy: -58, rot: -82 },
  { id: 3, row: 0, col: 3, vx: 62, vy: -38, rot: 125 },
  { id: 4, row: 1, col: 0, vx: -72, vy: -12, rot: -145 },
  { id: 5, row: 1, col: 1, vx: -30, vy: -26, rot: 95 },
  { id: 6, row: 1, col: 2, vx: 32, vy: -22, rot: -92 },
  { id: 7, row: 1, col: 3, vx: 74, vy: -10, rot: 140 },
  { id: 8, row: 2, col: 0, vx: -64, vy: 16, rot: 130 },
  { id: 9, row: 2, col: 1, vx: -18, vy: 8, rot: -105 },
  { id: 10, row: 2, col: 2, vx: 22, vy: 12, rot: 112 },
  { id: 11, row: 2, col: 3, vx: 68, vy: 18, rot: -135 },
  { id: 12, row: 3, col: 0, vx: -48, vy: 34, rot: -160 },
  { id: 13, row: 3, col: 1, vx: -12, vy: 42, rot: 150 },
  { id: 14, row: 3, col: 2, vx: 16, vy: 38, rot: -140 },
  { id: 15, row: 3, col: 3, vx: 52, vy: 32, rot: 165 },
];

function RejectShard({
  spec,
  width,
  height,
  progress,
  bgColor,
  borderColor,
}: {
  spec: ShardSpec;
  width: number;
  height: number;
  progress: SharedValue<number>;
  bgColor: string;
  borderColor: string;
}) {
  const cellW = width / 4;
  const cellH = height / 4;
  const shardStyle = useAnimatedStyle(() => {
    const t = progress.get();
    const gravity = 155 * t * t;
    return {
      opacity: t < 0.72 ? 1 : Math.max(0, (1 - t) / 0.28),
      transform: [
        { translateX: spec.vx * t },
        { translateY: spec.vy * t + gravity },
        { rotate: `${spec.rot * t}deg` },
        { scale: 1 - 0.55 * t },
      ],
    };
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: "absolute",
          left: spec.col * cellW,
          top: spec.row * cellH,
          width: Math.max(8, cellW - 2),
          height: Math.max(6, cellH - 1.5),
          borderRadius: 4,
          backgroundColor: bgColor,
          borderWidth: 1,
          borderColor,
        },
        shardStyle,
      ]}
    />
  );
}

function RejectShatterButton({
  onShake,
  reducedMotion,
}: {
  onShake: () => void;
  reducedMotion: boolean;
}) {
  const { colorScheme, isDark } = usePrismTheme();
  const [phase, setPhase] = useState<"idle" | "shattering" | "gone">("idle");
  const [box, setBox] = useState({ width: 300, height: 48 });
  const shatterProg = useSharedValue(0);
  const collapseProg = useSharedValue(1);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    cancelAnimation(shatterProg);
    cancelAnimation(collapseProg);
  }, [collapseProg, shatterProg]);

  const collapseStyle = useAnimatedStyle(() => ({
    height: box.height * collapseProg.get(),
    opacity: phase === "idle" ? 1 : collapseProg.get(),
  }));

  if (phase === "gone") return null;

  const handleReject = () => {
    if (phase !== "idle") return;
    errorHaptic();
    vibrateOnce(65);
    warnHaptic();
    onShake();

    if (reducedMotion) {
      setPhase("gone");
      return;
    }

    setPhase("shattering");
    shatterProg.set(0);
    shatterProg.set(withTiming(1, { duration: 540, easing: Easing.out(Easing.cubic) }));
    collapseProg.set(1);
    collapseProg.set(withDelay(240, withTiming(0, { duration: 280, easing: Easing.inOut(Easing.cubic) })));
    timerRef.current = setTimeout(() => {
      setPhase("gone");
    }, 560);
  };

  if (phase === "shattering") {
    const shardBg = rgba(colorScheme.primary, isDark ? 0.24 : 0.16);
    const shardBorder = rgba(colorScheme.primary, isDark ? 0.42 : 0.28);
    return (
      <Animated.View style={[{ overflow: "visible" }, collapseStyle]}>
        {REJECT_SHARDS.map((spec) => (
          <RejectShard
            key={spec.id}
            spec={spec}
            width={box.width}
            height={box.height}
            progress={shatterProg}
            bgColor={shardBg}
            borderColor={shardBorder}
          />
        ))}
      </Animated.View>
    );
  }

  return (
    <View
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width > 0 && height > 0) setBox({ width, height });
      }}
    >
      <PrismButton
        label="拒绝"
        variant="tonal"
        size="bar"
        haptic={false}
        fullWidth
        onPress={handleReject}
      />
    </View>
  );
}

function HandStampOverlay({ progress }: { progress: SharedValue<number> }) {
  const handStyle = useAnimatedStyle(() => {
    const p = progress.get();
    // 0 -> 0.35: 从右上方落到右下角印位；0.35 -> 0.56: 用力按压顿挫；0.56 -> 1: 抬起退场
    let tx = 0;
    let ty = 0;
    let rot = 0;
    let opacity = 1;
    let scale = 1;

    if (p < 0.35) {
      const k = p / 0.35;
      const ease = 1 - Math.pow(1 - k, 3);
      tx = 52 * (1 - ease);
      ty = -76 * (1 - ease);
      rot = 14 * (1 - ease);
      opacity = Math.min(1, k * 2.4);
    } else if (p < 0.56) {
      const k = (p - 0.35) / 0.21;
      const press = Math.sin(k * Math.PI);
      tx = 0;
      ty = 5 * press;
      rot = -2 * press;
      scale = 1 - 0.05 * press;
      opacity = 1;
    } else {
      const k = (p - 0.56) / 0.44;
      const ease = k * k;
      tx = 50 * ease;
      ty = -68 * ease;
      rot = 12 * ease;
      opacity = Math.max(0, 1 - k * 1.15);
    }

    return {
      opacity,
      transform: [
        { translateX: tx },
        { translateY: ty },
        { rotate: `${rot}deg` },
        { scale },
      ],
    };
  });

  return (
    <Animated.View pointerEvents="none" style={[handOverlayStyles.wrap, handStyle]}>
      <Svg width={92} height={96} viewBox="0 0 92 96">
        {/* 木质印章手柄与底座 */}
        <Rect x={34} y={24} width={16} height={32} rx={7} fill="#B7784C" stroke="#7E4C2B" strokeWidth={1.6} />
        <Circle cx={42} cy={24} r={10} fill="#C9885A" stroke="#7E4C2B" strokeWidth={1.6} />
        <Rect x={24} y={56} width={36} height={11} rx={4} fill="#8D5533" stroke="#62381E" strokeWidth={1.5} />
        <Rect x={26} y={67} width={32} height={5} rx={2} fill="#B84239" />
        {/* 伸来握住印章的手掌与手指 */}
        <G>
          <Path
            d="M52 14 C64 12, 78 18, 84 30 L88 46 C80 51, 68 53, 56 50 L48 44 C44 37, 45 21, 52 14 Z"
            fill="#FAD7BF"
            stroke="#C99272"
            strokeWidth={1.5}
          />
          <Rect x={33} y={28} width={22} height={8.5} rx={4.2} fill="#FCDCC7" stroke="#C99272" strokeWidth={1.3} />
          <Rect x={32} y={37} width={23} height={8.5} rx={4.2} fill="#FCDCC7" stroke="#C99272" strokeWidth={1.3} />
          <Rect x={35} y={46} width={19} height={8} rx={4} fill="#FAD2B8" stroke="#C99272" strokeWidth={1.3} />
          <Path
            d="M49 20 C44 19, 39 22, 38 27 C43 28, 49 26, 52 24"
            fill="#FCE2D0"
            stroke="#C99272"
            strokeWidth={1.3}
            strokeLinecap="round"
          />
        </G>
      </Svg>
    </Animated.View>
  );
}

const handOverlayStyles = StyleSheet.create({
  wrap: {
    position: "absolute",
    right: -8,
    bottom: 6,
    zIndex: 10,
  },
});

function Permission({
  approved,
  onApprove,
  onShake,
}: {
  approved: boolean;
  onApprove: () => void;
  onShake: () => void;
}) {
  const s = useAfterHoursStyles();
  const reducedMotion = useReducedMotion();
  const [stamping, setStamping] = useState(false);
  const [sealVisible, setSealVisible] = useState(false);
  const handProg = useSharedValue(0);
  const paperDip = useSharedValue(0);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => () => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
    cancelAnimation(handProg);
    cancelAnimation(paperDip);
  }, [handProg, paperDip]);

  const paperStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: paperDip.get() }],
  }));

  const handleApprove = () => {
    if (stamping || approved) return;
    if (reducedMotion) {
      setSealVisible(true);
      onApprove();
      successHaptic();
      playSfx("after_stamp", { volume: 0.82 });
      return;
    }

    setStamping(true);
    handProg.set(0);
    handProg.set(withTiming(1, { duration: 780, easing: Easing.linear }));

    const impactTimer = setTimeout(() => {
      setSealVisible(true);
      successHaptic();
      playSfx("after_stamp", { volume: 0.82 });
      paperDip.set(
        withSequence(
          withTiming(2.5, { duration: 70, easing: Easing.out(Easing.cubic) }),
          withSpring(0, { damping: 14, stiffness: 260 }),
        ),
      );
    }, 340);

    const doneTimer = setTimeout(() => {
      setStamping(false);
      onApprove();
    }, 790);

    timersRef.current.push(impactTimer, doneTimer);
  };

  return (
    <>
      <Text style={s.eyebrow}>DEPARTMENT OF TAKING IT EASY</Text>
      <Text style={s.title}>一张特别的请假条</Text>
      <Animated.View style={[s.paper, paperStyle]}>
        <Text style={s.paperBody}>
          当你看到这段话的时候，就让自己放松一下哦~眼睛要注意休息休息，然后去喝点水吧QwQ
        </Text>
        <View style={s.stampSlot}>
          {sealVisible ? (
            <Animated.View
              entering={
                reducedMotion
                  ? undefined
                  : ZoomIn.duration(180).easing(Easing.out(Easing.cubic))
              }
            >
              <View style={s.stamp}>
                <View style={s.stampInner}>
                  <Text style={s.stampText}>door♂</Text>
                </View>
              </View>
            </Animated.View>
          ) : null}
        </View>
        {stamping ? <HandStampOverlay progress={handProg} /> : null}
      </Animated.View>
      <Text accessibilityLiveRegion="polite" style={s.caption}>
        {approved
          ? "已获你本人批准。\n去休息一下、喝口水吧~"
          : "本申请只需要一个人的批准。"}
      </Text>
      {!approved ? (
        <View style={s.controls}>
          <SecretButton
            primary
            label="批准"
            onPress={handleApprove}
          />
          <RejectShatterButton
            onShake={onShake}
            reducedMotion={Boolean(reducedMotion)}
          />
        </View>
      ) : null}
    </>
  );
}

export function AfterHours({ kind, onClose }: { kind: AfterHoursKind; onClose: () => void }) {
  const [permissionApproved, setPermissionApproved] = useState(false);
  const [shakeToken, setShakeToken] = useState(0);
  const isPermission = kind === "permission";
  return (
    <EasterEggGlassModal
      onClose={onClose}
      footerLabel="收好这段奇遇，回课表"
      dismissible={!isPermission || permissionApproved}
      hideFooter={isPermission && !permissionApproved}
      shakeToken={shakeToken}
    >
      {kind === "platform" ? (
        <Platform />
      ) : kind === "coffee" ? (
        <Coffee />
      ) : (
        <Permission
          approved={permissionApproved}
          onApprove={() => setPermissionApproved(true)}
          onShake={() => setShakeToken((t) => t + 1)}
        />
      )}
    </EasterEggGlassModal>
  );
}

function useAfterHoursStyles() {
  const { colorScheme: theme, isDark } = usePrismTheme();
  const paper = isDark ? rgba(theme.surfaceContainerHighest, 0.90) : rgba("#FFF3DA", 0.84);
  const faintEdge = rgba(theme.onSurface, 0.14);
  const stamp = isDark ? "#FFAAA2" : "#AC5147";
  return useMemo(() => StyleSheet.create({
    eyebrow: { color: theme.primary, fontSize: 10, letterSpacing: 1.5, textAlign: "center" },
    title: { color: theme.onSurface, fontSize: 25, fontWeight: "800", textAlign: "center" },
    body: { color: theme.onSurfaceVariant, fontSize: 13, lineHeight: 23, textAlign: "center" },
    stops: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
    stop: { flex: 1, alignItems: "center", gap: 6 },
    stopDot: { color: "#425570", fontSize: 17 }, gold: { color: theme.primary },
    stopText: { color: theme.onSurfaceVariant, fontSize: 10, textAlign: "center" },
    chapter: { color: theme.primary, fontSize: 12, textAlign: "center" },
    board: { flexDirection: "row", flexWrap: "wrap", gap: "4%" },
    cell: { width: "22%", aspectRatio: 1, borderRadius: 14, marginBottom: "4%", backgroundColor: rgba(theme.onSurface, 0.055), borderWidth: 1, borderColor: faintEdge, justifyContent: "center", alignItems: "center", minHeight: 44 },
    cellLit: { backgroundColor: theme.primaryContainer, borderColor: rgba(theme.primary, 0.58) },
    cellHint: { borderColor: theme.primary, borderWidth: 3 },
    star: { color: "#6a8097", fontSize: 30 }, starLit: { color: theme.onPrimaryContainer },
    caption: { color: theme.onSurfaceVariant, fontSize: 12, lineHeight: 21, textAlign: "center" },
    controls: { gap: 10 }, reset: { minHeight: 44, justifyContent: "center" },
    ticket: { backgroundColor: paper, borderRadius: 16, padding: 22, gap: 18 },
    ticketLabel: { color: theme.onSurfaceVariant, fontSize: 11 },
    ticketTitle: { color: theme.onSurface, fontSize: 25, fontWeight: "800" },
    ticketBody: { color: theme.onSurfaceVariant, fontSize: 13, lineHeight: 25 },
    ticketRule: { borderTopWidth: 1, borderColor: "#b6a789", borderStyle: "dashed" },
    coffee: { alignItems: "center", paddingVertical: 12 },
    steam: { color: theme.onSurfaceVariant, fontSize: 28, height: 48 },
    cup: { width: 130, height: 104, borderTopLeftRadius: 15, borderTopRightRadius: 15, borderBottomLeftRadius: 48, borderBottomRightRadius: 48, borderWidth: 1, borderTopWidth: 5, borderColor: rgba("#B68563", 0.54), alignItems: "center", justifyContent: "center" },
    foam: { fontSize: 44, color: isDark ? "#F9E6CF" : "#725139" },
    saucer: { width: 170, height: 12, backgroundColor: rgba(theme.primary, 0.16), borderWidth: 1, borderColor: faintEdge, borderRadius: 12, marginTop: 6 },
    fortune: { color: theme.onSurface, fontSize: 15, lineHeight: 28, textAlign: "center", minHeight: 65 },
    paper: { backgroundColor: paper, padding: 22, borderRadius: 16, borderWidth: 1, borderColor: faintEdge, gap: 14, overflow: "visible" },
    paperTitle: { color: theme.onSurface, fontWeight: "700", fontSize: 15 },
    paperBody: { color: theme.onSurfaceVariant, fontSize: 14, lineHeight: 26 },
    stampSlot: { minHeight: 68, justifyContent: "flex-end", alignItems: "flex-end" },
    stamp: { alignSelf: "flex-end", borderWidth: 3, borderColor: stamp, borderRadius: 12, padding: 3, transform: [{ rotate: "-12deg" }], backgroundColor: rgba(stamp, 0.06) },
    stampInner: { borderWidth: 1, borderColor: rgba(stamp, 0.65), borderRadius: 8, paddingHorizontal: 14, paddingVertical: 6 },
    stampText: { color: stamp, fontSize: 20, lineHeight: 24, fontWeight: "900", letterSpacing: 1, textAlign: "center" },
  }), [faintEdge, isDark, paper, stamp, theme]);
}
