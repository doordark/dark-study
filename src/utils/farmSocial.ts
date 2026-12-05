import { CROP_KINDS, CROP_LABELS, CROP_META, RECIPES, type CropKind, type Recipe } from './farmEconomy';
import {
  applyFarmEmotionDelta,
  clearFarmEmotionRefusal,
  isNpcRefusingChat,
  normalizeFarmEmotion,
} from './farmEmotion';
import { RESIDENTS, RESIDENT_IDS, type ResidentId } from './farmLife';
import { realDate } from './farmProgress';
import type { ResidentMemory } from './farmMemory';
import { recordVerifiedGiftMemory } from './farmPersonaMemory';
import type { TownEvent } from './farmTown';

export type GiftItemId = CropKind | Recipe['id'] | 'charm';
export type GiftTier = 'loved' | 'liked' | 'normal';

export interface GiftPreference {
  loved: GiftItemId[];
  liked: GiftItemId[];
}

export const GIFT_PREFERENCES: Record<ResidentId, GiftPreference> = {
  door: {
    loved: ['star', 'moonroot', 'bread', 'soup'],
    liked: ['tomato', 'grape', 'carrot', 'pie'],
  },
  gu: {
    loved: ['soup', 'jam', 'dewberry', 'sunmelon'],
    liked: ['carrot', 'tomato', 'berry', 'pumpkin'],
  },
  xiaoba: {
    loved: ['pie', 'sunmelon', 'corn', 'bread'],
    liked: ['pumpkin', 'grape', 'radish', 'jam'],
  },
  yujie: {
    loved: ['berry', 'jam', 'dewberry', 'grape'],
    liked: ['sunmelon', 'pie', 'bread', 'tomato'],
  },
  weigang: {
    loved: ['pie', 'radish', 'moonroot', 'soup'],
    liked: ['wheat', 'corn', 'carrot', 'bread'],
  },
  chicken: {
    loved: ['wheat', 'corn', 'bread', 'berry'],
    liked: ['radish', 'carrot', 'dewberry', 'pumpkin'],
  },
};

export function giftLabel(item: GiftItemId): string {
  if (item === 'charm') return '铜铃纪念品';
  if (item in CROP_LABELS) return CROP_LABELS[item as CropKind];
  return RECIPES.find(r => r.id === item)?.label ?? item;
}

export function giftTierFor(who: ResidentId, item: GiftItemId): GiftTier {
  if (item === 'charm') return 'loved';
  const pref = GIFT_PREFERENCES[who];
  if (pref.loved.includes(item)) return 'loved';
  if (pref.liked.includes(item)) return 'liked';
  return 'normal';
}

export interface GiftReward {
  kind: 'coins' | 'compost' | 'seed';
  amount: number;
  crop?: CropKind;
  label: string;
}

export interface GiftOutcome {
  tier: GiftTier;
  reply: string;
  affinityDelta: number;
  nextMemory: ResidentMemory;
  reward?: GiftReward;
  rumor?: TownEvent;
  countsToday: number;
}

const DAILY_GIFT_GAIN_CAP = 2;

function pickReturnGift(who: ResidentId, at: number): GiftReward {
  const roll = Math.abs(Math.floor(at / 1000)) % 3;
  if (who === 'gu') return { kind: 'seed', crop: 'berry', amount: 1, label: '1 粒蓝莓种子' };
  if (who === 'door') return roll === 0 ? { kind: 'compost', amount: 1, label: '1 份木屑有机肥' } : { kind: 'seed', crop: 'wheat', amount: 1, label: '1 粒小麦种子' };
  if (who === 'weigang') return roll === 0 ? { kind: 'compost', amount: 1, label: '1 份水草有机肥' } : { kind: 'seed', crop: 'radish', amount: 1, label: '1 粒萝卜种子' };
  if (who === 'chicken') return { kind: 'compost', amount: 1, label: '1 份捉虫有机肥' };
  if (who === 'yujie') return { kind: 'seed', crop: 'tomato', amount: 1, label: '1 粒番茄种子' };
  return { kind: 'seed', crop: 'corn', amount: 1, label: '1 粒玉米种子' };
}

function giftReactionLine(who: ResidentId, label: string, tier: GiftTier, wasAngry: boolean, rewardLabel?: string): string {
  const tail = rewardLabel ? ` 这个${rewardLabel}顺手给你留着！` : '';
  if (wasAngry) {
    return ({
      door: `……行吧，看你专门拎着${label}来哄我，这口气算顺一半了。`,
      gu: `哼，拿${label}收买我呀？算啦，看你诚意还行，下回好好说话。`,
      xiaoba: `收下了，${label}挺不错的。刚才那事翻篇吧。`,
      yujie: `切，送个${label}就想蒙混过关？……行吧，看在你亲自拿来的份上，不跟你较劲了。`,
      weigang: `谢谢你专门送的${label}，我没真生气，就是刚有点懵。`,
      chicken: `咕……闻到${label}这么香，坤坤立马原谅你一大半啦！`,
    } as Record<ResidentId, string>)[who];
  }
  if (tier === 'loved') {
    return ({
      door: `哇，竟然是${label}！这可是我心头好，太懂我了。${tail}`,
      gu: `哎呀，这么新鲜的${label}！正合我胃口，谢谢你专门想着我呀。${tail}`,
      xiaoba: `是我最喜欢的${label}，收好了，谢啦！${tail}`,
      yujie: `哇塞居然是${label}！今天眼光可以啊，这份礼我必须给满分！${tail}`,
      weigang: `哇，是我最喜欢的${label}！太谢谢你了，我可得好好收着！${tail}`,
      chicken: `咕咕咕！是最香的${label}！坤坤高兴得转了两圈！${tail}`,
    } as Record<ResidentId, string>)[who];
  }
  if (tier === 'liked') {
    return ({
      door: `${label}看着品相真好，谢谢你惦记着我。`,
      gu: `好水灵的${label}，留着晚饭一块儿做给大伙儿尝。`,
      xiaoba: `谢了，${label}我挺喜欢的，放桌边慢慢吃。`,
      yujie: `哟，带了${label}来呀，勉强给你打个高分，谢啦！`,
      weigang: `谢谢你的${label}，正好合我口味！`,
      chicken: `咕！${label}闻起来很不错，坤坤喜欢！`,
    } as Record<ResidentId, string>)[who];
  }
  return ({
    door: `谢谢你的${label}，这份心意我收下啦。`,
    gu: `你还专门带了${label}来，客气啦，快坐下喝口茶。`,
    xiaoba: `收到了，谢你想着我。`,
    yujie: `行吧，虽然不是我头号心头好，但${label}我也收下啦，谢了。`,
    weigang: `谢谢你送我${label}，辛苦啦！`,
    chicken: `咕，谢谢客人给坤坤带${label}！`,
  } as Record<ResidentId, string>)[who];
}

/** 计算送礼后的情感变化、人格记忆沉淀、回礼与喜事传闻。 */
export function evaluateResidentGift(
  who: ResidentId,
  item: GiftItemId,
  memory: ResidentMemory,
  giftedTodayCount: number,
  at: number,
): GiftOutcome {
  const tier = giftTierFor(who, item);
  const label = giftLabel(item);
  const wasRefusing = isNpcRefusingChat(memory.emotion, at);
  const wasAngry = memory.mood === '生气' || memory.mood === '不悦' || wasRefusing;
  const underCap = giftedTodayCount < DAILY_GIFT_GAIN_CAP;
  const rawGain = wasAngry
    ? (item === 'charm' ? 4 : 2)
    : item === 'charm'
      ? 8
      : tier === 'loved'
        ? 6
        : tier === 'liked'
          ? 3
          : 2;
  const affinityDelta = underCap ? rawGain : 0;
  const reward = !wasAngry && tier === 'loved' && underCap ? pickReturnGift(who, at) : undefined;
  const reply = giftReactionLine(who, label, tier, wasAngry, reward?.label);
  const nextMood: ResidentMemory['mood'] = wasAngry ? '缓和' : '开心';
  const baseEmotion = clearFarmEmotionRefusal(normalizeFarmEmotion(memory.emotion, who, memory.mood, at));
  const nextEmotion = applyFarmEmotionDelta(
    baseEmotion,
    who,
    wasAngry
      ? { joy: 10, calm: 20, social: 12, reason: `收到赔礼「${label}」，火气缓和了` }
      : tier === 'loved'
        ? { joy: 16, energy: 6, calm: 8, social: 10, reason: `收到最喜欢的礼物「${label}」` }
        : { joy: 9, calm: 5, social: 6, reason: `收到心意礼物「${label}」` },
    at,
  );

  let nextMemory: ResidentMemory = {
    ...memory,
    affinity: Math.min(100, Math.max(0, memory.affinity + affinityDelta)),
    mood: nextMood,
    emotion: nextEmotion,
  };
  nextMemory = recordVerifiedGiftMemory(nextMemory, {
    who,
    itemId: item,
    itemLabel: label,
    quantity: 1,
    tier,
    wasAngry,
    source: 'gift',
    at,
  });

  const rumor: TownEvent | undefined = tier === 'loved' && !wasAngry && underCap
    ? {
        id: `gift-rumor-${at}-${who}`,
        title: `${RESIDENTS[who].name}收到最爱的${label}`,
        detail: `客人刚把${label}送给了${RESIDENTS[who].name}，他高兴得逢人就想夸两句。`,
        kind: 'rumor',
        knownBy: [who],
        hotspot: 'plaza',
        createdAt: at,
        expiresAt: at + 12 * 3600_000,
      }
    : undefined;

  return {
    tier,
    reply,
    affinityDelta,
    nextMemory,
    ...(reward ? { reward } : {}),
    ...(rumor ? { rumor } : {}),
    countsToday: giftedTodayCount + 1,
  };
}

export interface ResidentWish {
  id: string;
  date: string;
  resident: ResidentId;
  crop: CropKind;
  quantity: number;
  reason: string;
  rewardCoins: number;
  fulfilled: boolean;
}

const WISH_TEMPLATES: Record<ResidentId, { crop: CropKind; quantity: number; reason: string }[]> = {
  door: [
    { crop: 'wheat', quantity: 2, reason: '想烤两条麦香面包配深夜写代码时的热茶' },
    { crop: 'tomato', quantity: 2, reason: '打算给顾打下手熬一锅番茄浓汤' },
    { crop: 'radish', quantity: 2, reason: '想试试顾教的清炖萝卜汤' },
    { crop: 'moonroot', quantity: 1, reason: '听说月光萝卜清甜解乏，熬夜写代码正合适' },
  ],
  gu: [
    { crop: 'carrot', quantity: 2, reason: '今晚煲田园浓汤正好缺两根脆胡萝卜' },
    { crop: 'berry', quantity: 2, reason: '想趁新鲜熬一罐莓果果酱给孩子们抹面包' },
    { crop: 'radish', quantity: 2, reason: '天气转凉，想炖一锅热乎萝卜汤' },
    { crop: 'dewberry', quantity: 1, reason: '想摘颗露珠莓做餐后小甜点给大伙儿尝鲜' },
  ],
  xiaoba: [
    { crop: 'corn', quantity: 2, reason: '画新地图容易饿，想烤两根玉米当夜宵' },
    { crop: 'wheat', quantity: 2, reason: '想自己试着烤点小点心分给弟弟' },
    { crop: 'carrot', quantity: 2, reason: '给家里厨房补点新鲜胡萝卜' },
  ],
  yujie: [
    { crop: 'berry', quantity: 2, reason: '练汪苏泷的副歌有点干嗓子，想吃两颗甜蓝莓润润喉' },
    { crop: 'tomato', quantity: 2, reason: '想做盘糖拌番茄边看小说边吃' },
    { crop: 'wheat', quantity: 2, reason: '惦记着麦香面包，凑点小麦给厨房' },
    { crop: 'dewberry', quantity: 1, reason: '听说露珠莓清甜润嗓，唱完歌想来一颗' },
  ],
  weigang: [
    { crop: 'radish', quantity: 2, reason: '池边守漂风大，想带点萝卜汤暖暖手' },
    { crop: 'wheat', quantity: 2, reason: '想揉点麦香小饵料试试新钓位' },
    { crop: 'corn', quantity: 2, reason: '听说甜玉米颗粒钓大鱼特别灵' },
    { crop: 'moonroot', quantity: 1, reason: '夜钓看着月光萝卜觉得特别踏实' },
  ],
  chicken: [
    { crop: 'wheat', quantity: 2, reason: '咕！想在鸡窝旁边藏两把最香的小麦粒' },
    { crop: 'radish', quantity: 1, reason: '咕，想啄两口脆脆的小萝卜叶子' },
    { crop: 'corn', quantity: 1, reason: '咕咕！金灿灿的玉米粒看着太诱人啦' },
  ],
};

/** 每日根据真实日期与农场等级生成 3 条不重复的居民个人心愿便签。 */
export function generateDailyWishes(level: number, at: number): ResidentWish[] {
  const date = realDate(at);
  const seed = [...date].reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) >>> 0, 17);
  const pickedResidents: ResidentId[] = [];
  for (let i = 0; i < RESIDENT_IDS.length && pickedResidents.length < 3; i++) {
    const id = RESIDENT_IDS[(seed + i * 2) % RESIDENT_IDS.length];
    if (!pickedResidents.includes(id)) pickedResidents.push(id);
  }
  const unlockedCrops = new Set<CropKind>(
    CROP_KINDS.filter(k => CROP_META[k].level <= level),
  );

  return pickedResidents.map((resident, idx) => {
    const pool = WISH_TEMPLATES[resident];
    const eligible = pool.filter(w => unlockedCrops.has(w.crop));
    const list = eligible.length ? eligible : pool.filter(w => w.crop === 'wheat' || w.crop === 'radish');
    const chosen = list[(seed + idx) % list.length] ?? pool[0];
    const rewardCoins = Math.max(12, Math.round(CROP_META[chosen.crop].sell * chosen.quantity * 1.25));
    return {
      id: `wish-${date}-${resident}`,
      date,
      resident,
      crop: chosen.crop,
      quantity: chosen.quantity,
      reason: chosen.reason,
      rewardCoins,
      fulfilled: false,
    };
  });
}

export function restoreDailyWishes(raw: unknown, level: number, at: number): ResidentWish[] {
  const date = realDate(at);
  if (!Array.isArray(raw)) return generateDailyWishes(level, at);
  const valid: ResidentWish[] = raw.slice(0, 4).flatMap(entry => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return [];
    const item = entry as Record<string, unknown>;
    if (item.date !== date) return [];
    const id = typeof item.id === 'string' && item.id ? item.id.slice(0, 80) : '';
    const resident = item.resident;
    const crop = item.crop;
    const quantity = typeof item.quantity === 'number' && Number.isFinite(item.quantity) ? Math.max(1, Math.min(5, Math.round(item.quantity))) : 0;
    const reason = typeof item.reason === 'string' ? item.reason.trim().slice(0, 100) : '';
    const rewardCoins = typeof item.rewardCoins === 'number' && Number.isFinite(item.rewardCoins) ? Math.max(10, Math.min(300, Math.round(item.rewardCoins))) : 30;
    if (!id || !RESIDENT_IDS.includes(resident as ResidentId) || typeof crop !== 'string' || !(crop in CROP_LABELS) || !quantity || !reason) return [];
    return [{ id, date, resident: resident as ResidentId, crop: crop as CropKind, quantity, reason, rewardCoins, fulfilled: item.fulfilled === true }];
  });
  return valid.length ? valid : generateDailyWishes(level, at);
}
