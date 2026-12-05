import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { AtlasSprite } from '@/components/AtlasSprite';
import { playSfx } from '@/services/soundEffects';
import { bumpHaptic, successHaptic, tapHaptic, thumpHaptic } from '@/utils/haptics';
import { FarmDishSprite } from '../../CropSprite';
import { FarmPersonSprite } from '../../FarmPersonSprite';
import { FarmPressable, FarmText as Text } from '../../FarmSkin';
import { computeStars, MiniGameShell, useLatestRef, useManagedTimers, type MiniGameProps } from './shared';

const MG_PROPS_SPRITES = require('../../../../../assets/images/farm-events/mg-props-sprites.png');
const POND_BG = require('../../../../../assets/images/farm-events/event-pond-day.webp');
const RAINBOW_BG = require('../../../../../assets/images/farm-events/event-rainbow-meadow.webp');

type CameraVariant = 'rainbow_photo' | 'koi_snap';

export function CameraSnapGame({ event, onComplete }: MiniGameProps) {
  const cfg = event.mechanic;
  const variant = (cfg.variant === 'koi_snap' ? 'koi_snap' : 'rainbow_photo') as CameraVariant;
  const durationSec = Math.max(10, Math.min(20, cfg.durationSec || 14));
  const twoStar = cfg.twoStarThreshold || 2;
  const threeStar = cfg.threeStarThreshold || 3;
  const isPercentScale = threeStar > 10;

  const [subjectX, setSubjectX] = useState(20); // -100..100 (% offset from center)
  const [poseReady, setPoseReady] = useState(true);
  const [shotsLeft, setShotsLeft] = useState(3);
  const [score, setScore] = useState(0);
  const [bestAlignment, setBestAlignment] = useState(0);
  const [flashOpacity, setFlashOpacity] = useState(0);
  const [shotNote, setShotNote] = useState('等主体进入金色取景框中心时按下快门！');
  const [timeLeft, setTimeLeft] = useState(durationSec);
  const [banner, setBanner] = useState<{ stars: 1 | 2 | 3; text: string } | null>(null);

  const scoreRef = useRef(0);
  const bestAlignmentRef = useRef(0);
  const finishedRef = useRef(false);
  const phaseRef = useRef(0);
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
      const peak = bestAlignmentRef.current;
      const text =
        stars === 3
          ? `绝佳瞬间定格！最高构图 ${peak}%`
          : `拍下难忘一幕，最高构图 ${peak}%`;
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
      phaseRef.current += 0.14;
      const offset = Math.sin(phaseRef.current) * 68;
      setSubjectX(offset);
      setPoseReady(Math.abs(offset) < 26);

      const rem = Math.max(0, durationSec - (Date.now() - startAt) / 1000);
      setTimeLeft(rem);
      if (rem <= 0) {
        finishGame(scoreRef.current, false);
      }
    }, 55);
  }, [addInterval, durationSec, finishGame]);

  const alignment = Math.max(0, Math.round(100 - Math.abs(subjectX) * 1.45));

  const handleShutter = () => {
    if (finishedRef.current || shotsLeft <= 0) return;

    const currentAlign = alignment;
    const nextBestAlign = Math.max(bestAlignmentRef.current, currentAlign);
    bestAlignmentRef.current = nextBestAlign;
    setBestAlignment(nextBestAlign);

    let nextScore = scoreRef.current;
    if (isPercentScale) {
      nextScore = Math.max(nextScore, currentAlign);
    } else {
      const gained = currentAlign >= 84 ? threeStar : currentAlign >= 68 ? 2 : currentAlign >= 48 ? 1 : 0;
      nextScore = Math.min(threeStar, nextScore + gained);
    }
    scoreRef.current = nextScore;
    setScore(nextScore);

    // 白闪特效
    setFlashOpacity(0.92);
    addTimeout(() => setFlashOpacity(0.42), 70);
    addTimeout(() => setFlashOpacity(0), 170);

    playSfx('after_stamp', { volume: 0.78, ignoreCooldown: true });
    if (currentAlign >= 80) thumpHaptic();
    else bumpHaptic();

    const remShots = shotsLeft - 1;
    setShotsLeft(remShots);

    if (nextScore >= threeStar) {
      setShotNote(`✨ 黄金甜点定格（${currentAlign}%）！`);
      addTimeout(() => finishGame(nextScore, false), 260);
    } else if (remShots <= 0) {
      setShotNote(`快门已拍满 3 次，最高构图 ${nextBestAlign}%`);
      addTimeout(() => finishGame(nextScore, false), 280);
    } else {
      setShotNote(
        currentAlign >= 60
          ? `构图 ${currentAlign}%！再拍 ${remShots} 次可集齐完美帧`
          : `偏了一点（${currentAlign}%），等靠近金框再按快门！`,
      );
    }
  };

  const starsPreview = computeStars(score, twoStar, threeStar);
  const inSweetSpot = alignment >= 80;

  return (
    <MiniGameShell
      title={cfg.title}
      instruction={cfg.instruction}
      actionHint={shotNote}
      scoreLabel={`最佳 ${bestAlignment}%`}
      starsPreview={starsPreview}
      timeLeftSec={timeLeft}
      progressRatio={timeLeft / durationSec}
      accent={variant === 'koi_snap' ? '#E38D34' : '#D98A4E'}
      completedBanner={banner}
      onSkip={() => finishGame(0, true)}
    >
      <View
        style={{
          height: 230,
          backgroundColor: variant === 'koi_snap' ? '#255B75' : '#4C6D8A',
          padding: 12,
          justifyContent: 'space-between',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <Image
          accessible={false}
          source={variant === 'koi_snap' ? POND_BG : RAINBOW_BG}
          resizeMode="cover"
          fadeDuration={0}
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(16, 26, 36, 0.32)', 'rgba(14, 22, 32, 0.44)']}
          style={StyleSheet.absoluteFill}
        />
        {/* 顶部甜点对齐度条 */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View
            style={{
              paddingHorizontal: 8,
              paddingVertical: 3,
              borderRadius: 99,
              backgroundColor: inSweetSpot ? 'rgba(243, 194, 72, 0.94)' : 'rgba(20, 28, 40, 0.65)',
            }}
          >
            <Text style={{ fontSize: 10.5, fontWeight: '800', color: inSweetSpot ? '#412C0D' : '#FFF6DE' }}>
              {inSweetSpot ? '最佳甜点瞬间！' : `实时对焦 ${alignment}%`}
            </Text>
          </View>
          <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 99, backgroundColor: 'rgba(20, 28, 40, 0.65)' }}>
            <Text style={{ fontSize: 11, fontWeight: '700', color: '#FFF6DE' }}>
              剩余快门：{shotsLeft}/3
            </Text>
          </View>
        </View>

        {/* 取景框中心舞台 */}
        <View
          style={{
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            position: 'relative',
          }}
        >
          {/* 移动主体 */}
          <View
            style={{
              transform: [
                { translateX: subjectX },
                { translateY: poseReady ? -6 : 2 },
                { scale: poseReady ? 1.08 : 0.96 },
              ],
              alignItems: 'center',
            }}
          >
            {variant === 'koi_snap' ? (
              <View style={{ alignItems: 'center' }}>
                <FarmDishSprite kind="koi" size={56} />
                <Text style={{ fontSize: 10, fontWeight: '700', color: '#FFEBB8' }}>发光锦鲤</Text>
              </View>
            ) : (
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4 }}>
                <FarmPersonSprite who="door" emotionPose={poseReady ? 'happy' : 'neutral'} size={42} centered />
                <FarmPersonSprite who="gu" emotionPose={poseReady ? 'happy' : 'neutral'} size={42} centered />
                <FarmPersonSprite who="weigang" emotionPose={poseReady ? 'happy' : 'neutral'} size={40} centered />
              </View>
            )}
          </View>

          {/* 中心金色取景框准星 */}
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              width: 116,
              height: 82,
              borderRadius: 12,
              borderWidth: 2,
              borderStyle: 'dashed',
              borderColor: inSweetSpot ? '#FFE066' : 'rgba(255, 245, 220, 0.6)',
              backgroundColor: inSweetSpot ? 'rgba(255, 224, 102, 0.14)' : 'transparent',
            }}
          />
        </View>

        {/* 快门按钮 */}
        <FarmPressable
          accessibilityRole="button"
          accessibilityLabel="按下快门"
          onPress={handleShutter}
          style={{
            alignSelf: 'center',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingHorizontal: 20,
            paddingVertical: 8,
            borderRadius: 99,
            backgroundColor: inSweetSpot ? '#F4BC41' : '#FFF7E5',
            borderWidth: 1.8,
            borderBottomWidth: 3,
            borderColor: '#7B5A2D',
          }}
          pressScale={0.93}
        >
          <AtlasSprite
            source={MG_PROPS_SPRITES}
            columns={4}
            rows={4}
            column={2}
            row={3}
            width={20}
            height={20}
          />
          <Text style={{ fontSize: 13, fontWeight: '800', color: '#4B3923' }}>按下快门定格</Text>
        </FarmPressable>

        {/* 白闪层 */}
        {flashOpacity > 0 ? (
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: `rgba(255, 255, 255, ${flashOpacity})` },
            ]}
          />
        ) : null}
      </View>
    </MiniGameShell>
  );
}
