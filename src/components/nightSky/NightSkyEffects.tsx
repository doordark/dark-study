import { LinearGradient } from "expo-linear-gradient";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from "react-native-svg";

import { PetAnimation, type PetAnimationKind } from "@/components/PetAnimation";
import { foregroundStore } from "@/utils/foreground";

/* -------------------------------------------------------------------------- */
/*  流星雨（隐藏旋律「小星星」彩蛋，播完 2450ms 自动卸载释放节点）              */
/* -------------------------------------------------------------------------- */

interface ShowerSpec {
  id: number;
  delay: number;
  duration: number;
  startXOffset: number;
  topOffset: number;
  length: number;
  warm: boolean;
  angleDeg: number;
  slope: number;
}

const SHOWER_SPECS: readonly ShowerSpec[] = [
  { id: 0, delay: 0, duration: 1080, startXOffset: -190, topOffset: 14, length: 158, warm: true, angleDeg: 16, slope: 0.28 },
  { id: 1, delay: 110, duration: 1180, startXOffset: -140, topOffset: 62, length: 132, warm: false, angleDeg: 15, slope: 0.27 },
  { id: 2, delay: 230, duration: 1020, startXOffset: -220, topOffset: 34, length: 174, warm: true, angleDeg: 17, slope: 0.3 },
  { id: 3, delay: 360, duration: 1220, startXOffset: -160, topOffset: 104, length: 144, warm: false, angleDeg: 15.5, slope: 0.28 },
  { id: 4, delay: 490, duration: 1100, startXOffset: -200, topOffset: 148, length: 164, warm: true, angleDeg: 16.5, slope: 0.29 },
  { id: 5, delay: 620, duration: 1160, startXOffset: -150, topOffset: 48, length: 138, warm: false, angleDeg: 15, slope: 0.27 },
  { id: 6, delay: 760, duration: 1080, startXOffset: -210, topOffset: 122, length: 170, warm: true, angleDeg: 16.5, slope: 0.29 },
  { id: 7, delay: 890, duration: 1180, startXOffset: -170, topOffset: 78, length: 148, warm: false, angleDeg: 15.5, slope: 0.28 },
  { id: 8, delay: 1020, duration: 1120, startXOffset: -195, topOffset: 168, length: 160, warm: true, angleDeg: 16, slope: 0.28 },
  { id: 9, delay: 1140, duration: 1160, startXOffset: -165, topOffset: 24, length: 142, warm: false, angleDeg: 15, slope: 0.27 },
];

const SHOWER_WARM_COLORS = [
  "rgba(253,230,138,0)",
  "rgba(253,230,138,0.52)",
  "rgba(255,251,235,0.96)",
] as const;

const SHOWER_SILVER_COLORS = [
  "rgba(186,230,253,0)",
  "rgba(186,230,253,0.54)",
  "rgba(240,249,255,0.95)",
] as const;

const ShowerStreak = memo(function ShowerStreak({
  spec,
  w,
  insetTop,
}: {
  spec: ShowerSpec;
  w: number;
  insetTop: number;
}) {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = 0;
    progress.value = withDelay(
      spec.delay,
      withTiming(1, {
        duration: spec.duration,
        easing: Easing.out(Easing.quad),
      }),
    );
    return () => cancelAnimation(progress);
  }, [progress, spec.delay, spec.duration]);

  const travel = w + 420;
  const startY = insetTop + spec.topOffset;
  const rotateValue = `${spec.angleDeg}deg`;

  const animStyle = useAnimatedStyle(() => {
    const p = progress.value;
    const opacity =
      p <= 0 || p >= 1
        ? 0
        : p < 0.14
          ? p / 0.14
          : p > 0.66
            ? (1 - p) / 0.34
            : 1;
    return {
      opacity,
      transform: [
        { translateX: spec.startXOffset + p * travel },
        { translateY: startY + p * travel * spec.slope },
        { rotate: rotateValue },
      ],
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.streakRow, animStyle]}
    >
      <LinearGradient
        colors={spec.warm ? SHOWER_WARM_COLORS : SHOWER_SILVER_COLORS}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={{
          width: spec.length,
          height: spec.warm ? 2.4 : 2,
          borderRadius: 2,
        }}
      />
      <View
        style={{
          width: spec.warm ? 5 : 4.2,
          height: spec.warm ? 5 : 4.2,
          borderRadius: 3,
          backgroundColor: spec.warm ? "#FFFBEB" : "#F0F9FF",
          marginLeft: -1.5,
        }}
      />
      <View
        style={{
          position: "absolute",
          right: -7,
          width: 18,
          height: 18,
          borderRadius: 9,
          backgroundColor: spec.warm
            ? "rgba(253,230,138,0.24)"
            : "rgba(186,230,253,0.22)",
        }}
      />
    </Animated.View>
  );
});

export const MeteorShower = memo(function MeteorShower({
  w,
  insetTop,
  reduced,
}: {
  w: number;
  insetTop: number;
  reduced: boolean;
}) {
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    if (reduced) return;
    const timer = setTimeout(() => setFinished(true), 2450);
    return () => clearTimeout(timer);
  }, [reduced]);

  if (reduced || finished) return null;

  return (
    <View pointerEvents="none" style={[styles.fullLayer, styles.effectsZ]}>
      {SHOWER_SPECS.map((spec) => (
        <ShowerStreak key={spec.id} spec={spec} w={w} insetTop={insetTop} />
      ))}
    </View>
  );
});

/* -------------------------------------------------------------------------- */
/*  流萤旋舞（隐藏旋律「大七和弦」彩蛋，播完 2250ms 自动卸载释放节点）           */
/* -------------------------------------------------------------------------- */

interface SwarmSpec {
  id: number;
  xRatio: number;
  yRatio: number;
  size: number;
  rise: number;
  swirlRadius: number;
  swirlTurns: number;
  phase: number;
  delay: number;
  duration: number;
  coreColor: string;
  haloColor: string;
}

const SWARM_SPECS: readonly SwarmSpec[] = [
  { id: 0, xRatio: 0.16, yRatio: 0.78, size: 3.4, rise: 170, swirlRadius: 22, swirlTurns: 1.5, phase: 0.2, delay: 0, duration: 1740, coreColor: "#FEF08A", haloColor: "rgba(253,230,138,0.28)" },
  { id: 1, xRatio: 0.26, yRatio: 0.84, size: 4.2, rise: 196, swirlRadius: 28, swirlTurns: 1.8, phase: 1.4, delay: 70, duration: 1720, coreColor: "#FFFBEB", haloColor: "rgba(254,240,138,0.3)" },
  { id: 2, xRatio: 0.35, yRatio: 0.74, size: 3.2, rise: 156, swirlRadius: 18, swirlTurns: 1.4, phase: 2.3, delay: 140, duration: 1680, coreColor: "#FDE68A", haloColor: "rgba(253,230,138,0.26)" },
  { id: 3, xRatio: 0.44, yRatio: 0.82, size: 4.4, rise: 210, swirlRadius: 32, swirlTurns: 2.0, phase: 0.8, delay: 40, duration: 1780, coreColor: "#FEF08A", haloColor: "rgba(253,224,71,0.28)" },
  { id: 4, xRatio: 0.52, yRatio: 0.76, size: 3.8, rise: 184, swirlRadius: 24, swirlTurns: 1.6, phase: 3.1, delay: 210, duration: 1660, coreColor: "#FFFBEB", haloColor: "rgba(253,230,138,0.3)" },
  { id: 5, xRatio: 0.61, yRatio: 0.86, size: 3.6, rise: 198, swirlRadius: 26, swirlTurns: 1.7, phase: 1.9, delay: 120, duration: 1740, coreColor: "#FDE68A", haloColor: "rgba(254,240,138,0.26)" },
  { id: 6, xRatio: 0.69, yRatio: 0.72, size: 4.0, rise: 164, swirlRadius: 20, swirlTurns: 1.5, phase: 4.2, delay: 280, duration: 1640, coreColor: "#FEF08A", haloColor: "rgba(253,230,138,0.28)" },
  { id: 7, xRatio: 0.76, yRatio: 0.81, size: 3.3, rise: 188, swirlRadius: 30, swirlTurns: 1.9, phase: 2.8, delay: 180, duration: 1700, coreColor: "#FFFBEB", haloColor: "rgba(253,224,71,0.28)" },
  { id: 8, xRatio: 0.84, yRatio: 0.75, size: 3.9, rise: 172, swirlRadius: 22, swirlTurns: 1.4, phase: 5.0, delay: 320, duration: 1620, coreColor: "#FDE68A", haloColor: "rgba(253,230,138,0.28)" },
  { id: 9, xRatio: 0.48, yRatio: 0.68, size: 3.5, rise: 152, swirlRadius: 25, swirlTurns: 1.6, phase: 0.5, delay: 360, duration: 1640, coreColor: "#FEF08A", haloColor: "rgba(254,240,138,0.3)" },
];

const SwarmFirefly = memo(function SwarmFirefly({
  spec,
  w,
  h,
}: {
  spec: SwarmSpec;
  w: number;
  h: number;
}) {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = 0;
    progress.value = withDelay(
      spec.delay,
      withTiming(1, {
        duration: spec.duration,
        easing: Easing.out(Easing.cubic),
      }),
    );
    return () => cancelAnimation(progress);
  }, [progress, spec.delay, spec.duration]);

  const animStyle = useAnimatedStyle(() => {
    const p = progress.value;
    const envelope = p <= 0 || p >= 1 ? 0 : Math.sin(p * Math.PI);
    const shimmer = 0.76 + 0.24 * Math.sin(p * Math.PI * 5 + spec.phase);
    const angle = p * Math.PI * 2 * spec.swirlTurns + spec.phase;
    return {
      opacity: envelope * shimmer * 0.92,
      transform: [
        { translateX: Math.sin(angle) * spec.swirlRadius * (0.45 + p * 0.65) },
        { translateY: -p * spec.rise },
        { scale: 0.65 + envelope * 0.55 },
      ],
    };
  });

  const haloDiameter = spec.size * 3.4;

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: "absolute",
          left: spec.xRatio * w - haloDiameter / 2,
          top: spec.yRatio * h - haloDiameter / 2,
          width: haloDiameter,
          height: haloDiameter,
          alignItems: "center",
          justifyContent: "center",
        },
        animStyle,
      ]}
    >
      <View
        style={{
          position: "absolute",
          width: haloDiameter,
          height: haloDiameter,
          borderRadius: haloDiameter / 2,
          backgroundColor: spec.haloColor,
        }}
      />
      <View
        style={{
          width: spec.size,
          height: spec.size,
          borderRadius: spec.size / 2,
          backgroundColor: spec.coreColor,
        }}
      />
    </Animated.View>
  );
});

export const FireflySwarm = memo(function FireflySwarm({
  w,
  h,
  reduced,
}: {
  w: number;
  h: number;
  reduced: boolean;
}) {
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    if (reduced) return;
    const timer = setTimeout(() => setFinished(true), 2250);
    return () => clearTimeout(timer);
  }, [reduced]);

  if (reduced || finished) return null;

  return (
    <View pointerEvents="none" style={[styles.fullLayer, styles.effectsZ]}>
      {SWARM_SPECS.map((spec) => (
        <SwarmFirefly key={spec.id} spec={spec} w={w} h={h} />
      ))}
    </View>
  );
});

/* -------------------------------------------------------------------------- */
/*  指尖划星光轨：固定 8 颗轻量光珠，100% UI 线程零 React 重渲染                 */
/* -------------------------------------------------------------------------- */

export interface StarDragTrailProps {
  coords: SharedValue<number[]>;
  active: SharedValue<number>;
}

const BEAD_SPECS = [
  { index: 0, size: 14, opacity: 0.94, color: "#FFFBEB", borderColor: "rgba(253,230,138,0.58)" },
  { index: 1, size: 12, opacity: 0.82, color: "#FEF08A", borderColor: "rgba(253,230,138,0.44)" },
  { index: 2, size: 10.5, opacity: 0.7, color: "#FDE68A", borderColor: "rgba(186,230,253,0.36)" },
  { index: 3, size: 9, opacity: 0.58, color: "#E0F2FE", borderColor: "rgba(186,230,253,0.3)" },
  { index: 4, size: 8, opacity: 0.46, color: "#BAE6FD", borderColor: "rgba(125,211,252,0.24)" },
  { index: 5, size: 7, opacity: 0.35, color: "#93C5FD", borderColor: "rgba(125,211,252,0.18)" },
  { index: 6, size: 6, opacity: 0.25, color: "#93C5FD", borderColor: "rgba(147,197,253,0.14)" },
  { index: 7, size: 5, opacity: 0.16, color: "#BFDBFE", borderColor: "rgba(147,197,253,0.1)" },
] as const;

const TrailBead = memo(function TrailBead({
  spec,
  coords,
  active,
}: {
  spec: (typeof BEAD_SPECS)[number];
  coords: SharedValue<number[]>;
  active: SharedValue<number>;
}) {
  const half = spec.size / 2;
  const offset = spec.index * 2;
  const baseScale = 1 - spec.index * 0.04;

  const animStyle = useAnimatedStyle(() => {
    const arr = coords.value;
    const x = arr[offset];
    const y = arr[offset + 1];
    const act = active.value;
    const valid =
      act > 0 &&
      x !== undefined &&
      y !== undefined &&
      x >= -500 &&
      y >= -500;
    return {
      opacity: valid ? spec.opacity * act : 0,
      transform: [
        { translateX: valid ? x - half : -999 },
        { translateY: valid ? y - half : -999 },
        { scale: valid ? baseScale : 0.01 },
      ],
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: "absolute",
          left: 0,
          top: 0,
          width: spec.size,
          height: spec.size,
          borderRadius: half,
          backgroundColor: spec.color,
          borderWidth: spec.index < 3 ? 1.5 : 1,
          borderColor: spec.borderColor,
        },
        animStyle,
      ]}
    />
  );
});

export const StarDragTrail = memo(function StarDragTrail({
  coords,
  active,
}: StarDragTrailProps) {
  return (
    <View pointerEvents="none" style={[styles.fullLayer, styles.trailZ]}>
      {BEAD_SPECS.map((spec) => (
        <TrailBead key={spec.index} spec={spec} coords={coords} active={active} />
      ))}
    </View>
  );
});

/* -------------------------------------------------------------------------- */
/*  星海大肥鱼漫游彩蛋：动态精灵 + 星空光影尾迹 + 惯性悬停，不可见时零挂载       */
/* -------------------------------------------------------------------------- */

const WHALE_STAGE_W = 92;
const WHALE_STAGE_H = 104;
const WHALE_SPRITE_W = 64;
const WHALE_SPRITE_H = 86;
const WHALE_ENTRY_DELAY_MS = 1200;
const WHALE_ENTRY_FADE_MS = 950;
const WHALE_BASE_SPEED = 28;

interface WhaleSkyCameoProps {
  visible: boolean;
  w: number;
  top: number;
  motion: boolean;
  paused?: boolean;
  mood?: "happy" | "tsun";
  tapCount?: number;
  moonAvoidLeft?: number;
  onTap: () => void;
  trackX?: SharedValue<number>;
  trackY?: SharedValue<number>;
}

interface TrailSpec {
  id: number;
  offsetBehind: number;
  offsetY: number;
  size: number;
  color: string;
  phaseOffset: number;
  isStar: boolean;
}

const WHALE_TRAIL_SPECS: readonly TrailSpec[] = [
  { id: 0, offsetBehind: 30, offsetY: 16, size: 7.5, color: "#BAE6FD", phaseOffset: 0.2, isStar: true },
  { id: 1, offsetBehind: 42, offsetY: -8, size: 4.0, color: "#FDE68A", phaseOffset: 1.5, isStar: false },
  { id: 2, offsetBehind: 52, offsetY: 24, size: 6.2, color: "#E0F2FE", phaseOffset: 2.8, isStar: true },
  { id: 3, offsetBehind: 60, offsetY: 4, size: 3.4, color: "#C4B5FD", phaseOffset: 4.0, isStar: false },
  { id: 4, offsetBehind: 72, offsetY: 18, size: 2.8, color: "#7DD3FC", phaseOffset: 5.2, isStar: false },
] as const;

const WhaleTrailParticle = memo(function WhaleTrailParticle({
  spec,
  wavePhase,
  facing,
  speedFactor,
}: {
  spec: TrailSpec;
  wavePhase: SharedValue<number>;
  facing: SharedValue<number>;
  speedFactor: SharedValue<number>;
}) {
  const particleStyle = useAnimatedStyle(() => {
    const cycle = (wavePhase.value * 0.55 + spec.phaseOffset) % (Math.PI * 2);
    const pulse = (Math.sin(cycle) + 1) * 0.5;
    const drift = (cycle / (Math.PI * 2)) * 16 * speedFactor.value;
    const behind = (spec.offsetBehind * (0.45 + 0.55 * speedFactor.value) + drift) * -facing.value;
    const hoverOrbitY = Math.cos(cycle) * 4.5;
    return {
      opacity: 0.18 + pulse * 0.68,
      transform: [
        { translateX: behind },
        { translateY: spec.offsetY + hoverOrbitY },
        { scale: 0.72 + pulse * 0.42 },
      ],
    };
  });

  return (
    <Animated.View pointerEvents="none" style={[styles.whaleTrailAnchor, particleStyle]}>
      {spec.isStar ? (
        <Svg width={spec.size} height={spec.size} viewBox="0 0 12 12">
          <Path
            d="M6 0.5 L7.4 4.6 L11.5 6 L7.4 7.4 L6 11.5 L4.6 7.4 L0.5 6 L4.6 4.6 Z"
            fill={spec.color}
          />
        </Svg>
      ) : (
        <View
          style={{
            width: spec.size,
            height: spec.size,
            borderRadius: spec.size / 2,
            backgroundColor: spec.color,
          }}
        />
      )}
    </Animated.View>
  );
});

const WhaleSkyCameoActive = memo(function WhaleSkyCameoActive({
  w,
  top,
  motion,
  paused = false,
  mood = "happy",
  tapCount = 0,
  moonAvoidLeft = 0,
  onTap,
  trackX,
  trackY,
}: Omit<WhaleSkyCameoProps, "visible">) {
  const minX = 18;
  const maxX = Math.max(40, w - WHALE_STAGE_W - 18);
  const initialX = Math.min(maxX, Math.max(minX, minX + (maxX - minX) * 0.22));

  const posX = useSharedValue(initialX);
  const offsetY = useSharedValue(0);
  const facing = useSharedValue(1);
  const flipScaleX = useSharedValue(1);
  const tiltDeg = useSharedValue(0);
  const speedFactor = useSharedValue(1);
  const resumeHold = useSharedValue(0);
  const wavePhase = useSharedValue(0);
  const pausedSv = useSharedValue(paused ? 1 : 0);
  const entryOpacity = useSharedValue(motion ? 0 : 1);
  const entryLift = useSharedValue(motion ? 10 : 0);
  const hop = useSharedValue(1);
  const sparkle = useSharedValue(0);

  const [petKind, setPetKind] = useState<PetAnimationKind>("idle");
  const actionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevPausedRef = useRef(paused);

  const clearActionTimer = useCallback(() => {
    if (actionTimerRef.current) {
      clearTimeout(actionTimerRef.current);
      actionTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    const wasPaused = prevPausedRef.current;
    prevPausedRef.current = paused;
    pausedSv.value = paused ? 1 : 0;
    if (wasPaused && !paused) {
      resumeHold.value = 0.26;
    }
  }, [paused, pausedSv, resumeHold]);

  useEffect(() => {
    if (!motion) {
      cancelAnimation(entryOpacity);
      cancelAnimation(entryLift);
      entryOpacity.value = 1;
      entryLift.value = 0;
      posX.value = initialX;
      offsetY.value = 0;
      facing.value = 1;
      flipScaleX.value = 1;
      tiltDeg.value = 0;
      speedFactor.value = 0;
      if (trackX) trackX.value = initialX + WHALE_STAGE_W / 2;
      if (trackY) trackY.value = top + WHALE_STAGE_H / 2;
      return;
    }
    entryOpacity.value = 0;
    entryLift.value = 10;
    entryOpacity.value = withDelay(
      WHALE_ENTRY_DELAY_MS,
      withTiming(1, { duration: WHALE_ENTRY_FADE_MS, easing: Easing.out(Easing.cubic) }),
    );
    entryLift.value = withDelay(
      WHALE_ENTRY_DELAY_MS,
      withTiming(0, { duration: WHALE_ENTRY_FADE_MS, easing: Easing.out(Easing.cubic) }),
    );
    return () => {
      cancelAnimation(entryOpacity);
      cancelAnimation(entryLift);
    };
  }, [
    entryLift,
    entryOpacity,
    facing,
    flipScaleX,
    initialX,
    motion,
    offsetY,
    posX,
    speedFactor,
    tiltDeg,
    top,
    trackX,
    trackY,
  ]);

  const onFrame = useCallback(
    (info: { timeSincePreviousFrame: number | null }) => {
      "worklet";
      const dt = Math.max(0, Math.min(info.timeSincePreviousFrame ?? 16, 64)) / 1000;
      if (dt <= 0) return;

      if (pausedSv.value > 0.5) {
        speedFactor.value += (0 - speedFactor.value) * Math.min(1, dt * 7.5);
        resumeHold.value = 0;
      } else if (resumeHold.value > 0) {
        resumeHold.value = Math.max(0, resumeHold.value - dt);
        speedFactor.value += (0 - speedFactor.value) * Math.min(1, dt * 7.5);
      } else {
        speedFactor.value += (1 - speedFactor.value) * Math.min(1, dt * 3.4);
      }

      wavePhase.value += dt * (1.2 + speedFactor.value * 0.65);

      const edgeDist = facing.value > 0 ? maxX - posX.value : posX.value - minX;
      const edgeEase = Math.max(0.28, Math.min(1, edgeDist / 44));
      let nextX = posX.value + facing.value * WHALE_BASE_SPEED * speedFactor.value * edgeEase * dt;
      if (nextX >= maxX) {
        nextX = maxX;
        facing.value = -1;
      } else if (nextX <= minX) {
        nextX = minX;
        facing.value = 1;
      }
      posX.value = nextX;

      flipScaleX.value += (facing.value - flipScaleX.value) * Math.min(1, dt * 10);

      const baseWave =
        Math.sin(wavePhase.value) * 9 + Math.sin(wavePhase.value * 0.43 + 1.1) * 5;
      let avoidDip = 0;
      if (moonAvoidLeft > 0) {
        const overlap = nextX + WHALE_STAGE_W - (moonAvoidLeft - 14);
        const t = Math.max(0, Math.min(1, overlap / 56));
        avoidDip = t * t * (3 - 2 * t) * 22;
      }
      const nextY = baseWave + avoidDip;
      offsetY.value = nextY;

      const targetTilt =
        facing.value * 3.2 * speedFactor.value + Math.cos(wavePhase.value) * 1.4;
      tiltDeg.value += (targetTilt - tiltDeg.value) * Math.min(1, dt * 6);

      if (trackX) trackX.value = nextX + WHALE_STAGE_W / 2;
      if (trackY) trackY.value = top + nextY + WHALE_STAGE_H / 2;
    },
    [
      facing,
      flipScaleX,
      maxX,
      minX,
      moonAvoidLeft,
      offsetY,
      pausedSv,
      posX,
      resumeHold,
      speedFactor,
      tiltDeg,
      top,
      trackX,
      trackY,
      wavePhase,
    ],
  );

  const frameClock = useFrameCallback(onFrame, false);
  useEffect(() => {
    const syncClock = () => {
      frameClock.setActive(motion && foregroundStore.getSnapshot());
    };
    const unsubscribe = foregroundStore.subscribe(syncClock);
    syncClock();
    return () => {
      unsubscribe();
      frameClock.setActive(false);
    };
  }, [frameClock, motion]);

  useEffect(() => {
    clearActionTimer();
    if (!paused || tapCount <= 0) {
      setPetKind("idle");
      return;
    }
    if (tapCount % 3 === 0) {
      setPetKind("spin");
      actionTimerRef.current = setTimeout(() => setPetKind("idle"), 1150);
    } else if (mood === "tsun") {
      const nextKind: PetAnimationKind = tapCount % 2 === 1 ? "peek" : "cuddle";
      setPetKind(nextKind);
      if (nextKind === "cuddle") {
        actionTimerRef.current = setTimeout(() => setPetKind("idle"), 960);
      }
    } else {
      const nextKind: PetAnimationKind = tapCount % 2 === 1 ? "wave" : "happy";
      setPetKind(nextKind);
      actionTimerRef.current = setTimeout(() => setPetKind("idle"), 820);
    }
    return clearActionTimer;
  }, [clearActionTimer, mood, paused, tapCount]);

  useEffect(
    () => () => {
      clearActionTimer();
      cancelAnimation(hop);
      cancelAnimation(sparkle);
    },
    [clearActionTimer, hop, sparkle],
  );

  const handlePress = useCallback(() => {
    if (motion) {
      hop.value = withSequence(
        withTiming(1.12, { duration: 110, easing: Easing.out(Easing.cubic) }),
        withSpring(1, { damping: 9, stiffness: 195 }),
      );
      sparkle.value = 0;
      sparkle.value = withSequence(
        withTiming(1, { duration: 170, easing: Easing.out(Easing.cubic) }),
        withTiming(0, { duration: 640, easing: Easing.out(Easing.cubic) }),
      );
    }
    onTap();
  }, [hop, motion, onTap, sparkle]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: entryOpacity.value * 0.96,
    transform: [
      { translateX: posX.value },
      { translateY: offsetY.value + entryLift.value },
      { rotate: `${tiltDeg.value}deg` },
      { scale: (0.92 + entryOpacity.value * 0.08) * hop.value },
    ],
  }));

  const auraStyle = useAnimatedStyle(() => {
    const pulse = 0.94 + Math.sin(wavePhase.value * 1.1) * 0.08;
    return {
      opacity: 0.72 + Math.sin(wavePhase.value * 1.1) * 0.14,
      transform: [{ scale: pulse }],
    };
  });

  const facingStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: flipScaleX.value }],
  }));

  const sparkleStyle = useAnimatedStyle(() => ({
    opacity: sparkle.value,
    transform: [
      { scale: 0.68 + sparkle.value * 0.56 },
      { rotate: `${sparkle.value * 18}deg` },
    ],
  }));

  const innerSparkleStyle = useAnimatedStyle(() => ({
    opacity: sparkle.value * 0.85,
    transform: [
      { scale: 0.85 + (1 - sparkle.value) * 0.35 },
      { rotate: `${-sparkle.value * 24}deg` },
    ],
  }));

  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          left: 0,
          top,
          zIndex: 6,
        },
        animStyle,
      ]}
    >
      <Pressable
        onPress={handlePress}
        hitSlop={16}
        accessibilityRole="button"
        accessibilityLabel="星海漫游的大肥鱼，轻点听它说话"
        style={({ pressed }) => [
          styles.whaleStage,
          pressed ? styles.whaleStagePressed : null,
        ]}
      >
        <Animated.View pointerEvents="none" style={[styles.whaleAuraWrap, auraStyle]}>
          <Svg width={132} height={106} viewBox="0 0 120 96">
            <Defs>
              <RadialGradient id="whaleStarSeaAura" cx="50%" cy="54%" r="50%">
                <Stop offset="0" stopColor="#7DD3FC" stopOpacity={0.28} />
                <Stop offset="0.45" stopColor="#6366F1" stopOpacity={0.14} />
                <Stop offset="0.78" stopColor="#312E81" stopOpacity={0.05} />
                <Stop offset="1" stopColor="#071022" stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Circle cx="60" cy="52" r="46" fill="url(#whaleStarSeaAura)" />
          </Svg>
        </Animated.View>

        <View pointerEvents="none" style={styles.whaleTrailLayer}>
          {WHALE_TRAIL_SPECS.map((spec) => (
            <WhaleTrailParticle
              key={spec.id}
              spec={spec}
              wavePhase={wavePhase}
              facing={facing}
              speedFactor={speedFactor}
            />
          ))}
        </View>

        <Animated.View
          pointerEvents="none"
          style={[styles.whaleSparkleLayer, sparkleStyle]}
        >
          <Svg width={116} height={116} viewBox="0 0 100 100">
            <Path
              d="M20 20 L21.5 24.5 L26 26 L21.5 27.5 L20 32 L18.5 27.5 L14 26 L18.5 24.5 Z"
              fill="#FDE68A"
            />
            <Path
              d="M82 24 L83.2 27.4 L86.6 28.6 L83.2 29.8 L82 33.2 L80.8 29.8 L77.4 28.6 L80.8 27.4 Z"
              fill="#E0F2FE"
            />
            <Path
              d="M78 78 L79.3 81.5 L82.8 82.8 L79.3 84.1 L78 87.6 L76.7 84.1 L73.2 82.8 L76.7 81.5 Z"
              fill="#FDE68A"
            />
          </Svg>
        </Animated.View>

        <Animated.View
          pointerEvents="none"
          style={[styles.whaleSparkleLayer, innerSparkleStyle]}
        >
          <Svg width={116} height={116} viewBox="0 0 100 100">
            <Path
              d="M22 72 L23 74.8 L25.8 75.8 L23 76.8 L22 79.6 L21 76.8 L18.2 75.8 L21 74.8 Z"
              fill="#BAE6FD"
            />
            <Path
              d="M52 10 L53 12.8 L55.8 13.8 L53 14.8 L52 17.6 L51 14.8 L48.2 13.8 L51 12.8 Z"
              fill="#DDD6FE"
            />
          </Svg>
        </Animated.View>

        <Animated.View
          style={[
            { width: WHALE_SPRITE_W, height: WHALE_SPRITE_H },
            facingStyle,
          ]}
        >
          <PetAnimation
            kind={petKind}
            width={WHALE_SPRITE_W}
            height={WHALE_SPRITE_H}
            active={motion}
          />
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
});

export const WhaleSkyCameo = memo(function WhaleSkyCameo({
  visible,
  w,
  top,
  motion,
  paused,
  mood,
  tapCount,
  moonAvoidLeft,
  onTap,
  trackX,
  trackY,
}: WhaleSkyCameoProps) {
  if (!visible) return null;
  return (
    <WhaleSkyCameoActive
      w={w}
      top={top}
      motion={motion}
      paused={paused}
      mood={mood}
      tapCount={tapCount}
      moonAvoidLeft={moonAvoidLeft}
      onTap={onTap}
      trackX={trackX}
      trackY={trackY}
    />
  );
});

const styles = StyleSheet.create({
  fullLayer: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
  },
  effectsZ: {
    zIndex: 6,
  },
  trailZ: {
    zIndex: 5,
  },
  streakRow: {
    position: "absolute",
    flexDirection: "row",
    alignItems: "center",
  },
  whaleStage: {
    width: WHALE_STAGE_W,
    height: WHALE_STAGE_H,
    alignItems: "center",
    justifyContent: "center",
  },
  whaleStagePressed: {
    opacity: 0.9,
  },
  whaleAuraWrap: {
    position: "absolute",
    width: 132,
    height: 106,
    bottom: -4,
    alignItems: "center",
    justifyContent: "center",
  },
  whaleTrailLayer: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  whaleTrailAnchor: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
  },
  whaleSparkleLayer: {
    position: "absolute",
    width: 116,
    height: 116,
    alignItems: "center",
    justifyContent: "center",
  },
});
