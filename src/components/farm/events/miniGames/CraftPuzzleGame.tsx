import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { AtlasSprite } from '@/components/AtlasSprite';
import { playSfx, risingRate } from '@/services/soundEffects';
import { bumpHaptic, selectHaptic, successHaptic, tapHaptic, warnHaptic } from '@/utils/haptics';
import { CropSprite } from '../../CropSprite';
import { FarmPressable, FarmText as Text } from '../../FarmSkin';
import { computeStars, MiniGameShell, useLatestRef, useManagedTimers, type MiniGameProps } from './shared';

const MG_PROPS_SPRITES = require('../../../../../assets/images/farm-events/mg-props-sprites.png');
const BAMBOO_BG = require('../../../../../assets/images/farm-events/mg-morning-crops.webp');
const CANOPY_BG = require('../../../../../assets/images/farm-events/event-porch-rain.webp');
const WINTER_CANOPY_BG = require('../../../../../assets/images/farm-events/event-winter-fields.webp');

type CraftVariant = 'bamboo' | 'canopy';
type PipeKind = 'straight' | 'corner' | 'tee';
type Dir = 0 | 1 | 2 | 3; // 0=Top, 1=Right, 2=Bottom, 3=Left

interface PipeTile {
  row: number;
  col: number;
  kind: PipeKind;
  rot: 0 | 1 | 2 | 3;
}

const BASE_DIRS: Record<PipeKind, Dir[]> = {
  straight: [1, 3],
  corner: [1, 2],
  tee: [0, 1, 2],
};

function getTileDirs(tile: PipeTile): Dir[] {
  return BASE_DIRS[tile.kind].map(d => ((d + tile.rot) % 4) as Dir);
}

function createInitialPipes(): PipeTile[] {
  // 保证 (0,0) Left -> (0,1) -> (1,1) -> (1,2) -> (2,2) Right 必然有解且初始未连通
  const blueprint: { kind: PipeKind; solvedRot: 0 | 1 | 2 | 3 }[] = [
    { kind: 'straight', solvedRot: 0 }, // (0,0)
    { kind: 'corner', solvedRot: 1 }, // (0,1)
    { kind: 'corner', solvedRot: 2 }, // (0,2)
    { kind: 'corner', solvedRot: 0 }, // (1,0)
    { kind: 'corner', solvedRot: 3 }, // (1,1)
    { kind: 'straight', solvedRot: 1 }, // (1,2)
    { kind: 'straight', solvedRot: 0 }, // (2,0)
    { kind: 'tee', solvedRot: 2 }, // (2,1)
    { kind: 'corner', solvedRot: 3 }, // (2,2)
  ];

  return blueprint.map((item, idx) => {
    const row = Math.floor(idx / 3);
    const col = idx % 3;
    const delta = item.kind === 'straight' ? 1 : ((1 + (idx % 3)) as 1 | 2 | 3);
    return {
      row,
      col,
      kind: item.kind,
      rot: ((item.solvedRot + delta) % 4) as 0 | 1 | 2 | 3,
    };
  });
}

function computeConnectedWater(tiles: PipeTile[]): { watered: Set<number>; reachedGoal: boolean } {
  const watered = new Set<number>();
  const start = tiles[0];
  if (!start || !getTileDirs(start).includes(3)) {
    return { watered, reachedGoal: false };
  }

  const queue: number[] = [0];
  watered.add(0);

  const offsets: Record<Dir, { dr: number; dc: number; opp: Dir }> = {
    0: { dr: -1, dc: 0, opp: 2 },
    1: { dr: 0, dc: 1, opp: 3 },
    2: { dr: 1, dc: 0, opp: 0 },
    3: { dr: 0, dc: -1, opp: 1 },
  };

  while (queue.length > 0) {
    const idx = queue.shift()!;
    const tile = tiles[idx];
    for (const dir of getTileDirs(tile)) {
      const { dr, dc, opp } = offsets[dir];
      const nr = tile.row + dr;
      const nc = tile.col + dc;
      if (nr < 0 || nr >= 3 || nc < 0 || nc >= 3) continue;
      const nIdx = nr * 3 + nc;
      if (watered.has(nIdx)) continue;
      if (getTileDirs(tiles[nIdx]).includes(opp)) {
        watered.add(nIdx);
        queue.push(nIdx);
      }
    }
  }

  const goalReached = watered.has(8) && getTileDirs(tiles[8]).includes(1);
  return { watered, reachedGoal: goalReached };
}

function PipeTileGlyph({ tile, wet }: { tile: PipeTile; wet: boolean }) {
  if (tile.kind === 'straight') {
    return (
      <View style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: `${tile.rot * 90}deg` }] }}>
        <AtlasSprite
          source={MG_PROPS_SPRITES}
          columns={4}
          rows={4}
          column={0}
          row={2}
          width={48}
          height={48}
        />
        {wet ? (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              width: 38,
              height: 6,
              borderRadius: 3,
              backgroundColor: 'rgba(75, 180, 230, 0.72)',
            }}
          />
        ) : null}
      </View>
    );
  }
  if (tile.kind === 'corner') {
    return (
      <View
        style={{
          width: 48,
          height: 48,
          alignItems: 'center',
          justifyContent: 'center',
          transform: [{ rotate: `${tile.rot * 90}deg` }, { scaleX: -1 }],
        }}
      >
        <AtlasSprite
          source={MG_PROPS_SPRITES}
          columns={4}
          rows={4}
          column={1}
          row={2}
          width={48}
          height={48}
        />
        {wet ? (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              width: 12,
              height: 12,
              borderRadius: 6,
              backgroundColor: 'rgba(75, 180, 230, 0.78)',
              borderWidth: 1.5,
              borderColor: '#FFFFFF',
            }}
          />
        ) : null}
      </View>
    );
  }

  const dirs = getTileDirs(tile);
  const bambooColor = wet ? '#70A85B' : '#9EB973';
  const waterColor = '#4BB4E6';

  const seg = (d: Dir) => {
    if (d === 0) return 'M24 24 L24 2';
    if (d === 1) return 'M24 24 L46 24';
    if (d === 2) return 'M24 24 L24 46';
    return 'M24 24 L2 24';
  };

  const dAttr = dirs.map(seg).join(' ');

  return (
    <Svg width={48} height={48} viewBox="0 0 48 48">
      <Path d={dAttr} stroke={bambooColor} strokeWidth={13} strokeLinecap="round" fill="none" />
      <Path
        d={dAttr}
        stroke={wet ? waterColor : '#EAE0C8'}
        strokeWidth={5.5}
        strokeLinecap="round"
        fill="none"
      />
      <Circle cx={24} cy={24} r={wet ? 4.5 : 3.5} fill={wet ? waterColor : '#7B9355'} />
    </Svg>
  );
}

const CANOPY_KNOTS = [
  { id: 0, label: '① 左前木桩', xPct: 20, yPct: 36 },
  { id: 1, label: '② 屋檐角扣', xPct: 78, yPct: 30 },
  { id: 2, label: '③ 中梁绳结', xPct: 48, yPct: 56 },
  { id: 3, label: '④ 右后地钉', xPct: 80, yPct: 72 },
] as const;

export function CraftPuzzleGame({ event, onComplete }: MiniGameProps) {
  const cfg = event.mechanic;
  const variant = (cfg.variant === 'canopy' ? 'canopy' : 'bamboo') as CraftVariant;
  const durationSec = Math.max(12, Math.min(20, cfg.durationSec || 16));
  const twoStar = cfg.twoStarThreshold || 2;
  const threeStar = cfg.threeStarThreshold || 3;

  const [tiles, setTiles] = useState<PipeTile[]>(() => createInitialPipes());
  const [moves, setMoves] = useState(0);
  const [tightenedCount, setTightenedCount] = useState(0);
  const [fumbles, setFumbles] = useState(0);
  const [score, setScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState(durationSec);
  const [banner, setBanner] = useState<{ stars: 1 | 2 | 3; text: string } | null>(null);

  const scoreRef = useRef(0);
  const finishedRef = useRef(false);
  const onCompleteRef = useLatestRef(onComplete);
  const { addInterval, addTimeout, clearAll } = useManagedTimers();

  const { watered, reachedGoal } = useMemo(() => computeConnectedWater(tiles), [tiles]);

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
      playSfx(variant === 'bamboo' ? 'farm_refill' : 'farm_level_up', { volume: 0.65 });
      const text =
        summaryText ??
        (variant === 'bamboo' ? '竹筒滴灌水路接通啦！' : '集市雨棚已稳稳加固！');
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
        finishGame(scoreRef.current, false, variant === 'bamboo' ? '时间到，滴灌试水结束' : '时间到，雨棚抢修完成');
      }
    }, 150);
  }, [addInterval, durationSec, finishGame, variant]);

  const handleRotateTile = (index: number) => {
    if (finishedRef.current) return;
    selectHaptic();
    const nextTiles = tiles.map((t, i) =>
      i === index ? { ...t, rot: ((t.rot + 1) % 4) as 0 | 1 | 2 | 3 } : t,
    );
    const nextMoves = moves + 1;
    setTiles(nextTiles);
    setMoves(nextMoves);

    const flow = computeConnectedWater(nextTiles);
    playSfx('farm_water', {
      rate: risingRate(flow.watered.size, 0.06, 0.92, 1.35),
      ignoreCooldown: true,
    });

    const progressScore = flow.reachedGoal
      ? nextMoves <= 14
        ? Math.max(threeStar, 3)
        : Math.max(twoStar, 2)
      : flow.watered.size >= 3
        ? Math.min(twoStar, 1)
        : 0;
    scoreRef.current = progressScore;
    setScore(progressScore);

    if (flow.reachedGoal) {
      finishGame(
        progressScore,
        false,
        nextMoves <= 14 ? `仅用 ${nextMoves} 步一次接通竹筒水流！` : '清凉池水顺利流进菜田啦！',
      );
    }
  };

  const handleTightenKnot = (knotId: number) => {
    if (finishedRef.current) return;
    if (knotId === tightenedCount) {
      const nextCount = tightenedCount + 1;
      setTightenedCount(nextCount);
      bumpHaptic();
      playSfx('farm_plant', {
        rate: risingRate(nextCount - 1, 0.1, 0.95, 1.35),
        ignoreCooldown: true,
      });

      const currentPts =
        nextCount >= 4 ? (fumbles === 0 ? Math.max(threeStar, 4) : Math.max(twoStar, 3)) : nextCount;
      scoreRef.current = currentPts;
      setScore(currentPts);

      if (nextCount >= 4) {
        finishGame(
          currentPts,
          false,
          fumbles === 0 ? '4 处绳扣一次拉紧，雨棚滴水不漏！' : '成功把漏水雨棚加固好了！',
        );
      }
    } else if (knotId > tightenedCount) {
      setFumbles(f => f + 1);
      warnHaptic();
      playSfx('fish_miss', { volume: 0.45 });
    }
  };

  const starsPreview = computeStars(score, twoStar, threeStar);

  return (
    <MiniGameShell
      title={cfg.title}
      instruction={cfg.instruction}
      actionHint={
        variant === 'bamboo'
          ? `已连通 ${watered.size} 节竹筒 · 步数 ${moves}`
          : `按 ①→②→③→④ 顺序拉紧绳扣（${tightenedCount}/4）`
      }
      scoreLabel={variant === 'bamboo' ? (reachedGoal ? '已连通' : `${watered.size}节`) : `${tightenedCount}/4`}
      starsPreview={starsPreview}
      timeLeftSec={timeLeft}
      progressRatio={timeLeft / durationSec}
      accent={variant === 'bamboo' ? '#4B9FC7' : '#C68534'}
      completedBanner={banner}
      onSkip={() => finishGame(0, true)}
    >
      {variant === 'bamboo' ? (
        <View
          style={{
            paddingVertical: 14,
            paddingHorizontal: 14,
            backgroundColor: '#E4EED6',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          <Image
            accessible={false}
            source={BAMBOO_BG}
            resizeMode="cover"
            fadeDuration={0}
            style={[StyleSheet.absoluteFill, { opacity: 0.28 }]}
          />
          <View style={{ alignItems: 'center', gap: 3 }}>
            <AtlasSprite
              source={MG_PROPS_SPRITES}
              columns={4}
              rows={4}
              column={2}
              row={2}
              width={36}
              height={36}
            />
            <Text style={{ fontSize: 10, fontWeight: '800', color: '#2E7299' }}>进水</Text>
          </View>

          <View style={{ width: 180, flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {tiles.map((tile, idx) => {
              const wet = watered.has(idx);
              return (
                <FarmPressable
                  key={idx}
                  accessibilityRole="button"
                  accessibilityLabel={`旋转第${idx + 1}块竹筒`}
                  onPress={() => handleRotateTile(idx)}
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: 12,
                    backgroundColor: wet ? 'rgba(220, 241, 249, 0.95)' : 'rgba(251, 246, 234, 0.93)',
                    borderWidth: 1.5,
                    borderBottomWidth: 2.5,
                    borderColor: wet ? '#5FAFD4' : '#D5C39F',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                  pressScale={0.92}
                >
                  <PipeTileGlyph tile={tile} wet={wet} />
                </FarmPressable>
              );
            })}
          </View>

          <View style={{ alignItems: 'center', gap: 3 }}>
            <CropSprite kind={reachedGoal ? 'radish' : 'wheat'} stage={reachedGoal ? 2 : 1} size={34} />
            <Text style={{ fontSize: 10, fontWeight: '800', color: '#4B7D3F' }}>菜苗</Text>
          </View>
        </View>
      ) : (
        <View
          style={{
            height: 232,
            backgroundColor: '#D0DEE8',
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          <Image
            accessible={false}
            source={event.sceneKey === 'winter_fields' ? WINTER_CANOPY_BG : CANOPY_BG}
            resizeMode="cover"
            fadeDuration={0}
            style={[StyleSheet.absoluteFill, { opacity: 0.42 }]}
          />
          {/* 雨棚布面示意 SVG */}
          <Svg width="100%" height="100%" viewBox="0 0 320 220" style={{ position: 'absolute' }}>
            <Path
              d={
                tightenedCount >= 3
                  ? 'M 40 66 L 280 54 L 270 138 L 50 138 Z'
                  : 'M 40 70 Q 160 114 280 58 L 266 146 Q 160 164 52 142 Z'
              }
              fill={event.sceneKey === 'winter_fields' ? '#DFB468' : '#D97C54'}
              stroke={event.sceneKey === 'winter_fields' ? '#8E6227' : '#8B4D2B'}
              strokeWidth={3}
            />
            <Line x1={52} y1={140} x2={52} y2={204} stroke="#6E4F32" strokeWidth={5} />
            <Line x1={266} y1={140} x2={266} y2={204} stroke="#6E4F32" strokeWidth={5} />
          </Svg>

          {CANOPY_KNOTS.map(knot => {
            const done = knot.id < tightenedCount;
            const current = knot.id === tightenedCount;
            return (
              <View
                key={knot.id}
                style={{
                  position: 'absolute',
                  left: `${knot.xPct}%`,
                  top: `${knot.yPct}%`,
                  marginLeft: -56,
                  marginTop: -22,
                }}
              >
                <FarmPressable
                  accessibilityRole="button"
                  onPress={() => handleTightenKnot(knot.id)}
                  hitSlop={8}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                    paddingHorizontal: 9,
                    paddingVertical: 6,
                    borderRadius: 14,
                    backgroundColor: done
                      ? 'rgba(215, 236, 210, 0.96)'
                      : current
                        ? 'rgba(255, 243, 196, 0.98)'
                        : 'rgba(255, 248, 235, 0.90)',
                    borderWidth: 1.8,
                    borderBottomWidth: 2.6,
                    borderColor: done ? '#6AA85E' : current ? '#E09722' : '#BFA982',
                    transform: [{ scale: current ? 1.05 : 1 }],
                  }}
                  pressScale={0.93}
                >
                  <AtlasSprite
                    source={MG_PROPS_SPRITES}
                    columns={4}
                    rows={4}
                    column={3}
                    row={2}
                    width={22}
                    height={22}
                  />
                  <Text style={{ fontSize: 11, fontWeight: '800', color: '#4B3923' }}>
                    {done ? `✓ ${knot.label}` : knot.label}
                  </Text>
                </FarmPressable>
              </View>
            );
          })}
        </View>
      )}
    </MiniGameShell>
  );
}
