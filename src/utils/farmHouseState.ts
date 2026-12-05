import {
  YUJIE_CLUTTER_IDS,
  type HousePhotoFrameId,
  type YujieClutterId,
} from '@/constants/farmHouseMap';
import type { ResidentId } from './farmLife';

export const TV_CHANNEL_IDS = [
  'farm_news',
  'cooking',
  'music_mv',
  'fishing_doc',
  'anime',
] as const;

export type TVChannelId = (typeof TV_CHANNEL_IDS)[number];

export interface TVChannelMeta {
  id: TVChannelId;
  index: number;
  label: string;
  shortLabel: string;
  accent: string;
  reactions: Partial<Record<ResidentId, string>>;
}

export const TV_CHANNELS: Record<TVChannelId, TVChannelMeta> = {
  farm_news: {
    id: 'farm_news',
    index: 0,
    label: '山谷农情早晚报',
    shortLabel: '农情台',
    accent: '#6E9A5A',
    reactions: {
      door: '这节目播的集市行情倒挺准。',
      gu: '听着明儿降水概率低，正好晒晒被子。',
    },
  },
  cooking: {
    id: 'cooking',
    index: 1,
    label: '灶台慢炖美食台',
    shortLabel: '美食台',
    accent: '#D97B48',
    reactions: {
      gu: '这道萝卜牛腩收汁的火候真讲究！',
      yujie: '看饿了妈，今晚能加餐吗！',
    },
  },
  music_mv: {
    id: 'music_mv',
    index: 2,
    label: '热歌榜金曲 MV',
    shortLabel: '音乐台',
    accent: '#9C6ADE',
    reactions: {
      yujie: '哎哟这首副歌转音绝了，听我的准没错！',
      xiaoba: '旋律挺轻快，比你清唱稳多了。',
    },
  },
  fishing_doc: {
    id: 'fishing_doc',
    index: 3,
    label: '深水巨物钓鱼实录',
    shortLabel: '垂钓台',
    accent: '#3F867D',
    reactions: {
      weigang: '快看那个浮漂点动！是条大鲤鱼！',
      door: '唯刚看得眼睛都不眨一下了。',
    },
  },
  anime: {
    id: 'anime',
    index: 4,
    label: '周末热播喜剧番',
    shortLabel: '动漫台',
    accent: '#E09F3E',
    reactions: {
      xiaoba: '这个反转节奏设计得挺巧妙。',
      yujie: '哈哈哈哈这段笑死我了！',
      chicken: '咕咕！（盯着屏幕歪头）',
    },
  },
};

export interface FarmHouseState {
  yujieClutter: {
    items: YujieClutterId[];
    lastDropDay: number;
    tidyCount: number;
    lastTidiedAt: number;
  };
  tv: {
    on: boolean;
    channel: TVChannelId;
  };
  dining: {
    lastMealWindowKey: string;
    soupCookedDay: number;
    yardFeastUntil: number;
  };
  viewedPhotos?: HousePhotoFrameId[];
}

const VALID_CLUTTER = new Set<string>(YUJIE_CLUTTER_IDS);
const VALID_PHOTOS = new Set<string>(['yujie', 'xiaoba', 'weigang']);
const VALID_CHANNELS = new Set<string>(TV_CHANNEL_IDS);

export function emptyHouseState(day = 1): FarmHouseState {
  return {
    yujieClutter: {
      items: [...YUJIE_CLUTTER_IDS],
      lastDropDay: Math.max(1, Math.round(day)),
      tidyCount: 0,
      lastTidiedAt: 0,
    },
    tv: {
      on: true,
      channel: 'farm_news',
    },
    dining: {
      lastMealWindowKey: '',
      soupCookedDay: 0,
      yardFeastUntil: 0,
    },
  };
}

export function restoreHouseState(raw: unknown, currentDay = 1): FarmHouseState {
  const base = emptyHouseState(currentDay);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const v = raw as Record<string, unknown>;

  if (v.yujieClutter && typeof v.yujieClutter === 'object' && !Array.isArray(v.yujieClutter)) {
    const yc = v.yujieClutter as Record<string, unknown>;
    const items = Array.isArray(yc.items)
      ? [...new Set(yc.items.filter((x): x is YujieClutterId => typeof x === 'string' && VALID_CLUTTER.has(x)))]
      : base.yujieClutter.items;
    const lastDropDay =
      typeof yc.lastDropDay === 'number' && Number.isFinite(yc.lastDropDay)
        ? Math.max(0, Math.round(yc.lastDropDay))
        : base.yujieClutter.lastDropDay;
    const tidyCount =
      typeof yc.tidyCount === 'number' && Number.isFinite(yc.tidyCount)
        ? Math.max(0, Math.min(9999, Math.round(yc.tidyCount)))
        : 0;
    const lastTidiedAt =
      typeof yc.lastTidiedAt === 'number' && Number.isFinite(yc.lastTidiedAt) && yc.lastTidiedAt > 0
        ? Math.round(yc.lastTidiedAt)
        : 0;
    base.yujieClutter = { items, lastDropDay, tidyCount, lastTidiedAt };
  }

  if (v.tv && typeof v.tv === 'object' && !Array.isArray(v.tv)) {
    const tv = v.tv as Record<string, unknown>;
    base.tv = {
      on: typeof tv.on === 'boolean' ? tv.on : true,
      channel: typeof tv.channel === 'string' && VALID_CHANNELS.has(tv.channel)
        ? (tv.channel as TVChannelId)
        : 'farm_news',
    };
  }

  if (v.dining && typeof v.dining === 'object' && !Array.isArray(v.dining)) {
    const d = v.dining as Record<string, unknown>;
    base.dining = {
      lastMealWindowKey:
        typeof d.lastMealWindowKey === 'string' ? d.lastMealWindowKey.slice(0, 28) : '',
      soupCookedDay:
        typeof d.soupCookedDay === 'number' && Number.isFinite(d.soupCookedDay)
          ? Math.max(0, Math.round(d.soupCookedDay))
          : 0,
      yardFeastUntil:
        typeof d.yardFeastUntil === 'number' && Number.isFinite(d.yardFeastUntil) && d.yardFeastUntil > 0
          ? Math.round(d.yardFeastUntil)
          : 0,
    };
  }

  if (Array.isArray(v.viewedPhotos)) {
    const photos = [
      ...new Set(
        v.viewedPhotos.filter(
          (x): x is HousePhotoFrameId => typeof x === 'string' && VALID_PHOTOS.has(x),
        ),
      ),
    ];
    if (photos.length > 0) base.viewedPhotos = photos;
  }

  return base;
}

/** 每日确定性让玉洁重新弄乱 1-2 件换洗/随身衣物，保持生动房间交互循环。 */
export function syncDailyYujieClutter(state: FarmHouseState, day: number): FarmHouseState {
  if (day <= state.yujieClutter.lastDropDay) return state;
  const missing = YUJIE_CLUTTER_IDS.filter(id => !state.yujieClutter.items.includes(id));
  if (missing.length === 0) {
    return {
      ...state,
      yujieClutter: { ...state.yujieClutter, lastDropDay: day },
    };
  }
  const hash = (day * 2654435761) >>> 0;
  const dropCount = Math.min(missing.length, (hash % 2) + 1);
  const picked: YujieClutterId[] = [];
  for (let i = 0; i < dropCount; i++) {
    const idx = ((hash >>> (i * 4)) + i) % missing.length;
    const candidate = missing[idx];
    if (!picked.includes(candidate)) picked.push(candidate);
  }
  return {
    ...state,
    yujieClutter: {
      ...state.yujieClutter,
      items: [...state.yujieClutter.items, ...picked],
      lastDropDay: day,
    },
  };
}

export function removeYujieClutterItem(
  state: FarmHouseState,
  itemId: YujieClutterId,
  now: number,
): FarmHouseState {
  if (!state.yujieClutter.items.includes(itemId)) return state;
  const nextItems = state.yujieClutter.items.filter(id => id !== itemId);
  return {
    ...state,
    yujieClutter: {
      ...state.yujieClutter,
      items: nextItems,
      tidyCount: state.yujieClutter.tidyCount + 1,
      lastTidiedAt: now,
    },
  };
}

export function tidyAllYujieClutter(state: FarmHouseState, now: number): FarmHouseState {
  if (state.yujieClutter.items.length === 0) return state;
  return {
    ...state,
    yujieClutter: {
      ...state.yujieClutter,
      items: [],
      tidyCount: state.yujieClutter.tidyCount + 1,
      lastTidiedAt: now,
    },
  };
}

export function toggleHouseTv(state: FarmHouseState, on?: boolean): FarmHouseState {
  return {
    ...state,
    tv: {
      ...state.tv,
      on: typeof on === 'boolean' ? on : !state.tv.on,
    },
  };
}

export function cycleHouseTvChannel(
  state: FarmHouseState,
  channel?: TVChannelId,
): FarmHouseState {
  const nextChannel =
    channel ??
    TV_CHANNEL_IDS[(TV_CHANNEL_IDS.indexOf(state.tv.channel) + 1) % TV_CHANNEL_IDS.length];
  return {
    ...state,
    tv: {
      on: true,
      channel: nextChannel,
    },
  };
}

export function isYardFeastActive(state: FarmHouseState | undefined, now: number): boolean {
  return Boolean(state?.dining.yardFeastUntil && state.dining.yardFeastUntil > now);
}

export function triggerYardFeast(
  state: FarmHouseState,
  now: number,
  durationMs = 25 * 60_000,
): FarmHouseState {
  return {
    ...state,
    dining: {
      ...state.dining,
      yardFeastUntil: Math.max(state.dining.yardFeastUntil, now + durationMs),
    },
  };
}

export function markMealEaten(state: FarmHouseState, windowKey: string): FarmHouseState {
  return {
    ...state,
    dining: {
      ...state.dining,
      lastMealWindowKey: windowKey.slice(0, 28),
    },
  };
}

export function markSoupCooked(state: FarmHouseState, day: number): FarmHouseState {
  return {
    ...state,
    dining: {
      ...state.dining,
      soupCookedDay: day,
    },
  };
}

export function markPhotoFrameViewed(
  state: FarmHouseState,
  frameId: HousePhotoFrameId,
): { nextState: FarmHouseState; firstTime: boolean } {
  const existing = state.viewedPhotos ?? [];
  if (existing.includes(frameId)) {
    return { nextState: state, firstTime: false };
  }
  return {
    nextState: {
      ...state,
      viewedPhotos: [...existing, frameId],
    },
    firstTime: true,
  };
}
