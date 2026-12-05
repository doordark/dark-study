import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { playSfx } from '@/services/soundEffects';
import { selectHaptic } from '@/utils/haptics';
import type { FarmPeriod } from '@/utils/farmTime';
import {
  DRIFT_BOTTLES,
  FISHING_BAIT_COIN_COST,
  FISHING_DAILY_CAST_LIMIT,
  FISHING_ROD_REPAIR_COST,
  FISH_KINDS,
  FISH_META,
  fishingDailyRemaining,
  rollFishingCatch,
  type CatchOutcome,
  type FishKind,
  type FishingBook,
} from '@/utils/farmFishing';
import { FarmDishSprite, FarmPropSprite, FarmUiIcon } from './CropSprite';
import { FarmPersonSprite } from './FarmPersonSprite';
import { FarmButton, FarmCloseButton, FarmIconBadge, FarmModalFrame, FarmParchmentCard, FarmPressable, FarmText } from './FarmSkin';

export function FarmFishingModal({
  visible,
  onClose,
  now,
  period,
  weigangNearby,
  book,
  coins,
  baitStock,
  onSpendBait,
  onMissCast,
  onRepairRod,
  onCatch,
  onSellFish,
  onCookFishSoup,
}: {
  visible: boolean;
  onClose: () => void;
  now?: number;
  period: FarmPeriod;
  weigangNearby: boolean;
  book: FishingBook;
  coins: number;
  baitStock: { wheat: number; corn: number };
  onSpendBait: () => { ok: boolean; label: string };
  onMissCast: () => { rodBroken: boolean };
  onRepairRod: () => boolean;
  onCatch: (outcome: CatchOutcome) => void;
  onSellFish: (fish: FishKind) => void;
  onCookFishSoup: () => void;
}) {
  const [tab, setTab] = useState<'cast' | 'book'>('cast');
  const [phase, setPhase] = useState<'idle' | 'waiting' | 'bite' | 'caught' | 'missed'>('idle');
  const [marker, setMarker] = useState(50);
  const [lastOutcome, setLastOutcome] = useState<CatchOutcome | null>(null);
  const [castNotice, setCastNotice] = useState('');
  const [missBrokeRod, setMissBrokeRod] = useState(false);
  const waitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const biteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const barTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearAllTimers = () => {
    if (waitTimer.current) clearTimeout(waitTimer.current);
    if (biteTimer.current) clearTimeout(biteTimer.current);
    if (barTimer.current) clearInterval(barTimer.current);
    waitTimer.current = null;
    biteTimer.current = null;
    barTimer.current = null;
  };

  useEffect(() => {
    if (!visible) {
      clearAllTimers();
    }
    return clearAllTimers;
  }, [visible]);

  const handleClose = () => {
    clearAllTimers();
    setPhase('idle');
    setLastOutcome(null);
    setCastNotice('');
    setMissBrokeRod(false);
    onClose();
  };

  const dailyLeft = now !== undefined ? fishingDailyRemaining(book, now) : FISHING_DAILY_CAST_LIMIT;
  const castLine = () => {
    if (book.rodBroken) {
      setCastNotice(`鱼线已断，请先花 ${FISHING_ROD_REPAIR_COST} dark币修好鱼竿再甩竿`);
      return;
    }
    const castRemaining = fishingDailyRemaining(book, now ?? Date.now());
    if (castRemaining <= 0) {
      setCastNotice(`今日池塘鱼群已歇息（${FISHING_DAILY_CAST_LIMIT}/${FISHING_DAILY_CAST_LIMIT} 竿），明天再来吧`);
      return;
    }
    const bait = onSpendBait();
    if (!bait.ok) {
      setCastNotice(bait.label);
      return;
    }
    clearAllTimers();
    setLastOutcome(null);
    setMissBrokeRod(false);
    setCastNotice(`已装饵：${bait.label}`);
    setPhase('waiting');
    const delayMs = 1200 + Math.floor(Math.random() * 1400);
    waitTimer.current = setTimeout(() => {
      setPhase('bite');
      playSfx('fish_bite', { ignoreCooldown: true, volume: 0.72 });
      let pos = 18;
      let dir = 1;
      setMarker(pos);
      barTimer.current = setInterval(() => {
        pos += dir * 6.5;
        if (pos >= 92) { pos = 92; dir = -1; }
        if (pos <= 8) { pos = 8; dir = 1; }
        setMarker(pos);
      }, 45);
      biteTimer.current = setTimeout(() => {
        clearAllTimers();
        const missRes = onMissCast();
        setMissBrokeRod(missRes.rodBroken);
        setPhase('missed');
      }, 2400);
    }, delayMs);
  };

  const pullRod = () => {
    if (phase !== 'bite') return;
    clearAllTimers();
    const inSweetSpot = marker >= 26 && marker <= 74;
    if (!inSweetSpot) {
      const missRes = onMissCast();
      setMissBrokeRod(missRes.rodBroken);
      setPhase('missed');
      return;
    }
    const outcome = rollFishingCatch({ period, weigangNearby, book });
    setLastOutcome(outcome);
    onCatch(outcome);
    setPhase('caught');
    playSfx(outcome.kind === 'bottle' ? 'star_constellation' : 'fish_catch', { volume: 0.76 });
  };

  const canCookSoup = (book.fishStock.crucian ?? 0) >= 1 || (book.fishStock.koi ?? 0) >= 1;

  return (
    <FarmModalFrame
      visible={visible}
      onClose={handleClose}
      dismissible={phase !== 'waiting' && phase !== 'bite'}
      backdropColor="rgba(15, 25, 30, 0.76)"
      dismissLabel="关闭池塘钓鱼"
      cardStyle={{ borderColor: '#CFAF82' }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', padding: 14, paddingBottom: 8, gap: 9 }}>
        <FarmIconBadge size={40} tone="blue">
          <FarmPropSprite name="rod" size={28} />
        </FarmIconBadge>
        <View style={{ flex: 1 }}>
          <FarmText variant="title" style={{ color: '#4B3A26', fontSize: 16.5, fontWeight: '800' }}>
            池塘垂钓 · 漂流瓶图鉴
          </FarmText>
          <FarmText style={{ color: '#7D6A52', fontSize: 10.5, marginTop: 2 }}>
            今日剩余 {dailyLeft}/{FISHING_DAILY_CAST_LIMIT} 竿 · 累计 {book.totalCasts} 次 · 漂流瓶 {book.bottles.length}/{DRIFT_BOTTLES.length}
          </FarmText>
        </View>
        <FarmCloseButton onPress={handleClose} label="关闭池塘钓鱼" />
      </View>

      <View style={{ flexDirection: 'row', gap: 6, paddingHorizontal: 14, paddingBottom: 10 }}>
        {([['cast', '甩竿钓鱼'], ['book', '鱼篓与漂流瓶']] as const).map(([k, lbl]) => {
          const active = tab === k;
          return (
            <FarmPressable
              key={k}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => {
                selectHaptic();
                if (k === 'book' && (phase === 'waiting' || phase === 'bite')) {
                  clearAllTimers();
                  setPhase('idle');
                }
                setTab(k);
              }}
              style={{
                flex: 1,
                paddingVertical: 8,
                borderRadius: 11,
                alignItems: 'center',
                backgroundColor: active ? '#DCE7C7' : '#F4EAD8',
                borderWidth: 1.2,
                borderColor: active ? '#91A872' : '#DECBB0',
              }}
              pressedStyle={{ opacity: 0.78 }}
            >
              <FarmText style={{ color: active ? '#384D26' : '#7B664C', fontSize: 11.5, fontWeight: '800' }}>{lbl}</FarmText>
            </FarmPressable>
          );
        })}
      </View>

          <ScrollView contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 18, gap: 12 }} showsVerticalScrollIndicator={false}>
            {tab === 'cast' ? (
              <>
                <FarmParchmentCard style={{ gap: 4, padding: 9 }}>
                  <FarmText style={{ color: '#5A452C', fontSize: 11, fontWeight: '700' }}>
                    甩竿成本：优先消耗 1 份普通小麦作饵（无小麦则花 {FISHING_BAIT_COIN_COST} dark币买饵；不耗玉米）
                  </FarmText>
                  <FarmText style={{ color: '#836C51', fontSize: 10.5 }}>
                    普通小麦 {baitStock.wheat} · 余额 {coins} dark币 · 今日剩 {dailyLeft}/{FISHING_DAILY_CAST_LIMIT} 竿（脱钩 35% 概率断线）
                  </FarmText>
                  {castNotice ? (
                    <FarmText style={{ color: '#9C4234', fontSize: 10.5, fontWeight: '700' }}>{castNotice}</FarmText>
                  ) : null}
                </FarmParchmentCard>

                {book.rodBroken ? (
                  <View style={{ padding: 11, borderRadius: 13, backgroundColor: '#F9E2DF', borderWidth: 1.2, borderColor: '#D98B83', gap: 8 }}>
                    <FarmText style={{ color: '#8C2F27', fontSize: 12, fontWeight: '800' }}>
                      鱼线被大鱼扯断了！需先修理鱼竿才能继续甩竿
                    </FarmText>
                    <FarmButton
                      label={coins < FISHING_ROD_REPAIR_COST ? `修竿需 ${FISHING_ROD_REPAIR_COST} dark币（余额不足）` : `修理断线鱼竿 · ${FISHING_ROD_REPAIR_COST} dark币`}
                      tone="rose"
                      disabled={coins < FISHING_ROD_REPAIR_COST}
                      onPress={() => {
                        if (onRepairRod()) {
                          setCastNotice('已换上新鱼线，可以重新甩竿啦');
                          setMissBrokeRod(false);
                        }
                      }}
                    />
                  </View>
                ) : null}

                {weigangNearby ? (
                  <FarmParchmentCard tone="sage" style={{ flexDirection: 'row', alignItems: 'center', gap: 9, padding: 9 }}>
                    <FarmIconBadge size={38} tone="amber" selected>
                      <FarmPersonSprite who="weigang" size={25} active={false} centered />
                    </FarmIconBadge>
                    <FarmText style={{ flex: 1, color: '#3E542D', fontSize: 11.5, lineHeight: 17, fontWeight: '700' }}>
                      唯刚就在池塘边伴钓！锦鲤、月光鱼与漂流瓶上钩概率大幅提升！
                    </FarmText>
                  </FarmParchmentCard>
                ) : null}

                {/* 像素池塘水面互动区 */}
                <View
                  style={{
                    height: 186,
                    borderRadius: 16,
                    backgroundColor: period === 'night' ? '#253D52' : period === 'evening' ? '#49657B' : '#5E98AD',
                    borderWidth: 2,
                    borderColor: '#A88A60',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 14,
                    gap: 10,
                  }}
                >
                  {phase === 'idle' ? (
                    <>
                      <FarmPropSprite name="rod" size={54} />
                      <FarmText style={{ color: '#FFF8EA', fontSize: 13, fontWeight: '700', textAlign: 'center' }}>
                        {period === 'evening' || period === 'night'
                          ? '晚风轻拂水面，此时最容易钓起发光的「月光鱼」…'
                          : '水面波光粼粼，点下方甩竿看看今天能遇见什么惊喜'}
                      </FarmText>
                    </>
                  ) : null}

                  {phase === 'waiting' ? (
                    <>
                      <View style={{ width: 46, height: 46, borderRadius: 23, borderWidth: 2, borderColor: 'rgba(255,248,230,0.45)', alignItems: 'center', justifyContent: 'center' }}>
                        <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: '#E55B4B', borderWidth: 2, borderColor: '#FFFDF7' }} />
                      </View>
                      <FarmText style={{ color: '#FFF8EA', fontSize: 13.5, fontWeight: '800' }}>
                        浮漂轻晃中……静心等鱼咬钩
                      </FarmText>
                    </>
                  ) : null}

                  {phase === 'bite' ? (
                    <View style={{ width: '100%', alignItems: 'center', gap: 10 }}>
                      <FarmText style={{ color: '#FFE89E', fontSize: 16, fontWeight: '800' }}>
                        浮漂沉下去啦！指针进绿区立刻扬竿！
                      </FarmText>
                      <View style={{ width: '100%', height: 22, borderRadius: 11, backgroundColor: '#1E3140', borderWidth: 1.5, borderColor: '#F3DFB4', overflow: 'hidden', justifyContent: 'center' }}>
                        <View style={{ position: 'absolute', left: '26%', width: '48%', top: 0, bottom: 0, backgroundColor: 'rgba(139, 195, 92, 0.55)' }} />
                        <View style={{ position: 'absolute', left: `${marker}%`, marginLeft: -5, width: 10, top: 2, bottom: 2, borderRadius: 4, backgroundColor: '#FFE17D', borderWidth: 1, borderColor: '#5B3A18' }} />
                      </View>
                    </View>
                  ) : null}

                  {phase === 'missed' ? (
                    <>
                      <FarmText style={{ color: '#FFE6C4', fontSize: 14.5, fontWeight: '800' }}>
                        {missBrokeRod ? '糟糕，鱼挣脱把鱼线也扯断了！' : '差一点点，鱼儿摆摆尾巴游走啦！'}
                      </FarmText>
                      <FarmText style={{ color: '#DCE9EE', fontSize: 11.5 }}>
                        {missBrokeRod
                          ? `本次鱼饵白费，还需花 ${FISHING_ROD_REPAIR_COST} dark币修好鱼线。`
                          : '本次鱼饵损耗，沉住气等浮漂进绿区再扬竿。'}
                      </FarmText>
                    </>
                  ) : null}

                  {phase === 'caught' && lastOutcome ? (
                    <View style={{ alignItems: 'center', gap: 6 }}>
                      <FarmIconBadge size={60} tone={lastOutcome.kind === 'bottle' ? 'plum' : lastOutcome.fish === 'moonfish' ? 'sage' : lastOutcome.fish === 'koi' ? 'amber' : 'blue'} selected>
                        {lastOutcome.kind === 'bottle' ? (
                          <FarmPropSprite name="bottle" size={44} />
                        ) : (
                          <FarmDishSprite kind={lastOutcome.fish} size={46} />
                        )}
                      </FarmIconBadge>
                      <FarmText style={{ color: '#FFF7DF', fontSize: 15, fontWeight: '800' }}>
                        {lastOutcome.kind === 'bottle'
                          ? `捞起漂流瓶：「${lastOutcome.bottle.title}」`
                          : `钓起了 ${FISH_META[lastOutcome.fish].label}！`}
                      </FarmText>
                    </View>
                  ) : null}
                </View>

                {phase === 'caught' && lastOutcome?.kind === 'bottle' ? (
                  <FarmParchmentCard tone="warm" style={{ gap: 5 }}>
                    <FarmText style={{ color: '#5A3E24', fontSize: 12.5, fontWeight: '800' }}>
                      漂流瓶纸条 · {lastOutcome.bottle.author}{lastOutcome.isNewBottle ? '（新收藏 · +1 有机肥）' : '（已收藏）'}
                    </FarmText>
                    <FarmText style={{ color: '#614B34', fontSize: 12, lineHeight: 19 }}>
                      “{lastOutcome.bottle.text}”
                    </FarmText>
                  </FarmParchmentCard>
                ) : null}

                {phase === 'bite' ? (
                  <FarmButton label="立刻扬竿起鱼！" tone="rose" onPress={pullRod} />
                ) : (
                  <FarmButton
                    label={
                      book.rodBroken
                        ? '鱼竿断线中'
                        : dailyLeft <= 0
                          ? `今日已满 ${FISHING_DAILY_CAST_LIMIT} 竿（明日再来）`
                          : phase === 'waiting'
                            ? '静候咬钩中…'
                            : `甩竿下钩（今剩 ${dailyLeft} 次）`
                    }
                    tone="sage"
                    disabled={phase === 'waiting' || Boolean(book.rodBroken) || dailyLeft <= 0}
                    onPress={castLine}
                  />
                )}
              </>
            ) : (
              <>
                <FarmParchmentCard style={{ gap: 10 }}>
                  <FarmText style={{ color: '#553D26', fontSize: 13, fontWeight: '800' }}>鱼篓与池塘图鉴</FarmText>
                  {FISH_KINDS.map(kind => {
                    const meta = FISH_META[kind];
                    const stock = book.fishStock[kind] ?? 0;
                    const total = book.caughtCounts[kind] ?? 0;
                    return (
                      <View key={kind} style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
                        <FarmIconBadge size={46} tone={kind === 'moonfish' ? 'sage' : kind === 'koi' ? 'amber' : 'blue'} selected={stock > 0}>
                          <FarmDishSprite kind={kind} size={34} />
                        </FarmIconBadge>
                        <View style={{ flex: 1, gap: 2 }}>
                          <FarmText style={{ color: '#4E3823', fontSize: 12.5, fontWeight: '800' }}>
                            {meta.label} · {meta.rarity}（鱼篓 {stock} / 累计 {total}）
                          </FarmText>
                          <FarmText style={{ color: '#7D684E', fontSize: 10.5, lineHeight: 15 }}>{meta.desc}</FarmText>
                        </View>
                        <Pressable
                          disabled={stock <= 0}
                          onPress={() => onSellFish(kind)}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 3,
                            paddingHorizontal: 9,
                            paddingVertical: 6,
                            borderRadius: 99,
                            backgroundColor: stock > 0 ? '#E4ECD4' : '#EAE3D6',
                            borderWidth: 1,
                            borderColor: stock > 0 ? '#B5C89A' : '#DDD2C0',
                          }}
                        >
                          <FarmUiIcon name="coin" size={12} />
                          <FarmText style={{ color: stock > 0 ? '#425830' : '#9B8E7B', fontSize: 10.5, fontWeight: '700' }}>
                            卖 +{stock * meta.sell}
                          </FarmText>
                        </Pressable>
                      </View>
                    );
                  })}
                  <View style={{ borderTopWidth: 1, borderTopColor: '#E3D2B9', paddingTop: 10, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <FarmIconBadge size={46} tone="amber" selected={canCookSoup}>
                      <FarmDishSprite kind="fish_soup" size={34} />
                    </FarmIconBadge>
                    <View style={{ flex: 1 }}>
                      <FarmText style={{ color: '#533B25', fontSize: 12.5, fontWeight: '800' }}>顾的鲜鱼豆腐汤</FarmText>
                      <FarmText style={{ color: '#806A51', fontSize: 10.5 }}>用 1 条银鲫或锦鲤现炖，香气飘满院子（全员好感 +2 · 心情大好）</FarmText>
                    </View>
                    <FarmButton label="炖一锅" tone="sage" disabled={!canCookSoup} onPress={onCookFishSoup} style={{ minWidth: 74, minHeight: 36, paddingVertical: 5 }} />
                  </View>
                </FarmParchmentCard>

                <View style={{ gap: 7 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <FarmPropSprite name="bottle" size={18} />
                    <FarmText variant="label" style={{ color: '#6E563B', fontSize: 12 }}>
                      已收集漂流瓶纸条（{book.bottles.length}/{DRIFT_BOTTLES.length}）
                    </FarmText>
                  </View>
                  {book.bottles.length === 0 ? (
                    <FarmText style={{ color: '#8A755B', fontSize: 11.5 }}>
                      还没捞到漂流瓶呢，多去池塘甩几竿试试手气吧！
                    </FarmText>
                  ) : (
                    DRIFT_BOTTLES.filter(b => book.bottles.includes(b.id)).map(b => (
                      <FarmParchmentCard key={b.id} tone="warm" style={{ gap: 4, padding: 10 }}>
                        <FarmText style={{ color: '#533B25', fontSize: 12, fontWeight: '800' }}>
                          {b.title} · {b.author}
                        </FarmText>
                        <FarmText style={{ color: '#69533B', fontSize: 11.5, lineHeight: 17 }}>“{b.text}”</FarmText>
                      </FarmParchmentCard>
                    ))
                  )}
                </View>
              </>
            )}
          </ScrollView>
    </FarmModalFrame>
  );
}
