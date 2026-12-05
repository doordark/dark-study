import { memo, useMemo } from 'react';
import { View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { AnimatedAtlas } from '@/components/AnimatedAtlas';
import { useSettings } from '@/store/useSettings';
import type { FarmEmotionPose } from '@/utils/farmEmotion';
import { renderQuality } from '@/utils/renderQuality';
import { VISITORS, type VisitorId } from '@/utils/farmVisitors';
import {
  CHARACTER_IDLE_HOLDS,
  CHARACTER_TALK_HOLDS,
  EMOTION_ANGRY_HOLDS,
  EMOTION_HAPPY_HOLDS,
  EMOTION_SAD_HOLDS,
  EMOTION_SHY_HOLDS,
  EMOTION_SLEEPY_HOLDS,
  farmWalkFrameDuration,
} from './farmCharacterAnimation';
import { farmPortraitAnchors, farmSpriteViewport } from './farmPortraitAnchors';
import { farmWorldSpriteBounds, farmWorldSpriteGeometry } from './farmWorldSpriteGeometry';

const VISITORS_WALK = require('../../../assets/images/farm-visitors-walk.png');
const VISITORS_IDLE = require('../../../assets/images/farm-visitors-idle.png');
const VISITORS_TALK = require('../../../assets/images/farm-visitors-talk.png');
const VISITORS_EMOTIONS_POS = require('../../../assets/images/farm-runtime/visitors-emotions-pos.png');
const VISITORS_EMOTIONS_NEG = require('../../../assets/images/farm-runtime/visitors-emotions-neg.png');

const HORROR_GAMING_HOLDS = [240, 160, 190, 220, 170, 200, 180, 210];

export const FarmVisitorSprite = memo(function FarmVisitorSprite({
  who,
  activity = 'idle',
  emotionPose = 'neutral',
  size,
  active = true,
  walkSpeed = 22,
  centered = false,
  world = false,
}: {
  who: VisitorId;
  activity?: 'idle' | 'walk' | 'talk';
  emotionPose?: FarmEmotionPose;
  size: number;
  active?: boolean;
  walkSpeed?: number;
  centered?: boolean;
  world?: boolean;
}) {
  const reducedMotion = useReducedMotion();
  const quality = useSettings(s => s.renderQuality);
  const reduced = reducedMotion || (activity === 'idle' && emotionPose === 'neutral' && !renderQuality(quality).idleAnimation);
  const row = VISITORS[who].row;
  const walking = activity === 'walk';
  const talking = activity === 'talk';
  const isHorror = who === 'dark_xushuiyin';
  const useEmotion = !walking && !talking && emotionPose !== 'neutral';
  const cellHeight = size * 1.0014;
  const portraitAnchor = centered ? farmPortraitAnchors.visitors[useEmotion ? emotionPose : activity][row] : undefined;
  const viewport = farmSpriteViewport(size, cellHeight, portraitAnchor);
  const bounds = farmWorldSpriteBounds.visitors[useEmotion ? emotionPose : activity][row];
  const geometry = world ? farmWorldSpriteGeometry(size, cellHeight, bounds) : undefined;

  const emotionConfig = useMemo(() => {
    if (!useEmotion) return null;
    const isPos = emotionPose === 'happy' || emotionPose === 'shy' || emotionPose === 'sleepy';
    const cols =
      emotionPose === 'happy'
        ? [0, 1, 2, 3]
        : emotionPose === 'shy'
          ? [4, 5, 4, 5]
          : emotionPose === 'sleepy'
            ? [6, 7, 6, 7]
            : emotionPose === 'sad'
              ? [0, 1, 2, 3]
              : [4, 5, 6, 7];
    const holds =
      emotionPose === 'happy'
        ? EMOTION_HAPPY_HOLDS
        : emotionPose === 'angry'
          ? EMOTION_ANGRY_HOLDS
          : emotionPose === 'sad'
            ? EMOTION_SAD_HOLDS
            : emotionPose === 'sleepy'
              ? EMOTION_SLEEPY_HOLDS
              : EMOTION_SHY_HOLDS;
    return {
      source: isPos ? VISITORS_EMOTIONS_POS : VISITORS_EMOTIONS_NEG,
      frames: cols.map(c => row * 8 + c),
      holds,
    };
  }, [useEmotion, emotionPose, row]);

  const frames = useMemo(() => Array.from({ length: 8 }, (_, i) => row * 8 + i), [row]);
  const source = walking ? VISITORS_WALK : talking ? VISITORS_TALK : VISITORS_IDLE;
  const holds = walking
    ? undefined
    : talking
      ? CHARACTER_TALK_HOLDS
      : isHorror
        ? HORROR_GAMING_HOLDS
        : CHARACTER_IDLE_HOLDS;

  return (
    <View style={viewport}>
      <View style={geometry?.style}>
        <AnimatedAtlas
          source={emotionConfig?.source ?? source}
          columns={8}
          rows={8}
          frames={emotionConfig?.frames ?? frames}
          holds={emotionConfig?.holds ?? holds}
          frameDuration={emotionConfig ? 200 : walking ? farmWalkFrameDuration(walkSpeed) : 110}
          width={geometry?.width ?? size}
          height={geometry?.height ?? cellHeight}
          active={active && !reduced}
        />
      </View>
    </View>
  );
});
