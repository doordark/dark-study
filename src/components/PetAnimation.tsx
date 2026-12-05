import { memo, useEffect, useRef, useState } from "react";
import { View, type ImageSourcePropType } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { AnimatedAtlas } from "./AnimatedAtlas";

export type PetAnimationKind =
  | "idle"
  | "happy"
  | "wave"
  | "sleep"
  | "dance"
  | "dance_idol"
  | "dance_wiggle"
  | "dance_waltz"
  | "spin"
  | "eat"
  | "drink"
  | "study"
  | "hurt"
  | "walk"
  | "peek"
  | "dangle"
  | "cuddle"
  | "heart"
  | "pout"
  | "play_tail"
  | "stretch";

export const PET_DANCE_VARIANTS = [
  "dance_idol",
  "dance_wiggle",
  "dance_waltz",
] as const satisfies readonly PetAnimationKind[];

export function pickNextDanceKind(prev?: PetAnimationKind | null): PetAnimationKind {
  const pool = prev ? PET_DANCE_VARIANTS.filter((k) => k !== prev) : PET_DANCE_VARIANTS;
  return pool[Math.floor(Math.random() * pool.length)];
}

const IDLE_SHEET = require("../../assets/whale/pet-idle-v3.png");
const WALK_SHEET = require("../../assets/whale/pet-walk-v3.png");
const GREET_SHEET = require("../../assets/whale/pet-greet-v3.png");
const CARE_SHEET = require("../../assets/whale/pet-care-v3.png");
const REST_SHEET = require("../../assets/whale/pet-rest-v3.png");
const DANCE_IDOL_SHEET = require("../../assets/whale/pet-danceidol-v3.png");
const DANCE_WIGGLE_SHEET = require("../../assets/whale/pet-dancewiggle-v3.png");
const DANCE_WALTZ_SHEET = require("../../assets/whale/pet-dancewaltz-v3.png");
const SPIN_SHEET = require("../../assets/whale/pet-spin-v3.png");
const EMOTE_SHEET = require("../../assets/whale/pet-emote-v3.png");
const CHILL_SHEET = require("../../assets/whale/pet-chill-v3.png");

const row = (offset: number, count: number) => Array.from({ length: count }, (_, i) => offset + i);
const FPS_24_MS = 42;

type Motion = {
  source: ImageSourcePropType;
  columns: number;
  rows: number;
  frames: number[];
  holds?: number[];
  frameDuration: number;
  loop?: boolean;
  loopFrom?: number;
  loopTo?: number;
};

export const PET_MOTION: Record<PetAnimationKind, Motion> = {
  idle: {
    source: IDLE_SHEET,
    columns: 8,
    rows: 4,
    frames: row(0, 32),
    frameDuration: FPS_24_MS,
    loop: true,
  },
  walk: {
    source: WALK_SHEET,
    columns: 8,
    rows: 6,
    frames: row(0, 24),
    frameDuration: FPS_24_MS,
    loop: true,
  },
  dangle: {
    source: WALK_SHEET,
    columns: 8,
    rows: 6,
    frames: row(24, 24),
    frameDuration: FPS_24_MS,
    loop: true,
  },
  wave: {
    source: GREET_SHEET,
    columns: 8,
    rows: 6,
    frames: row(0, 24),
    frameDuration: FPS_24_MS,
    loop: false,
  },
  happy: {
    source: GREET_SHEET,
    columns: 8,
    rows: 6,
    frames: row(24, 24),
    frameDuration: FPS_24_MS,
    loop: false,
  },
  eat: {
    source: CARE_SHEET,
    columns: 8,
    rows: 8,
    frames: row(0, 32),
    frameDuration: FPS_24_MS,
    loop: false,
  },
  drink: {
    source: CARE_SHEET,
    columns: 8,
    rows: 8,
    frames: row(32, 32),
    frameDuration: FPS_24_MS,
    loop: false,
  },
  sleep: {
    source: REST_SHEET,
    columns: 8,
    rows: 9,
    frames: row(0, 40),
    frameDuration: FPS_24_MS,
    loop: true,
    loopFrom: 10,
    loopTo: 29,
  },
  study: {
    source: REST_SHEET,
    columns: 8,
    rows: 9,
    frames: row(40, 32),
    frameDuration: FPS_24_MS,
    loop: true,
    loopFrom: 6,
    loopTo: 25,
  },
  dance: {
    source: DANCE_IDOL_SHEET,
    columns: 9,
    rows: 4,
    frames: row(0, 36),
    frameDuration: FPS_24_MS,
    loop: true,
  },
  dance_idol: {
    source: DANCE_IDOL_SHEET,
    columns: 9,
    rows: 4,
    frames: row(0, 36),
    frameDuration: FPS_24_MS,
    loop: true,
  },
  dance_wiggle: {
    source: DANCE_WIGGLE_SHEET,
    columns: 9,
    rows: 4,
    frames: row(0, 36),
    frameDuration: FPS_24_MS,
    loop: true,
  },
  dance_waltz: {
    source: DANCE_WALTZ_SHEET,
    columns: 9,
    rows: 4,
    frames: row(0, 36),
    frameDuration: FPS_24_MS,
    loop: true,
  },
  spin: {
    source: SPIN_SHEET,
    columns: 8,
    rows: 6,
    frames: row(0, 24),
    frameDuration: FPS_24_MS,
    loop: false,
  },
  hurt: {
    source: SPIN_SHEET,
    columns: 8,
    rows: 6,
    frames: row(24, 24),
    frameDuration: FPS_24_MS,
    loop: false,
  },
  cuddle: {
    source: EMOTE_SHEET,
    columns: 8,
    rows: 9,
    frames: row(0, 24),
    frameDuration: FPS_24_MS,
    loop: false,
  },
  heart: {
    source: EMOTE_SHEET,
    columns: 8,
    rows: 9,
    frames: row(24, 24),
    frameDuration: FPS_24_MS,
    loop: false,
  },
  pout: {
    source: EMOTE_SHEET,
    columns: 8,
    rows: 9,
    frames: row(48, 24),
    frameDuration: FPS_24_MS,
    loop: false,
  },
  peek: {
    source: CHILL_SHEET,
    columns: 11,
    rows: 8,
    frames: row(0, 32),
    frameDuration: FPS_24_MS,
    loop: true,
    loopFrom: 6,
    loopTo: 25,
  },
  play_tail: {
    source: CHILL_SHEET,
    columns: 11,
    rows: 8,
    frames: row(32, 32),
    frameDuration: FPS_24_MS,
    loop: false,
  },
  stretch: {
    source: CHILL_SHEET,
    columns: 11,
    rows: 8,
    frames: row(64, 24),
    frameDuration: FPS_24_MS,
    loop: false,
  },
};

const PET_OUTRO_MOTION: Partial<Record<PetAnimationKind, Motion>> = {
  sleep: {
    source: REST_SHEET,
    columns: 8,
    rows: 9,
    frames: row(30, 10),
    frameDuration: FPS_24_MS,
    loop: false,
  },
  study: {
    source: REST_SHEET,
    columns: 8,
    rows: 9,
    frames: row(66, 6),
    frameDuration: FPS_24_MS,
    loop: false,
  },
  peek: {
    source: CHILL_SHEET,
    columns: 11,
    rows: 8,
    frames: row(26, 6),
    frameDuration: FPS_24_MS,
    loop: false,
  },
};

export function getPetMotionDurationMs(kind: PetAnimationKind): number {
  const m = PET_MOTION[kind];
  if (m.holds && m.holds.length === m.frames.length) {
    return m.holds.reduce((sum, h) => sum + h, 0);
  }
  return m.frames.length * m.frameDuration;
}

const CROSSFADE_MS = 85;

export const PetAnimation = memo(function PetAnimation({
  kind,
  width,
  height,
  active = true,
}: {
  kind: PetAnimationKind;
  width: number;
  height: number;
  active?: boolean;
}) {
  const reduced = useReducedMotion();
  const prevKindRef = useRef<PetAnimationKind>(kind);
  const seqRef = useRef(0);
  const [outro, setOutro] = useState<{ key: number; motion: Motion } | null>(null);
  const [ghost, setGhost] = useState<{ key: number; motion: Motion } | null>(null);
  const ghostOpacity = useSharedValue(0);

  useEffect(() => {
    const prev = prevKindRef.current;
    if (prev === kind) return;
    prevKindRef.current = kind;

    if (reduced || !active) {
      setOutro(null);
      setGhost(null);
      ghostOpacity.value = 0;
      return;
    }

    const outroMotion = kind === "idle" ? PET_OUTRO_MOTION[prev] : undefined;
    if (outroMotion) {
      seqRef.current += 1;
      const outroMs = outroMotion.frames.length * outroMotion.frameDuration;
      const prevMotion = PET_MOTION[prev];
      const loopBridge = prevMotion.frames[prevMotion.loopFrom ?? 0];
      setGhost({
        key: seqRef.current,
        motion: {
          ...prevMotion,
          frames: [loopBridge],
          holds: undefined,
          loop: false,
          loopFrom: undefined,
          loopTo: undefined,
        },
      });
      cancelAnimation(ghostOpacity);
      ghostOpacity.value = 0.58;
      ghostOpacity.value = withTiming(0, {
        duration: CROSSFADE_MS,
        easing: Easing.out(Easing.quad),
      });
      setOutro({ key: seqRef.current, motion: outroMotion });
      const ghostTimer = setTimeout(() => setGhost(null), CROSSFADE_MS + 18);
      const outroTimer = setTimeout(() => setOutro(null), outroMs + 16);
      return () => {
        clearTimeout(ghostTimer);
        clearTimeout(outroTimer);
      };
    }

    setOutro(null);
    seqRef.current += 1;
    const prevMotion = PET_MOTION[prev];
    const bridgeFrame =
      kind === "idle" && !prevMotion.loop
        ? prevMotion.frames[prevMotion.frames.length - 1]
        : prevMotion.loopFrom !== undefined
          ? prevMotion.frames[prevMotion.loopFrom]
          : prevMotion.frames[0];
    setGhost({
      key: seqRef.current,
      motion: {
        ...prevMotion,
        frames: [bridgeFrame],
        holds: undefined,
        loop: false,
        loopFrom: undefined,
        loopTo: undefined,
      },
    });
    cancelAnimation(ghostOpacity);
    ghostOpacity.value = 0.62;
    ghostOpacity.value = withTiming(0, {
      duration: CROSSFADE_MS,
      easing: Easing.out(Easing.quad),
    });
    const timer = setTimeout(() => setGhost(null), CROSSFADE_MS + 18);
    return () => clearTimeout(timer);
  }, [kind, active, reduced, ghostOpacity]);

  const ghostStyle = useAnimatedStyle(() => ({
    opacity: ghostOpacity.value,
  }));

  const activeMotion = outro ? outro.motion : PET_MOTION[kind];

  return (
    <View pointerEvents="none" style={{ width, height }}>
      <AnimatedAtlas {...activeMotion} width={width} height={height} active={active} />
      {ghost ? (
        <Animated.View
          key={ghost.key}
          pointerEvents="none"
          style={[{ position: "absolute", left: 0, top: 0, width, height }, ghostStyle]}
        >
          <AnimatedAtlas {...ghost.motion} width={width} height={height} active={false} />
        </Animated.View>
      ) : null}
    </View>
  );
});
