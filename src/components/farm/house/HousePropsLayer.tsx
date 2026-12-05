import { memo, useEffect } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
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
import {
  HOUSE_FURNITURE,
  HOUSE_WORLD,
  YUJIE_CLUTTER_IDS,
  type HousePhotoFrameId,
  type HousePoint,
} from '@/constants/farmHouseMap';
import { useSettings } from '@/store/useSettings';
import { TV_CHANNELS, type FarmHouseState } from '@/utils/farmHouseState';
import type { FarmWeather } from '@/utils/farmTown';
import { renderQuality } from '@/utils/renderQuality';
import { HOUSE_FISHBOWL_HOLDS } from '../farmCharacterAnimation';
import {
  HOUSE_CLUTTER_ATLAS,
  HOUSE_DYNAMIC_PROPS_ATLAS,
  HOUSE_FLOORPLAN_DAY,
  HOUSE_FLOORPLAN_NIGHT,
  HOUSE_PHOTO_ASSETS,
  HOUSE_PHOTO_FRAMES_ATLAS,
  HOUSE_TV_CHANNEL_VISUALS,
  HOUSE_WINDOWS,
} from './houseAssets';
import type { HouseInteractionTarget } from './HouseInteractionSheet';

export interface HousePropsLayerProps {
  night: boolean;
  day: number;
  weather: FarmWeather;
  houseState: FarmHouseState;
  mealActive: boolean;
  doorAtPc: boolean;
  guCooking: boolean;
  active: boolean;
  walkRipple: { id: number; x: number; y: number } | null;
  onInteract: (target: HouseInteractionTarget, approach: HousePoint) => void;
}

function SteamWisp({ left, top, delay, active }: { left: number; top: number; delay: number; active: boolean }) {
  const progress = useSharedValue(0);
  useEffect(() => {
    if (!active) {
      cancelAnimation(progress);
      progress.value = 0;
      return;
    }
    progress.value = withDelay(
      delay,
      withRepeat(withTiming(1, { duration: 1900, easing: Easing.out(Easing.quad) }), -1, false),
    );
    return () => cancelAnimation(progress);
  }, [active, delay, progress]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: progress.value < 0.2 ? progress.value / 0.2 : (1 - progress.value) * 0.72,
    transform: [
      { translateX: Math.sin(progress.value * Math.PI * 2) * 1.8 },
      { translateY: -progress.value * 9 },
      { scale: 0.7 + progress.value * 0.55 },
    ],
  }));

  if (!active) return null;
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          left,
          top,
          width: 4,
          height: 4,
          borderRadius: 2,
          backgroundColor: 'rgba(255, 250, 238, 0.85)',
        },
        animStyle,
      ]}
    />
  );
}

function WindowRainStreaks({
  x,
  y,
  w,
  h,
  active,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  active: boolean;
}) {
  const drop = useSharedValue(0);
  useEffect(() => {
    if (!active) {
      cancelAnimation(drop);
      drop.value = 0;
      return;
    }
    drop.value = withRepeat(withTiming(1, { duration: 760, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(drop);
  }, [active, drop]);

  const streakStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: drop.value * 8 - 4 }, { translateX: -drop.value * 2 }],
  }));

  if (!active) return null;
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: w,
        height: h,
        overflow: 'hidden',
        borderRadius: 2,
      }}
    >
      <Animated.View style={[{ position: 'absolute', left: -4, top: -6, right: -4, bottom: -6 }, streakStyle]}>
        {[0.18, 0.44, 0.68, 0.86].map((rx, i) => (
          <View
            key={rx}
            style={{
              position: 'absolute',
              left: w * rx,
              top: (i % 2) * 5,
              width: 1,
              height: h * 0.6,
              backgroundColor: 'rgba(202, 230, 255, 0.55)',
              transform: [{ rotate: '14deg' }],
            }}
          />
        ))}
      </Animated.View>
    </View>
  );
}

/**
 * Renders the 480x320 seamless house floorplan (day/night crossfade),
 * weather window overlays, 3 independent bedroom photo frames,
 * Yujie's 5 independent clothing clutter sprites, TV screen, dining spread/soup,
 * master PC glow, Weigang's animated fishbowl, and furniture hitzones.
 */
export const HousePropsLayer = memo(function HousePropsLayer({
  night,
  day,
  weather,
  houseState,
  mealActive,
  doorAtPc,
  guCooking,
  active,
  walkRipple,
  onInteract,
}: HousePropsLayerProps) {
  const reducedMotion = useReducedMotion();
  const qualityValue = useSettings((s) => s.renderQuality);
  const quality = renderQuality(qualityValue);
  const nightBlend = useSharedValue(night ? 1 : 0);

  useEffect(() => {
    nightBlend.value = withTiming(night ? 1 : 0, {
      duration: reducedMotion ? 0 : 520,
      easing: Easing.inOut(Easing.quad),
    });
  }, [night, reducedMotion, nightBlend]);

  const nightStyle = useAnimatedStyle(() => ({
    opacity: nightBlend.value,
  }));

  const animateProps = active && !reducedMotion && quality.idleAnimation;
  const tvChannelMeta = TV_CHANNELS[houseState.tv.channel];
  const tvVisual = HOUSE_TV_CHANNEL_VISUALS[houseState.tv.channel];
  const showMealSpread = mealActive;
  const showSoupPot = mealActive || guCooking || houseState.dining.soupCookedDay === day;

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {/* Base day/night floorplan (1920x1280 WebP mapped to 480x320) */}
      <Image
        pointerEvents="none"
        source={HOUSE_FLOORPLAN_DAY}
        resizeMode="stretch"
        fadeDuration={0}
        style={{ width: HOUSE_WORLD.width, height: HOUSE_WORLD.height }}
      />
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, nightStyle]}>
        <Image
          source={HOUSE_FLOORPLAN_NIGHT}
          resizeMode="stretch"
          fadeDuration={0}
          style={{ width: HOUSE_WORLD.width, height: HOUSE_WORLD.height }}
        />
      </Animated.View>

      {/* Window night moonlight & rain streaks */}
      {HOUSE_WINDOWS.map((win) => (
        <View
          key={win.id}
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: win.glassRect.x,
            top: win.glassRect.y,
            width: win.glassRect.w,
            height: win.glassRect.h,
            overflow: 'hidden',
            zIndex: 4,
          }}
        >
          {night ? (
            <View style={{ opacity: 0.72 }}>
              <AtlasSprite
                source={HOUSE_DYNAMIC_PROPS_ATLAS}
                columns={5}
                rows={3}
                row={1}
                column={4}
                width={win.glassRect.w}
                height={win.glassRect.h}
              />
            </View>
          ) : null}
          {weather === 'rain' ? (
            <>
              <View style={{ position: 'absolute', left: 0, top: 0, opacity: 0.66 }}>
                <AtlasSprite
                  source={HOUSE_DYNAMIC_PROPS_ATLAS}
                  columns={5}
                  rows={3}
                  row={1}
                  column={3}
                  width={win.glassRect.w}
                  height={win.glassRect.h}
                />
              </View>
              <WindowRainStreaks
                x={0}
                y={0}
                w={win.glassRect.w}
                h={win.glassRect.h}
                active={active && !reducedMotion && quality.rain}
              />
            </>
          ) : null}
        </View>
      ))}

      {/* Warm night lamp glow at master desk */}
      {night ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: HOUSE_FURNITURE.masterPc.rect.x + 12,
            top: HOUSE_FURNITURE.masterPc.rect.y - 8,
            opacity: 0.42,
            zIndex: 5,
          }}
        >
          <AtlasSprite
            source={HOUSE_DYNAMIC_PROPS_ATLAS}
            columns={5}
            rows={3}
            row={2}
            column={4}
            width={40}
            height={40}
          />
        </View>
      ) : null}

      {/* Master PC active screen glow */}
      {(night || doorAtPc) ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: HOUSE_FURNITURE.masterPc.screenRect.x - 1,
            top: HOUSE_FURNITURE.masterPc.screenRect.y - 3,
            zIndex: 6,
          }}
        >
          <AtlasSprite
            source={HOUSE_DYNAMIC_PROPS_ATLAS}
            columns={5}
            rows={3}
            row={1}
            column={2}
            width={18}
            height={18}
          />
        </View>
      ) : null}

      {/* Dynamic Living Room TV Screen */}
      {houseState.tv.on ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: HOUSE_FURNITURE.tv.rect.x + 5,
            top: HOUSE_FURNITURE.tv.rect.y - 2,
            zIndex: 7,
          }}
        >
          {night ? (
            <View
              style={{
                position: 'absolute',
                left: -6,
                top: -4,
                width: 58,
                height: 46,
                borderRadius: 16,
                backgroundColor: tvVisual.glowColor,
              }}
            />
          ) : null}
          <AtlasSprite
            source={HOUSE_DYNAMIC_PROPS_ATLAS}
            columns={5}
            rows={3}
            row={0}
            column={tvChannelMeta.index}
            width={46}
            height={36}
          />
        </View>
      ) : null}

      {/* Dining Table Meal Spread & Calming Soup Pot */}
      {showMealSpread ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: HOUSE_FURNITURE.dining.mealSpreadRect.x - 2,
            top: HOUSE_FURNITURE.dining.mealSpreadRect.y - 22,
            zIndex: 256,
          }}
        >
          <AtlasSprite
            source={HOUSE_DYNAMIC_PROPS_ATLAS}
            columns={5}
            rows={3}
            row={1}
            column={0}
            width={66}
            height={66}
          />
        </View>
      ) : null}

      {showSoupPot ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: HOUSE_FURNITURE.dining.soupPotPos.x - 9,
            top: HOUSE_FURNITURE.dining.soupPotPos.y - 11,
            zIndex: 262,
          }}
        >
          <AtlasSprite
            source={HOUSE_DYNAMIC_PROPS_ATLAS}
            columns={5}
            rows={3}
            row={1}
            column={1}
            width={18}
            height={18}
          />
          <SteamWisp left={5} top={-2} delay={0} active={animateProps} />
          <SteamWisp left={10} top={-4} delay={650} active={animateProps} />
        </View>
      ) : null}

      {/* Weigang's Animated Fishbowl */}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: HOUSE_FURNITURE.weigangCorner.fishbowlRect.x - 2,
          top: HOUSE_FURNITURE.weigangCorner.fishbowlRect.y - 1,
          zIndex: 10,
        }}
      >
        <AnimatedAtlas
          source={HOUSE_DYNAMIC_PROPS_ATLAS}
          columns={5}
          rows={3}
          frames={[10, 11, 12, 13]}
          holds={HOUSE_FISHBOWL_HOLDS}
          width={22}
          height={22}
          active={animateProps}
        />
      </View>

      {/* 3 Independent Bedroom Photo Frames (frame PNG + compressed WebP thumbnail inside) */}
      {(['yujie', 'xiaoba', 'weigang'] as readonly HousePhotoFrameId[]).map((fid) => {
        const frame = HOUSE_FURNITURE.photoFrames[fid];
        return (
          <Pressable
            key={fid}
            accessibilityRole="button"
            accessibilityLabel={frame.title}
            onPress={() => onInteract({ kind: 'photo_frame', frameId: fid }, frame.approach)}
            style={{
              position: 'absolute',
              left: frame.rect.x,
              top: frame.rect.y,
              width: frame.rect.w,
              height: frame.rect.h,
              zIndex: 18,
            }}
          >
            <Image
              source={HOUSE_PHOTO_ASSETS[fid]}
              resizeMode="cover"
              fadeDuration={0}
              style={{
                position: 'absolute',
                left: frame.innerRect.x - frame.rect.x,
                top: frame.innerRect.y - frame.rect.y,
                width: frame.innerRect.w,
                height: frame.innerRect.h,
                borderRadius: 1,
              }}
            />
            <AtlasSprite
              source={HOUSE_PHOTO_FRAMES_ATLAS}
              columns={3}
              rows={1}
              row={0}
              column={frame.col}
              width={frame.rect.w}
              height={frame.rect.h}
            />
          </Pressable>
        );
      })}

      {/* Yujie's 5 Independent Clothing Clutter Sprites (render ONLY when remaining in state) */}
      {YUJIE_CLUTTER_IDS.map((itemId) => {
        if (!houseState.yujieClutter.items.includes(itemId)) return null;
        const slot = HOUSE_FURNITURE.yujieClutterSlots[itemId];
        return (
          <Pressable
            key={itemId}
            accessibilityRole="button"
            accessibilityLabel={slot.label}
            hitSlop={4}
            onPress={() => onInteract({ kind: 'clutter', itemId }, slot.approach)}
            style={{
              position: 'absolute',
              left: slot.rect.x,
              top: slot.rect.y,
              width: slot.rect.w,
              height: slot.rect.h,
              zIndex: 19,
            }}
          >
            <AtlasSprite
              source={HOUSE_CLUTTER_ATLAS}
              columns={5}
              rows={1}
              row={0}
              column={slot.col}
              width={slot.rect.w}
              height={slot.rect.h}
            />
          </Pressable>
        );
      })}

      {/* Interactive Furniture Hitzones */}
      {(['master', 'xiaoba', 'yujie', 'weigang'] as const).map((zone) => {
        const bed = HOUSE_FURNITURE.beds[zone];
        return (
          <Pressable
            key={`bed-${zone}`}
            accessibilityRole="button"
            accessibilityLabel={bed.label}
            onPress={() => onInteract({ kind: 'bed', zone }, bed.approach)}
            style={{
              position: 'absolute',
              left: bed.rect.x,
              top: bed.rect.y,
              width: bed.rect.w,
              height: bed.rect.h,
              zIndex: 15,
            }}
          />
        );
      })}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={HOUSE_FURNITURE.tv.label}
        onPress={() => onInteract({ kind: 'tv' }, HOUSE_FURNITURE.tv.approach)}
        style={{
          position: 'absolute',
          left: HOUSE_FURNITURE.tv.rect.x,
          top: HOUSE_FURNITURE.tv.rect.y,
          width: HOUSE_FURNITURE.tv.rect.w,
          height: HOUSE_FURNITURE.tv.rect.h,
          zIndex: 16,
        }}
      />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={HOUSE_FURNITURE.dining.label}
        onPress={() => onInteract({ kind: 'dining' }, HOUSE_FURNITURE.dining.approach)}
        style={{
          position: 'absolute',
          left: HOUSE_FURNITURE.dining.tableRect.x,
          top: HOUSE_FURNITURE.dining.tableRect.y,
          width: HOUSE_FURNITURE.dining.tableRect.w,
          height: HOUSE_FURNITURE.dining.tableRect.h,
          zIndex: 16,
        }}
      />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="厨房灶台"
        onPress={() => onInteract({ kind: 'dining' }, HOUSE_FURNITURE.dining.stoveApproach)}
        style={{
          position: 'absolute',
          left: HOUSE_FURNITURE.dining.stoveRect.x,
          top: HOUSE_FURNITURE.dining.stoveRect.y,
          width: HOUSE_FURNITURE.dining.stoveRect.w,
          height: HOUSE_FURNITURE.dining.stoveRect.h,
          zIndex: 16,
        }}
      />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={HOUSE_FURNITURE.masterPc.label}
        onPress={() => onInteract({ kind: 'master_pc' }, HOUSE_FURNITURE.masterPc.approach)}
        style={{
          position: 'absolute',
          left: HOUSE_FURNITURE.masterPc.rect.x,
          top: HOUSE_FURNITURE.masterPc.rect.y,
          width: HOUSE_FURNITURE.masterPc.rect.w,
          height: HOUSE_FURNITURE.masterPc.rect.h,
          zIndex: 16,
        }}
      />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={HOUSE_FURNITURE.weigangCorner.label}
        onPress={() => onInteract({ kind: 'weigang_corner' }, HOUSE_FURNITURE.weigangCorner.approach)}
        style={{
          position: 'absolute',
          left: Math.min(HOUSE_FURNITURE.weigangCorner.rodRect.x, HOUSE_FURNITURE.weigangCorner.fishbowlRect.x),
          top: Math.min(HOUSE_FURNITURE.weigangCorner.rodRect.y, HOUSE_FURNITURE.weigangCorner.fishbowlRect.y),
          width: 64,
          height: 44,
          zIndex: 16,
        }}
      />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={HOUSE_FURNITURE.frontDoor.label}
        onPress={() => onInteract({ kind: 'front_door' }, HOUSE_FURNITURE.frontDoor.approach)}
        style={{
          position: 'absolute',
          left: HOUSE_FURNITURE.frontDoor.rect.x,
          top: HOUSE_FURNITURE.frontDoor.rect.y,
          width: HOUSE_FURNITURE.frontDoor.rect.w,
          height: HOUSE_FURNITURE.frontDoor.rect.h,
          zIndex: 16,
        }}
      />

      {/* Tap-to-walk ground ripple */}
      {walkRipple ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: walkRipple.x - 6,
            top: walkRipple.y - 3,
            width: 12,
            height: 6,
            borderRadius: 6,
            borderWidth: 1.2,
            borderColor: night ? 'rgba(246, 224, 165, 0.72)' : 'rgba(110, 142, 75, 0.75)',
            backgroundColor: night ? 'rgba(246, 224, 165, 0.22)' : 'rgba(146, 186, 98, 0.22)',
            zIndex: 20,
          }}
        />
      ) : null}
    </View>
  );
});
