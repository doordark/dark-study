import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { AtlasSprite } from '@/components/AtlasSprite';
import { playSfx, risingRate, type SfxId } from '@/services/soundEffects';
import { bumpHaptic, successHaptic, tapHaptic } from '@/utils/haptics';
import { FarmPressable, FarmText as Text } from '../../FarmSkin';
import { computeStars, MiniGameShell, useLatestRef, useManagedTimers, type MiniGameProps } from './shared';

const MG_CATCH_SPRITES = require('../../../../../assets/images/farm-events/mg-catch-sprites.png');

type CatchVariant = 'butterflies' | 'fireflies' | 'meteor' | 'splash' | 'sparrows';

interface SpawnTarget {
  id: number;
  xPct: number;
  yPct: number;
  dx: number;
  dy: number;
  variantCol: number;
  scale: number;
  tiltDeg: number;
  bornAt: number;
  lifeMs: number;
}

interface PopFeedback {
  id: number;
  xPct: number;
  yPct: number;
  text: string;
}

const FLOWER_SPOTS: readonly { leftPct: number; topPct: number; size: number }[] = [
  { leftPct: 16, topPct: 72, size: 46 },
  { leftPct: 38, topPct: 58, size: 40 },
  { leftPct: 56, topPct: 76, size: 48 },
  { leftPct: 76, topPct: 62, size: 44 },
  { leftPct: 86, topPct: 78, size: 38 },
];

const VARIANT_META: Record<
  CatchVariant,
  {
    bg: string;
    backdrop: ImageSourcePropType;
    scrim: [string, string];
    accent: string;
    sfx: SfxId;
    unit: string;
    verb: string;
    actionLabel: string;
    lifeMs: number;
    spawnMs: number;
  }
> = {
  butterflies: {
    bg: '#E8F0D2',
    backdrop: require('../../../../../assets/images/farm-events/mg-flower-meadow.webp'),
    scrim: ['rgba(36, 44, 20, 0.10)', 'rgba(28, 36, 16, 0.22)'],
    accent: '#D89B2B',
    sfx: 'bug_catch',
    unit: '只蝴蝶',
    verb: '捕获',
    actionLabel: '捕获',
    lifeMs: 2400,
    spawnMs: 600,
  },
  fireflies: {
    bg: '#18243E',
    backdrop: require('../../../../../assets/images/farm-events/event-night-starpond.webp'),
    scrim: ['rgba(8, 14, 32, 0.24)', 'rgba(8, 12, 26, 0.42)'],
    accent: '#D6EB5A',
    sfx: 'bug_catch',
    unit: '只流萤',
    verb: '捕获',
    actionLabel: '捕获',
    lifeMs: 2300,
    spawnMs: 600,
  },
  meteor: {
    bg: '#141B33',
    backdrop: require('../../../../../assets/images/farm-events/event-night-starpond.webp'),
    scrim: ['rgba(8, 12, 30, 0.34)', 'rgba(10, 14, 34, 0.48)'],
    accent: '#F5C451',
    sfx: 'star_charge',
    unit: '颗星光',
    verb: '捕获',
    actionLabel: '捕获',
    lifeMs: 1950,
    spawnMs: 560,
  },
  splash: {
    bg: '#CFE2EE',
    backdrop: require('../../../../../assets/images/farm-events/mg-rain-puddles.webp'),
    scrim: ['rgba(18, 30, 44, 0.14)', 'rgba(16, 26, 38, 0.28)'],
    accent: '#3F8EBF',
    sfx: 'fish_bite',
    unit: '朵水花',
    verb: '捕获',
    actionLabel: '捕获',
    lifeMs: 2100,
    spawnMs: 580,
  },
  sparrows: {
    bg: '#EDE8D4',
    backdrop: require('../../../../../assets/images/farm-events/mg-morning-crops.webp'),
    scrim: ['rgba(30, 26, 14, 0.12)', 'rgba(26, 22, 12, 0.26)'],
    accent: '#B96B2B',
    sfx: 'bug_catch',
    unit: '只麻雀',
    verb: '赶跑',
    actionLabel: '驱赶',
    lifeMs: 2050,
    spawnMs: 560,
  },
};

function TargetSprite({
  variant,
  variantCol,
  tiltDeg,
}: {
  variant: CatchVariant;
  variantCol: number;
  tiltDeg: number;
}) {
  let col = 0;
  let row = 0;
  let size = 46;
  if (variant === 'butterflies') {
    col = variantCol % 2;
    row = 0;
    size = 48;
  } else if (variant === 'fireflies') {
    col = 2;
    row = 0;
    size = 44;
  } else if (variant === 'meteor') {
    col = 3;
    row = 0;
    size = 48;
  } else if (variant === 'sparrows') {
    col = 0;
    row = 1;
    size = 48;
  } else {
    col = 1;
    row = 1;
    size = 46;
  }
  return (
    <View style={{ transform: [{ rotate: `${tiltDeg}deg` }] }}>
      <AtlasSprite
        source={MG_CATCH_SPRITES}
        columns={4}
        rows={2}
        column={col}
        row={row}
        width={size}
        height={size}
      />
    </View>
  );
}

export function CatchTapGame({ event, onComplete }: MiniGameProps) {
  const cfg = event.mechanic;
  const variant = (['butterflies', 'fireflies', 'meteor', 'splash', 'sparrows'].includes(cfg.variant)
    ? cfg.variant
    : 'butterflies') as CatchVariant;
  const meta = VARIANT_META[variant];
  const durationSec = Math.max(8, Math.min(20, cfg.durationSec || 12));
  const twoStar = cfg.twoStarThreshold || 5;
  const threeStar = cfg.threeStarThreshold || 8;

  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [timeLeft, setTimeLeft] = useState(durationSec);
  const [targets, setTargets] = useState<SpawnTarget[]>([]);
  const [pops, setPops] = useState<PopFeedback[]>([]);
  const [banner, setBanner] = useState<{ stars: 1 | 2 | 3; text: string } | null>(null);

  const scoreRef = useRef(0);
  const streakRef = useRef(0);
  const finishedRef = useRef(false);
  const idRef = useRef(0);
  const onCompleteRef = useLatestRef(onComplete);
  const { addInterval, addTimeout, clearAll } = useManagedTimers();

  const finishGame = useCallback(
    (finalScore: number, skipped = false) => {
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
      const text = `共${meta.verb} ${finalScore} ${meta.unit}！`;
      setBanner({ stars, text });
      addTimeout(() => {
        onCompleteRef.current({ stars, score: finalScore, summary: text });
      }, 650);
    },
    [addTimeout, clearAll, meta.unit, meta.verb, onCompleteRef, threeStar, twoStar],
  );

  useEffect(() => {
    const startAt = Date.now();
    const spawnTarget = () => {
      idRef.current += 1;
      const id = idRef.current;
      // 蝴蝶优先在花丛附近偏随机刷出，其它元素均匀分散到整个画布（14%..84%）
      const flowerAnchor = variant === 'butterflies' ? FLOWER_SPOTS[id % FLOWER_SPOTS.length] : null;
      const baseX = flowerAnchor
        ? Math.max(12, Math.min(86, flowerAnchor.leftPct + (Math.random() - 0.5) * 26))
        : 14 + Math.random() * 72;
      const baseY = flowerAnchor
        ? Math.max(18, Math.min(76, flowerAnchor.topPct - 18 + (Math.random() - 0.5) * 28))
        : variant === 'splash'
          ? 40 + Math.random() * 42
          : 18 + Math.random() * 62;
      const next: SpawnTarget = {
        id,
        xPct: baseX,
        yPct: baseY,
        dx: (Math.random() - 0.5) * 18,
        dy: variant === 'meteor' ? 16 : (Math.random() - 0.5) * 12,
        variantCol: id % 2,
        scale: 0.94 + Math.random() * 0.2,
        tiltDeg: variant === 'meteor' ? 0 : Math.round((Math.random() - 0.5) * 22),
        bornAt: Date.now(),
        lifeMs: meta.lifeMs,
      };
      setTargets(prev => [...prev.slice(-5), next]);
    };

    spawnTarget();
    addTimeout(spawnTarget, 220);

    addInterval(() => {
      const now = Date.now();
      const elapsedSec = (now - startAt) / 1000;
      const rem = Math.max(0, durationSec - elapsedSec);
      setTimeLeft(rem);
      setTargets(prev => {
        const kept: SpawnTarget[] = [];
        let expiredAny = false;
        for (const t of prev) {
          if (now - t.bornAt < t.lifeMs) {
            kept.push({
              ...t,
              xPct: Math.max(10, Math.min(88, t.xPct + t.dx * 0.09)),
              yPct: Math.max(14, Math.min(82, t.yPct + t.dy * 0.09)),
            });
          } else {
            expiredAny = true;
          }
        }
        if (expiredAny) {
          streakRef.current = 0;
          setStreak(0);
        }
        return kept;
      });
      if (rem <= 0) {
        finishGame(scoreRef.current, false);
      }
    }, 100);

    addInterval(spawnTarget, meta.spawnMs);
  }, [addInterval, addTimeout, durationSec, finishGame, meta.lifeMs, meta.spawnMs, variant]);

  const handleCatch = (target: SpawnTarget) => {
    if (finishedRef.current) return;
    setTargets(prev => prev.filter(t => t.id !== target.id));
    const nextScore = scoreRef.current + 1;
    const nextStreak = streakRef.current + 1;
    scoreRef.current = nextScore;
    streakRef.current = nextStreak;
    setScore(nextScore);
    setStreak(nextStreak);

    if (nextStreak >= 4) bumpHaptic();
    else tapHaptic();

    playSfx(meta.sfx, {
      rate: risingRate(nextStreak - 1, 0.055, 0.92, 1.56),
      ignoreCooldown: true,
    });

    const popId = target.id;
    setPops(prev => [
      ...prev.slice(-4),
      {
        id: popId,
        xPct: target.xPct,
        yPct: target.yPct,
        text: nextStreak >= 3 ? `+1 连击×${nextStreak}` : '+1',
      },
    ]);
    addTimeout(() => {
      setPops(prev => prev.filter(p => p.id !== popId));
    }, 450);
  };

  const starsPreview = computeStars(score, twoStar, threeStar);
  const isDark = variant === 'fireflies' || variant === 'meteor';

  return (
    <MiniGameShell
      title={cfg.title}
      instruction={cfg.instruction}
      actionHint={cfg.actionHint}
      scoreLabel={`${score}/${threeStar}`}
      starsPreview={starsPreview}
      timeLeftSec={timeLeft}
      progressRatio={timeLeft / durationSec}
      accent={meta.accent}
      completedBanner={banner}
      onSkip={() => finishGame(0, true)}
    >
      <View
        style={{
          height: 232,
          backgroundColor: meta.bg,
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <Image
          accessible={false}
          source={meta.backdrop}
          resizeMode="cover"
          fadeDuration={0}
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient
          pointerEvents="none"
          colors={meta.scrim}
          style={StyleSheet.absoluteFill}
        />

        {/* 蝴蝶玩法：盛开菜花丛装饰点位，蝴蝶会在花朵上方翩翩起舞 */}
        {variant === 'butterflies'
          ? FLOWER_SPOTS.map((spot, idx) => (
              <View
                key={`flower-${idx}`}
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: `${spot.leftPct}%`,
                  top: `${spot.topPct}%`,
                  marginLeft: -spot.size / 2,
                  marginTop: -spot.size / 2,
                }}
              >
                <AtlasSprite
                  source={MG_CATCH_SPRITES}
                  columns={4}
                  rows={2}
                  column={2}
                  row={1}
                  width={spot.size}
                  height={spot.size}
                />
              </View>
            ))
          : null}

        {/* 氛围提示角标 */}
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 10,
            top: 8,
            paddingHorizontal: 9,
            paddingVertical: 3.5,
            borderRadius: 99,
            backgroundColor: isDark ? 'rgba(18, 24, 44, 0.72)' : 'rgba(255, 248, 232, 0.88)',
            borderWidth: 1,
            borderColor: isDark ? 'rgba(255, 244, 198, 0.28)' : 'rgba(184, 152, 98, 0.45)',
          }}
        >
          <Text style={{ fontSize: 10.5, fontWeight: '800', color: isDark ? '#FFF7D6' : '#5B4529' }}>
            {streak >= 2 ? `连击 ×${streak}` : `目标：${meta.verb} ${threeStar} ${meta.unit}`}
          </Text>
        </View>

        {targets.map(target => (
          <View
            key={target.id}
            style={{
              position: 'absolute',
              left: `${target.xPct}%`,
              top: `${target.yPct}%`,
              width: 56,
              height: 56,
              marginLeft: -28,
              marginTop: -28,
            }}
          >
            <FarmPressable
              accessibilityRole="button"
              accessibilityLabel={`${meta.actionLabel}${meta.unit}`}
              onPress={() => handleCatch(target)}
              hitSlop={10}
              style={{
                width: 56,
                height: 56,
                alignItems: 'center',
                justifyContent: 'center',
                transform: [{ scale: target.scale }],
              }}
              pressScale={0.86}
            >
              <TargetSprite variant={variant} variantCol={target.variantCol} tiltDeg={target.tiltDeg} />
            </FarmPressable>
          </View>
        ))}

        {pops.map(pop => (
          <View
            key={pop.id}
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: `${pop.xPct}%`,
              top: `${Math.max(8, pop.yPct - 8)}%`,
              marginLeft: -26,
              paddingHorizontal: 6,
              paddingVertical: 2,
              borderRadius: 99,
              backgroundColor: 'rgba(255, 248, 224, 0.9)',
            }}
          >
            <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#7D5112' }}>{pop.text}</Text>
          </View>
        ))}
      </View>
    </MiniGameShell>
  );
}
