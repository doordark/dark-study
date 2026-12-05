import { memo, useEffect, useMemo, type ReactNode } from 'react';
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient as SvgGradient, Path, Stop } from 'react-native-svg';

import { useAnimationActive } from '@/hooks/useAnimationActive';
import type { FarmEmotionPose } from '@/utils/farmEmotion';
import { RESIDENTS, type ResidentId } from '@/utils/farmLife';
import type { FarmRandomEventDef, RandomEventBeat } from '@/utils/farmRandomEvents';
import { VISITORS, type VisitorId } from '@/utils/farmVisitors';
import { FarmPersonSprite } from '../FarmPersonSprite';
import { FarmText as Text } from '../FarmSkin';
import { FarmVisitorSprite } from '../FarmVisitorSprite';
import { EVENT_SCENE_META } from './eventScenes';

export interface EncounterStageBackdropProps {
  event: FarmRandomEventDef;
  activeBeat?: RandomEventBeat | null;
  activeVisitor?: VisitorId | null;
  liveWeather?: 'clear' | 'rain';
  liveRainbow?: boolean;
  liveSeason?: number;
  active?: boolean;
  height?: number;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}

interface FloatingParticleSpec {
  id: string;
  leftPct: number;
  topPct: number;
  size: number;
  color: string;
  driftX: number;
  driftY: number;
  duration: number;
  delay: number;
}

const NIGHT_STARS: readonly FloatingParticleSpec[] = [
  { id: 's1', leftPct: 10, topPct: 12, size: 3.5, color: '#FFF7C8', driftX: 0, driftY: -3, duration: 1900, delay: 0 },
  { id: 's2', leftPct: 24, topPct: 20, size: 2.5, color: '#E6F2FF', driftX: 0, driftY: -2, duration: 2400, delay: 320 },
  { id: 's3', leftPct: 41, topPct: 10, size: 4, color: '#FFEFA8', driftX: 0, driftY: -4, duration: 2100, delay: 650 },
  { id: 's4', leftPct: 58, topPct: 17, size: 3, color: '#FFFFFF', driftX: 0, driftY: -2, duration: 2600, delay: 180 },
  { id: 's5', leftPct: 76, topPct: 11, size: 3.5, color: '#FFF4B8', driftX: 0, driftY: -3, duration: 1800, delay: 900 },
  { id: 's6', leftPct: 89, topPct: 24, size: 2.5, color: '#DCEBFF', driftX: 0, driftY: -2, duration: 2300, delay: 480 },
];

const NIGHT_FIREFLIES: readonly FloatingParticleSpec[] = [
  { id: 'f1', leftPct: 14, topPct: 58, size: 6, color: '#E8FF7A', driftX: 12, driftY: -16, duration: 2800, delay: 0 },
  { id: 'f2', leftPct: 33, topPct: 68, size: 5, color: '#FFE97A', driftX: -10, driftY: -14, duration: 3100, delay: 450 },
  { id: 'f3', leftPct: 62, topPct: 54, size: 6.5, color: '#DFFF70', driftX: 14, driftY: -18, duration: 2600, delay: 800 },
  { id: 'f4', leftPct: 82, topPct: 64, size: 5.5, color: '#FFE478', driftX: -12, driftY: -12, duration: 3300, delay: 200 },
];

const DAY_MOTES: readonly FloatingParticleSpec[] = [
  { id: 'd1', leftPct: 16, topPct: 30, size: 5, color: 'rgba(255, 245, 200, 0.85)', driftX: 10, driftY: -12, duration: 3200, delay: 0 },
  { id: 'd2', leftPct: 39, topPct: 44, size: 4, color: 'rgba(255, 232, 168, 0.8)', driftX: -8, driftY: -10, duration: 3600, delay: 500 },
  { id: 'd3', leftPct: 66, topPct: 26, size: 5.5, color: 'rgba(255, 249, 214, 0.85)', driftX: 12, driftY: -14, duration: 2900, delay: 900 },
  { id: 'd4', leftPct: 84, topPct: 48, size: 4.5, color: 'rgba(255, 224, 152, 0.78)', driftX: -10, driftY: -11, duration: 3400, delay: 300 },
];

const RAIN_STREAKS: readonly { leftPct: number; topPct: number; len: number; delay: number; duration: number }[] = [
  { leftPct: 8, topPct: 6, len: 24, delay: 0, duration: 540 },
  { leftPct: 20, topPct: 18, len: 28, delay: 140, duration: 580 },
  { leftPct: 34, topPct: 4, len: 22, delay: 280, duration: 520 },
  { leftPct: 47, topPct: 22, len: 30, delay: 90, duration: 610 },
  { leftPct: 61, topPct: 8, len: 25, delay: 220, duration: 550 },
  { leftPct: 74, topPct: 16, len: 27, delay: 360, duration: 590 },
  { leftPct: 88, topPct: 10, len: 23, delay: 180, duration: 530 },
];

const FloatingMote = memo(function FloatingMote({
  spec,
  awake,
  glow,
}: {
  spec: FloatingParticleSpec;
  awake: boolean;
  glow?: boolean;
}) {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.set(0);
    if (awake) {
      progress.set(
        withDelay(
          spec.delay,
          withRepeat(
            withSequence(
              withTiming(1, { duration: spec.duration, easing: Easing.inOut(Easing.sin) }),
              withTiming(0, { duration: spec.duration, easing: Easing.inOut(Easing.sin) }),
            ),
            -1,
            false,
          ),
        ),
      );
    }
    return () => cancelAnimation(progress);
  }, [awake, spec.delay, spec.duration, progress]);

  const animStyle = useAnimatedStyle(() => {
    const p = progress.get();
    return {
      opacity: 0.35 + p * 0.65,
      transform: [
        { translateX: p * spec.driftX },
        { translateY: p * spec.driftY },
        { scale: 0.85 + p * 0.3 },
      ],
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          left: `${spec.leftPct}%`,
          top: `${spec.topPct}%`,
          width: spec.size,
          height: spec.size,
          borderRadius: spec.size / 2,
          backgroundColor: spec.color,
          boxShadow: glow
            ? [{ offsetX: 0, offsetY: 0, blurRadius: spec.size * 2.2, color: spec.color }]
            : undefined,
        },
        animStyle,
      ]}
    />
  );
});

const StageRainDrop = memo(function StageRainDrop({
  leftPct,
  topPct,
  len,
  delay,
  duration,
  awake,
}: {
  leftPct: number;
  topPct: number;
  len: number;
  delay: number;
  duration: number;
  awake: boolean;
}) {
  const fall = useSharedValue(0);

  useEffect(() => {
    fall.set(0);
    if (awake) {
      fall.set(
        withDelay(
          delay,
          withRepeat(withTiming(1, { duration, easing: Easing.linear }), -1, false),
        ),
      );
    }
    return () => cancelAnimation(fall);
  }, [awake, delay, duration, fall]);

  const animStyle = useAnimatedStyle(() => {
    const p = fall.get();
    return {
      opacity: p < 0.15 ? p * 4 : p > 0.85 ? (1 - p) * 4 : 0.6,
      transform: [
        { translateX: -p * 26 },
        { translateY: p * 120 },
        { rotate: '14deg' },
      ],
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          left: `${leftPct}%`,
          top: `${topPct}%`,
          width: 1.5,
          height: len,
          borderRadius: 1,
          backgroundColor: 'rgba(218, 238, 255, 0.72)',
        },
        animStyle,
      ]}
    />
  );
});

const DoubleRainbowOverlay = memo(function DoubleRainbowOverlay({ awake }: { awake: boolean }) {
  const shimmer = useSharedValue(0.65);

  useEffect(() => {
    shimmer.set(0.65);
    if (awake) {
      shimmer.set(
        withRepeat(
          withSequence(
            withTiming(0.95, { duration: 2200, easing: Easing.inOut(Easing.sin) }),
            withTiming(0.6, { duration: 2200, easing: Easing.inOut(Easing.sin) }),
          ),
          -1,
          false,
        ),
      );
    }
    return () => cancelAnimation(shimmer);
  }, [awake, shimmer]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: shimmer.get(),
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { justifyContent: 'flex-start' }, animStyle]}
    >
      <Svg width="100%" height="78%" viewBox="0 0 320 140" preserveAspectRatio="none">
        <Defs>
          <SvgGradient id="rainbowOuter" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0%" stopColor="#FF8E8E" stopOpacity="0" />
            <Stop offset="25%" stopColor="#FFB87A" stopOpacity="0.28" />
            <Stop offset="50%" stopColor="#FFF08A" stopOpacity="0.34" />
            <Stop offset="75%" stopColor="#8DE8C7" stopOpacity="0.28" />
            <Stop offset="100%" stopColor="#A6C8FF" stopOpacity="0" />
          </SvgGradient>
          <SvgGradient id="rainbowInner" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0%" stopColor="#FFA7C4" stopOpacity="0" />
            <Stop offset="30%" stopColor="#FFE18C" stopOpacity="0.42" />
            <Stop offset="55%" stopColor="#A9F3C9" stopOpacity="0.44" />
            <Stop offset="80%" stopColor="#9ED4FF" stopOpacity="0.38" />
            <Stop offset="100%" stopColor="#D5B8FF" stopOpacity="0" />
          </SvgGradient>
        </Defs>
        <Path
          d="M -10 130 Q 160 -20 330 130"
          fill="none"
          stroke="url(#rainbowOuter)"
          strokeWidth="12"
          strokeLinecap="round"
        />
        <Path
          d="M 10 134 Q 160 6 310 134"
          fill="none"
          stroke="url(#rainbowInner)"
          strokeWidth="9"
          strokeLinecap="round"
        />
      </Svg>
    </Animated.View>
  );
});

const StageActorSlot = memo(function StageActorSlot({
  actorId,
  speaking,
  someoneSpeaking,
  emotionPose,
  size,
  awake,
  accent,
}: {
  actorId: ResidentId | 'dafeiyu';
  speaking: boolean;
  someoneSpeaking: boolean;
  emotionPose: FarmEmotionPose;
  size: number;
  awake: boolean;
  accent: string;
}) {
  const bounce = useSharedValue(0);

  useEffect(() => {
    bounce.set(0);
    if (speaking && awake) {
      bounce.set(
        withRepeat(
          withSequence(
            withTiming(-6, { duration: 240, easing: Easing.out(Easing.quad) }),
            withTiming(0, { duration: 260, easing: Easing.in(Easing.quad) }),
            withTiming(-3, { duration: 180, easing: Easing.out(Easing.quad) }),
            withTiming(0, { duration: 420, easing: Easing.inOut(Easing.quad) }),
          ),
          -1,
          false,
        ),
      );
    }
    return () => cancelAnimation(bounce);
  }, [speaking, awake, bounce]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: bounce.get() },
      { scale: speaking ? 1.08 : someoneSpeaking ? 0.94 : 1 },
    ],
    opacity: !someoneSpeaking || speaking ? 1 : 0.84,
  }));

  // FarmPersonSprite / FarmVisitorSprite only render emotionPose when activity is 'idle'
  const activity = speaking && emotionPose === 'neutral' ? 'talk' : 'idle';
  const label = actorId === 'dafeiyu' ? VISITORS.dafeiyu.name : RESIDENTS[actorId].name;

  return (
    <Animated.View style={[{ alignItems: 'center', marginHorizontal: 2 }, animStyle]}>
      <View
        style={{
          alignItems: 'center',
          justifyContent: 'flex-end',
        }}
      >
        {speaking ? (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              bottom: -2,
              width: size * 0.92,
              height: 14,
              borderRadius: 99,
              backgroundColor: 'rgba(255, 240, 178, 0.36)',
              borderWidth: 1.5,
              borderColor: accent,
            }}
          />
        ) : (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              bottom: 0,
              width: size * 0.72,
              height: 9,
              borderRadius: 99,
              backgroundColor: 'rgba(22, 16, 10, 0.32)',
            }}
          />
        )}
        {actorId === 'dafeiyu' ? (
          <FarmVisitorSprite
            who="dafeiyu"
            activity={activity}
            emotionPose={emotionPose}
            size={size}
            active={awake}
            centered
          />
        ) : (
          <FarmPersonSprite
            who={actorId}
            activity={activity}
            emotionPose={emotionPose}
            size={size}
            active={awake}
            centered
          />
        )}
      </View>
      <View
        style={{
          marginTop: 2,
          paddingHorizontal: 7,
          paddingVertical: 1.5,
          borderRadius: 99,
          backgroundColor: speaking ? accent : 'rgba(34, 24, 15, 0.68)',
          borderWidth: 1,
          borderColor: speaking ? '#FFF4D6' : 'rgba(255, 244, 214, 0.25)',
        }}
      >
        <Text
          style={{
            fontSize: 10,
            fontWeight: speaking ? '800' : '600',
            color: '#FFF9EC',
          }}
        >
          {label}
        </Text>
      </View>
    </Animated.View>
  );
});

export const EncounterStageBackdrop = memo(function EncounterStageBackdrop({
  event,
  activeBeat = null,
  activeVisitor,
  liveWeather,
  liveRainbow,
  liveSeason,
  active = true,
  height,
  style,
  children,
}: EncounterStageBackdropProps) {
  const reducedMotion = useReducedMotion();
  const awake = useAnimationActive(active) && !reducedMotion;
  const isRain = event.weather === 'rain' || (event.weather === 'any' && liveWeather === 'rain');
  const isNight = Boolean(EVENT_SCENE_META[event.sceneKey].isNight || event.timeOfDay === 'night');
  const resolvedSceneKey =
    event.weather === 'any' && isNight && isRain && event.sceneKey === 'night_starpond'
      ? 'porch_night_rain'
      : event.weather === 'any' && !isNight && liveSeason === 3 && event.sceneKey === 'plaza_stage'
        ? 'winter_fields'
        : event.sceneKey;
  const meta = EVENT_SCENE_META[resolvedSceneKey];
  const isRainbow = event.weather === 'rainbow' || resolvedSceneKey === 'rainbow_meadow' || Boolean(liveRainbow && event.weather === 'any');

  const cast = useMemo<(ResidentId | 'dafeiyu')[]>(() => {
    const list: (ResidentId | 'dafeiyu')[] = [...event.participants.slice(0, 5)];
    const needsDafeiyu =
      event.preferredVisitor === 'dafeiyu' ||
      activeVisitor === 'dafeiyu' ||
      activeBeat?.speaker === 'dafeiyu';
    if (needsDafeiyu && !list.includes('dafeiyu')) {
      list.push('dafeiyu');
    }
    return list;
  }, [event.participants, event.preferredVisitor, activeVisitor, activeBeat?.speaker]);

  const spriteSize = cast.length >= 5 ? 46 : cast.length >= 4 ? 50 : 56;
  const someoneSpeaking = Boolean(
    activeBeat && activeBeat.speaker !== 'narrator' && cast.includes(activeBeat.speaker as ResidentId | 'dafeiyu'),
  );

  return (
    <View
      style={[
        {
          width: '100%',
          ...(height ? { height } : { aspectRatio: 16 / 10 }),
          borderRadius: 16,
          overflow: 'hidden',
          backgroundColor: isNight ? '#172038' : '#EEDFC2',
          borderWidth: 1.5,
          borderColor: 'rgba(214, 188, 141, 0.72)',
        },
        style,
      ]}
    >
      <Image
        accessible={false}
        source={meta.image}
        resizeMode="cover"
        fadeDuration={0}
        style={StyleSheet.absoluteFill}
      />

      <LinearGradient
        pointerEvents="none"
        colors={[meta.scrimTop, 'rgba(0,0,0,0)', meta.scrimBottom]}
        locations={[0, 0.45, 1]}
        style={StyleSheet.absoluteFill}
      />

      {/* 天气与昼夜氛围叠层 */}
      {isRainbow ? <DoubleRainbowOverlay awake={awake} /> : null}

      {isNight ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {!isRain ? NIGHT_STARS.map(star => (
            <FloatingMote key={star.id} spec={star} awake={awake} glow />
          )) : null}
          {!isRain && liveSeason !== 3 && event.sceneKey === 'night_starpond' ? NIGHT_FIREFLIES.map(fly => (
            <FloatingMote key={fly.id} spec={fly} awake={awake} glow />
          )) : null}
        </View>
      ) : !isRain ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {DAY_MOTES.map(mote => (
            <FloatingMote key={mote.id} spec={mote} awake={awake} />
          ))}
        </View>
      ) : null}

      {isRain ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {RAIN_STREAKS.map((drop, index) => (
            <StageRainDrop
              key={`drop-${index}`}
              leftPct={drop.leftPct}
              topPct={drop.topPct}
              len={drop.len}
              delay={drop.delay}
              duration={drop.duration}
              awake={awake}
            />
          ))}
        </View>
      ) : null}

      {/* 顶部场景标签 */}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 10,
          left: 10,
          right: 10,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <View
          style={{
            paddingHorizontal: 9,
            paddingVertical: 3.5,
            borderRadius: 99,
            backgroundColor: meta.badgeBg,
            borderWidth: 1,
            borderColor: 'rgba(255, 248, 232, 0.42)',
          }}
        >
          <Text style={{ fontSize: 10.5, fontWeight: '800', color: meta.isNight ? '#FFFDF7' : '#4B3923' }}>
            {meta.label}
          </Text>
        </View>

        <View
          style={{
            paddingHorizontal: 8,
            paddingVertical: 3,
            borderRadius: 99,
            backgroundColor: 'rgba(30, 22, 14, 0.52)',
            borderWidth: 1,
            borderColor: 'rgba(255, 244, 214, 0.25)',
          }}
        >
          <Text style={{ fontSize: 10, fontWeight: '700', color: '#FFF4DC' }}>{event.badge}</Text>
        </View>
      </View>

      {/* 底部舞台站位 */}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: 8,
          right: 8,
          bottom: 8,
          flexDirection: 'row',
          alignItems: 'flex-end',
          justifyContent: 'space-evenly',
        }}
      >
        {cast.map(actorId => {
          const speaking = activeBeat?.speaker === actorId;
          const pose: FarmEmotionPose = speaking
            ? activeBeat.emotion
            : event.weather === 'rainbow' || event.timeOfDay === 'day'
              ? 'happy'
              : 'neutral';
          return (
            <StageActorSlot
              key={actorId}
              actorId={actorId}
              speaking={speaking}
              someoneSpeaking={someoneSpeaking}
              emotionPose={pose}
              size={spriteSize}
              awake={awake}
              accent={meta.accent}
            />
          );
        })}
      </View>

      {children}
    </View>
  );
});
