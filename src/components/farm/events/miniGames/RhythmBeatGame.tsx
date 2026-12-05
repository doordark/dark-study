import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { AtlasSprite } from '@/components/AtlasSprite';
import { playSfx, playStarScaleNote } from '@/services/soundEffects';
import { bumpHaptic, successHaptic, tapHaptic, warnHaptic } from '@/utils/haptics';
import { FarmPressable, FarmText as Text } from '../../FarmSkin';
import { computeStars, MiniGameShell, useLatestRef, useManagedTimers, type MiniGameProps } from './shared';

const MG_PROPS_SPRITES = require('../../../../../assets/images/farm-events/mg-props-sprites.png');
const STAGE_BG = require('../../../../../assets/images/farm-events/event-plaza-stage.webp');
const BUBBLES_BG = require('../../../../../assets/images/farm-events/mg-rain-puddles.webp');

type RhythmVariant = 'concert' | 'bubbles';

interface ActiveBeat {
  id: number;
  lane: 0 | 1 | 2;
  progress: number; // 0 -> 1.15; sweet spot ~0.72..0.95
  resolved?: 'best' | 'good' | 'miss';
}

const LANE_LABELS_CONCERT = ['节拍', '副歌', '高音'] as const;
const LANE_LABELS_BUBBLES = ['芦苇泡', '荷叶泡', '鲤鱼泡'] as const;

export function RhythmBeatGame({ event, onComplete }: MiniGameProps) {
  const cfg = event.mechanic;
  const variant = (cfg.variant === 'bubbles' ? 'bubbles' : 'concert') as RhythmVariant;
  const durationSec = Math.max(10, Math.min(20, cfg.durationSec || 13));
  const twoStar = cfg.twoStarThreshold || 5;
  const threeStar = cfg.threeStarThreshold || 8;
  const totalBeats = Math.max(threeStar + 2, 9);

  const [score, setScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState(durationSec);
  const [beats, setBeats] = useState<ActiveBeat[]>([]);
  const [feedback, setFeedback] = useState<{ lane: number; label: string; color: string } | null>(null);
  const [banner, setBanner] = useState<{ stars: 1 | 2 | 3; text: string } | null>(null);

  const scoreRef = useRef(0);
  const noteIdxRef = useRef(0);
  const spawnedRef = useRef(0);
  const finishedRef = useRef(false);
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
      playSfx('star_constellation', { volume: 0.65 });
      const text =
        variant === 'concert'
          ? `完美跟拍 ${finalScore} 个音符节拍！`
          : `默契点破 ${finalScore} 串雨滴鱼泡！`;
      setBanner({ stars, text });
      addTimeout(() => {
        onCompleteRef.current({ stars, score: finalScore, summary: text });
      }, 650);
    },
    [addTimeout, clearAll, onCompleteRef, threeStar, twoStar, variant],
  );

  useEffect(() => {
    const startAt = Date.now();
    const spawnEveryMs = Math.max(850, Math.floor((durationSec * 820) / totalBeats));

    const spawnOne = () => {
      if (finishedRef.current || spawnedRef.current >= totalBeats) return;
      spawnedRef.current += 1;
      const id = spawnedRef.current;
      const lane = ((id - 1 + Math.floor(Math.random() * 2)) % 3) as 0 | 1 | 2;
      setBeats(prev => [...prev, { id, lane, progress: 0 }]);
    };

    spawnOne();
    addInterval(spawnOne, spawnEveryMs);

    addInterval(() => {
      const elapsedSec = (Date.now() - startAt) / 1000;
      const rem = Math.max(0, durationSec - elapsedSec);
      setTimeLeft(rem);

      setBeats(prev =>
        prev
          .map(b => (b.resolved ? b : { ...b, progress: b.progress + 0.042 }))
          .filter(b => b.progress <= 1.15 && !b.resolved),
      );

      if (rem <= 0) {
        finishGame(scoreRef.current, false);
      }
    }, 55);
  }, [addInterval, durationSec, finishGame, totalBeats]);

  const handleLaneTap = (lane: 0 | 1 | 2) => {
    if (finishedRef.current) return;
    // 找到该轨道最接近判定圈（progress 最大且尚未结算）的节拍
    const candidates = beats.filter(b => b.lane === lane && !b.resolved);
    if (!candidates.length) {
      warnHaptic();
      setFeedback({ lane, label: '空拍', color: '#A38B6E' });
      addTimeout(() => setFeedback(null), 360);
      return;
    }

    const target = candidates.reduce((best, cur) => (cur.progress > best.progress ? cur : best));
    const p = target.progress;

    setBeats(prev => prev.filter(b => b.id !== target.id));

    if (p >= 0.68 && p <= 0.98) {
      // Best!
      const next = scoreRef.current + 1;
      scoreRef.current = next;
      setScore(next);
      playStarScaleNote(noteIdxRef.current % 7, { volume: 0.78 });
      noteIdxRef.current += 1;
      bumpHaptic();
      setFeedback({ lane, label: 'Best!', color: '#D98C1A' });
    } else if (p >= 0.42 && p <= 1.12) {
      // Good!
      const next = scoreRef.current + 1;
      scoreRef.current = next;
      setScore(next);
      playStarScaleNote(noteIdxRef.current % 7, { volume: 0.56 });
      noteIdxRef.current += 1;
      tapHaptic();
      setFeedback({ lane, label: 'Good', color: '#4B8B5C' });
    } else {
      warnHaptic();
      playSfx('fish_miss', { volume: 0.42 });
      setFeedback({ lane, label: '太早啦', color: '#B05A5A' });
    }

    addTimeout(() => setFeedback(null), 380);
  };

  const laneLabels = variant === 'concert' ? LANE_LABELS_CONCERT : LANE_LABELS_BUBBLES;
  const isBubbles = variant === 'bubbles';
  const starsPreview = computeStars(score, twoStar, threeStar);

  return (
    <MiniGameShell
      title={cfg.title}
      instruction={cfg.instruction}
      actionHint={cfg.actionHint}
      scoreLabel={`${score}/${threeStar}`}
      starsPreview={starsPreview}
      timeLeftSec={timeLeft}
      progressRatio={timeLeft / durationSec}
      accent={isBubbles ? '#4B95C4' : '#D6892C'}
      completedBanner={banner}
      onSkip={() => finishGame(0, true)}
    >
      <View
        style={{
          height: 230,
          backgroundColor: isBubbles ? '#CFE2EE' : '#2B2235',
          padding: 12,
          justifyContent: 'space-between',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <Image
          accessible={false}
          source={isBubbles ? BUBBLES_BG : STAGE_BG}
          resizeMode="cover"
          fadeDuration={0}
          style={[StyleSheet.absoluteFill, { opacity: isBubbles ? 0.55 : 0.42 }]}
        />
        <View
          style={{
            alignSelf: 'center',
            paddingHorizontal: 10,
            paddingVertical: 3,
            borderRadius: 99,
            backgroundColor: isBubbles ? 'rgba(255, 252, 244, 0.86)' : 'rgba(28, 22, 38, 0.72)',
          }}
        >
          <Text
            style={{
              fontSize: 11,
              fontWeight: '800',
              textAlign: 'center',
              color: isBubbles ? '#2E5670' : '#F6DFB0',
            }}
          >
            外圈收缩到金色圆环内侧时点击！
          </Text>
        </View>

        <View
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-around',
            gap: 8,
            marginTop: 6,
          }}
        >
          {([0, 1, 2] as const).map(lane => {
            const active = beats
              .filter(b => b.lane === lane)
              .sort((a, b) => b.progress - a.progress)[0];
            const ringScale = active ? Math.max(0.75, 1.95 - active.progress * 1.1) : 1;
            const inBest = active ? active.progress >= 0.68 && active.progress <= 0.98 : false;

            return (
              <FarmPressable
                key={lane}
                accessibilityRole="button"
                accessibilityLabel={laneLabels[lane]}
                onPress={() => handleLaneTap(lane)}
                style={{
                  flex: 1,
                  height: 152,
                  borderRadius: 16,
                  backgroundColor: isBubbles
                    ? 'rgba(246, 251, 255, 0.80)'
                    : 'rgba(34, 24, 44, 0.72)',
                  borderWidth: 1.5,
                  borderColor: inBest
                    ? '#F6B83B'
                    : isBubbles
                      ? '#99C5DF'
                      : 'rgba(255, 232, 185, 0.36)',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                pressScale={0.96}
              >
                {/* 判定内圈 */}
                <View
                  style={{
                    width: 60,
                    height: 60,
                    borderRadius: 30,
                    borderWidth: 2.5,
                    borderColor: inBest ? '#F6B83B' : isBubbles ? '#5CA6D2' : '#E8BA67',
                    backgroundColor: inBest
                      ? 'rgba(246, 184, 59, 0.25)'
                      : isBubbles
                        ? 'rgba(130, 198, 238, 0.22)'
                        : 'rgba(255, 224, 150, 0.14)',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <AtlasSprite
                    source={MG_PROPS_SPRITES}
                    columns={4}
                    rows={4}
                    column={isBubbles ? 1 : 0}
                    row={3}
                    width={36}
                    height={36}
                  />
                </View>

                {/* 收缩外圈 */}
                {active ? (
                  <View
                    pointerEvents="none"
                    style={{
                      position: 'absolute',
                      width: 60,
                      height: 60,
                      borderRadius: 30,
                      borderWidth: 2.5,
                      borderColor: inBest ? '#FFE27A' : isBubbles ? '#2A7DB2' : '#FFAD5C',
                      transform: [{ scale: ringScale }],
                      opacity: Math.max(0.25, Math.min(1, 1.15 - Math.abs(active.progress - 0.83))),
                    }}
                  />
                ) : null}

                <Text
                  style={{
                    marginTop: 12,
                    fontSize: 11,
                    fontWeight: '800',
                    color: isBubbles ? '#2E5670' : '#F7E7C4',
                  }}
                >
                  {laneLabels[lane]}
                </Text>

                {feedback && feedback.lane === lane ? (
                  <View
                    pointerEvents="none"
                    style={{
                      position: 'absolute',
                      top: 8,
                      paddingHorizontal: 7,
                      paddingVertical: 2,
                      borderRadius: 99,
                      backgroundColor: feedback.color,
                    }}
                  >
                    <Text style={{ fontSize: 10, fontWeight: '800', color: '#FFFFFF' }}>
                      {feedback.label}
                    </Text>
                  </View>
                ) : null}
              </FarmPressable>
            );
          })}
        </View>
      </View>
    </MiniGameShell>
  );
}
