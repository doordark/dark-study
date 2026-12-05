import { memo, useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { AnimatedAtlas } from '@/components/AnimatedAtlas';
import { AtlasSprite } from '@/components/AtlasSprite';
import { HOUSE_FURNITURE } from '@/constants/farmHouseMap';
import { useSettings } from '@/store/useSettings';
import type { HouseActorModel, HousePlayerModel } from '@/utils/farmHouseEngine';
import { RESIDENTS, type ResidentId } from '@/utils/farmLife';
import type { IndoorSleeperId } from '@/utils/farmSleep';
import { renderQuality } from '@/utils/renderQuality';
import {
  HOUSE_CHICKEN_NAP_HOLDS,
  HOUSE_EAT_HOLDS,
  HOUSE_SIT_HOLDS,
  HOUSE_SLEEP_HOLDS,
  HOUSE_SPECIALTY_HOLDS,
  HOUSE_TIDY_HOLDS,
} from '../farmCharacterAnimation';
import { FarmPersonSprite } from '../FarmPersonSprite';
import { FarmText as Text } from '../FarmSkin';
import {
  HOUSE_ACTOR_ROW_MAP,
  HOUSE_ACTORS_EAT_ATLAS,
  HOUSE_ACTORS_SIT_ATLAS,
  HOUSE_ACTORS_SLEEP_ATLAS,
  HOUSE_ACTORS_SPECIALTY_ATLAS,
  HOUSE_CHICKEN_NAP_ATLAS,
  HOUSE_FURNITURE_FG_ATLAS,
  HOUSE_SPECIALTY_ROW_MAP,
} from './houseAssets';

export interface HouseActorLayerProps {
  player: HousePlayerModel;
  actors: readonly HouseActorModel[];
  night: boolean;
  active: boolean;
  onTalkResident?: (who: ResidentId) => void;
  onTapBed?: (zone: 'master' | 'xiaoba' | 'yujie' | 'weigang') => void;
}

const ACTOR_CELL_SIZE = 34;
const ACTOR_FOOT_Y = 32.6;
const CHICKEN_CELL_SIZE = 24;
const CHICKEN_FOOT_Y = 22.8;

function FloatingZ({
  left,
  top,
  size,
  delay,
  active,
}: {
  left: number;
  top: number;
  size: number;
  delay: number;
  active: boolean;
}) {
  const t = useSharedValue(0);
  useEffect(() => {
    if (!active) {
      cancelAnimation(t);
      t.value = 0;
      return;
    }
    t.value = withDelay(
      delay,
      withRepeat(withTiming(1, { duration: 2400, easing: Easing.out(Easing.quad) }), -1, false),
    );
    return () => cancelAnimation(t);
  }, [active, delay, t]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: t.value < 0.15 ? t.value / 0.15 : 1 - (t.value - 0.15) / 0.85,
    transform: [
      { translateX: Math.sin(t.value * Math.PI * 1.5) * 2.5 },
      { translateY: -t.value * 11 },
      { scale: 0.72 + t.value * 0.45 },
    ],
  }));

  return (
    <Animated.Text
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          left,
          top,
          fontSize: size,
          color: '#E9E3FF',
          fontWeight: '800',
          textShadowColor: 'rgba(20, 14, 40, 0.7)',
          textShadowRadius: 2,
        },
        animStyle,
      ]}
    >
      z
    </Animated.Text>
  );
}

function SleepZzz({ left, top, delay, active }: { left: number; top: number; delay: number; active: boolean }) {
  if (!active) return null;
  return (
    <>
      <FloatingZ left={left} top={top} size={7.5} delay={delay} active={active} />
      <FloatingZ left={left + 3} top={top - 2} size={6} delay={delay + 1200} active={active} />
    </>
  );
}

function rowFrames(row: number, cols = 8): number[] {
  const base = row * cols;
  return [base, base + 1, base + 2, base + 3, base + 4, base + 5, base + 6, base + 7];
}

function renderStandingOrActionSprite({
  who,
  action,
  face,
  speed,
  active,
  animateIdle,
}: {
  who: ResidentId | 'hero';
  action: HouseActorModel['action'];
  face: 1 | -1;
  speed: number;
  active: boolean;
  animateIdle: boolean;
}) {
  if (who === 'chicken') {
    if (action === 'chicken_nap') {
      return (
        <View style={{ transform: [{ scaleX: face }] }}>
          <AnimatedAtlas
            source={HOUSE_CHICKEN_NAP_ATLAS}
            columns={8}
            rows={1}
            frames={[0, 1, 2, 3, 4, 5, 6, 7]}
            holds={HOUSE_CHICKEN_NAP_HOLDS}
            width={CHICKEN_CELL_SIZE}
            height={CHICKEN_CELL_SIZE}
            active={active && animateIdle}
          />
        </View>
      );
    }
    return (
      <View
        style={{
          width: CHICKEN_CELL_SIZE,
          height: CHICKEN_CELL_SIZE,
          alignItems: 'center',
          justifyContent: 'flex-end',
          transform: [{ scaleX: face }],
        }}
      >
        <FarmPersonSprite
          who="chicken"
          activity={action === 'walk' ? 'walk' : 'idle'}
          size={18}
          world
          active={active}
          walkSpeed={speed}
        />
      </View>
    );
  }

  const row = HOUSE_ACTOR_ROW_MAP[who];
  if (action === 'sit_tv') {
    return (
      <View style={{ transform: [{ scaleX: face }] }}>
        <AnimatedAtlas
          source={HOUSE_ACTORS_SIT_ATLAS}
          columns={8}
          rows={6}
          frames={rowFrames(row)}
          holds={HOUSE_SIT_HOLDS}
          width={ACTOR_CELL_SIZE}
          height={ACTOR_CELL_SIZE}
          active={active && animateIdle}
        />
      </View>
    );
  }

  if (action === 'eat_meal') {
    return (
      <View style={{ transform: [{ scaleX: face }] }}>
        <AnimatedAtlas
          source={HOUSE_ACTORS_EAT_ATLAS}
          columns={8}
          rows={6}
          frames={rowFrames(row)}
          holds={HOUSE_EAT_HOLDS}
          width={ACTOR_CELL_SIZE}
          height={ACTOR_CELL_SIZE}
          active={active && animateIdle}
        />
      </View>
    );
  }

  if (
    action === 'work_pc' ||
    action === 'tea_break' ||
    action === 'cook_stove' ||
    action === 'draw_map' ||
    action === 'listen_music' ||
    action === 'tidy_clothes' ||
    action === 'gear_fish'
  ) {
    const specRow = HOUSE_SPECIALTY_ROW_MAP[action];
    const holds = action === 'tidy_clothes' ? HOUSE_TIDY_HOLDS : HOUSE_SPECIALTY_HOLDS;
    return (
      <View style={{ transform: [{ scaleX: face }] }}>
        <AnimatedAtlas
          source={HOUSE_ACTORS_SPECIALTY_ATLAS}
          columns={8}
          rows={6}
          frames={rowFrames(specRow)}
          holds={holds}
          width={ACTOR_CELL_SIZE}
          height={ACTOR_CELL_SIZE}
          active={active && animateIdle}
        />
      </View>
    );
  }

  return (
    <View
      style={{
        width: ACTOR_CELL_SIZE,
        height: ACTOR_CELL_SIZE,
        alignItems: 'center',
        justifyContent: 'flex-end',
        transform: [{ scaleX: face }],
      }}
    >
      <FarmPersonSprite
        who={who}
        activity={action === 'walk' ? 'walk' : 'idle'}
        size={24}
        world
        active={active}
        walkSpeed={speed}
      />
    </View>
  );
}

function SleepingBedActor({
  actor,
  index,
  animateSleep,
  onTapBed,
}: {
  actor: HouseActorModel;
  index: number;
  animateSleep: boolean;
  onTapBed?: (zone: 'master' | 'xiaoba' | 'yujie' | 'weigang') => void;
}) {
  const id = actor.id as IndoorSleeperId;
  const row = HOUSE_ACTOR_ROW_MAP[id];
  const zone: 'master' | 'xiaoba' | 'yujie' | 'weigang' =
    id === 'door' || id === 'gu' ? 'master' : id;
  const bed = HOUSE_FURNITURE.beds[zone];

  if (zone === 'xiaoba' || zone === 'yujie') {
    const drawW = bed.rect.w / 0.556;
    const drawH = bed.rect.h / 0.924;
    const left = bed.rect.x - drawW * (31 / 144);
    const top = bed.rect.y - drawH * (5 / 144);
    return (
      <Pressable
        key={`sleep-${id}`}
        accessibilityRole="button"
        accessibilityLabel={`${RESIDENTS[id].name}正在熟睡`}
        onPress={() => onTapBed?.(zone)}
        style={{
          position: 'absolute',
          left,
          top,
          width: drawW,
          height: drawH,
          zIndex: Math.round(bed.rect.y + bed.rect.h),
        }}
      >
        <AnimatedAtlas
          source={HOUSE_ACTORS_SLEEP_ATLAS}
          columns={8}
          rows={5}
          frames={rowFrames(row)}
          holds={HOUSE_SLEEP_HOLDS}
          width={drawW}
          height={drawH}
          active={animateSleep}
        />
        <SleepZzz left={drawW * 0.65} top={drawH * 0.08} delay={index * 600} active={animateSleep} />
      </Pressable>
    );
  }

  /* Master double bed (door left / gu right) & Weigang horizontal bed (head right) */
  const slot =
    zone === 'master'
      ? HOUSE_FURNITURE.beds.master.sleepSlots[id as 'door' | 'gu']
      : HOUSE_FURNITURE.beds.weigang.sleepSlots.weigang;
  if (!slot) return null;

  const spriteSize = zone === 'master' ? 30 : 32;
  return (
    <Pressable
      key={`sleep-${id}`}
      accessibilityRole="button"
      accessibilityLabel={`${RESIDENTS[id].name}正在熟睡`}
      onPress={() => onTapBed?.(zone)}
      style={{
        position: 'absolute',
        left: slot.x,
        top: slot.y - 2,
        width: slot.w,
        height: slot.h,
        overflow: 'hidden',
        zIndex: Math.round(bed.rect.y + 18),
      }}
    >
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: (slot.w - spriteSize) / 2,
          top: -spriteSize * 0.03,
          width: spriteSize,
          height: spriteSize,
        }}
      >
        <AnimatedAtlas
          source={HOUSE_ACTORS_SLEEP_ATLAS}
          columns={8}
          rows={5}
          frames={rowFrames(row)}
          holds={HOUSE_SLEEP_HOLDS}
          width={spriteSize}
          height={spriteSize}
          active={animateSleep}
        />
      </View>
      <SleepZzz left={slot.w - 7} top={1} delay={index * 600} active={animateSleep} />
    </Pressable>
  );
}

/**
 * Renders player hero, visible indoor residents, sleeping bed sprites,
 * 2.5D foreground furniture occlusion slices (dining front, sofa back, master quilt),
 * and floating speech/thought bubbles.
 */
export const HouseActorLayer = memo(function HouseActorLayer({
  player,
  actors,
  night,
  active,
  onTalkResident,
  onTapBed,
}: HouseActorLayerProps) {
  const reducedMotion = useReducedMotion();
  const qualityValue = useSettings((s) => s.renderQuality);
  const quality = renderQuality(qualityValue);
  const animate = active && !reducedMotion;
  const animateIdle = animate && quality.idleAnimation;

  const masterSleeping = actors.some(
    (a) => a.visible && a.sleeping && (a.id === 'door' || a.id === 'gu'),
  );

  // Foreground occlusion slice geometry from house-furniture-fg.png (4x2, 240x200)
  const diningTable = HOUSE_FURNITURE.dining.tableRect;
  const diningFgW = diningTable.w / 0.95;
  const diningFgH = diningFgW * (200 / 240);
  const diningFgLeft = diningTable.x - 0.025 * diningFgW;
  const diningFgTop = diningTable.y - 0.185 * diningFgH;
  const diningZ = Math.round(diningTable.y + diningTable.h - 2);

  const sofa = HOUSE_FURNITURE.tv.sofaRect;
  const sofaFgW = sofa.w / 0.95;
  const sofaFgH = sofaFgW * (200 / 240);
  const sofaFgLeft = sofa.x - 0.025 * sofaFgW;
  const sofaFgTop = sofa.y - 0.275 * sofaFgH;
  const sofaZ = Math.round(sofa.y + 24);

  const masterBed = HOUSE_FURNITURE.beds.master;
  const masterFgW = masterBed.rect.w / 0.83;
  const masterFgH = masterFgW * (200 / 240);
  const masterFgLeft = masterBed.rect.x - masterFgW * (20 / 240);
  const masterFgTop = masterBed.rect.y - masterFgH * (6 / 200);

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {/* Dining table foreground occlusion slice */}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: diningFgLeft,
          top: diningFgTop,
          width: diningFgW,
          height: diningFgH,
          zIndex: diningZ,
        }}
      >
        <AtlasSprite
          source={HOUSE_FURNITURE_FG_ATLAS}
          columns={4}
          rows={2}
          row={0}
          column={0}
          width={diningFgW}
          height={diningFgH}
        />
      </View>

      {/* Living room sofa backrest occlusion slice */}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: sofaFgLeft,
          top: sofaFgTop,
          width: sofaFgW,
          height: sofaFgH,
          zIndex: sofaZ,
        }}
      >
        <AtlasSprite
          source={HOUSE_FURNITURE_FG_ATLAS}
          columns={4}
          rows={2}
          row={0}
          column={1}
          width={sofaFgW}
          height={sofaFgH}
        />
      </View>

      {/* Master double bed lower quilt fold when door or gu is tucked in */}
      {masterSleeping ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: masterBed.rect.x,
            top: masterBed.sheetFoldRect.y,
            width: masterBed.rect.w,
            height: masterBed.rect.y + masterBed.rect.h - masterBed.sheetFoldRect.y,
            overflow: 'hidden',
            zIndex: Math.round(masterBed.rect.y + masterBed.rect.h),
          }}
        >
          <View
            style={{
              position: 'absolute',
              left: masterFgLeft - masterBed.rect.x,
              top: masterFgTop - masterBed.sheetFoldRect.y,
              width: masterFgW,
              height: masterFgH,
            }}
          >
            <AtlasSprite
              source={HOUSE_FURNITURE_FG_ATLAS}
              columns={4}
              rows={2}
              row={0}
              column={2}
              width={masterFgW}
              height={masterFgH}
            />
          </View>
        </View>
      ) : null}

      {/* Player Hero (strict foot Y-sort) */}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: player.position.x - ACTOR_CELL_SIZE / 2,
          top: player.position.y - ACTOR_FOOT_Y,
          width: ACTOR_CELL_SIZE,
          height: ACTOR_CELL_SIZE,
          zIndex: Math.round(player.position.y),
        }}
      >
        {/* Subtle foot highlight ring */}
        <View
          style={{
            position: 'absolute',
            left: ACTOR_CELL_SIZE / 2 - 7,
            top: ACTOR_FOOT_Y - 3,
            width: 14,
            height: 6,
            borderRadius: 99,
            backgroundColor: night ? 'rgba(247, 215, 138, 0.28)' : 'rgba(130, 172, 86, 0.28)',
            borderWidth: 1,
            borderColor: night ? 'rgba(247, 215, 138, 0.65)' : 'rgba(98, 138, 60, 0.65)',
          }}
        />
        {renderStandingOrActionSprite({
          who: 'hero',
          action: player.action,
          face: player.face,
          speed: 52,
          active: animate,
          animateIdle,
        })}
      </View>

      {/* Indoor Family Residents & Chicken */}
      {actors.map((actor, idx) => {
        if (!actor.visible) return null;
        if (actor.sleeping && actor.id !== 'chicken') {
          return (
            <SleepingBedActor
              key={actor.id}
              actor={actor}
              index={idx}
              animateSleep={animateIdle}
              onTapBed={onTapBed}
            />
          );
        }

        const isChicken = actor.id === 'chicken';
        const cellW = isChicken ? CHICKEN_CELL_SIZE : ACTOR_CELL_SIZE;
        const footY = isChicken ? CHICKEN_FOOT_Y : ACTOR_FOOT_Y;
        const left = actor.position.x - cellW / 2;
        const top = actor.position.y - footY;

        return (
          <View
            key={actor.id}
            pointerEvents="box-none"
            style={{
              position: 'absolute',
              left,
              top,
              width: cellW,
              height: cellW,
              zIndex: Math.round(actor.position.y),
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${RESIDENTS[actor.id].name}，点击对话`}
              hitSlop={4}
              onPress={() => onTalkResident?.(actor.id)}
              style={{ flex: 1 }}
            >
              {renderStandingOrActionSprite({
                who: actor.id,
                action: actor.action,
                face: actor.face,
                speed: actor.motion?.speed ?? 42,
                active: animate,
                animateIdle,
              })}
              {actor.action === 'chicken_nap' ? (
                <SleepZzz left={cellW - 4} top={2} delay={400} active={animateIdle} />
              ) : null}
            </Pressable>

            {/* Compact Nameplate */}
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: -20,
                right: -20,
                top: -9,
                alignItems: 'center',
              }}
            >
              <Text
                numberOfLines={1}
                style={{
                  fontSize: 6.2,
                  fontWeight: '800',
                  color: night ? '#F7E7C2' : '#57412B',
                  backgroundColor: night ? 'rgba(20, 25, 36, 0.82)' : 'rgba(255, 248, 232, 0.88)',
                  paddingHorizontal: 3.5,
                  paddingVertical: 0.5,
                  borderRadius: 4,
                  overflow: 'hidden',
                }}
              >
                {RESIDENTS[actor.id].name}
              </Text>
            </View>
          </View>
        );
      })}

      {/* High-zIndex Speech & Thought Bubbles */}
      {actors.map((actor) => {
        if (!actor.visible || !actor.bubble) return null;
        const isThought = actor.bubble.kind === 'thought';
        const bubbleLeft = Math.max(8, Math.min(392, actor.position.x - 42));
        const bubbleTop = Math.max(6, actor.position.y - 54);
        return (
          <View
            key={`bubble-${actor.id}`}
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: bubbleLeft,
              top: bubbleTop,
              width: 84,
              paddingHorizontal: 5,
              paddingVertical: 3,
              borderRadius: 7,
              backgroundColor: isThought ? 'rgba(250, 245, 234, 0.96)' : '#FFF9EC',
              borderWidth: 0.8,
              borderStyle: isThought ? 'dashed' : 'solid',
              borderColor: isThought ? '#C7B59B' : '#C8A97F',
              zIndex: 420 + Math.round(actor.position.y),
              shadowColor: '#2B1B0E',
              shadowOpacity: 0.16,
              shadowRadius: 3,
              shadowOffset: { width: 0, height: 1 },
            }}
          >
            <Text
              numberOfLines={3}
              style={{
                fontSize: 6.5,
                lineHeight: 8.5,
                color: '#4B3A29',
                fontWeight: '600',
              }}
            >
              {RESIDENTS[actor.id].name}：{actor.bubble.text}
            </Text>
          </View>
        );
      })}
    </View>
  );
});
