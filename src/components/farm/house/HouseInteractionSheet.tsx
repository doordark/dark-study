import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInUp, useReducedMotion } from 'react-native-reanimated';
import {
  HOUSE_FURNITURE,
  type HousePhotoFrameId,
  type YujieClutterId,
} from '@/constants/farmHouseMap';
import { playSfx } from '@/services/soundEffects';
import {
  TV_CHANNEL_IDS,
  TV_CHANNELS,
  isYardFeastActive,
  type FarmHouseState,
  type TVChannelId,
} from '@/utils/farmHouseState';
import { RESIDENTS, type ResidentId } from '@/utils/farmLife';
import { SLEEPING_DREAMS, type IndoorSleeperId } from '@/utils/farmSleep';
import type { FarmWeather } from '@/utils/farmTown';
import type { SleepDeprivationStatus } from '@/utils/farmVisitors';
import type { ResidentWorldPresence } from '@/utils/farmWorldPresence';
import { selectHaptic, tapHaptic } from '@/utils/haptics';
import { FarmPropSprite } from '../CropSprite';
import { FarmPersonSprite } from '../FarmPersonSprite';
import { FarmButton, FarmIconBadge, FarmPressable, FarmText as Text } from '../FarmSkin';
import {
  HOUSE_PHOTO_ASSETS,
  HOUSE_PHOTO_META,
  HOUSE_TV_CHANNELS,
} from './houseAssets';

export type HouseInteractionTarget =
  | { kind: 'bed'; zone: 'master' | 'xiaoba' | 'yujie' | 'weigang' }
  | { kind: 'tv' }
  | { kind: 'dining' }
  | { kind: 'master_pc' }
  | { kind: 'weigang_corner' }
  | { kind: 'photo_frame'; frameId: HousePhotoFrameId }
  | { kind: 'clutter'; itemId: YujieClutterId }
  | { kind: 'front_door' };

export interface HouseInteractionSheetProps {
  target: HouseInteractionTarget | null;
  night: boolean;
  day: number;
  now: number;
  weather: FarmWeather;
  houseState: FarmHouseState;
  worldPresence: Record<ResidentId, ResidentWorldPresence>;
  tuckedInIds: readonly ResidentId[];
  sleepStatus?: SleepDeprivationStatus;
  sleepingBusy: boolean;
  onClose: () => void;
  onSleep: (mode: 'nap' | 'full') => void;
  onTuckInResident?: (who: IndoorSleeperId) => void;
  onWakeResident?: (who: IndoorSleeperId) => void;
  onToggleTv: () => void;
  onChangeTvChannel: (channel: TVChannelId) => void;
  onEatMeal: () => void;
  onDrinkCalmingSoup: () => void;
  onTriggerYardFeast: () => void;
  onOpenFocus?: () => void;
  onOpenFishing?: () => void;
  onFeedFish?: () => void;
  onPickUpClutter: (itemId: YujieClutterId) => void;
  onAskYujieTidy: () => void;
  onTalkResident?: (who: ResidentId) => void;
  onLeaveHouse: () => void;
}

const DOOR_CODING_EASTER_EGGS = [
  '终端里正跑着 `farmHouseEngine`：”顾说再调一行像素碰撞就罚我刷三天碗……“',
  '便签贴在屏幕右下角：”记得把课表和农场的作息都调温柔一点，别总熬大夜。“',
  '草稿文件夹叫 `doordoor_v99_final_really`——里面全是给家人画的小游戏原型。',
  '屏幕上闪着一行注释：`// TODO: 等大家睡着了偷偷加个彩蛋进去`。',
] as const;

const FISHING_LUCK_LINES = [
  '今日水色清亮，池塘南侧水草边说不定蹲着金灿灿的锦鲤！',
  '微风正好，唯刚的备用浮漂都擦得锃亮，下竿手感一准稳。',
  '水面轻轻冒泡——今天特别适合用玉米饵碰碰运气，兴许还能捞到漂流瓶！',
  '哪怕暂时空军也没关系，在池边吹吹风发呆也是顶好的休息。',
] as const;

export function HouseInteractionSheet({
  target,
  night,
  day,
  now,
  weather,
  houseState,
  worldPresence,
  tuckedInIds,
  sleepStatus,
  sleepingBusy,
  onClose,
  onSleep,
  onTuckInResident,
  onWakeResident,
  onToggleTv,
  onChangeTvChannel,
  onEatMeal,
  onDrinkCalmingSoup,
  onTriggerYardFeast,
  onOpenFocus,
  onOpenFishing,
  onFeedFish,
  onPickUpClutter,
  onAskYujieTidy,
  onTalkResident,
  onLeaveHouse,
}: HouseInteractionSheetProps) {
  const reducedMotion = useReducedMotion();
  const [pcEggIndex, setPcEggIndex] = useState<number | null>(null);
  const [fishFedCount, setFishFedCount] = useState(0);
  const [luckShown, setLuckShown] = useState(false);
  const [prevTarget, setPrevTarget] = useState(target);

  if (prevTarget !== target) {
    setPrevTarget(target);
    setPcEggIndex(null);
    setLuckShown(false);
  }

  if (!target) return null;

  const cardBg = night ? '#1E2534' : '#FFF9EC';
  const cardBorder = night ? 'rgba(229, 196, 132, 0.34)' : '#D7BE93';
  const ink = night ? '#F6EEDC' : '#59432E';
  const subInk = night ? '#B8C3D0' : '#7E6A50';
  const tuckedSet = new Set(tuckedInIds);
  const yardFeastActive = isYardFeastActive(houseState, now);

  /* Special nostalgic wooden-frame modal for the 3 brothers' bedroom photos */
  if (target.kind === 'photo_frame') {
    const meta = HOUSE_PHOTO_META[target.frameId];
    const alreadyViewed = Boolean(houseState.viewedPhotos?.includes(target.frameId));
    return (
      <Modal
        visible
        transparent
        animationType={reducedMotion ? 'none' : 'fade'}
        onRequestClose={onClose}
        statusBarTranslucent
      >
        <View style={styles.photoBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
          <Animated.View
            entering={reducedMotion ? undefined : FadeIn.duration(180)}
            style={styles.photoModalOuter}
          >
            {/* Outer warm wood frame */}
            <View style={styles.woodFrameOuter}>
              <View style={styles.woodFrameInner}>
                <Image
                  source={HOUSE_PHOTO_ASSETS[target.frameId]}
                  resizeMode="cover"
                  style={styles.photoImage}
                />
              </View>
            </View>

            <View style={styles.photoInfoBox}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text variant="title" style={styles.photoTitle}>{meta.title}</Text>
                  <Text style={styles.photoSubtitle}>{meta.subtitle}</Text>
                </View>
                <View style={styles.memoryBadge}>
                  <Text style={styles.memoryBadgeText}>
                    {alreadyViewed ? '珍藏回忆 ✓' : '彩蛋回忆 +3'}
                  </Text>
                </View>
              </View>

              <Text style={styles.photoCaption}>{meta.caption}</Text>

              <View style={styles.brotherQuoteBox}>
                <FarmIconBadge size={36} tone="warm">
                  <FarmPersonSprite who={meta.resident} size={24} active={false} centered />
                </FarmIconBadge>
                <View style={{ flex: 1 }}>
                  <Text style={styles.brotherQuoteName}>{RESIDENTS[meta.resident].name} 嘀咕道：</Text>
                  <Text style={styles.brotherQuoteText}>{meta.brotherReaction}</Text>
                </View>
              </View>

              <View style={styles.rowGap}>
                {onTalkResident ? (
                  <FarmButton
                    tone="sage"
                    style={{ flex: 1 }}
                    onPress={() => {
                      tapHaptic();
                      onClose();
                      onTalkResident(meta.resident);
                    }}
                  >
                    <Ionicons name="chatbubble-ellipses-outline" size={15} color="#445A30" />
                    <Text variant="label" style={{ color: '#445A30', fontSize: 12 }}>
                      找{RESIDENTS[meta.resident].name}聊聊
                    </Text>
                  </FarmButton>
                ) : null}
                <FarmButton
                  tone="paper"
                  style={{ flex: onTalkResident ? 0.65 : 1 }}
                  onPress={onClose}
                >
                  <Text variant="label" style={{ color: '#6E5336', fontSize: 12 }}>放回墙上</Text>
                </FarmButton>
              </View>
            </View>
          </Animated.View>
        </View>
      </Modal>
    );
  }

  return (
    <View pointerEvents="box-none" style={styles.sheetOverlay}>
      <Pressable
        accessibilityLabel="关闭家具操作面板"
        onPress={onClose}
        style={styles.sheetScrim}
      />
      <Animated.View
        entering={reducedMotion ? undefined : FadeInUp.duration(180)}
        style={[
          styles.sheetCard,
          { backgroundColor: cardBg, borderColor: cardBorder },
        ]}
      >
        <View style={styles.sheetHeader}>
          <View style={{ flex: 1 }}>
            <Text variant="title" style={{ color: ink, fontSize: 16 }}>
              {target.kind === 'bed' && HOUSE_FURNITURE.beds[target.zone].label}
              {target.kind === 'tv' && '客厅大电视'}
              {target.kind === 'dining' && '家庭木餐桌与灶台'}
              {target.kind === 'master_pc' && '主卧 · door 的电脑书桌'}
              {target.kind === 'weigang_corner' && '唯刚的鱼竿与小金鱼缸'}
              {target.kind === 'clutter' && HOUSE_FURNITURE.yujieClutterSlots[target.itemId].label}
              {target.kind === 'front_door' && '小屋双扇木门'}
            </Text>
            {sleepStatus?.active && (target.kind === 'bed' || target.kind === 'dining') ? (
              <Text style={{ color: night ? '#F3C88B' : '#B15A3E', fontSize: 11, marginTop: 2 }}>
                {sleepStatus.label} · {sleepStatus.recoveryHint}
              </Text>
            ) : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="关闭面板"
            onPress={onClose}
            hitSlop={8}
            style={styles.closeBtn}
          >
            <Ionicons name="close" size={18} color={subInk} />
          </Pressable>
        </View>

        <ScrollView style={{ maxHeight: 290 }} showsVerticalScrollIndicator={false}>
          {target.kind === 'bed' ? (
            <BedPanelContent
              zone={target.zone}
              night={night}
              ink={ink}
              subInk={subInk}
              worldPresence={worldPresence}
              tuckedSet={tuckedSet}
              sleepingBusy={sleepingBusy}
              onSleep={onSleep}
              onTuckInResident={onTuckInResident}
              onWakeResident={onWakeResident}
            />
          ) : null}

          {target.kind === 'tv' ? (
            <View style={{ gap: 10 }}>
              <View style={styles.rowBetween}>
                <Text style={{ color: subInk, fontSize: 12 }}>
                  {houseState.tv.on
                    ? `正在播放：${TV_CHANNELS[houseState.tv.channel].label}`
                    : '电视当前已关闭，客厅安安静静的'}
                </Text>
                <FarmButton
                  tone={houseState.tv.on ? 'paper' : 'sage'}
                  onPress={() => {
                    selectHaptic();
                    onToggleTv();
                  }}
                  style={{ paddingHorizontal: 12, paddingVertical: 6 }}
                >
                  <Ionicons
                    name={houseState.tv.on ? 'power' : 'tv-outline'}
                    size={14}
                    color={houseState.tv.on ? '#76583B' : '#435B2F'}
                  />
                  <Text
                    variant="label"
                    style={{
                      color: houseState.tv.on ? '#76583B' : '#435B2F',
                      fontSize: 11.5,
                    }}
                  >
                    {houseState.tv.on ? '关掉电视' : '打开电视'}
                  </Text>
                </FarmButton>
              </View>

              <View style={styles.channelGrid}>
                {TV_CHANNEL_IDS.map((chId) => {
                  const meta = TV_CHANNELS[chId];
                  const visual = HOUSE_TV_CHANNELS[meta.index];
                  const active = houseState.tv.on && houseState.tv.channel === chId;
                  return (
                    <FarmPressable
                      key={chId}
                      onPress={() => {
                        selectHaptic();
                        onChangeTvChannel(chId);
                      }}
                      style={[
                        styles.channelPill,
                        {
                          backgroundColor: active
                            ? meta.accent
                            : night
                              ? 'rgba(255,248,234,0.08)'
                              : '#EFE4CD',
                          borderColor: active
                            ? meta.accent
                            : night
                              ? 'rgba(255,248,234,0.18)'
                              : '#D7C4A2',
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 11.5,
                          fontWeight: '800',
                          color: active ? '#FFFDF8' : ink,
                        }}
                      >
                        {meta.index + 1} · {meta.shortLabel}
                      </Text>
                      {visual ? (
                        <Text
                          numberOfLines={1}
                          style={{
                            fontSize: 10,
                            color: active ? 'rgba(255,255,255,0.88)' : subInk,
                          }}
                        >
                          {visual.program}
                        </Text>
                      ) : null}
                    </FarmPressable>
                  );
                })}
              </View>
            </View>
          ) : null}

          {target.kind === 'dining' ? (
            <View style={{ gap: 9 }}>
              <Text style={{ color: subInk, fontSize: 12, lineHeight: 17 }}>
                桌上温着刚出锅的家常菜，顾还在灶台边留着草药安神汤。
                {yardFeastActive ? '（当前正在举办院子大聚餐！）' : ''}
              </Text>
              <View style={styles.rowGap}>
                <FarmButton
                  tone="amber"
                  style={{ flex: 1 }}
                  onPress={() => {
                    tapHaptic();
                    playSfx('farm_sleep', { volume: 0.5 });
                    onEatMeal();
                    onClose();
                  }}
                >
                  <Ionicons name="restaurant-outline" size={15} color="#6D4B16" />
                  <Text variant="label" style={{ color: '#6D4B16', fontSize: 12 }}>
                    一起吃顿热饭
                  </Text>
                </FarmButton>
                <FarmButton
                  tone="sage"
                  style={{ flex: 1 }}
                  onPress={() => {
                    tapHaptic();
                    playSfx('farm_sleep', { volume: 0.55 });
                    onDrinkCalmingSoup();
                    onClose();
                  }}
                >
                  <Ionicons name="cafe-outline" size={15} color="#41582D" />
                  <Text variant="label" style={{ color: '#41582D', fontSize: 12 }}>
                    喝顾的安神汤
                  </Text>
                </FarmButton>
              </View>
              <Text style={{ color: subInk, fontSize: 10.5 }}>
                热饭可恢复精力并缓解困倦；顾的安神汤可立即消除熬夜后的睡眠不足。
              </Text>
              <FarmButton
                tone="blue"
                onPress={() => {
                  tapHaptic();
                  onTriggerYardFeast();
                  onClose();
                }}
              >
                <Ionicons name="bonfire-outline" size={15} color="#2F5170" />
                <Text variant="label" style={{ color: '#2F5170', fontSize: 12 }}>
                  {yardFeastActive ? '院子聚餐进行中 · 去广场看看' : '呼唤全员 · 举办院子聚餐！'}
                </Text>
              </FarmButton>
            </View>
          ) : null}

          {target.kind === 'master_pc' ? (
            <View style={{ gap: 9 }}>
              <Text style={{ color: subInk, fontSize: 12, lineHeight: 17 }}>
                暖光台灯照着笔记本键盘，桌角放着一杯刚晾温的清茶，最适合专心看书或自习。
              </Text>
              {pcEggIndex !== null ? (
                <View
                  style={[
                    styles.eggBox,
                    {
                      backgroundColor: night ? 'rgba(255,248,234,0.08)' : '#F2E7CF',
                      borderColor: cardBorder,
                    },
                  ]}
                >
                  <Text style={{ color: ink, fontSize: 11.5, lineHeight: 17 }}>
                    {DOOR_CODING_EASTER_EGGS[pcEggIndex]}
                  </Text>
                </View>
              ) : null}
              <View style={styles.rowGap}>
                {onOpenFocus ? (
                  <FarmButton
                    tone="sage"
                    style={{ flex: 1 }}
                    onPress={() => {
                      tapHaptic();
                      onClose();
                      onOpenFocus();
                    }}
                  >
                    <FarmPropSprite name="focus" size={17} />
                    <Text variant="label" style={{ color: '#435A2F', fontSize: 12 }}>
                      开启伴读专注钟
                    </Text>
                  </FarmButton>
                ) : null}
                <FarmButton
                  tone="paper"
                  style={{ flex: 1 }}
                  onPress={() => {
                    selectHaptic();
                    setPcEggIndex((prev) =>
                      prev === null ? day % DOOR_CODING_EASTER_EGGS.length : (prev + 1) % DOOR_CODING_EASTER_EGGS.length,
                    );
                  }}
                >
                  <Ionicons name="code-slash-outline" size={15} color="#6E5336" />
                  <Text variant="label" style={{ color: '#6E5336', fontSize: 12 }}>
                    看一眼 door 的屏幕
                  </Text>
                </FarmButton>
              </View>
            </View>
          ) : null}

          {target.kind === 'weigang_corner' ? (
            <View style={{ gap: 9 }}>
              <Text style={{ color: subInk, fontSize: 12, lineHeight: 17 }}>
                小金鱼在玻璃缸里吐着泡泡，墙上挂着唯刚最宝贝的那根竹节鱼竿。
                {fishFedCount > 0 ? `（刚刚投喂了 ${fishFedCount} 次，小鱼高兴地转了个圈！）` : ''}
              </Text>
              {luckShown ? (
                <View
                  style={[
                    styles.eggBox,
                    {
                      backgroundColor: night ? 'rgba(63,134,125,0.2)' : '#E4F0EE',
                      borderColor: night ? 'rgba(130,210,198,0.35)' : '#9EC7C0',
                    },
                  ]}
                >
                  <Text style={{ color: ink, fontSize: 11.5, lineHeight: 17 }}>
                    今日手气：{FISHING_LUCK_LINES[(day + (weather === 'rain' ? 1 : 0)) % FISHING_LUCK_LINES.length]}
                  </Text>
                </View>
              ) : null}
              <View style={styles.rowGap}>
                <FarmButton
                  tone="paper"
                  style={{ flex: 1 }}
                  onPress={() => {
                    tapHaptic();
                    setFishFedCount((c) => c + 1);
                    onFeedFish?.();
                  }}
                >
                  <Ionicons name="sparkles-outline" size={15} color="#6E5336" />
                  <Text variant="label" style={{ color: '#6E5336', fontSize: 12 }}>
                    投喂小金鱼
                  </Text>
                </FarmButton>
                <FarmButton
                  tone="blue"
                  style={{ flex: 1 }}
                  onPress={() => {
                    selectHaptic();
                    setLuckShown(true);
                  }}
                >
                  <Ionicons name="compass-outline" size={15} color="#345675" />
                  <Text variant="label" style={{ color: '#345675', fontSize: 12 }}>
                    占卜钓鱼运势
                  </Text>
                </FarmButton>
              </View>
              {onOpenFishing ? (
                <FarmButton
                  tone="sage"
                  onPress={() => {
                    tapHaptic();
                    onClose();
                    onOpenFishing();
                  }}
                >
                  <FarmPropSprite name="rod" size={17} />
                  <Text variant="label" style={{ color: '#435A2F', fontSize: 12 }}>
                    拎上鱼竿去池塘甩两杆
                  </Text>
                </FarmButton>
              ) : null}
            </View>
          ) : null}

          {target.kind === 'clutter' ? (
            <View style={{ gap: 9 }}>
              <Text style={{ color: subInk, fontSize: 12, lineHeight: 17 }}>
                玉洁房里还散落着 {houseState.yujieClutter.items.length} 件随手乱放的小物件。
              </Text>
              <View style={styles.rowGap}>
                <FarmButton
                  tone="paper"
                  style={{ flex: 1 }}
                  onPress={() => {
                    tapHaptic();
                    onPickUpClutter(target.itemId);
                    onClose();
                  }}
                >
                  <Ionicons name="hand-left-outline" size={15} color="#6E5336" />
                  <Text variant="label" style={{ color: '#6E5336', fontSize: 12 }}>
                    帮他收起这件
                  </Text>
                </FarmButton>
                <FarmButton
                  tone="sage"
                  style={{ flex: 1 }}
                  onPress={() => {
                    tapHaptic();
                    onAskYujieTidy();
                    onClose();
                  }}
                >
                  <Ionicons name="shirt-outline" size={15} color="#435A2F" />
                  <Text variant="label" style={{ color: '#435A2F', fontSize: 12 }}>
                    喊玉洁自己收拾
                  </Text>
                </FarmButton>
              </View>
            </View>
          ) : null}

          {target.kind === 'front_door' ? (
            <View style={{ gap: 10 }}>
              <Text style={{ color: subInk, fontSize: 12, lineHeight: 17 }}>
                木门外就是菜地、鱼塘与广场，随时推门出去看看大家吧。
              </Text>
              <FarmButton
                tone="amber"
                onPress={() => {
                  tapHaptic();
                  onClose();
                  onLeaveHouse();
                }}
              >
                <Ionicons name="exit-outline" size={16} color="#6D4B16" />
                <Text variant="label" style={{ color: '#6D4B16', fontSize: 12.5 }}>
                  推门回到农场院子
                </Text>
              </FarmButton>
            </View>
          ) : null}
        </ScrollView>
      </Animated.View>
    </View>
  );
}

function BedPanelContent({
  zone,
  night,
  ink,
  subInk,
  worldPresence,
  tuckedSet,
  sleepingBusy,
  onSleep,
  onTuckInResident,
  onWakeResident,
}: {
  zone: 'master' | 'xiaoba' | 'yujie' | 'weigang';
  night: boolean;
  ink: string;
  subInk: string;
  worldPresence: Record<ResidentId, ResidentWorldPresence>;
  tuckedSet: Set<ResidentId>;
  sleepingBusy: boolean;
  onSleep: (mode: 'nap' | 'full') => void;
  onTuckInResident?: (who: IndoorSleeperId) => void;
  onWakeResident?: (who: IndoorSleeperId) => void;
}) {
  const occupants: readonly IndoorSleeperId[] =
    zone === 'master' ? ['door', 'gu'] : [zone];
  const sleepers = occupants.filter((id) => worldPresence[id]?.sleeping);

  return (
    <View style={{ gap: 10 }}>
      <View style={styles.rowGap}>
        <FarmButton
          tone="paper"
          disabled={sleepingBusy}
          style={{ flex: 1 }}
          onPress={() => onSleep('nap')}
        >
          <Ionicons name="sunny-outline" size={14} color="#76583B" />
          <Text variant="label" style={{ fontSize: 11.5, color: '#6E5336' }}>
            小憩 3 小时
          </Text>
        </FarmButton>
        <FarmButton
          tone="blue"
          disabled={sleepingBusy}
          style={{ flex: 1 }}
          onPress={() => onSleep('full')}
        >
          <Ionicons name="moon" size={14} color="#345675" />
          <Text variant="label" style={{ fontSize: 11.5, color: '#345675' }}>
            睡到天明 07:00
          </Text>
        </FarmButton>
      </View>

      {sleepers.length > 0 ? (
        <View style={{ gap: 7 }}>
          {sleepers.map((id) => {
            const alreadyTucked = tuckedSet.has(id);
            return (
              <View
                key={id}
                style={[
                  styles.sleeperCard,
                  {
                    backgroundColor: night ? 'rgba(255,248,234,0.07)' : '#F3E8D1',
                    borderColor: night ? 'rgba(229,196,132,0.22)' : '#D9C29B',
                  },
                ]}
              >
                <View style={styles.rowGap}>
                  <FarmIconBadge size={34} tone="warm">
                    <FarmPersonSprite who={id} size={22} active={false} centered />
                  </FarmIconBadge>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: ink, fontSize: 12, fontWeight: '800' }}>
                      {RESIDENTS[id].name} · 安稳熟睡中
                    </Text>
                    <Text numberOfLines={2} style={{ color: subInk, fontSize: 10.5, marginTop: 1 }}>
                      梦话：“{SLEEPING_DREAMS[id]}”
                    </Text>
                  </View>
                </View>
                <View style={styles.sleeperActions}>
                  {onTuckInResident ? (
                    <Pressable
                      accessibilityRole="button"
                      disabled={alreadyTucked}
                      onPress={() => {
                        playSfx('farm_sleep', { volume: 0.6 });
                        onTuckInResident(id);
                      }}
                      style={[
                        styles.miniActionBtn,
                        {
                          backgroundColor: alreadyTucked ? 'rgba(138,166,120,0.24)' : '#8BB174',
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: alreadyTucked ? (night ? '#B6C9A8' : '#5B6F4C') : '#1E3314',
                          fontSize: 11,
                          fontWeight: '800',
                        }}
                      >
                        {alreadyTucked ? '已盖好被子 ✓' : '悄悄盖被子'}
                      </Text>
                    </Pressable>
                  ) : null}
                  {onWakeResident ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => onWakeResident(id)}
                      style={[styles.miniActionBtn, { backgroundColor: '#E5C484' }]}
                    >
                      <Text style={{ color: '#4A3114', fontSize: 11, fontWeight: '800' }}>
                        轻声叫醒
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>
      ) : (
        <Text style={{ color: subInk, fontSize: 11.5 }}>
          {night
            ? '床铺这会儿还空着——人大概还在客厅看电视或溜去院子里了。'
            : '被子叠得整整齐齐，随时可以躺上去小憩充个电。'}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  sheetOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    justifyContent: 'flex-end',
    zIndex: 60,
  },
  sheetScrim: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(15, 12, 8, 0.28)',
  },
  sheetCard: {
    marginHorizontal: 12,
    marginBottom: 14,
    padding: 14,
    borderRadius: 18,
    borderWidth: 1.5,
    gap: 10,
    shadowColor: '#1E1208',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  closeBtn: {
    padding: 4,
    borderRadius: 99,
  },
  rowGap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  channelGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  channelPill: {
    width: '48.5%',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    gap: 2,
  },
  eggBox: {
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  sleeperCard: {
    padding: 9,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
  },
  sleeperActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  miniActionBtn: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 99,
  },
  photoBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(14, 10, 6, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
  },
  photoModalOuter: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#FFF8EA',
    borderRadius: 20,
    borderWidth: 2,
    borderColor: '#C59E67',
    padding: 14,
    gap: 12,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
  woodFrameOuter: {
    backgroundColor: '#7B4E2B',
    borderRadius: 14,
    padding: 9,
    borderWidth: 2,
    borderColor: '#563319',
  },
  woodFrameInner: {
    backgroundColor: '#F2E5CA',
    borderRadius: 8,
    padding: 5,
    borderWidth: 1.5,
    borderColor: '#A97E4B',
    overflow: 'hidden',
  },
  photoImage: {
    width: '100%',
    aspectRatio: 4 / 3,
    borderRadius: 4,
  },
  photoInfoBox: {
    gap: 9,
  },
  photoTitle: {
    color: '#4F3822',
    fontSize: 16,
    fontWeight: '800',
  },
  photoSubtitle: {
    color: '#887154',
    fontSize: 11,
    marginTop: 1,
  },
  memoryBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 99,
    backgroundColor: '#E4ECD4',
    borderWidth: 1,
    borderColor: '#A7BF8A',
  },
  memoryBadgeText: {
    color: '#476131',
    fontSize: 10.5,
    fontWeight: '800',
  },
  photoCaption: {
    color: '#5C4630',
    fontSize: 12.5,
    lineHeight: 18.5,
  },
  brotherQuoteBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
    padding: 9,
    borderRadius: 12,
    backgroundColor: '#F3E7CF',
    borderWidth: 1,
    borderColor: '#D6BC90',
  },
  brotherQuoteName: {
    color: '#6B4E2F',
    fontSize: 11,
    fontWeight: '800',
    marginBottom: 2,
  },
  brotherQuoteText: {
    color: '#54402C',
    fontSize: 12,
    lineHeight: 17.5,
  },
});
