import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { AtlasSprite } from '@/components/AtlasSprite';
import { playSfx, risingRate } from '@/services/soundEffects';
import { bumpHaptic, selectHaptic, successHaptic, tapHaptic, warnHaptic } from '@/utils/haptics';
import { RESIDENTS, type ResidentId } from '@/utils/farmLife';
import { CropSprite, FarmDishSprite, type FarmDishOrFishKind } from '../../CropSprite';
import { FarmPersonSprite } from '../../FarmPersonSprite';
import { FarmPressable, FarmText as Text } from '../../FarmSkin';
import { computeStars, MiniGameShell, useLatestRef, useManagedTimers, type MiniGameProps } from './shared';

const MG_PROPS_SPRITES = require('../../../../../assets/images/farm-events/mg-props-sprites.png');
const STOVE_TABLE_BG = require('../../../../../assets/images/farm-events/mg-stove-table.webp');

type CozyVariant = 'ginger_soup' | 'tea_party';

const SOUP_INGREDIENTS = [
  { id: 'ginger', label: '拍扁老姜', spriteCol: 3, spriteRow: 1 },
  { id: 'jujube', label: '去核红枣', spriteCol: 3, spriteRow: 1 },
  { id: 'radish', label: '鲜嫩萝卜', crop: 'radish' as const },
] as const;

const TEA_MENU: readonly { id: string; label: string; dish?: FarmDishOrFishKind; crop?: 'berry' | 'grape' }[] = [
  { id: 'bread', label: '麦香小饼', dish: 'bread' },
  { id: 'jam', label: '甜果酱碟', dish: 'jam' },
  { id: 'soup', label: '温热花茶汤', dish: 'soup' },
  { id: 'berry', label: '鲜摘草莓', crop: 'berry' },
];

const TEA_GUESTS: readonly ResidentId[] = ['gu', 'yujie', 'weigang'];

export function CozyStirGame({ event, onComplete }: MiniGameProps) {
  const cfg = event.mechanic;
  const variant = (cfg.variant === 'tea_party' ? 'tea_party' : 'ginger_soup') as CozyVariant;
  const durationSec = Math.max(12, Math.min(20, cfg.durationSec || 15));
  const twoStar = cfg.twoStarThreshold || 4;
  const threeStar = cfg.threeStarThreshold || 6;

  // Ginger soup state
  const [stepIdx, setStepIdx] = useState(0);
  const [warmth, setWarmth] = useState(0); // 0..100
  const [ladleAngle, setLadleAngle] = useState(0);

  // Tea party state
  const [guestIdx, setGuestIdx] = useState(0);
  const [orderItem, setOrderItem] = useState(() => TEA_MENU[0]);
  const [teaFeedback, setTeaFeedback] = useState<string>('看看家人点单气泡，点击对应茶点递出！');

  const [score, setScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState(durationSec);
  const [banner, setBanner] = useState<{ stars: 1 | 2 | 3; text: string } | null>(null);

  const scoreRef = useRef(0);
  const warmthRef = useRef(0);
  const stepIdxRef = useRef(0);
  const finishedRef = useRef(false);
  const holdIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const onCompleteRef = useLatestRef(onComplete);
  const { addInterval, addTimeout, removeInterval, clearAll } = useManagedTimers();

  const finishGame = useCallback(
    (finalScore: number, skipped = false, summaryText?: string) => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      clearAll();
      if (skipped) {
        onCompleteRef.current({
          stars: 1,
          score: 0,
          skipped: true,
          summary: '已跳过互动，直接进入剧情选择',
        });
        return;
      }
      const stars = computeStars(finalScore, twoStar, threeStar);
      if (stars >= 2) successHaptic();
      else tapHaptic();
      playSfx('farm_cook', { volume: 0.65 });
      const text =
        summaryText ??
        (variant === 'ginger_soup'
          ? '滚烫香甜的姜枣汤熬好啦！'
          : `默契端出了 ${finalScore} 份雨后茶点！`);
      setBanner({ stars, text });
      addTimeout(() => {
        onCompleteRef.current({ stars, score: finalScore, summary: text });
      }, 650);
    },
    [addTimeout, clearAll, onCompleteRef, threeStar, twoStar, variant],
  );

  useEffect(() => {
    const startAt = Date.now();
    addInterval(() => {
      const rem = Math.max(0, durationSec - (Date.now() - startAt) / 1000);
      setTimeLeft(rem);
      if (rem <= 0) {
        finishGame(scoreRef.current, false);
      }
    }, 150);
  }, [addInterval, durationSec, finishGame]);

  const handleAddIngredient = (idx: number) => {
    if (finishedRef.current || idx !== stepIdxRef.current) {
      warnHaptic();
      return;
    }
    const nextStep = stepIdxRef.current + 1;
    stepIdxRef.current = nextStep;
    setStepIdx(nextStep);
    const nextScore = scoreRef.current + 1;
    scoreRef.current = nextScore;
    setScore(nextScore);
    bumpHaptic();
    playSfx('farm_water', { rate: risingRate(nextStep - 1, 0.09, 0.96, 1.3), ignoreCooldown: true });
  };

  const stirOnce = useCallback(() => {
    if (finishedRef.current || stepIdxRef.current < SOUP_INGREDIENTS.length) return;
    selectHaptic();
    setLadleAngle(a => (a + 45) % 360);
    const next = Math.min(100, warmthRef.current + 14);
    warmthRef.current = next;
    setWarmth(next);
    const stirPts = SOUP_INGREDIENTS.length + Math.floor((next / 100) * Math.max(3, threeStar - 2));
    scoreRef.current = stirPts;
    setScore(stirPts);
    playSfx('after_coffee_stir', { rate: 0.92 + (next / 100) * 0.28 });
    if (next >= 100) {
      finishGame(Math.max(stirPts, threeStar), false, '文火熬透！满屋都是暖融融的姜枣香！');
    }
  }, [finishGame, threeStar]);

  const startHoldStir = () => {
    if (finishedRef.current || stepIdx < SOUP_INGREDIENTS.length) return;
    stirOnce();
    if (holdIntervalRef.current) removeInterval(holdIntervalRef.current);
    holdIntervalRef.current = addInterval(stirOnce, 220);
  };

  const stopHoldStir = () => {
    if (holdIntervalRef.current) {
      removeInterval(holdIntervalRef.current);
      holdIntervalRef.current = null;
    }
  };

  const handleServeTea = (itemId: string) => {
    if (finishedRef.current) return;
    if (itemId === orderItem.id) {
      const nextScore = scoreRef.current + 1;
      scoreRef.current = nextScore;
      setScore(nextScore);
      bumpHaptic();
      playSfx('farm_gift', { rate: risingRate(nextScore - 1, 0.06, 0.94, 1.4), ignoreCooldown: true });

      const nextGuest = (guestIdx + 1) % TEA_GUESTS.length;
      const nextOrder = TEA_MENU[(nextScore + nextGuest) % TEA_MENU.length];
      setGuestIdx(nextGuest);
      setOrderItem(nextOrder);
      setTeaFeedback(`${RESIDENTS[TEA_GUESTS[guestIdx]].name}开心接过${orderItem.label}！（${nextScore}/${threeStar}）`);

      if (nextScore >= threeStar + 1) {
        finishGame(nextScore, false, `连上 ${nextScore} 份茶点，大家吃得超满足！`);
      }
    } else {
      warnHaptic();
      playSfx('fish_miss', { volume: 0.45 });
      setTeaFeedback(`不对哦，想要的是「${orderItem.label}」~`);
    }
  };

  const starsPreview = computeStars(score, twoStar, threeStar);
  const currentGuest = TEA_GUESTS[guestIdx];

  return (
    <MiniGameShell
      title={cfg.title}
      instruction={cfg.instruction}
      actionHint={
        variant === 'ginger_soup'
          ? stepIdx < 3
            ? `先按顺序投入第 ${stepIdx + 1} 味食材`
            : '连点或长按木勺搅拌至 100% 滚烫！'
          : teaFeedback
      }
      scoreLabel={variant === 'ginger_soup' ? `${warmth}%` : `${score}/${threeStar}`}
      starsPreview={starsPreview}
      timeLeftSec={timeLeft}
      progressRatio={timeLeft / durationSec}
      accent={variant === 'ginger_soup' ? '#D67B3A' : '#74A16B'}
      completedBanner={banner}
      onSkip={() => finishGame(0, true)}
    >
      {variant === 'ginger_soup' ? (
        <View style={{ padding: 12, gap: 12, backgroundColor: '#F3E3CA', position: 'relative', overflow: 'hidden' }}>
          <Image
            accessible={false}
            source={STOVE_TABLE_BG}
            resizeMode="cover"
            fadeDuration={0}
            style={[StyleSheet.absoluteFill, { opacity: 0.36 }]}
          />
          {/* 投料步骤条 */}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {SOUP_INGREDIENTS.map((ing, idx) => {
              const added = idx < stepIdx;
              const current = idx === stepIdx;
              return (
                <FarmPressable
                  key={ing.id}
                  accessibilityRole="button"
                  disabled={!current}
                  onPress={() => handleAddIngredient(idx)}
                  style={{
                    flex: 1,
                    paddingVertical: 8,
                    borderRadius: 12,
                    backgroundColor: added ? 'rgba(220, 239, 213, 0.94)' : current ? 'rgba(255, 245, 210, 0.96)' : 'rgba(239, 229, 211, 0.88)',
                    borderWidth: 1.5,
                    borderBottomWidth: 2.5,
                    borderColor: added ? '#74AC68' : current ? '#DF9B34' : '#D5C6AA',
                    alignItems: 'center',
                    gap: 4,
                  }}
                  pressedStyle={{ opacity: 0.85 }}
                >
                  {'crop' in ing ? (
                    <CropSprite kind={ing.crop} stage={2} size={28} />
                  ) : (
                    <AtlasSprite
                      source={MG_PROPS_SPRITES}
                      columns={4}
                      rows={4}
                      column={ing.spriteCol}
                      row={ing.spriteRow}
                      width={28}
                      height={28}
                    />
                  )}
                  <Text style={{ fontSize: 11, fontWeight: '800', color: '#4E3B23' }}>
                    {added ? `✓ ${ing.label}` : ing.label}
                  </Text>
                </FarmPressable>
              );
            })}
          </View>

          {/* 砂锅与搅拌区 */}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: 12,
              borderRadius: 14,
              backgroundColor: 'rgba(255, 249, 238, 0.92)',
              borderWidth: 1.2,
              borderColor: '#E2CCA6',
              gap: 12,
            }}
          >
            <View style={{ alignItems: 'center', justifyContent: 'center', width: 92, height: 92, position: 'relative' }}>
              <AtlasSprite
                source={MG_PROPS_SPRITES}
                columns={4}
                rows={4}
                column={2}
                row={1}
                width={84}
                height={84}
              />
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  right: -4,
                  top: -2,
                  transform: [{ rotate: `${ladleAngle}deg` }],
                }}
              >
                <AtlasSprite
                  source={MG_PROPS_SPRITES}
                  columns={4}
                  rows={4}
                  column={3}
                  row={1}
                  width={42}
                  height={42}
                />
              </View>
            </View>

            <View style={{ flex: 1, gap: 8 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ fontSize: 12, fontWeight: '800', color: '#5A4329' }}>锅内暖意</Text>
                <Text style={{ fontSize: 12, fontWeight: '800', color: '#C66B28' }}>{warmth}%</Text>
              </View>
              <View style={{ height: 10, borderRadius: 99, backgroundColor: '#EADCC5', overflow: 'hidden' }}>
                <View
                  style={{
                    width: `${warmth}%`,
                    height: '100%',
                    borderRadius: 99,
                    backgroundColor: '#E2843C',
                  }}
                />
              </View>
              <FarmPressable
                accessibilityRole="button"
                disabled={stepIdx < 3}
                onPressIn={startHoldStir}
                onPressOut={stopHoldStir}
                style={{
                  paddingVertical: 10,
                  borderRadius: 12,
                  backgroundColor: stepIdx < 3 ? '#E5DAC5' : '#EC974C',
                  borderWidth: 1.2,
                  borderBottomWidth: 2.4,
                  borderColor: stepIdx < 3 ? '#CEC0A8' : '#C67028',
                  alignItems: 'center',
                }}
                pressedStyle={{ backgroundColor: '#D97C36' }}
              >
                <Text style={{ fontSize: 13, fontWeight: '800', color: stepIdx < 3 ? '#8B795E' : '#FFFDF8' }}>
                  {stepIdx < 3 ? '请先投齐 3 味食材' : '长按或连点 · 顺时针搅匀'}
                </Text>
              </FarmPressable>
            </View>
          </View>
        </View>
      ) : (
        <View style={{ padding: 12, gap: 12, backgroundColor: '#EFF4E4', position: 'relative', overflow: 'hidden' }}>
          <Image
            accessible={false}
            source={STOVE_TABLE_BG}
            resizeMode="cover"
            fadeDuration={0}
            style={[StyleSheet.absoluteFill, { opacity: 0.28 }]}
          />
          {/* 当前点单家人 + 气泡 */}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 14,
              paddingVertical: 8,
              borderRadius: 14,
              backgroundColor: 'rgba(255, 253, 246, 0.94)',
              borderWidth: 1,
              borderColor: '#D4DFC1',
            }}
          >
            <View style={{ alignItems: 'center', gap: 2 }}>
              <FarmPersonSprite who={currentGuest} emotionPose="happy" size={50} centered />
              <Text style={{ fontSize: 11, fontWeight: '800', color: '#4E3B23' }}>
                {RESIDENTS[currentGuest].name}
              </Text>
            </View>

            <View
              style={{
                paddingHorizontal: 14,
                paddingVertical: 10,
                borderRadius: 16,
                backgroundColor: '#FFF5D8',
                borderWidth: 1.5,
                borderColor: '#E3BF76',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
              }}
            >
              {orderItem.dish ? (
                <FarmDishSprite kind={orderItem.dish} size={28} />
              ) : orderItem.crop ? (
                <CropSprite kind={orderItem.crop} stage={2} size={28} />
              ) : null}
              <View>
                <Text style={{ fontSize: 10.5, color: '#8C6C3B' }}>想要这份：</Text>
                <Text style={{ fontSize: 13.5, fontWeight: '800', color: '#4F3B22' }}>
                  {orderItem.label}
                </Text>
              </View>
            </View>
          </View>

          {/* 4 盘茶点托盘 */}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {TEA_MENU.map(item => (
              <FarmPressable
                key={item.id}
                accessibilityRole="button"
                onPress={() => handleServeTea(item.id)}
                style={{
                  flex: 1,
                  paddingVertical: 10,
                  borderRadius: 12,
                  backgroundColor: 'rgba(255, 253, 247, 0.95)',
                  borderWidth: 1.5,
                  borderBottomWidth: 2.5,
                  borderColor: '#C5D5AE',
                  alignItems: 'center',
                  gap: 4,
                }}
                pressedStyle={{ backgroundColor: '#E4EED6' }}
                pressScale={0.94}
              >
                {item.dish ? (
                  <FarmDishSprite kind={item.dish} size={30} />
                ) : item.crop ? (
                  <CropSprite kind={item.crop} stage={2} size={30} />
                ) : null}
                <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#4E3B23' }} numberOfLines={1}>
                  {item.label}
                </Text>
              </FarmPressable>
            ))}
          </View>
        </View>
      )}
    </MiniGameShell>
  );
}
