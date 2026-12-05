/* eslint-disable react-hooks/immutability --
   Reanimated 共享值（fade/flightClock/travel/pureAnim/dragCoords/dragActive 等）
   本质是跨渲染、跨线程可变的容器，在 effect 与回调中赋值是官方标准用法，React 编译器的不可变假设不适用 */

import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, Image, Pressable, Text, View, useWindowDimensions } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Defs, G, Path, RadialGradient, Stop } from "react-native-svg";

import {
  FireflySwarm,
  MeteorShower,
  StarDragTrail,
  WhaleSkyCameo,
} from "@/components/nightSky/NightSkyEffects";
import {
  ARRIVAL_MS,
  DEPARTURE_MS,
  OWL_BRANCH,
  Owl,
  OwlFlight,
  type OwlStage,
} from "@/components/nightSky/NightSkyOwl";
import {
  AuroraVeil,
  Burst,
  CollectStar,
  ConstellationReveal,
  FireflyDot,
  HarpStarNode,
  INITIAL_DRAG_COORDS,
  Moon,
  NightMotion,
  ShootingStar,
  SkyPanCanvas,
  SkyTapRipple,
  Twinkle,
  WishMeteor,
} from "@/components/nightSky/NightSkyPrimitives";
import { nightSkyStyles } from "@/components/nightSky/NightSkyStyles";
import { WhaleSkyBubble } from "@/components/nightSky/WhaleSkyBubble";
import { useNightSkyState } from "@/components/nightSky/useNightSkyState";
import { rgba, shiftColorTone } from "@/theme/hct";
import { usePrismTheme } from "@/theme/PrismThemeProvider";
import { SCENE_FADE } from "@/theme/sceneMotion";
import { useAnimationActive } from "@/hooks/useAnimationActive";
import { playSfx, playStarScaleNote, risingRate } from "@/services/soundEffects";
import { useSettings } from "@/store/useSettings";
import { beginFarmHandoff, cancelFarmHandoff, finishFarmHandoff } from "@/utils/farmHandoff";
import { successHaptic, tapHaptic, thumpHaptic } from "@/utils/haptics";
import { glassModeToRenderQuality } from "@/utils/renderQuality";
import {
  DEFAULT_NIGHT_CHRONICLE,
  TOTAL_STARS,
  writeStarDewBlessing,
  type MoonPhaseInfo,
} from "@/utils/nightSkyData";

/* -------------------------------------------------------------------------- */
/*  重型次级界域与低频浮层懒加载（未激活时不加载模块、不解码额外 WebP 贴图）   */
/* -------------------------------------------------------------------------- */

const BloodMoonRealm = lazy(() =>
  import("@/components/nightSky/BloodMoonRealm").then((m) => ({ default: m.BloodMoonRealm })),
);
const NightSkyMessage = lazy(() =>
  import("@/components/NightSkyMessage").then((m) => ({ default: m.NightSkyMessage })),
);
const StarAtlasModal = lazy(() =>
  import("@/components/nightSky/NightSkyOverlays").then((m) => ({ default: m.StarAtlasModal })),
);
const WishComposerModal = lazy(() =>
  import("@/components/nightSky/NightSkyOverlays").then((m) => ({ default: m.WishComposerModal })),
);

/* -------------------------------------------------------------------------- */
/*  主星空彩蛋组件                                                             */
/* -------------------------------------------------------------------------- */

export const BLOOD_MOON_ENTRY_LOCK_MS = 3000;
export type BloodMoonPhase = "idle" | "entering" | "active" | "exiting";

export interface NightSkyProps {
  onClose: () => void;
  /** 夜空最深处的那条小径 */
  onEnterFarm?: (handoff: string) => void;
  /** 课表里的课程名：会去重轮播变成流星尾巴上的小标签 */
  courseNames?: string[];
  /** 今日真实课程节数：用于猫头鹰语境共情与夜空暖心提示 */
  todayCourseCount?: number;
}

export function NightSky({
  onClose,
  onEnterFarm,
  courseNames = [],
  todayCourseCount,
}: NightSkyProps) {
  const { width: w, height: h } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { isDark, colorScheme } = usePrismTheme();
  const nightAccent = isDark ? colorScheme.primary : shiftColorTone(colorScheme.primary, 35);
  const liquidGlassMode = useSettings((s) => s.liquidGlassMode);
  const qualityMode = glassModeToRenderQuality(liquidGlassMode);

  const [bloodMoonPhase, setBloodMoonPhase] = useState<BloodMoonPhase>("idle");
  const [farmHandoffActive, setFarmHandoffActive] = useState(false);

  const awake = useAnimationActive();
  const reduceMotion = useReducedMotion();
  const bloodMoon = bloodMoonPhase !== "idle";
  const bloodMoonRealmMounted = bloodMoonPhase === "active" || bloodMoonPhase === "exiting";
  const allowRichDecor = !reduceMotion && qualityMode !== "smooth";
  const allowFullDecor = !reduceMotion && qualityMode === "beautiful";
  const motionEnabled = awake && !reduceMotion && bloodMoonPhase === "idle";
  const bloodMoonMotionEnabled = awake && !reduceMotion && !farmHandoffActive;

  const sky = useNightSkyState({
    w, h, insetTop: insets.top, insetBottom: insets.bottom, qualityMode,
    courseNames, todayCourseCount, motionEnabled: motionEnabled && !farmHandoffActive,
    reduceMotion, allowRichDecor, allowFullDecor,
  });

  const {
    compact, stablePanelHeight, chronicle, constellationRun, pickOrder, closing,
    isClosing, markClosing, moonInfo, owlLanded, setOwlLanded, followingOwl,
    setFollowingOwl, setOwlBounceToken, setOwlHint, pureMode, setPureMode,
    atlasOpen, setAtlasOpen, wishOpen, setWishOpen, activeConstellation,
    picked, lit, done, celestial, owlLines, owlTapsNeeded, showOwlHint,
    showSkyBanner, unlockBadge, markOwlPathUnlocked, recordMoonTapAndCheckBloodMoon,
    resetMoonTaps,
  } = sky;

  const flightClock = useSharedValue(0);
  const fade = useSharedValue(0);
  const pureAnim = useSharedValue(0);
  const dragCoords = useSharedValue<number[]>(INITIAL_DRAG_COORDS);
  const dragActive = useSharedValue(0);
  const whaleTrackX = useSharedValue(w * 0.3);
  const whaleTrackY = useSharedValue(insets.top + (compact ? 186 : 204));
  const bloodMoonShakeX = useSharedValue(0);
  const bloodMoonShakeY = useSharedValue(0);
  const bloodMoonShock = useSharedValue(0);
  const bloodMoonSweep = useSharedValue(0);
  const bloodMoonVeil = useSharedValue(0);

  const owlTaps = useRef(0);
  const bloodMoonEnteredAtRef = useRef<number>(0);
  const bloodMoonPhaseRef = useRef<BloodMoonPhase>("idle");
  const bloodMoonTransitionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bloodMoonHapticTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const constellationTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const farmHandoffId = useRef<string | null>(null);
  const farmBlessingWrite = useRef<Promise<void> | undefined>(undefined);

  const allowDragTrail = allowRichDecor && !done;

  useEffect(() => () => {
    if (farmHandoffId.current !== null) cancelFarmHandoff(farmHandoffId.current);
    if (constellationTimer.current) clearTimeout(constellationTimer.current);
    if (bloodMoonTransitionTimer.current) clearTimeout(bloodMoonTransitionTimer.current);
    if (bloodMoonHapticTimer.current) clearTimeout(bloodMoonHapticTimer.current);
  }, []);

  // 集齐七星：触发胜利触感与高音 Do' 星座和弦收束
  useEffect(() => {
    if (!done) return;
    successHaptic();
    constellationTimer.current = setTimeout(() => {
      if (!isClosing()) {
        playSfx("star_constellation", { volume: 0.76, ignoreCooldown: true });
      }
    }, 220);
    return () => {
      if (constellationTimer.current) {
        clearTimeout(constellationTimer.current);
        constellationTimer.current = null;
      }
    };
  }, [done, isClosing]);

  const owlStage: OwlStage = followingOwl
    ? "leaving"
    : !done && !owlLanded
      ? "waiting"
      : owlLanded || reduceMotion
        ? "perched"
        : "arriving";

  const landOwl = useCallback(() => setOwlLanded(true), [setOwlLanded]);

  useEffect(() => {
    if (!done || owlLanded || reduceMotion || isClosing()) return;
    flightClock.value = 0;
    flightClock.value = withDelay(
      340,
      withTiming(ARRIVAL_MS, { duration: ARRIVAL_MS, easing: Easing.linear }, (finished) => {
        if (finished) runOnJS(landOwl)();
      }),
    );
    return () => cancelAnimation(flightClock);
  }, [done, flightClock, isClosing, landOwl, owlLanded, reduceMotion]);

  useEffect(() => {
    if (reduceMotion) {
      pureAnim.value = pureMode ? 1 : 0;
      return;
    }
    pureAnim.value = withTiming(pureMode ? 1 : 0, { duration: 320, easing: Easing.out(Easing.cubic) });
    return () => cancelAnimation(pureAnim);
  }, [pureAnim, pureMode, reduceMotion]);

  const dismissWhaleBubble = sky.dismissWhaleBubble;
  useEffect(() => {
    if (pureMode) {
      dismissWhaleBubble();
    }
  }, [dismissWhaleBubble, pureMode]);

  useEffect(() => {
    if (done || !allowRichDecor) {
      dragActive.value = 0;
      dragCoords.value = INITIAL_DRAG_COORDS;
    }
  }, [allowRichDecor, done, dragActive, dragCoords]);

  useEffect(() => () => {
    cancelAnimation(flightClock);
    cancelAnimation(pureAnim);
    cancelAnimation(dragActive);
    cancelAnimation(dragCoords);
    cancelAnimation(bloodMoonShakeX);
    cancelAnimation(bloodMoonShakeY);
    cancelAnimation(bloodMoonShock);
    cancelAnimation(bloodMoonSweep);
    cancelAnimation(bloodMoonVeil);
  }, [
    bloodMoonShakeX, bloodMoonShakeY, bloodMoonShock, bloodMoonSweep, bloodMoonVeil,
    dragActive, dragCoords, flightClock, pureAnim,
  ]);

  const fadeStyle = useAnimatedStyle(() => ({ opacity: fade.value }));
  const sceneStyle = useAnimatedStyle(() => ({
    transform: [
      { scale: reduceMotion ? 1 : 1.045 - fade.value * 0.045 },
      { translateX: bloodMoonShakeX.value },
      { translateY: bloodMoonShakeY.value },
    ],
  }));
  const skyShakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: bloodMoonShakeX.value }, { translateY: bloodMoonShakeY.value }],
  }));
  const bloodShockStyle = useAnimatedStyle(() => ({
    opacity: bloodMoonShock.value > 0 ? (1 - bloodMoonShock.value) * 0.85 : 0,
    transform: [{ scale: 0.25 + bloodMoonShock.value * 7.8 }],
  }));
  const bloodSweepStyle = useAnimatedStyle(() => ({
    opacity: bloodMoonSweep.value > 0 && bloodMoonSweep.value < 1
      ? Math.sin(bloodMoonSweep.value * Math.PI) * 0.85 : 0,
    transform: [
      { translateX: (1 - bloodMoonSweep.value) * 260 - 130 },
      { translateY: bloodMoonSweep.value * 140 - 40 },
      { scale: 0.9 + bloodMoonSweep.value * 1.4 },
    ],
  }));
  const bloodVeilStyle = useAnimatedStyle(() => ({ opacity: bloodMoonVeil.value }));
  const mistStyle = useAnimatedStyle(() => {
    const enterOpacity = Math.max(0, (fade.value - 0.2) / 0.8);
    return {
      opacity: enterOpacity * (1 - pureAnim.value),
    };
  });
  const panelStyle = useAnimatedStyle(() => {
    const enterOpacity = Math.max(0, (fade.value - 0.2) / 0.8);
    const pureVisible = 1 - pureAnim.value;
    return {
      opacity: enterOpacity * pureVisible,
      transform: [
        {
          translateY: reduceMotion
            ? pureAnim.value * 420
            : (1 - fade.value) * 32 + pureAnim.value * (stablePanelHeight + 80),
        },
      ],
    };
  });

  useEffect(() => {
    if (isClosing()) return;
    fade.value = withTiming(1, { duration: reduceMotion ? 180 : 760, easing: Easing.out(Easing.cubic) });
    return () => cancelAnimation(fade);
  }, [fade, isClosing, reduceMotion]);

  const close = useCallback(() => {
    if (!markClosing()) return;
    cancelAnimation(flightClock);
    fade.value = withTiming(
      0,
      reduceMotion ? { ...SCENE_FADE, duration: 150 } : SCENE_FADE,
      (finished) => { if (finished) runOnJS(onClose)(); },
    );
  }, [fade, flightClock, markClosing, onClose, reduceMotion]);

  const handleRequestExitBloodMoon = useCallback(() => {
    if (isClosing() || bloodMoonPhaseRef.current !== "active") return;
    bloodMoonPhaseRef.current = "exiting";
    setBloodMoonPhase("exiting");
    tapHaptic();
    playSfx("horror_banish", { volume: 0.72, ignoreCooldown: true });
  }, [isClosing]);

  const handleBloodMoonExited = useCallback(() => {
    bloodMoonPhaseRef.current = "idle";
    setBloodMoonPhase("idle");
    resetMoonTaps();
    playStarScaleNote(4, { volume: 0.48 });
    showSkyBanner("银月复明，清辉重回夜空。", 2600);
    if (owlStage === "perched") {
      showOwlHint("银月回来啦，晚风也跟着温柔下来了。", 2800);
    }
  }, [owlStage, resetMoonTaps, showOwlHint, showSkyBanner]);

  useFocusEffect(useCallback(() => {
    // If the farm is dismissed before it paints, the sky is still the visible surface.
    const id = farmHandoffId.current;
    if (id === null) return;
    fade.value = withTiming(
      0,
      reduceMotion ? { duration: 0 } : SCENE_FADE,
      (finished) => { if (finished) runOnJS(finishFarmHandoff)(id); },
    );
    return () => cancelAnimation(fade);
  }, [fade, reduceMotion]));

  useFocusEffect(useCallback(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (bloodMoonPhaseRef.current === "entering" || bloodMoonPhaseRef.current === "exiting") return true;
      if (bloodMoonPhaseRef.current === "active") {
        if (Date.now() - bloodMoonEnteredAtRef.current < BLOOD_MOON_ENTRY_LOCK_MS) return true;
        handleRequestExitBloodMoon();
        return true;
      }
      if (atlasOpen) { setAtlasOpen(false); return true; }
      if (wishOpen) { setWishOpen(false); return true; }
      if (pureMode) { setPureMode(false); return true; }
      close();
      return true;
    });
    return () => subscription.remove();
  }, [atlasOpen, close, handleRequestExitBloodMoon, pureMode, setAtlasOpen, setPureMode, setWishOpen, wishOpen]));

  useEffect(() => {
    if (!farmHandoffActive || !onEnterFarm || farmHandoffId.current !== null) return;
    // Keep the sky moving underneath while the farm prepares its first frame.
    const frame = requestAnimationFrame(() => {
      const id = beginFarmHandoff(onClose, farmBlessingWrite.current);
      farmHandoffId.current = id;
      onEnterFarm(id);
    });
    return () => cancelAnimationFrame(frame);
  }, [farmHandoffActive, onClose, onEnterFarm]);

  const enterFarm = useCallback(() => {
    if (!onEnterFarm) { close(); return; }
    if (!markClosing()) return;
    setOwlHint("");
    setFollowingOwl(true);
    if (done) farmBlessingWrite.current = writeStarDewBlessing(activeConstellation);
    markOwlPathUnlocked();
    if (!reduceMotion) {
      flightClock.value = 0;
      flightClock.value = withTiming(DEPARTURE_MS, { duration: DEPARTURE_MS, easing: Easing.linear });
    }
    setFarmHandoffActive(true);
  }, [activeConstellation, close, done, flightClock, markClosing, markOwlPathUnlocked, onEnterFarm, reduceMotion, setFollowingOwl, setOwlHint]);

  const handleMoonInspect = useCallback((info: MoonPhaseInfo) => {
    if (isClosing()) return;
    const now = Date.now();
    if (bloodMoonPhaseRef.current !== "idle" || now - bloodMoonEnteredAtRef.current < BLOOD_MOON_ENTRY_LOCK_MS) return;

    if (recordMoonTapAndCheckBloodMoon(info, now)) {
      bloodMoonEnteredAtRef.current = now;
      bloodMoonPhaseRef.current = "entering";
      setBloodMoonPhase("entering");
      unlockBadge("blood-moon");
      thumpHaptic();
      playSfx("horror_appear", { volume: 0.78, ignoreCooldown: true });
      if (bloodMoonHapticTimer.current) clearTimeout(bloodMoonHapticTimer.current);
      bloodMoonHapticTimer.current = setTimeout(() => {
        if (bloodMoonPhaseRef.current === "entering") thumpHaptic();
      }, 480);

      const transitionMs = reduceMotion ? 260 : 1500;
      if (!reduceMotion) {
        bloodMoonShakeX.value = withSequence(
          withTiming(-6, { duration: 55 }), withTiming(6, { duration: 60 }),
          withTiming(-5, { duration: 60 }), withTiming(4, { duration: 60 }),
          withTiming(-3, { duration: 70 }), withTiming(2, { duration: 75 }),
          withTiming(0, { duration: 120 }),
        );
        bloodMoonShakeY.value = withSequence(
          withTiming(4, { duration: 55 }), withTiming(-5, { duration: 60 }),
          withTiming(4, { duration: 60 }), withTiming(-3, { duration: 60 }),
          withTiming(2, { duration: 75 }), withTiming(0, { duration: 120 }),
        );
        bloodMoonShock.value = 0;
        bloodMoonShock.value = withTiming(1, { duration: 1120, easing: Easing.out(Easing.cubic) });
        bloodMoonSweep.value = 0;
        bloodMoonSweep.value = withTiming(1, { duration: 1050, easing: Easing.inOut(Easing.cubic) });
        bloodMoonVeil.value = 0;
        bloodMoonVeil.value = withSequence(
          withTiming(0.48, { duration: 160 }), withTiming(0.14, { duration: 180 }),
          withTiming(0.76, { duration: 170 }), withTiming(0.32, { duration: 220 }),
          withTiming(0.52, { duration: 680, easing: Easing.inOut(Easing.cubic) }),
        );
      } else {
        bloodMoonVeil.value = 0.32;
      }

      if (bloodMoonTransitionTimer.current) clearTimeout(bloodMoonTransitionTimer.current);
      bloodMoonTransitionTimer.current = setTimeout(() => {
        bloodMoonTransitionTimer.current = null;
        if (isClosing()) return;
        bloodMoonPhaseRef.current = "active";
        setBloodMoonPhase("active");
        bloodMoonShakeX.value = 0;
        bloodMoonShakeY.value = 0;
        bloodMoonShock.value = 0;
        bloodMoonSweep.value = 0;
        bloodMoonVeil.value = withTiming(0, { duration: 220, easing: Easing.out(Easing.cubic) });
      }, transitionMs);
      return;
    }

    tapHaptic();
    playStarScaleNote(4, { volume: 0.48 });
  }, [
    bloodMoonShakeX, bloodMoonShakeY, bloodMoonShock, bloodMoonSweep, bloodMoonVeil,
    isClosing, recordMoonTapAndCheckBloodMoon, reduceMotion, unlockBadge,
  ]);

  const handleOwlTap = useCallback(() => {
    setOwlBounceToken((prev) => prev + 1);
    const n = owlTaps.current + 1;
    owlTaps.current = n;
    if (n >= owlTapsNeeded) {
      thumpHaptic();
      playSfx("owl_hoot", { volume: 0.74, ignoreCooldown: true });
      enterFarm();
      return;
    }
    tapHaptic();
    playSfx("owl_hoot", { rate: risingRate(n - 1, 0.05, 0.96), volume: 0.68 });
    showOwlHint(owlLines[n - 1] ?? "", 3400);
  }, [enterFarm, owlLines, owlTapsNeeded, setOwlBounceToken, showOwlHint]);

  return (
    <NightMotion.Provider value={motionEnabled}>
      <Animated.View accessibilityViewIsModal style={[nightSkyStyles.rootOverlay, fadeStyle]}>
        <StatusBar style="light" />
        <LinearGradient
          colors={["#03060F", "#071022", "#0E1A33"]}
          start={{ x: 0.2, y: 0 }}
          end={{ x: 0.85, y: 1 }}
          style={nightSkyStyles.fill}
        />

          <Animated.View
            pointerEvents={bloodMoon || farmHandoffActive ? "none" : "auto"}
            accessibilityElementsHidden={bloodMoon || farmHandoffActive}
            importantForAccessibility={bloodMoon || farmHandoffActive ? "no-hide-descendants" : "auto"}
            style={[nightSkyStyles.fill, skyShakeStyle]}
          >
            <Animated.Image
              pointerEvents="none"
              source={require("../../assets/images/night-forest-v2.webp")}
              resizeMode="cover"
              fadeDuration={0}
              style={[nightSkyStyles.absolute, { width: w, height: h, opacity: 0.7 }, sceneStyle]}
            />
            <LinearGradient
              pointerEvents="none"
              colors={["rgba(3,6,15,0.12)", "transparent", "rgba(3,6,15,0.7)"]}
              style={[nightSkyStyles.absolute, { width: w, height: h }]}
            />
            {bloodMoon ? <View pointerEvents="none" style={nightSkyStyles.bloodMoonTint} /> : null}
            {allowRichDecor ? (
              <AuroraVeil
                w={w} h={h} rich={allowFullDecor}
                auroraPrimary={celestial.auroraPrimary}
                auroraSecondary={celestial.auroraSecondary}
              />
            ) : null}

            <View
              pointerEvents="none"
              style={{
                position: "absolute", bottom: -180, left: -60,
                width: w * 0.95, height: w * 0.95, borderRadius: w,
                backgroundColor: "rgba(56,189,248,0.06)",
              }}
            />

            <Svg pointerEvents="none" width={w} height={h} style={nightSkyStyles.absolute}>
              {sky.staticDots.map((dot) => {
                const cx = dot.x * w;
                const cy = dot.y * h;
                const baseOpacity = 0.2 + (dot.id % 5) * 0.11;
                return dot.cross ? (
                  <G key={dot.id} opacity={Math.min(0.85, baseOpacity + 0.18)}>
                    <Path
                      d={`M${cx - dot.r * 3.2} ${cy} L${cx + dot.r * 3.2} ${cy} M${cx} ${cy - dot.r * 3.2} L${cx} ${cy + dot.r * 3.2}`}
                      stroke={dot.color} strokeWidth={0.7} strokeLinecap="round"
                    />
                    <Circle cx={cx} cy={cy} r={dot.r * 0.9} fill="#FFFFFF" />
                  </G>
                ) : (
                  <Circle key={dot.id} cx={cx} cy={cy} r={dot.r} fill={dot.color} opacity={baseOpacity} />
                );
              })}
            </Svg>

            {sky.twinkleDots.map((d) => (
              <Twinkle key={d.id} x={d.x} y={d.y} r={d.r} delay={d.delay} dur={d.dur} color={d.color} />
            ))}
            {sky.activeFireflies.map((f) => (
              <FireflyDot
                key={f.id} x={f.x} y={f.y} size={f.size}
                dx={f.dx} dy={f.dy} delay={f.delay} dur={f.dur} w={w} h={h}
              />
            ))}
            {sky.ripples.map((r) => <SkyTapRipple key={r.id} x={r.x} y={r.y} />)}

            <SkyPanCanvas
              constellationKey={`${activeConstellation.id}-${constellationRun}`}
              done={done}
              disabled={closing || atlasOpen || wishOpen || bloodMoon}
              allowDragTrail={allowDragTrail}
              constellationPoints={sky.constellationPoints}
              pickOrder={pickOrder}
              dragCoords={dragCoords}
              dragActive={dragActive}
              onCollectStar={sky.handleCollectStar}
              onSkyPress={sky.handleSkyPress}
              onSkyLongPress={sky.openWishComposer}
            >
              <Svg pointerEvents="none" width={w} height={h} style={nightSkyStyles.absolute}>
                {!done && sky.pickedTrailPoints.length > 1 ? (
                  <Path
                    d={sky.pickedTrailPoints.map((s, i) => `${i ? "L" : "M"}${s.x * w} ${sky.starY(s.y)}`).join(" ")}
                    stroke="rgba(226, 232, 240, 0.34)" strokeWidth="1.1" strokeDasharray="3 6" fill="none"
                  />
                ) : null}
                {!done
                  ? sky.pickedTrailPoints.map((s, idx) => (
                      <Circle key={`trail-${idx}`} cx={s.x * w} cy={sky.starY(s.y)} r="2.6" fill="#FFF3D1" />
                    ))
                  : null}
              </Svg>
              {activeConstellation.spots.map((s, i) => (
                <CollectStar
                  key={`${activeConstellation.id}-${constellationRun}-${i}`}
                  spotIndex={i} x={s.x} y={sky.starY(s.y) / h} s={s.s} w={w} h={h}
                  collected={picked[i]} onCollect={sky.handleCollectStar}
                />
              ))}
            </SkyPanCanvas>

            {allowDragTrail ? <StarDragTrail coords={dragCoords} active={dragActive} /> : null}
            {Array.from({ length: sky.meteorLaneCount }, (_, i) => (
              <ShootingStar
                key={`meteor-lane-${i}`} w={w} laneIndex={i}
                baseTop={insets.top + 118 + i * 94}
                coursePool={sky.coursePool} onPop={sky.handlePopCourseMeteor}
              />
            ))}
            {sky.wishMeteorVisible ? <WishMeteor token={sky.wishToken} w={w} top={insets.top + 92} /> : null}
            {sky.showerActive && allowRichDecor ? (
              <MeteorShower key={sky.showerToken} w={w} insetTop={insets.top} reduced={!allowRichDecor} />
            ) : null}
            {sky.swarmActive && allowRichDecor ? (
              <FireflySwarm key={sky.swarmToken} w={w} h={h} reduced={!allowRichDecor} />
            ) : null}
            {sky.showWhaleCameo ? (
              <WhaleSkyCameo
                visible={sky.showWhaleCameo}
                w={w}
                top={insets.top + (compact ? 94 : 110)}
                motion={motionEnabled}
                paused={sky.whaleBubbleVisible && !pureMode}
                mood={sky.whaleBubble?.mood}
                tapCount={sky.whaleBubble?.tapCount ?? 0}
                moonAvoidLeft={w - sky.moonRight - sky.moonSize - 16}
                onTap={sky.handleWhaleTap}
                trackX={whaleTrackX}
                trackY={whaleTrackY}
              />
            ) : null}

            <Moon
              lit={lit} top={sky.moonTop} right={sky.moonRight} size={sky.moonSize}
              phaseInfo={moonInfo} bloodMoon={bloodMoon} locked={bloodMoon}
              onInspect={handleMoonInspect}
            />

            {sky.moonCard ? (
              <View
                pointerEvents="none"
                style={[
                  nightSkyStyles.moonCard,
                  {
                    top: sky.moonTop + 8,
                    right: sky.moonRight + sky.moonSize + 12,
                    maxWidth: Math.max(140, w - sky.moonRight - sky.moonSize - 36),
                  },
                ]}
              >
                <Text style={nightSkyStyles.moonCardTitle}>
                  {sky.moonCard.name}
                </Text>
                <Text style={nightSkyStyles.moonCardNote}>{sky.moonCard.note}</Text>
              </View>
            ) : null}

            <View style={[nightSkyStyles.headerWrap, { top: insets.top + 14, maxWidth: sky.headerMaxWidth }]}>
              <View style={nightSkyStyles.headerRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="返回课表"
                  disabled={closing}
                  hitSlop={8}
                  onPress={() => {
                    tapHaptic();
                    close();
                  }}
                  style={({ pressed }) => [
                    nightSkyStyles.topIconBtn,
                    { backgroundColor: pressed ? rgba(nightAccent, 0.24) : "rgba(12, 20, 40, 0.32)" },
                  ]}
                >
                  <Ionicons name="chevron-back" size={18} color="rgba(226, 232, 240, 0.88)" />
                </Pressable>
                {!pureMode ? (
                  <>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="写给今夜的心愿"
                      disabled={closing}
                      hitSlop={8}
                      onPress={sky.openWishComposer}
                      style={({ pressed }) => [
                        nightSkyStyles.topIconBtn,
                        { backgroundColor: pressed ? rgba(nightAccent, 0.24) : "rgba(12, 20, 40, 0.32)" },
                      ]}
                    >
                      <Ionicons name="sparkles-outline" size={16} color={nightAccent} />
                    </Pressable>
                    {chronicle ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`打开星图录，已点亮 ${sky.unlockedCount} 个星座`}
                        disabled={closing}
                        hitSlop={8}
                        onPress={sky.handleOpenAtlas}
                        style={({ pressed }) => [
                          nightSkyStyles.topIconBtn,
                          { backgroundColor: pressed ? rgba(nightAccent, 0.24) : "rgba(12, 20, 40, 0.32)" },
                        ]}
                      >
                        <Ionicons name="planet-outline" size={16} color="rgba(226, 232, 240, 0.86)" />
                      </Pressable>
                    ) : null}
                  </>
                ) : null}
              </View>

              {!pureMode && celestial.badge ? (
                <Text pointerEvents="none" style={nightSkyStyles.celestialQuietText}>
                  {celestial.badge}
                </Text>
              ) : null}

              {sky.wishText ? (
                <Text pointerEvents="none" style={nightSkyStyles.wishStatusText}>
                  {sky.wishText.replace(/^✦\s*/, "")}
                </Text>
              ) : null}
            </View>

            {sky.skyBanner ? (
              <View pointerEvents="none" style={[nightSkyStyles.skyBannerWrap, { top: sky.skyTop - 16 }]}>
                <View style={nightSkyStyles.skyBannerPill}>
                  <Text numberOfLines={2} style={nightSkyStyles.skyBannerText}>{sky.skyBanner}</Text>
                </View>
              </View>
            ) : null}

            <WhaleSkyBubble
              bubble={sky.whaleBubble}
              visible={sky.whaleBubbleVisible && !pureMode}
              w={w}
              insetTop={insets.top}
              moonRight={sky.moonRight}
              moonSize={sky.moonSize}
              reduceMotion={Boolean(reduceMotion)}
              trackX={whaleTrackX}
              trackY={whaleTrackY}
              onDismiss={sky.dismissWhaleBubble}
              onExitComplete={sky.clearWhaleBubbleAfterExit}
            />

            {done ? (
              <>
                <ConstellationReveal
                  constellation={activeConstellation}
                  points={sky.constellationPoints}
                  width={w}
                  height={h}
                />
                {sky.constellationPoints.map((pt, spotIdx) => (
                  <HarpStarNode
                    key={`harp-${activeConstellation.id}-${constellationRun}-${spotIdx}`}
                    cx={pt.x}
                    cy={pt.y}
                    noteIndex={Math.max(0, pickOrder.indexOf(spotIdx))}
                    onPlay={sky.handlePlayHarpNote}
                  />
                ))}
                <Burst key={`burst-${activeConstellation.id}-${constellationRun}`} cx={sky.moonCx} cy={sky.moonCy} />
              </>
            ) : null}

            <Image
              source={OWL_BRANCH}
              pointerEvents="none"
              resizeMode="stretch"
              fadeDuration={0}
              style={{
                position: "absolute", right: 0,
                top: sky.owlTop + 77 - sky.branchWidth * 0.15,
                width: sky.branchWidth, height: sky.branchWidth / 3, zIndex: 4,
              }}
            />
            {!reduceMotion && (owlStage === "arriving" || owlStage === "leaving") ? (
              <OwlFlight
                stage={owlStage} elapsed={flightClock}
                x={sky.owlLeft + 40} y={sky.owlTop + 43}
                screenWidth={w} insetTop={insets.top}
              />
            ) : null}
            {owlStage === "perched" ? (
              <Owl
                left={sky.owlLeft} top={sky.owlTop}
                hint={sky.owlHint || undefined}
                bounceToken={sky.owlBounceToken}
                sleepy={celestial.sleepyOwl}
                onTap={handleOwlTap}
              />
            ) : null}

            {pureMode ? (
              <View
                pointerEvents="box-none"
                style={[
                  nightSkyStyles.pureRestoreWrap,
                  { bottom: insets.bottom + (compact ? 14 : 22) },
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="展开底部星笺"
                  disabled={closing}
                  hitSlop={10}
                  onPress={sky.handleExitPureMode}
                  style={({ pressed }) => [
                    nightSkyStyles.pureRestorePill,
                    {
                      backgroundColor: pressed
                        ? rgba(nightAccent, 0.22)
                        : "rgba(10, 16, 34, 0.45)",
                    },
                  ]}
                >
                  <Text style={nightSkyStyles.pureRestoreText}>轻展星笺</Text>
                </Pressable>
              </View>
            ) : null}

            <Animated.View
              pointerEvents="none"
              style={[
                nightSkyStyles.bottomMistWrap,
                { height: Math.max(250, stablePanelHeight + insets.bottom + 72) },
                mistStyle,
              ]}
            >
              <LinearGradient
                colors={["transparent", "rgba(4, 8, 22, 0.48)", "rgba(3, 6, 16, 0.86)"]}
                locations={[0, 0.45, 1]}
                style={nightSkyStyles.fill}
              />
            </Animated.View>

            <Animated.View
              pointerEvents={pureMode ? "none" : "auto"}
              onLayout={sky.handlePanelLayout}
              style={[
                nightSkyStyles.panelWrap,
                {
                  left: w < 380 ? 18 : 26,
                  right: w < 380 ? 18 : 26,
                  bottom: insets.bottom + (compact ? 12 : 20),
                },
                panelStyle,
              ]}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`当前星象${activeConstellation.name}，轻点打开星图录`}
                disabled={closing}
                hitSlop={8}
                onPress={sky.handleOpenAtlas}
                style={({ pressed }) => [
                  nightSkyStyles.constellationLead,
                  { opacity: pressed ? 0.65 : 1 },
                ]}
              >
                <Text numberOfLines={1} style={nightSkyStyles.constellationLeadName}>
                  {activeConstellation.name}
                </Text>
                {done ? (
                  <View style={nightSkyStyles.constellationDoneLine} />
                ) : (
                  <View style={nightSkyStyles.constellationDotsRow}>
                    {Array.from({ length: TOTAL_STARS }).map((_, i) => (
                      <View
                        key={i}
                        style={[
                          nightSkyStyles.constellationDot,
                          picked[i]
                            ? nightSkyStyles.constellationDotLit
                            : nightSkyStyles.constellationDotDim,
                        ]}
                      />
                    ))}
                  </View>
                )}
              </Pressable>

              <Suspense fallback={null}>
                <NightSkyMessage
                  closing={closing}
                  extraActions={
                    <>
                      {done ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="切换下一组星象重新拾星"
                          disabled={closing}
                          hitSlop={8}
                          onPress={sky.handleNextConstellation}
                          style={({ pressed }) => [
                            nightSkyStyles.iconActionBtn,
                            pressed ? nightSkyStyles.iconActionBtnPressed : null,
                          ]}
                        >
                          <Ionicons
                            name="refresh-outline"
                            size={16}
                            color="rgba(226, 232, 240, 0.68)"
                          />
                        </Pressable>
                      ) : null}

                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="收起星笺进入纯净观星模式"
                        disabled={closing}
                        hitSlop={8}
                        onPress={sky.handleEnterPureMode}
                        style={({ pressed }) => [
                          nightSkyStyles.iconActionBtn,
                          pressed ? nightSkyStyles.iconActionBtnPressed : null,
                        ]}
                      >
                        <Ionicons
                          name="eye-off-outline"
                          size={16}
                          color="rgba(226, 232, 240, 0.56)"
                        />
                      </Pressable>

                      {done && chronicle?.owlPathUnlocked && onEnterFarm ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="沿夜色小径前往农场"
                          disabled={closing}
                          hitSlop={8}
                          onPress={() => {
                            thumpHaptic();
                            playSfx("owl_hoot", { volume: 0.74, ignoreCooldown: true });
                            enterFarm();
                          }}
                          style={({ pressed }) => [
                            nightSkyStyles.goFarmTextBtn,
                            { opacity: pressed ? 0.6 : 1 },
                          ]}
                        >
                          <Text style={nightSkyStyles.goFarmText}>前往农场 ›</Text>
                        </Pressable>
                      ) : null}
                    </>
                  }
                />
              </Suspense>
            </Animated.View>
          </Animated.View>

        {/* 血月降临 1.5s 转场演出层 */}
        {bloodMoonPhase === "entering" ? (
          <View pointerEvents="auto" style={[nightSkyStyles.fill, { zIndex: 25 }]}>
            <Animated.View
              pointerEvents="none"
              style={[
                {
                  position: "absolute", left: sky.moonCx - 48, top: sky.moonCy - 48,
                  width: 96, height: 96, borderRadius: 48, borderWidth: 2.5,
                  borderColor: "rgba(248,113,113,0.92)", backgroundColor: "rgba(185,28,28,0.24)",
                },
                bloodShockStyle,
              ]}
            />
            <Animated.View
              pointerEvents="none"
              style={[
                {
                  position: "absolute", left: sky.moonCx - w * 0.55, top: sky.moonCy - w * 0.55,
                  width: w * 1.1, height: w * 1.1,
                },
                bloodSweepStyle,
              ]}
            >
              <Svg width="100%" height="100%" viewBox="0 0 100 100">
                <Defs>
                  <RadialGradient id="eclipseSweep" cx="50%" cy="50%" r="50%">
                    <Stop offset="0" stopColor="#050103" stopOpacity={0.96} />
                    <Stop offset="0.58" stopColor="#450A0A" stopOpacity={0.78} />
                    <Stop offset="1" stopColor="#7F1D1D" stopOpacity={0} />
                  </RadialGradient>
                </Defs>
                <Circle cx="50" cy="50" r="50" fill="url(#eclipseSweep)" />
              </Svg>
            </Animated.View>
          </View>
        ) : null}
        {bloodMoon ? (
          <Animated.View
            pointerEvents="none"
            style={[nightSkyStyles.fill, { backgroundColor: "#140206", zIndex: 26 }, bloodVeilStyle]}
          />
        ) : null}

        {/* 独立恐怖血月界面（懒加载，未激活时零挂载、零解码血月 WebP 贴图） */}
        {bloodMoonRealmMounted ? (
          <Suspense fallback={null}>
            <BloodMoonRealm
              w={w} h={h} insetTop={insets.top} insetBottom={insets.bottom}
              compact={compact} motion={bloodMoonMotionEnabled}
              allowRichDecor={allowRichDecor} allowFullDecor={allowFullDecor}
              exiting={bloodMoonPhase === "exiting"} moonInfo={moonInfo}
              onExit={handleRequestExitBloodMoon} onExited={handleBloodMoonExited}
            />
          </Suspense>
        ) : null}

        {atlasOpen ? (
          <Suspense fallback={null}>
            <StarAtlasModal
              visible={atlasOpen}
              chronicle={chronicle ?? DEFAULT_NIGHT_CHRONICLE}
              activeConstellationId={activeConstellation.id}
              wishCount={sky.wishes.length}
              onSelectConstellation={sky.handleSelectConstellation}
              onClose={sky.handleCloseAtlas}
            />
          </Suspense>
        ) : null}

        {wishOpen ? (
          <Suspense fallback={null}>
            <WishComposerModal
              visible={wishOpen}
              wishes={sky.wishes}
              constellationName={activeConstellation.name}
              onSendWish={sky.handleSendWish}
              onQuickMeteor={sky.handleQuickMeteor}
              onClose={sky.handleCloseWish}
            />
          </Suspense>
        ) : null}
      </Animated.View>
    </NightMotion.Provider>
  );
}
