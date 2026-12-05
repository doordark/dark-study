import type { ImageSourcePropType } from 'react-native';
import type { ResidentId } from '@/utils/farmLife';
import type { TVChannelId } from '@/utils/farmHouseState';

export const HOUSE_FLOORPLAN_DAY: ImageSourcePropType = require('../../../../assets/images/farm-house/house-floorplan-day.webp');
export const HOUSE_FLOORPLAN_NIGHT: ImageSourcePropType = require('../../../../assets/images/farm-house/house-floorplan-night.webp');

export const HOUSE_CLUTTER_ATLAS: ImageSourcePropType = require('../../../../assets/images/farm-house/yujie-clutter-clothes.png');
export const HOUSE_PHOTO_FRAMES_ATLAS: ImageSourcePropType = require('../../../../assets/images/farm-house/house-photo-frames.png');
export const HOUSE_DYNAMIC_PROPS_ATLAS: ImageSourcePropType = require('../../../../assets/images/farm-house/house-dynamic-props.png');
export const HOUSE_FURNITURE_FG_ATLAS: ImageSourcePropType = require('../../../../assets/images/farm-house/house-furniture-fg.png');

export const HOUSE_ACTORS_SIT_ATLAS: ImageSourcePropType = require('../../../../assets/images/farm-house/house-actors-sit.png');
export const HOUSE_ACTORS_EAT_ATLAS: ImageSourcePropType = require('../../../../assets/images/farm-house/house-actors-eat.png');
export const HOUSE_ACTORS_SPECIALTY_ATLAS: ImageSourcePropType = require('../../../../assets/images/farm-house/house-actors-specialty.png');
export const HOUSE_ACTORS_SLEEP_ATLAS: ImageSourcePropType = require('../../../../assets/images/farm-house/house-actors-sleep.png');
export const HOUSE_CHICKEN_NAP_ATLAS: ImageSourcePropType = require('../../../../assets/images/farm-house/house-chicken-nap.png');

/**
 * Compressed bedroom easter-egg photos (720px WebP, <= 60KB each).
 */
export const HOUSE_PHOTO_ASSETS: Record<'yujie' | 'xiaoba' | 'weigang', ImageSourcePropType> = {
  yujie: require('../../../../assets/images/farm-house/photo-yujie.webp'),
  xiaoba: require('../../../../assets/images/farm-house/photo-xiaoba.webp'),
  weigang: require('../../../../assets/images/farm-house/photo-weigang.webp'),
};

export type HousePhotoId = keyof typeof HOUSE_PHOTO_ASSETS;

export interface HousePhotoMeta {
  id: HousePhotoId;
  resident: Extract<ResidentId, 'yujie' | 'xiaoba' | 'weigang'>;
  title: string;
  subtitle: string;
  caption: string;
  brotherReaction: string;
  memoryFact: string;
}

export const HOUSE_PHOTO_META: Record<HousePhotoId, HousePhotoMeta> = {
  yujie: {
    id: 'yujie',
    resident: 'yujie',
    title: '玉洁床头的相框 · 教室破洞名场面',
    subtitle: '复古胡桃木相框 · 背面写着“严禁外传！”',
    caption: '高三教室里的名场面——白校服后背不知怎么扯开老大一个口子，旁边一只手还凑过来特写比划，后桌同学笑得合不拢嘴。',
    brotherReaction: '“喂！！谁把高三那件校服后背破洞还被围观大笑的黑历史挂床头的？！赶紧合上，本大帅哥不要面子的啊——行吧，只许笑三秒！”',
    memoryFact: '在玉洁房间看过床头珍藏相框（高中教室校服破洞爆笑合影）',
  },
  xiaoba: {
    id: 'xiaoba',
    resident: 'xiaoba',
    title: '小八床头的相框 · 晴日绿茵伞下',
    subtitle: '森绿实木相框 · 擦得一尘不染',
    caption: '蓝天白云与碧绿操场之间，一把大遮阳伞挡住烈日，伞下浅浅的笑意把那段青葱午后定格成了房间里最温柔的底色。',
    brotherReaction: '“……别盯那么久。那天操场风挺大、太阳也晒，伞刚好够遮住两个人。我就留这一张放床头，挺好的。”',
    memoryFact: '在小八房间看过床头珍藏相框（操场绿茵撑伞合照）',
  },
  weigang: {
    id: 'weigang',
    resident: 'weigang',
    title: '唯刚床头的相框 · 课桌刷题时光',
    subtitle: '暖木相框 · 夹着半张写满推导的草稿纸',
    caption: '教室课桌前摊开着习题本，两人各握一支笔凑在一起推演数学题，旁边同学抬手比划着笑得格外灿烂。',
    brotherReaction: '“哎呀你怎么翻看这个……那天在教室真的是在认真讨论一道数学压轴题来着！就是旁边有人举手比划时正好被拍进去了，别拿去跟二哥起哄啊！”',
    memoryFact: '在唯刚房间看过床头珍藏相框（教室伏案讨论数学题合影）',
  },
};

export interface HouseTvChannelVisual {
  id: TVChannelId;
  index: number;
  program: string;
  glowColor: string;
}

export const HOUSE_TV_CHANNEL_VISUALS: Record<TVChannelId, HouseTvChannelVisual> = {
  farm_news: {
    id: 'farm_news',
    index: 0,
    program: '明日谷风轻拂 · 适合浇水与晾晒衣物',
    glowColor: 'rgba(110, 190, 245, 0.34)',
  },
  cooking: {
    id: 'cooking',
    index: 1,
    program: '深夜砂锅菌菇汤 · 小火慢炖最抚胃',
    glowColor: 'rgba(245, 175, 102, 0.34)',
  },
  music_mv: {
    id: 'music_mv',
    index: 2,
    program: '热歌榜不插电吉他夜场 Live',
    glowColor: 'rgba(187, 146, 224, 0.34)',
  },
  fishing_doc: {
    id: 'fishing_doc',
    index: 3,
    program: '山谷深潭大鲤鱼浮漂解析特辑',
    glowColor: 'rgba(98, 204, 192, 0.34)',
  },
  anime: {
    id: 'anime',
    index: 4,
    program: '经典 16-bit 像素喜剧番连播',
    glowColor: 'rgba(240, 205, 102, 0.34)',
  },
};

export const HOUSE_TV_CHANNELS = [
  HOUSE_TV_CHANNEL_VISUALS.farm_news,
  HOUSE_TV_CHANNEL_VISUALS.cooking,
  HOUSE_TV_CHANNEL_VISUALS.music_mv,
  HOUSE_TV_CHANNEL_VISUALS.fishing_doc,
  HOUSE_TV_CHANNEL_VISUALS.anime,
] as const;

export const HOUSE_WINDOWS = [
  { id: 'master-window', rect: { x: 22, y: 16, w: 46, h: 34 }, glassRect: { x: 31, y: 21, w: 28, h: 22 } },
  { id: 'living-window', rect: { x: 14, y: 182, w: 18, h: 62 }, glassRect: { x: 16, y: 188, w: 13, h: 50 } },
] as const;

export const HOUSE_ACTOR_ROW_MAP: Record<Exclude<ResidentId, 'chicken'> | 'hero', number> = {
  door: 0,
  gu: 1,
  xiaoba: 2,
  yujie: 3,
  weigang: 4,
  hero: 5,
};

export const HOUSE_SPECIALTY_ROW_MAP = {
  work_pc: 0,
  tea_break: 0,
  cook_stove: 1,
  draw_map: 2,
  listen_music: 3,
  tidy_clothes: 4,
  gear_fish: 5,
} as const;
