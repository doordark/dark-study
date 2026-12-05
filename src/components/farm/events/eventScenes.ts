import type { ImageSourcePropType } from 'react-native';
import type { RandomEventSceneKey } from '@/utils/farmRandomEvents';

export interface EventSceneMeta {
  image: ImageSourcePropType;
  label: string;
  accent: string;
  scrimTop: string;
  scrimBottom: string;
  badgeBg: string;
  isNight?: boolean;
}

export const EVENT_SCENE_META: Record<RandomEventSceneKey, EventSceneMeta> = {
  meadow_butterflies: {
    image: require('../../../../assets/images/farm-events/event-meadow-butterflies.webp'),
    label: '暖阳菜田草坡',
    accent: '#D4882A',
    scrimTop: 'rgba(42, 30, 14, 0.22)',
    scrimBottom: 'rgba(38, 28, 14, 0.56)',
    badgeBg: 'rgba(255, 245, 222, 0.92)',
  },
  coop_haystack: {
    image: require('../../../../assets/images/farm-events/event-coop-haystack.webp'),
    label: '阳光鸡窝草垛',
    accent: '#C97A2B',
    scrimTop: 'rgba(44, 28, 12, 0.20)',
    scrimBottom: 'rgba(40, 26, 12, 0.58)',
    badgeBg: 'rgba(255, 243, 218, 0.92)',
  },
  plaza_stage: {
    image: require('../../../../assets/images/farm-events/event-plaza-stage.webp'),
    label: '石板小广场',
    accent: '#B86B43',
    scrimTop: 'rgba(42, 26, 18, 0.22)',
    scrimBottom: 'rgba(36, 22, 16, 0.58)',
    badgeBg: 'rgba(255, 242, 232, 0.92)',
  },
  pond_day: {
    image: require('../../../../assets/images/farm-events/event-pond-day.webp'),
    label: '芦苇栈道池塘',
    accent: '#2E8A99',
    scrimTop: 'rgba(18, 38, 48, 0.22)',
    scrimBottom: 'rgba(16, 36, 44, 0.56)',
    badgeBg: 'rgba(232, 248, 250, 0.92)',
  },
  porch_rain: {
    image: require('../../../../assets/images/farm-events/event-porch-rain.webp'),
    label: '细雨木屋屋檐',
    accent: '#6B8FA3',
    scrimTop: 'rgba(18, 28, 38, 0.34)',
    scrimBottom: 'rgba(20, 26, 34, 0.66)',
    badgeBg: 'rgba(236, 244, 250, 0.92)',
  },
  porch_night_rain: {
    image: require('../../../../assets/images/farm-events/event-porch-night-rain.webp'),
    label: '雨夜暖灯门廊',
    accent: '#E8A954',
    scrimTop: 'rgba(10, 16, 28, 0.42)',
    scrimBottom: 'rgba(10, 14, 24, 0.72)',
    badgeBg: 'rgba(30, 26, 40, 0.90)',
    isNight: true,
  },
  forest_mushrooms: {
    image: require('../../../../assets/images/farm-events/event-forest-mushrooms.webp'),
    label: '林间青苔老根',
    accent: '#5A8F5E',
    scrimTop: 'rgba(20, 34, 24, 0.28)',
    scrimBottom: 'rgba(18, 30, 20, 0.60)',
    badgeBg: 'rgba(236, 247, 236, 0.92)',
  },
  rainbow_meadow: {
    image: require('../../../../assets/images/farm-events/event-rainbow-meadow.webp'),
    label: '雨霁双虹草坡',
    accent: '#5B9B7A',
    scrimTop: 'rgba(24, 38, 46, 0.18)',
    scrimBottom: 'rgba(24, 36, 22, 0.54)',
    badgeBg: 'rgba(242, 250, 244, 0.92)',
  },
  night_starpond: {
    image: require('../../../../assets/images/farm-events/event-night-starpond.webp'),
    label: '夏夜星光池畔',
    accent: '#E8B857',
    scrimTop: 'rgba(8, 14, 32, 0.36)',
    scrimBottom: 'rgba(8, 12, 28, 0.72)',
    badgeBg: 'rgba(24, 34, 62, 0.90)',
    isNight: true,
  },
  winter_hearth: {
    image: require('../../../../assets/images/farm-events/event-winter-hearth.webp'),
    label: '冬夜炭火暖炉',
    accent: '#E69A4B',
    scrimTop: 'rgba(22, 14, 10, 0.36)',
    scrimBottom: 'rgba(20, 12, 8, 0.72)',
    badgeBg: 'rgba(46, 28, 20, 0.90)',
    isNight: true,
  },
  winter_fields: {
    image: require('../../../../assets/images/farm-events/event-winter-fields.webp'),
    label: '冬日暖草菜畦',
    accent: '#C48B45',
    scrimTop: 'rgba(26, 32, 42, 0.22)',
    scrimBottom: 'rgba(28, 24, 18, 0.56)',
    badgeBg: 'rgba(248, 242, 230, 0.92)',
  },
};
