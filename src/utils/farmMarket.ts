import { CROP_KINDS, CROP_META, type CropKind, type Inventory } from './farmEconomy';
import { npcRefusalLine, PERSONALITIES } from './farmPersonality';
import type { CoopSupply } from './farmCoop';
import { finiteCount, realDate } from './farmProgress';

export const BAG_TIERS = ['皮革', '铜制', '铁制', '金制', '钻石', 'doordoor合金'] as const;
export const CAN_TIERS = ['木水壶', ...BAG_TIERS.slice(1)] as const;
export const BAG_SLOTS = [8, 12, 18, 24, 32, 48];
export const UPGRADE_PRICES = [90, 220, 480, 960, 1800];
export const BAG_WEAR_BY_TIER = [3, 2, 2, 1, 1, 1] as const;
export const CAN_RUST_BY_TIER = [4, 3, 3, 2, 2, 1] as const;
export const bagHarvestWear = (bagTier: number) => BAG_WEAR_BY_TIER[finiteCount(bagTier, 5)] ?? 1;
export const canWaterRust = (canTier: number) => CAN_RUST_BY_TIER[finiteCount(canTier, 5)] ?? 1;
export const STACK_LIMIT = 64;
export const QUALITY = [
  { label: '普通', color: '#FFFFFF' }, { label: '稀有', color: '#78B9FF' },
  { label: '史诗', color: '#C9A3F8' }, { label: '传说', color: '#F7CC67' },
  { label: 'doordoor珍藏', color: '#FFFFFF' },
] as const;
export const qualityOf = (kind: CropKind) => {
  const lv = CROP_META[kind].level;
  if (lv <= 1) return 0;
  if (lv === 2) return 1;
  if (lv === 3) return 2;
  if (lv <= 5) return 3;
  return 4;
};
export const EXTRAS = ['repellent', 'growth', 'charm'] as const;
export type Extra = typeof EXTRAS[number];
export const EXTRA_NAMES = { repellent: '杀虫剂', growth: '催熟剂', charm: '铜铃纪念品' };
export const VENDORS = ['smith', 'farmer', 'chemist', 'traveler'] as const;
export type Vendor = typeof VENDORS[number];
export const VENDOR_NAMES = { smith: '铁匠·阿锻', farmer: '农民·禾姨', chemist: '药剂师·小芮', traveler: '旅行商人·洛游' };
export const VENDOR_PERSONAS = {
  smith: '务实直爽，珍视自己的手艺，不接无礼的客人。',
  farmer: '爽快但很会算账，聊到种地容易打开话匣子。',
  chemist: '谨慎细致，说话温和，讨厌别人不把用药当回事。',
  traveler: '好奇健谈，喜欢讲路上的见闻，对恶意玩笑会冷脸。',
};
export interface FarmGear {
  priceDeals: Partial<Record<Vendor, VendorPriceDeal>>;
  coop: Partial<Record<CoopSupply, boolean>>; lastChickenHelp: number;
  bag: number; bagWear: number; hoe: number; rust: number;
  extras: Record<Extra, number>;
  stockWindow: number; purchased: Record<string, number>;
  rarePurchases: { day: string; count: number };
  requests: Partial<Record<Vendor, { day: string; delivered: boolean }>>;
}
export const MAX_HAGGLE_ATTEMPTS = 3;
export const MAX_AUTO_DISCOUNT = 0.10;
export const MAX_TOTAL_DISCOUNT = 0.25;

export function restoreGear(raw?: unknown): FarmGear {
  const v = (raw && typeof raw === 'object' ? raw : {}) as Partial<FarmGear>;
  const purchased = Object.fromEntries(Object.entries(v.purchased && typeof v.purchased === 'object' ? v.purchased : {}).slice(0, 40).map(([k, n]) => [k, finiteCount(n, 64)]));
  const requests: FarmGear['requests'] = {};
  const priceDeals: FarmGear['priceDeals'] = {};
  for (const vendor of VENDORS) {
    const deal = v.priceDeals?.[vendor];
    if (deal && Number.isFinite(deal.discountPercent) && Number.isFinite(deal.until)) {
      priceDeals[vendor] = {
        discountPercent: Math.max(0, Math.min(15, Math.round(deal.discountPercent))),
        until: Math.max(0, deal.until),
        ...(typeof deal.attempts === 'number' && Number.isFinite(deal.attempts)
          ? { attempts: Math.max(0, Math.min(MAX_HAGGLE_ATTEMPTS, Math.round(deal.attempts))) }
          : {}),
      };
    }
    const request = v.requests?.[vendor];
    if (typeof request?.day === 'string') requests[vendor] = { day: request.day, delivered: request.delivered === true };
  }
  return { priceDeals, coop: { bedding: v.coop?.bedding === true, perch: v.coop?.perch === true, feeder: v.coop?.feeder === true }, lastChickenHelp: finiteCount(v.lastChickenHelp, Number.MAX_SAFE_INTEGER), bag: finiteCount(v.bag, 5), bagWear: finiteCount(v.bagWear, 100),
    hoe: v.hoe === undefined ? 40 : finiteCount(v.hoe, 40), rust: finiteCount(v.rust, 100),
    extras: { repellent: finiteCount(v.extras?.repellent), growth: finiteCount(v.extras?.growth), charm: finiteCount(v.extras?.charm) },
    stockWindow: finiteCount(v.stockWindow, Number.MAX_SAFE_INTEGER), purchased, requests,
    rarePurchases: { day: typeof v.rarePurchases?.day === 'string' ? v.rarePurchases.day : '', count: finiteCount(v.rarePurchases?.count, 1) } };
}
export interface BagStack {
  id: string;
  count: number;
  kind?: CropKind;
  extra?: Extra;
  type: 'seed' | 'crop' | 'premium' | 'extra' | 'hoe' | 'can' | 'compost';
}
export function bagStacks(seeds: Record<CropKind, number>, crops: Inventory, extras: FarmGear['extras'], compost = 0): BagStack[] {
  const stacks: BagStack[] = [{ id: 'hoe', type: 'hoe', count: 1 }, { id: 'can', type: 'can', count: 1 }];
  const add = (item: Omit<BagStack, 'id' | 'count'>, count: number) => {
    for (let offset = 0; offset < count; offset += STACK_LIMIT) {
      stacks.push({ ...item, id: `${item.type}:${item.kind ?? item.extra}:${offset}`, count: Math.min(STACK_LIMIT, count - offset) });
    }
  };
  for (const kind of CROP_KINDS) {
    add({ type: 'seed', kind }, seeds[kind]);
    add({ type: 'crop', kind }, crops[kind].normal);
    add({ type: 'premium', kind }, crops[kind].premium);
  }
  for (const extra of EXTRAS) add({ type: 'extra', extra }, extras[extra]);
  add({ type: 'compost' }, compost);
  return stacks;
}
export const marketWindow = (at: number) => Math.floor(at / 3_600_000);
function roll(window: number, salt: number) {
  const mixed = Math.imul(window ^ Math.imul(salt, 0x9e3779b9), 0x45d9f3b);
  return (Math.imul(mixed ^ (mixed >>> 16), 0x45d9f3b) >>> 0) / 0x100000000;
}
/** Stable for the current stock window, including after reopening the market. */
export const vendorAvailable = (vendor: Vendor, at: number) => vendor !== 'traveler' || roll(marketWindow(at), 97) < .65;
export interface Offer { id: string; crop?: CropKind; extra?: Extra; price: number; stock: number }
export const offerLevel = (offer: Offer) => offer.crop ? CROP_META[offer.crop].level : 1;
export const rareOffer = (offer: Offer) => !!offer.crop && qualityOf(offer.crop) >= 3;
export function offerRemaining(offer: Offer, vendor: Vendor, gear: FarmGear, at: number) {
  const bought = gear.stockWindow === marketWindow(at) ? gear.purchased[vendor + ':' + offer.id] ?? 0 : 0;
  const daily = gear.rarePurchases.day === realDate(at) ? gear.rarePurchases.count : 0;
  return Math.max(0, Math.min(offer.stock - bought, rareOffer(offer) ? 1 - daily : offer.stock));
}
export function marketOffers(vendor: Vendor, at: number): Offer[] {
  const window = marketWindow(at);
  if (vendor === 'smith' || !vendorAvailable(vendor, at)) return [];
  const seed = (crop: CropKind, salt: number): Offer => ({
    id: crop, crop, price: Math.max(1, Math.round(CROP_META[crop].price *
      (qualityOf(crop) >= 3 ? .95 + roll(window, salt + 30) * .17 : .90 + roll(window, salt + 30) * .22))),
    stock: qualityOf(crop) >= 3 ? 1 : 1 + Math.floor(roll(window, salt + 17) * (vendor === 'farmer' ? 12 : 4)),
  });
  if (vendor === 'chemist') return EXTRAS.slice(0, 2).map((extra, i) => ({ id: extra, extra, price: [16, 28][i], stock: 3 + Math.floor(roll(window, i + 21) * 5) }));
  const selection = CROP_KINDS.filter(k => vendor === 'farmer' ? qualityOf(k) < 3 : qualityOf(k) === 2);
  const shuffled = selection.map((crop, i) => ({ crop, key: roll(window, i + (vendor === 'farmer' ? 1 : 60)) })).sort((a, b) => a.key - b.key);
  const crops = vendor === 'farmer' ? ['radish' as const, ...shuffled.map(k => k.crop).filter(k => k !== 'radish').slice(0, 3)] : shuffled.slice(0, 2).map(k => k.crop);
  const offers = crops.map((crop, i) => seed(crop, i));
  if (vendor === 'traveler') {
    // Rare arrivals stay fixed for a calendar day, so hourly refreshes cannot reroll them.
    const day = [...realDate(at)].reduce((hash, c) => Math.imul(hash, 31) + c.charCodeAt(0) | 0, 7);
    const rarity = roll(day, 109);
    const rarePool = CROP_KINDS.filter(k => qualityOf(k) === (rarity < .12 ? 4 : 3));
    if (rarity < .45) {
      const crop = rarePool[Math.floor(roll(day, 113) * rarePool.length)];
      offers.splice(1, 1, seed(crop, 117));
    }
  }
  if (vendor === 'traveler' && roll(window, 41) < .65) offers.push({ id: 'charm', extra: 'charm', price: 60, stock: 1 });
  return offers;
}
interface MarketPurchaseInput {
  vendor: Vendor;
  offerId: string;
  renderedAt: number;
  at: number;
  level: number;
  coins: number;
  seeds: Record<CropKind, number>;
  gear: FarmGear;
  inventory: Inventory;
  compost: number;
  bagCap: number;
  quote: (basePrice: number) => number;
}

export function planMarketPurchase({
  vendor, offerId, renderedAt, at, level, coins, seeds, gear, inventory, compost, bagCap, quote,
}: MarketPurchaseInput) {
  const window = marketWindow(at);
  if (window !== marketWindow(renderedAt)) return null;

  const offer = marketOffers(vendor, at).find(item => item.id === offerId);
  if (!offer || level < offerLevel(offer) || offerRemaining(offer, vendor, gear, at) <= 0) {
    return null;
  }
  const price = quote(offer.price);
  if (coins < price) return null;

  const nextSeeds = offer.crop ? { ...seeds, [offer.crop]: seeds[offer.crop] + 1 } : seeds;
  const extras = offer.extra ? { ...gear.extras, [offer.extra]: gear.extras[offer.extra] + 1 } : gear.extras;
  if (gear.bagWear >= 100 || bagStacks(nextSeeds, inventory, extras, compost).length > bagCap) {
    return null;
  }

  const purchased = gear.stockWindow === window ? gear.purchased : {};
  const key = vendor + ":" + offer.id;
  return {
    price,
    seeds: nextSeeds,
    gear: {
      extras,
      stockWindow: window,
      purchased: { ...purchased, [key]: (purchased[key] ?? 0) + 1 },
      ...(rareOffer(offer) ? { rarePurchases: { day: realDate(at), count: 1 } } : {}),
    },
  };
}

export const canCapacity = (tier: number) => 3 + tier * 3;
export const pestAt = (progress: number, needed: number, cleared: boolean | undefined) => !cleared && progress >= needed * .45;

export function toolRepairCost(
  service: 'bagRepair' | 'canRepair' | 'hoe',
  gear: Pick<FarmGear, 'bag' | 'bagWear' | 'rust' | 'hoe'>,
  _canUpgrade?: number,
): number {
  if (service === 'bagRepair') {
    if (gear.bagWear <= 0) return 0;
    return Math.max(1, Math.round(gear.bagWear * 0.65));
  }
  if (service === 'canRepair') {
    if (gear.rust <= 0) return 0;
    return Math.max(1, Math.round(gear.rust * 0.55));
  }
  const missing = Math.max(0, 40 - gear.hoe);
  if (missing <= 0) return 0;
  return Math.max(1, Math.round(missing * 0.8));
}

/** Angry vendors refuse business; displeased vendors charge their personality markup. */
export const vendorCanTrade = (memory: { mood?: string }) => memory.mood !== "生气";

export interface VendorPriceDeal { discountPercent: number; until: number; attempts?: number }
export interface VendorPriceBreakdown {
  base: number;
  finalPrice: number;
  autoPercent: number;
  dealPercent: number;
  totalDiscountPercent: number;
  markupPercent: number;
  attemptsUsed: number;
  attemptsLeft: number;
  dealUntil: number;
}

export function haggleRemainingAttempts(deal: VendorPriceDeal | undefined, at: number): number {
  if (!deal || deal.until <= at) return MAX_HAGGLE_ATTEMPTS;
  return Math.max(0, MAX_HAGGLE_ATTEMPTS - Math.max(0, Math.round(deal.attempts ?? 0)));
}

export function vendorDiscountLimit(vendor: Vendor, memory: { mood?: string; affinity: number }) {
  if (!vendorCanTrade(memory) || memory.mood === '不悦') return 0;
  return Math.min(15, 3 + Math.floor(Math.max(0, Math.min(100, memory.affinity)) / 10) + Math.round(PERSONALITIES[vendor].discount * 10) + (memory.mood === '开心' ? 2 : 0));
}
export function negotiateVendorDeal(
  vendor: Vendor,
  memory: { mood?: string; affinity: number },
  discountPercent: number,
  at: number,
  existingDeal?: VendorPriceDeal,
): VendorPriceDeal | null {
  if (!Number.isFinite(discountPercent) || discountPercent < 0 || !vendorDiscountLimit(vendor, memory)) return null;
  const limit = vendorDiscountLimit(vendor, memory);
  const clamped = Math.min(limit, Math.round(discountPercent));
  const activeExisting = existingDeal && existingDeal.until > at ? existingDeal : undefined;
  const attempts = Math.min(MAX_HAGGLE_ATTEMPTS, Math.max(0, Math.round(activeExisting?.attempts ?? 0)) + 1);
  const nextDiscount = clamped === 0 ? 0 : activeExisting ? Math.max(activeExisting.discountPercent, clamped) : clamped;
  return { discountPercent: nextDiscount, until: (marketWindow(at) + 1) * 3_600_000, attempts };
}
export function vendorPriceBreakdown(
  vendor: Vendor,
  base: number,
  memory: { mood?: string; affinity: number },
  at: number,
  deal?: VendorPriceDeal,
): VendorPriceBreakdown {
  const p = PERSONALITIES[vendor];
  const activeDeal = deal && deal.until > at ? deal : undefined;
  const attemptsUsed = activeDeal ? Math.min(MAX_HAGGLE_ATTEMPTS, Math.max(0, Math.round(activeDeal.attempts ?? 0))) : 0;
  const attemptsLeft = Math.max(0, MAX_HAGGLE_ATTEMPTS - attemptsUsed);
  if (memory.mood === '不悦') {
    const markupRate = Math.max(0.22, p.markup);
    return {
      base,
      finalPrice: Math.max(1, Math.round(base * (1 + markupRate))),
      autoPercent: 0,
      dealPercent: 0,
      totalDiscountPercent: 0,
      markupPercent: Math.round(markupRate * 100),
      attemptsUsed,
      attemptsLeft,
      dealUntil: activeDeal?.until ?? 0,
    };
  }
  const relationship = Math.max(0, Math.min(100, memory.affinity)) / 100;
  const daily = Math.floor(at / 86_400_000);
  const offer = (Math.imul(daily + VENDORS.indexOf(vendor) * 41, 0x45d9f3b) >>> 0) % 4 / 100;
  const autoRate = Math.min(
    MAX_AUTO_DISCOUNT,
    relationship * Math.max(0.07, p.discount * 0.55) + (memory.mood === '开心' ? 0.03 : 0) + offer * relationship,
  );
  const limit = vendorDiscountLimit(vendor, memory);
  const dealPercent = activeDeal ? Math.max(0, Math.min(activeDeal.discountPercent, limit)) : 0;
  const totalDiscount = Math.min(MAX_TOTAL_DISCOUNT, autoRate + dealPercent / 100);
  let finalPrice = Math.max(1, Math.round(base * (1 - totalDiscount)));
  if (totalDiscount >= 0.05 && base >= 5 && finalPrice >= base) {
    finalPrice = base - 1;
  }
  return {
    base,
    finalPrice,
    autoPercent: Math.round(autoRate * 100),
    dealPercent,
    totalDiscountPercent: Math.round(totalDiscount * 100),
    markupPercent: 0,
    attemptsUsed,
    attemptsLeft,
    dealUntil: activeDeal?.until ?? 0,
  };
}
export function vendorQuotedPrice(vendor: Vendor, base: number, memory: { mood?: string; affinity: number }, at: number, deal?: VendorPriceDeal) {
  return vendorPriceBreakdown(vendor, base, memory, at, deal).finalPrice;
}

export function isHaggleIntent(text: string): boolean {
  const line = text.trim();
  if (!line || /^(?:请)?(?:帮我)?(?:查一下|搜一下|联网搜索)/.test(line)) return false;
  return /(?:便宜|打折|砍价|还价|讨价|优惠|少算|抹零|让利|让点|折扣|降价|最低|底价|能少|算便宜|打个折|优惠点|少点)/.test(line);
}

export function resolveLocalVendorHaggle(
  vendor: Vendor,
  memory: { mood?: string; affinity: number },
  text: string,
  at: number,
  existingDeal?: VendorPriceDeal,
): { reply: string; discountPercent?: number; deal: VendorPriceDeal | null; bumped: boolean } {
  if (!vendorCanTrade(memory)) {
    return { reply: npcRefusalLine(vendor), deal: null, bumped: false };
  }
  if (memory.mood === '不悦') {
    const lines: Record<Vendor, string> = {
      smith: '我现在心气不顺，手艺活不按折价算，要买就按现价吧。',
      farmer: '刚话没说到一块去，这会儿让我让利可没门儿，先缓口气再说。',
      chemist: '心情欠佳，今天药铺按标价走，不接还价。',
      traveler: '兴致还没回来呢，先按牌价挑吧，聊开心了才好讲交情。',
    };
    return { reply: lines[vendor], deal: null, bumped: false };
  }
  const limit = vendorDiscountLimit(vendor, memory);
  const activeExisting = existingDeal && existingDeal.until > at ? existingDeal : undefined;
  const remaining = haggleRemainingAttempts(activeExisting, at);
  const prevPercent = activeExisting?.discountPercent ?? 0;
  if (remaining <= 0) {
    return {
      reply: prevPercent > 0
        ? `这轮已经帮你压到本轮底价了，再让真要赔进本钱里，等下次整点进新货咱们再聊！`
        : '这轮讨价的工夫已经用到头啦，今天实在让不动了，下轮刷新再说吧。',
      deal: activeExisting ?? null,
      bumped: false,
    };
  }
  if (prevPercent >= limit) {
    return {
      reply: '这回真已经让到我能给的底线了，再少连本钱都兜不住啦！',
      deal: activeExisting ?? null,
      bumped: false,
    };
  }
  const attemptIndex = MAX_HAGGLE_ATTEMPTS - remaining + 1;
  const ratio = attemptIndex === 1 ? 0.55 : attemptIndex === 2 ? 0.80 : 1.0;
  const styleBonus = vendor === 'traveler' ? 0.1 : vendor === 'farmer' ? 0.05 : vendor === 'smith' ? -0.05 : 0;
  const moodBonus = memory.mood === '开心' ? 0.15 : 0;
  const askMore = /(?:再|狠|多|底价|最低|极限|老顾客|熟人)/.test(text) ? 0.08 : 0;
  const target = Math.min(
    limit,
    Math.max(prevPercent + 1, Math.round(limit * Math.min(1, ratio + styleBonus + moodBonus + askMore))),
  );
  const deal = negotiateVendorDeal(vendor, memory, target, at, activeExisting);
  if (!deal) {
    return { reply: '这会儿先按店里的标价来吧。', deal: activeExisting ?? null, bumped: false };
  }
  const opener: Record<Vendor, string[]> = {
    smith: [
      '看你诚心要买，我这老手艺人也不兜圈子，给你让一笔实在价。',
      '行行行，再往底里给你算一分，铁匠铺做的是长久回头客！',
      '算你嘴皮子利索，这回真是铁匠铺能压出来的底价了。',
    ],
    farmer: [
      '咱俩也算熟面孔啦，给你顺手抹掉点零头，别跟别人嚷嚷呀！',
      '哎呀真拿你没办法，看你常来照看生意，再给你多让一成情面！',
      '行吧行吧，菜篮子里的体己折扣都掏给你了，拿去挑吧！',
    ],
    chemist: [
      '既然是细水长流的熟客，这笔配药费我给你少算一些。',
      '账本上还能匀出一点余地，我就再让一步，记得好好照顾作物。',
      '这是这轮账面能批出来的最大让利了，按这个数去拿货吧。',
    ],
    traveler: [
      '哈哈，会砍价才像逛集市的嘛！算我请你喝半盏茶，价格给你降下来了。',
      '爽快人配爽快价！我走南闯北最欣赏你这股劲儿，再给你添点优惠！',
      '得，全集市属你会挑时候！这轮的底牌折扣都交给你了。',
    ],
  };
  const reply = opener[vendor][Math.min(2, attemptIndex - 1)];
  return { reply, discountPercent: deal.discountPercent, deal, bumped: deal.discountPercent > prevPercent };
}
