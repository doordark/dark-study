import Ionicons from '@expo/vector-icons/Ionicons';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  HOUSE_FURNITURE,
  HOUSE_WORLD,
  HOUSE_ZONES,
  type HousePhotoFrameId,
  type HousePoint,
  type YujieClutterId,
} from '@/constants/farmHouseMap';
import { playSfx } from '@/services/soundEffects';
import { FarmHouseEngine, type HouseEngineSnapshot } from '@/utils/farmHouseEngine';
import {
  cycleHouseTvChannel,
  emptyHouseState,
  removeYujieClutterItem,
  toggleHouseTv,
  type FarmHouseState,
  type TVChannelId,
} from '@/utils/farmHouseState';
import { type ResidentId } from '@/utils/farmLife';
import type { IndoorSleeperId } from '@/utils/farmSleep';
import type { FarmWeather } from '@/utils/farmTown';
import type { SleepDeprivationStatus } from '@/utils/farmVisitors';
import {
  computeFarmWorldPresence,
  resolveMealWindow,
  type ResidentWorldPresence,
} from '@/utils/farmWorldPresence';
import { selectHaptic, tapHaptic } from '@/utils/haptics';
import { FarmButton, FarmText as Text } from './FarmSkin';
import { HouseActorLayer } from './house/HouseActorLayer';
import { HouseCameraViewport } from './house/HouseCameraViewport';
import {
  HouseInteractionSheet,
  type HouseInteractionTarget,
} from './house/HouseInteractionSheet';
import { HousePropsLayer } from './house/HousePropsLayer';

export interface HouseInteriorProps {
  visible: boolean;
  night: boolean;
  day: number;
  clock: string;
  hour?: number;
  now?: number;
  weather?: FarmWeather;
  sleepingResidents?: IndoorSleeperId[];
  tuckedInIds?: readonly ResidentId[];
  sleepDeprived?: boolean;
  sleepStatus?: SleepDeprivationStatus;
  worldPresence?: Record<ResidentId, ResidentWorldPresence>;
  houseState?: FarmHouseState;
  onClose: () => void;
  onSleep: (mode?: 'nap' | 'full') => void;
  onOpenFocus?: () => void;
  onOpenFishing?: () => void;
  onWakeResident?: (who: IndoorSleeperId) => void;
  onTuckInResident?: (who: IndoorSleeperId) => void;
  onPickUpClutter?: (itemId: YujieClutterId, byYujie?: boolean) => void;
  onToggleTv?: () => void;
  onChangeTvChannel?: (channel: TVChannelId) => void;
  onEatMeal?: () => void;
  onDrinkCalmingSoup?: () => void;
  onTriggerYardFeast?: () => void;
  onViewPhotoFrame?: (frameId: HousePhotoFrameId) => void;
  onFeedFish?: () => void;
  onTalkResident?: (who: ResidentId) => void;
  onJoinGroup?: (members: readonly ResidentId[]) => void;
  onShowToast?: (text: string, durationMs?: number) => void;
}

/**
 * Full-screen Stardew-style multi-room farm house (480x320 seamless world).
 * Features pan/pinch camera, hero follow, cross-room pathfinding, 2.5D Y-sorted props/actors,
 * interactive furniture, Yujie clutter tidy animation, and bedroom photo frame easter eggs.
 */
export function HouseInterior({
  visible,
  night,
  day,
  clock,
  hour,
  now,
  weather = 'clear',
  sleepingResidents = [],
  tuckedInIds = [],
  sleepDeprived = false,
  sleepStatus,
  worldPresence: externalPresence,
  houseState: externalHouseState,
  onClose,
  onSleep,
  onOpenFocus,
  onOpenFishing,
  onWakeResident,
  onTuckInResident,
  onPickUpClutter,
  onToggleTv,
  onChangeTvChannel,
  onEatMeal,
  onDrinkCalmingSoup,
  onTriggerYardFeast,
  onViewPhotoFrame,
  onFeedFish,
  onTalkResident,
  onJoinGroup,
  onShowToast,
}: HouseInteriorProps) {
  const reducedMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  const [fallbackNow] = useState(() => Date.now());
  const liveNow = now ?? fallbackNow;
  const resolvedHour = hour ?? new Date(liveNow).getHours();
  const resolvedMinute = new Date(liveNow).getMinutes();

  const [fallbackHouseState, setFallbackHouseState] = useState<FarmHouseState>(() =>
    emptyHouseState(day),
  );
  const houseState = externalHouseState ?? fallbackHouseState;

  const worldPresence = useMemo(() => {
    if (externalPresence) return externalPresence;
    return computeFarmWorldPresence({
      now: liveNow,
      day,
      hour: resolvedHour,
      minute: resolvedMinute,
      period: night ? 'night' : resolvedHour < 12 ? 'morning' : resolvedHour < 18 ? 'noon' : 'evening',
      weather,
      rainbow: false,
      night,
      houseState,
    });
  }, [externalPresence, liveNow, day, resolvedHour, resolvedMinute, night, weather, houseState]);

  const mealInfo = useMemo(
    () => resolveMealWindow(resolvedHour, resolvedMinute, day),
    [resolvedHour, resolvedMinute, day],
  );

  const engineRef = useRef<FarmHouseEngine | null>(null);
  const [snapshot, setSnapshot] = useState<HouseEngineSnapshot>(() =>
    new FarmHouseEngine(liveNow, worldPresence).snapshot(),
  );
  const [activeTarget, setActiveTarget] = useState<HouseInteractionTarget | null>(null);
  const [prevVisible, setPrevVisible] = useState(visible);
  if (prevVisible !== visible) {
    setPrevVisible(visible);
    if (visible) {
      setActiveTarget(null);
    }
  }
  const [walkRipple, setWalkRipple] = useState<{ id: number; x: number; y: number } | null>(null);
  const [sleepingMode, setSleepingMode] = useState<'nap' | 'full' | null>(null);
  const pendingTargetsRef = useRef<Map<string, HouseInteractionTarget>>(new Map());
  const rippleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sleepTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const presenceRef = useRef(worldPresence);
  const houseStateRef = useRef(houseState);
  const reducedRef = useRef(Boolean(reducedMotion));
  const onPickUpClutterRef = useRef(onPickUpClutter);
  const onViewPhotoFrameRef = useRef(onViewPhotoFrame);
  const onShowToastRef = useRef(onShowToast);

  useLayoutEffect(() => {
    presenceRef.current = worldPresence;
    houseStateRef.current = houseState;
    reducedRef.current = Boolean(reducedMotion);
    onPickUpClutterRef.current = onPickUpClutter;
    onViewPhotoFrameRef.current = onViewPhotoFrame;
    onShowToastRef.current = onShowToast;
  }, [worldPresence, houseState, reducedMotion, onPickUpClutter, onViewPhotoFrame, onShowToast]);

  const processEngineEvents = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const events = engine.drainEvents();
    for (const ev of events) {
      if (ev.type === 'player_arrived' && ev.targetId) {
        const target = pendingTargetsRef.current.get(ev.targetId);
        pendingTargetsRef.current.delete(ev.targetId);
        if (target) {
          setActiveTarget(target);
          if (target.kind === 'photo_frame') {
            onViewPhotoFrameRef.current?.(target.frameId);
          }
        }
      } else if (ev.type === 'clutter_picked') {
        if (onPickUpClutterRef.current) {
          onPickUpClutterRef.current(ev.itemId, true);
        } else {
          setFallbackHouseState((prev) => removeYujieClutterItem(prev, ev.itemId, ev.at));
        }
        if (ev.allDone) {
          onShowToastRef.current?.('玉洁把房间地上的衣物全收拾利索啦！');
        }
      }
    }
  }, []);

  useEffect(() => {
    if (!visible) return;
    const engine = new FarmHouseEngine(Date.now(), presenceRef.current);
    engineRef.current = engine;
    pendingTargetsRef.current.clear();

    const syncTimer = setTimeout(() => {
      setSnapshot(engine.snapshot());
    }, 0);

    const timer = setInterval(() => {
      const t = Date.now();
      engine.tick(t, {
        worldPresence: presenceRef.current,
        houseState: houseStateRef.current,
        reducedMotion: reducedRef.current,
      });
      processEngineEvents();
      setSnapshot(engine.snapshot());
    }, 500);

    return () => {
      clearTimeout(syncTimer);
      clearInterval(timer);
    };
  }, [visible, processEngineEvents]);

  useEffect(() => {
    return () => {
      if (rippleTimerRef.current) clearTimeout(rippleTimerRef.current);
      if (sleepTimerRef.current) clearTimeout(sleepTimerRef.current);
    };
  }, []);

  const sleeping = sleepingMode !== null;

  const close = useCallback(() => {
    if (sleeping) return;
    setActiveTarget(null);
    onClose();
  }, [sleeping, onClose]);

  const triggerSleep = useCallback(
    (mode: 'nap' | 'full') => {
      if (sleeping) return;
      setActiveTarget(null);
      setSleepingMode(mode);
      playSfx('farm_sleep', { volume: 0.72 });
      sleepTimerRef.current = setTimeout(() => {
        setSleepingMode(null);
        onSleep(mode);
      }, mode === 'nap' ? 900 : 1200);
    },
    [sleeping, onSleep],
  );

  const handleTapFloor = useCallback(
    (point: HousePoint) => {
      if (sleeping) return;
      const engine = engineRef.current;
      if (!engine) return;
      setActiveTarget(null);
      pendingTargetsRef.current.clear();
      engine.walkPlayerTo(point, Date.now());
      setSnapshot(engine.snapshot());

      const rid = Date.now();
      setWalkRipple({ id: rid, x: point.x, y: point.y });
      if (rippleTimerRef.current) clearTimeout(rippleTimerRef.current);
      rippleTimerRef.current = setTimeout(() => {
        setWalkRipple((prev) => (prev?.id === rid ? null : prev));
      }, 650);
    },
    [sleeping],
  );

  const handleInteract = useCallback(
    (target: HouseInteractionTarget, approach: HousePoint) => {
      if (sleeping) return;
      tapHaptic();
      const engine = engineRef.current;
      if (!engine) {
        setActiveTarget(target);
        if (target.kind === 'photo_frame') onViewPhotoFrame?.(target.frameId);
        return;
      }
      const key = `${target.kind}:${Date.now()}`;
      pendingTargetsRef.current.clear();
      pendingTargetsRef.current.set(key, target);
      engine.walkPlayerTo(approach, Date.now(), key);
      processEngineEvents();
      setSnapshot(engine.snapshot());
    },
    [sleeping, processEngineEvents, onViewPhotoFrame],
  );

  const handleToggleTv = useCallback(() => {
    const nextOn = !houseState.tv.on;
    if (onToggleTv) {
      onToggleTv();
    } else {
      setFallbackHouseState((prev) => toggleHouseTv(prev, nextOn));
    }
    engineRef.current?.notifyTvChannelChanged(houseState.tv.channel, nextOn, Date.now());
    setSnapshot(engineRef.current ? engineRef.current.snapshot() : snapshot);
  }, [houseState.tv.on, houseState.tv.channel, onToggleTv, snapshot]);

  const handleChangeTvChannel = useCallback(
    (channel: TVChannelId) => {
      if (onChangeTvChannel) {
        onChangeTvChannel(channel);
      } else {
        setFallbackHouseState((prev) => cycleHouseTvChannel(prev, channel));
      }
      engineRef.current?.notifyTvChannelChanged(channel, true, Date.now());
      if (engineRef.current) setSnapshot(engineRef.current.snapshot());
    },
    [onChangeTvChannel],
  );

  const handlePickUpClutter = useCallback(
    (itemId: YujieClutterId) => {
      if (onPickUpClutter) {
        onPickUpClutter(itemId, false);
      } else {
        setFallbackHouseState((prev) => removeYujieClutterItem(prev, itemId, Date.now()));
      }
      onShowToast?.('顺手帮玉洁收好了一件衣物。');
    },
    [onPickUpClutter, onShowToast],
  );

  const handleAskYujieTidy = useCallback(() => {
    const items = houseState.yujieClutter.items;
    if (!items.length) return;
    const started = engineRef.current?.startYujieTidy(items, Date.now());
    if (started && engineRef.current) {
      setSnapshot(engineRef.current.snapshot());
      onShowToast?.('玉洁正挨件跑去把屋里收拾干净…');
    }
  }, [houseState.yujieClutter.items, onShowToast]);

  const indoorResidents = useMemo(
    () =>
      snapshot.actors
        .filter((a) => a.visible && !a.sleeping && a.id !== 'chicken')
        .map((a) => a.id),
    [snapshot.actors],
  );

  const doorAtPc = snapshot.actors.some(
    (a) => a.visible && a.id === 'door' && a.action === 'work_pc',
  );
  const guCooking = snapshot.actors.some(
    (a) => a.visible && a.id === 'gu' && a.action === 'cook_stove',
  );

  const zoneMeta = HOUSE_ZONES[snapshot.player.zone];
  const bgMain = night ? '#141925' : '#EFE3C8';
  const hudBg = night ? 'rgba(20, 26, 38, 0.92)' : 'rgba(255, 249, 236, 0.94)';
  const hudBorder = night ? 'rgba(229, 196, 132, 0.28)' : '#D7C098';
  const ink = night ? '#F6EEDC' : '#59432E';
  const subInk = night ? '#B8C3D0' : '#7D684D';

  const activeIndoorCount = snapshot.actors.filter((a) => a.visible).length;
  const sleepingCount = sleepingResidents.length;

  return (
    <Modal
      visible={visible}
      animationType={reducedMotion ? 'none' : 'fade'}
      onRequestClose={close}
      statusBarTranslucent
      navigationBarTranslucent
    >
      {visible ? (
        <GestureHandlerRootView style={{ flex: 1 }}>
          <View
            style={{
              flex: 1,
              paddingTop: insets.top,
              paddingBottom: insets.bottom,
              backgroundColor: bgMain,
            }}
          >
            <StatusBar style={night ? 'light' : 'dark'} />

            {/* Compact Top HUD (no room-switching tabs!) */}
            <View
              style={[
                styles.topHud,
                { backgroundColor: hudBg, borderBottomColor: hudBorder },
              ]}
            >
              <FarmButton
                onPress={close}
                disabled={sleeping}
                tone="paper"
                accessibilityLabel="离开小屋返回农场"
                style={{ width: 40, paddingHorizontal: 0 }}
              >
                <Ionicons name="chevron-back" size={20} color="#76583B" />
              </FarmButton>

              <View style={{ flex: 1 }}>
                <Text variant="title" numberOfLines={1} style={{ color: ink, fontSize: 15.5, fontWeight: '800' }}>
                  {zoneMeta.name}
                </Text>
                <Text numberOfLines={1} style={{ color: subInk, fontSize: 11, marginTop: 1 }}>
                  第 {day} 天 · {clock} · 屋内 {activeIndoorCount} 位
                  {night && sleepingCount > 0 ? `（${sleepingCount} 人熟睡）` : ''}
                  {sleepStatus?.active
                    ? ` · ${sleepStatus.label}`
                    : sleepDeprived
                      ? ' · 略感困倦'
                      : ''}
                </Text>
              </View>

              {onJoinGroup && indoorResidents.length >= 2 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="客厅或餐桌群聊"
                  disabled={sleeping}
                  onPress={() => {
                    selectHaptic();
                    onJoinGroup(indoorResidents);
                  }}
                  style={[
                    styles.groupChatBtn,
                    {
                      backgroundColor: night ? '#D9B675' : '#6E8857',
                      borderColor: night ? '#F0D39A' : '#556D41',
                    },
                  ]}
                >
                  <Ionicons
                    name="chatbubbles-outline"
                    size={13.5}
                    color={night ? '#35230E' : '#FFFDF6'}
                  />
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: '800',
                      color: night ? '#35230E' : '#FFFDF6',
                    }}
                  >
                    客厅/餐桌群聊
                  </Text>
                </Pressable>
              ) : null}
            </View>

            {/* Seamless Multi-Room 480x320 Stardew House Viewport */}
            <HouseCameraViewport
              worldWidth={HOUSE_WORLD.width}
              worldHeight={HOUSE_WORLD.height}
              followTarget={snapshot.player.position}
              night={night}
              disabled={sleeping}
              onTapFloor={handleTapFloor}
            >
              <HousePropsLayer
                night={night}
                day={day}
                weather={weather}
                houseState={houseState}
                mealActive={mealInfo.active}
                doorAtPc={doorAtPc}
                guCooking={guCooking}
                active={visible && !sleeping}
                walkRipple={walkRipple}
                onInteract={handleInteract}
              />

              <HouseActorLayer
                player={snapshot.player}
                actors={snapshot.actors}
                night={night}
                active={visible && !sleeping}
                onTalkResident={
                  onTalkResident
                    ? (who) => {
                        tapHaptic();
                        onTalkResident(who);
                      }
                    : undefined
                }
                onTapBed={(zone) => {
                  handleInteract({ kind: 'bed', zone }, HOUSE_FURNITURE.beds[zone].approach);
                }}
              />
            </HouseCameraViewport>

            {/* Subtle status tip pill at bottom-left */}
            {!activeTarget && !sleeping ? (
              <View pointerEvents="none" style={styles.hintPillWrap}>
                <View
                  style={[
                    styles.hintPill,
                    { backgroundColor: hudBg, borderColor: hudBorder },
                  ]}
                >
                  <Text numberOfLines={1} style={{ color: subInk, fontSize: 10.5 }}>
                    轻点地板走动 · 轻点家具/相框/电视/衣物/家人互动
                    {houseState.yujieClutter.items.length > 0
                      ? ` · 玉洁衣物剩 ${houseState.yujieClutter.items.length} 件`
                      : ''}
                  </Text>
                </View>
              </View>
            ) : null}

            {/* Contextual Furniture & Photo Frame Modal / Sheet */}
            <HouseInteractionSheet
              target={activeTarget}
              night={night}
              day={day}
              now={liveNow}
              weather={weather}
              houseState={houseState}
              worldPresence={worldPresence}
              tuckedInIds={tuckedInIds}
              sleepStatus={sleepStatus}
              sleepingBusy={sleeping}
              onClose={() => setActiveTarget(null)}
              onSleep={(mode) => triggerSleep(mode)}
              onTuckInResident={onTuckInResident}
              onWakeResident={onWakeResident}
              onToggleTv={handleToggleTv}
              onChangeTvChannel={handleChangeTvChannel}
              onEatMeal={() => {
                onEatMeal?.();
                if (!onEatMeal) {
                  onShowToast?.('大家一起吃了顿热腾腾的家常饭！');
                }
              }}
              onDrinkCalmingSoup={() => {
                onDrinkCalmingSoup?.();
                if (!onDrinkCalmingSoup) {
                  onShowToast?.('喝完顾熬的草药安神汤，精神一下子清爽多了！');
                }
              }}
              onTriggerYardFeast={() => {
                onTriggerYardFeast?.();
                onClose();
              }}
              onOpenFocus={onOpenFocus}
              onOpenFishing={onOpenFishing}
              onFeedFish={() => {
                onFeedFish?.();
                if (!onFeedFish) {
                  onShowToast?.('撒了一小撮鱼食，小金鱼开心地吐出一串泡泡！');
                }
              }}
              onPickUpClutter={handlePickUpClutter}
              onAskYujieTidy={handleAskYujieTidy}
              onTalkResident={onTalkResident}
              onLeaveHouse={close}
            />

            {/* Cozy Sleep Transition Overlay */}
            {sleeping ? (
              <Animated.View
                entering={reducedMotion ? undefined : FadeIn.duration(220)}
                style={[
                  StyleSheet.absoluteFill,
                  {
                    backgroundColor: 'rgba(6,10,22,0.96)',
                    alignItems: 'center',
                    justifyContent: 'center',
                    zIndex: 90,
                  },
                ]}
              >
                <Ionicons
                  name={sleepingMode === 'nap' ? 'partly-sunny' : 'moon'}
                  size={34}
                  color="#F5C466"
                />
                <Text style={{ color: '#F6EEDC', fontSize: 22, marginTop: 16, letterSpacing: 6 }}>
                  {sleepingMode === 'nap' ? '小 憩 中 …' : 'Z z z …'}
                </Text>
                <Text style={{ color: '#AEB9B0', fontSize: 12, marginTop: 12 }}>
                  {sleepingMode === 'nap'
                    ? '眯一小会儿，给作物和全家充个电'
                    : '一夜好眠，等清晨阳光照进菜田'}
                </Text>
              </Animated.View>
            ) : null}
          </View>
        </GestureHandlerRootView>
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  topHud: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 10,
    borderBottomWidth: 1,
    zIndex: 30,
  },
  groupChatBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 99,
    borderWidth: 1,
  },
  hintPillWrap: {
    position: 'absolute',
    left: 12,
    bottom: 50,
    maxWidth: '72%',
    zIndex: 25,
  },
  hintPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 99,
    borderWidth: 1,
  },
});
