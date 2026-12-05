import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { AtlasSprite } from '@/components/AtlasSprite';
import { playSfx, risingRate } from '@/services/soundEffects';
import { bumpHaptic, successHaptic, tapHaptic, warnHaptic } from '@/utils/haptics';
import { FarmPressable, FarmText as Text } from '../../FarmSkin';
import { computeStars, MiniGameShell, useLatestRef, useManagedTimers, type MiniGameProps } from './shared';

const MG_PROPS_SPRITES = require('../../../../../assets/images/farm-events/mg-props-sprites.png');
const FORAGE_BG = require('../../../../../assets/images/farm-events/mg-forage-woods.webp');
const HAYSTACK_BG = require('../../../../../assets/images/farm-events/event-coop-haystack.webp');

type ForageVariant = 'haystack' | 'mushrooms' | 'treasure_map';

type CellKind = 'target' | 'hazard' | 'empty';

interface ForageCell {
  index: number;
  kind: CellKind;
  revealed: boolean;
}

const MAP_NODES = [
  { id: 'fence', label: '木篱笆' },
  { id: 'stone', label: '鹅卵石' },
  { id: 'bench', label: '木长椅' },
  { id: 'bucket', label: '小水桶' },
  { id: 'flowers', label: '野花丛' },
  { id: 'bell', label: '风铃柱' },
] as const;

function shuffledIndices(count: number): number[] {
  const arr = Array.from({ length: count }, (_, i) => i);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function ForageSearchGame({ event, onComplete }: MiniGameProps) {
  const cfg = event.mechanic;
  const variant = (['haystack', 'mushrooms', 'treasure_map'].includes(cfg.variant)
    ? cfg.variant
    : 'haystack') as ForageVariant;

  const durationSec = Math.max(10, Math.min(20, cfg.durationSec || 15));
  const twoStar = cfg.twoStarThreshold || 2;
  const threeStar = cfg.threeStarThreshold || 3;

  const initialCells = useMemo<ForageCell[]>(() => {
    if (variant === 'treasure_map') return [];
    const order = shuffledIndices(9);
    const targetCount = variant === 'mushrooms' ? 4 : 3;
    const hazardCount = variant === 'mushrooms' ? 2 : 0;
    const targetSet = new Set(order.slice(0, targetCount));
    const hazardSet = new Set(order.slice(targetCount, targetCount + hazardCount));
    return Array.from({ length: 9 }, (_, index) => ({
      index,
      kind: targetSet.has(index) ? 'target' : hazardSet.has(index) ? 'hazard' : 'empty',
      revealed: variant === 'mushrooms', // 蘑菇可见形态：大白菇 vs 小幼菇 vs 枯叶
    }));
  }, [variant]);

  const clueOrder = useMemo(() => {
    if (variant !== 'treasure_map') return [];
    return shuffledIndices(MAP_NODES.length).slice(0, 3);
  }, [variant]);

  const [cells, setCells] = useState<ForageCell[]>(initialCells);
  const [pickedCells, setPickedCells] = useState<Set<number>>(new Set());
  const [mapStep, setMapStep] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [score, setScore] = useState(0);
  const [hintText, setHintText] = useState(
    variant === 'haystack'
      ? '翻找藏在草垛里的亮晶晶布袋（共 3 处）'
      : variant === 'mushrooms'
        ? '只采雪白大蘑菇，避开带芽的幼菇！'
        : '按上方手绘线索顺序依次点亮 3 处坐标',
  );
  const [timeLeft, setTimeLeft] = useState(durationSec);
  const [banner, setBanner] = useState<{ stars: 1 | 2 | 3; text: string } | null>(null);

  const scoreRef = useRef(0);
  const finishedRef = useRef(false);
  const onCompleteRef = useLatestRef(onComplete);
  const { addInterval, addTimeout, clearAll } = useManagedTimers();

  const finishGame = useCallback(
    (finalScore: number, skipped = false, bonusMsg?: string) => {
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
      playSfx('farm_level_up', { volume: 0.62 });
      const text = bonusMsg ?? `搜寻完成！收获 ${finalScore} 份惊喜`;
      setBanner({ stars, text });
      addTimeout(() => {
        onCompleteRef.current({ stars, score: finalScore, summary: text });
      }, 650);
    },
    [addTimeout, clearAll, onCompleteRef, threeStar, twoStar],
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

  const isAdjacentToHiddenTarget = (idx: number, currentCells: ForageCell[]) => {
    const r = Math.floor(idx / 3);
    const c = idx % 3;
    return currentCells.some(cell => {
      if (cell.kind !== 'target' || cell.revealed) return false;
      const cr = Math.floor(cell.index / 3);
      const cc = cell.index % 3;
      return Math.abs(cr - r) <= 1 && Math.abs(cc - c) <= 1;
    });
  };

  const handleCellPress = (cell: ForageCell) => {
    if (finishedRef.current || pickedCells.has(cell.index)) return;

    const nextPicked = new Set(pickedCells);
    nextPicked.add(cell.index);
    setPickedCells(nextPicked);

    if (variant === 'haystack') {
      const nextCells = cells.map(c => (c.index === cell.index ? { ...c, revealed: true } : c));
      setCells(nextCells);

      if (cell.kind === 'target') {
        const nextScore = scoreRef.current + 1;
        scoreRef.current = nextScore;
        setScore(nextScore);
        bumpHaptic();
        playSfx('farm_coin', { rate: risingRate(nextScore - 1, 0.08, 0.95, 1.3), ignoreCooldown: true });
        setHintText(`咕咕！翻到亮晶晶宝物啦（${nextScore}/3）`);
        const foundAll = nextCells.filter(c => c.kind === 'target' && c.revealed).length >= 3;
        if (foundAll) {
          const finalPts = mistakes <= 2 ? Math.max(nextScore, threeStar) : nextScore;
          finishGame(finalPts, false, mistakes <= 2 ? '3 处宝物全数寻获！' : '找到全部宝物啦！');
        }
      } else {
        setMistakes(m => m + 1);
        tapHaptic();
        playSfx('farm_chicken', { volume: 0.45 });
        setHintText(
          isAdjacentToHiddenTarget(cell.index, nextCells)
            ? '坤坤咕咕提醒：就在附近这几堆草垛里！'
            : '这堆是空草垛，换个方向翻找看看~',
        );
      }
      return;
    }

    // mushrooms
    if (cell.kind === 'target') {
      const nextScore = scoreRef.current + 1;
      scoreRef.current = nextScore;
      setScore(nextScore);
      bumpHaptic();
      playSfx('farm_harvest', { rate: risingRate(nextScore - 1, 0.07, 0.95, 1.3), ignoreCooldown: true });
      setHintText(`采到饱满鲜白菇！（${nextScore}/4）`);
      if (nextScore >= 4) {
        finishGame(Math.max(nextScore, threeStar), false, '采满一篮嫩白鲜菇！');
      }
    } else if (cell.kind === 'hazard') {
      const nextScore = Math.max(0, scoreRef.current - 1);
      scoreRef.current = nextScore;
      setScore(nextScore);
      setMistakes(m => m + 1);
      warnHaptic();
      playSfx('fish_miss', { volume: 0.55 });
      setHintText('哎呀，那是小幼菇！留给明天继续长高吧');
    } else {
      tapHaptic();
      setHintText('只是一簇湿润苔藓，继续挑大蘑菇！');
    }
  };

  const handleMapNodePress = (nodeIdx: number) => {
    if (finishedRef.current) return;
    const expected = clueOrder[mapStep];
    if (nodeIdx === expected) {
      const nextStep = mapStep + 1;
      const nextScore = scoreRef.current + 1;
      scoreRef.current = nextScore;
      setMapStep(nextStep);
      setScore(nextScore);
      bumpHaptic();
      playSfx('star_note_3', { rate: risingRate(nextStep - 1, 0.1, 0.96, 1.3), ignoreCooldown: true });
      if (nextStep >= clueOrder.length) {
        const finalPts = mistakes === 0 ? Math.max(nextScore, threeStar) : nextScore;
        finishGame(finalPts, false, '按小八的线索顺利点亮全部坐标！');
      } else {
        setHintText(`找对第 ${nextStep} 站！下一站：${MAP_NODES[clueOrder[nextStep]].label}`);
      }
    } else {
      setMistakes(m => m + 1);
      warnHaptic();
      playSfx('fish_miss', { volume: 0.48 });
      setHintText(`顺序不对哦，先找「${MAP_NODES[expected].label}」`);
    }
  };

  const starsPreview = computeStars(score, twoStar, threeStar);

  return (
    <MiniGameShell
      title={cfg.title}
      instruction={cfg.instruction}
      actionHint={hintText}
      scoreLabel={`${score}/${threeStar}`}
      starsPreview={starsPreview}
      timeLeftSec={timeLeft}
      progressRatio={timeLeft / durationSec}
      accent={variant === 'mushrooms' ? '#58945F' : '#D49A3A'}
      completedBanner={banner}
      onSkip={() => finishGame(0, true)}
    >
      <View style={{ padding: 12, gap: 10, backgroundColor: '#EFE4CA', position: 'relative', overflow: 'hidden' }}>
        <Image
          accessible={false}
          source={variant === 'haystack' ? HAYSTACK_BG : FORAGE_BG}
          resizeMode="cover"
          fadeDuration={0}
          style={[StyleSheet.absoluteFill, { opacity: 0.34 }]}
        />
        {variant === 'treasure_map' ? (
          <>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                paddingVertical: 6,
                paddingHorizontal: 10,
                borderRadius: 10,
                backgroundColor: 'rgba(255, 248, 233, 0.94)',
                borderWidth: 1,
                borderColor: '#DEC79D',
              }}
            >
              {clueOrder.map((nodeIdx, step) => {
                const done = step < mapStep;
                const current = step === mapStep;
                return (
                  <View key={nodeIdx} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <View
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 3,
                        borderRadius: 8,
                        backgroundColor: done ? '#D8ECD2' : current ? '#F9E3B4' : '#EFE5D1',
                        borderWidth: 1,
                        borderColor: done ? '#82B376' : current ? '#D69E36' : '#D2C2A5',
                      }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '800', color: '#4E3B23' }}>
                        {step + 1}. {MAP_NODES[nodeIdx].label}
                      </Text>
                    </View>
                    {step < clueOrder.length - 1 ? (
                      <Text style={{ fontSize: 11, color: '#998263' }}>→</Text>
                    ) : null}
                  </View>
                );
              })}
            </View>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {MAP_NODES.map((node, idx) => {
                const stepPos = clueOrder.indexOf(idx);
                const lit = stepPos !== -1 && stepPos < mapStep;
                return (
                  <FarmPressable
                    key={node.id}
                    accessibilityRole="button"
                    onPress={() => handleMapNodePress(idx)}
                    style={{
                      width: '31%',
                      flexGrow: 1,
                      height: 74,
                      borderRadius: 12,
                      backgroundColor: lit ? 'rgba(220, 239, 213, 0.94)' : 'rgba(255, 248, 234, 0.92)',
                      borderWidth: 1.5,
                      borderBottomWidth: 2.5,
                      borderColor: lit ? '#78AE6B' : '#D8C299',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 3,
                    }}
                    pressedStyle={{ backgroundColor: '#EFE2C9', opacity: 0.88 }}
                  >
                    <AtlasSprite
                      source={MG_PROPS_SPRITES}
                      columns={4}
                      rows={4}
                      column={1}
                      row={lit ? 0 : 1}
                      width={34}
                      height={34}
                    />
                    <Text style={{ fontSize: 11, fontWeight: '800', color: '#4F3C24' }}>
                      {node.label}
                    </Text>
                  </FarmPressable>
                );
              })}
            </View>
          </>
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {cells.map(cell => {
              const picked = pickedCells.has(cell.index);
              let spriteCol = 0;
              let spriteRow = 0;
              let label = '草垛';
              let bg = 'rgba(250, 237, 202, 0.92)';
              let border = '#D7BA7A';

              if (variant === 'haystack') {
                if (cell.revealed) {
                  if (cell.kind === 'target') {
                    spriteCol = 1;
                    spriteRow = 0;
                    label = '找到啦';
                    bg = 'rgba(226, 240, 214, 0.95)';
                    border = '#7FB16E';
                  } else {
                    spriteCol = 0;
                    spriteRow = 1;
                    label = '空草堆';
                    bg = 'rgba(237, 228, 211, 0.88)';
                    border = '#CBB99B';
                  }
                }
              } else {
                if (cell.kind === 'target') {
                  spriteCol = 2;
                  spriteRow = 0;
                  label = picked ? '已采摘' : '鲜白菇';
                  bg = picked ? 'rgba(220, 239, 214, 0.94)' : 'rgba(255, 248, 234, 0.94)';
                  border = picked ? '#77AD6B' : '#D5C29E';
                } else if (cell.kind === 'hazard') {
                  spriteCol = 3;
                  spriteRow = 0;
                  label = picked ? '误采幼菇' : '小幼菇';
                  bg = picked ? 'rgba(247, 223, 223, 0.94)' : 'rgba(234, 242, 223, 0.92)';
                  border = picked ? '#D48A8A' : '#B5CFA3';
                } else {
                  spriteCol = 0;
                  spriteRow = 1;
                  label = picked ? '苔藓' : '树根苔';
                  bg = 'rgba(231, 239, 224, 0.9)';
                  border = '#BDD0AF';
                }
              }

              return (
                <FarmPressable
                  key={cell.index}
                  accessibilityRole="button"
                  onPress={() => handleCellPress(cell)}
                  style={{
                    width: '31%',
                    flexGrow: 1,
                    height: 68,
                    borderRadius: 12,
                    backgroundColor: bg,
                    borderWidth: 1.5,
                    borderBottomWidth: 2.5,
                    borderColor: border,
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 2,
                    opacity: picked && variant === 'mushrooms' ? 0.72 : 1,
                  }}
                  pressedStyle={{ opacity: 0.82 }}
                  pressScale={0.95}
                >
                  <AtlasSprite
                    source={MG_PROPS_SPRITES}
                    columns={4}
                    rows={4}
                    column={spriteCol}
                    row={spriteRow}
                    width={34}
                    height={34}
                  />
                  <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#5A452A' }}>{label}</Text>
                </FarmPressable>
              );
            })}
          </View>
        )}
      </View>
    </MiniGameShell>
  );
}
