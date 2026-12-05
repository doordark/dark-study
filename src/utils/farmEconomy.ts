import { finiteCount, realDate } from './farmProgress';

export const CROP_KINDS = ['radish', 'wheat', 'carrot', 'berry', 'tomato', 'corn', 'pumpkin', 'grape', 'star', 'moonroot', 'dewberry', 'sunmelon'] as const;
export type CropKind = typeof CROP_KINDS[number];
export const CROP_LABELS: Record<CropKind, string> = { radish: '萝卜', wheat: '小麦', carrot: '胡萝卜', berry: '蓝莓', tomato: '番茄', corn: '玉米', pumpkin: '南瓜', grape: '葡萄', star: '星星果', moonroot: '月光萝卜', dewberry: '露珠莓', sunmelon: '日辉蜜瓜' };
export const SEASON_NAMES = ['春', '夏', '秋', '冬'];
const minute = 60_000;
export const CROP_META: Record<CropKind, { price: number; sell: number; growMs: number; level: number; seasons: number[]; yield: number; rounds: number }> = {
  radish: { price: 8, sell: 14, growMs: 4 * minute, level: 1, seasons: [0, 3], yield: 1, rounds: 1 },
  wheat: { price: 12, sell: 11, growMs: 7 * minute, level: 1, seasons: [0, 2], yield: 2, rounds: 1 },
  carrot: { price: 18, sell: 30, growMs: 12 * minute, level: 2, seasons: [0, 2], yield: 1, rounds: 1 },
  berry: { price: 36, sell: 20, growMs: 18 * minute, level: 2, seasons: [0, 1], yield: 1, rounds: 3 },
  tomato: { price: 46, sell: 26, growMs: 24 * minute, level: 3, seasons: [1], yield: 1, rounds: 3 },
  corn: { price: 40, sell: 38, growMs: 30 * minute, level: 3, seasons: [1, 2], yield: 2, rounds: 1 },
  pumpkin: { price: 90, sell: 150, growMs: 48 * minute, level: 4, seasons: [2], yield: 1, rounds: 1 },
  grape: { price: 120, sell: 84, growMs: 60 * minute, level: 4, seasons: [2], yield: 1, rounds: 3 },
  moonroot: { price: 24, sell: 40, growMs: 15 * minute, level: 2, seasons: [3], yield: 1, rounds: 1 },
  dewberry: { price: 54, sell: 92, growMs: 38 * minute, level: 3, seasons: [0, 1], yield: 1, rounds: 1 },
  sunmelon: { price: 135, sell: 235, growMs: 72 * minute, level: 5, seasons: [1], yield: 1, rounds: 1 },
  star: { price: 180, sell: 340, growMs: 90 * minute, level: 6, seasons: [3], yield: 1, rounds: 1 },
};
export const isCropKind = (value: unknown): value is CropKind => CROP_KINDS.includes(value as CropKind);
export const cropRecord = (value = 0): Record<CropKind, number> => Object.fromEntries(CROP_KINDS.map(k => [k, value])) as Record<CropKind, number>;
export function restoreSeeds(raw: unknown) {
  const seeds = cropRecord();
  if (raw && typeof raw === 'object') for (const k of CROP_KINDS) seeds[k] = finiteCount((raw as Record<string, unknown>)[k]);
  return seeds;
}
export interface Stock { normal: number; premium: number }
export type Inventory = Record<CropKind, Stock>;
export function restoreInventory(raw?: unknown): Inventory {
  const source = raw && typeof raw === 'object' ? raw as Record<string, Partial<Stock>> : {};
  return Object.fromEntries(CROP_KINDS.map(k => [k, { normal: finiteCount(source[k]?.normal), premium: finiteCount(source[k]?.premium) }])) as Inventory;
}
export interface Economy {
  inventory: Inventory;
  orders: { date: string; claimed: string[] };
  kitchen: boolean;
  irrigation: number;
  rescueDate: string;
  maintenance?: { date: string; paid: boolean; amount: number };
  dailyStudyCoins?: { date: string; earned: number };
  feastCount?: { date: string; count: number };
}

export const DAILY_BASE_UPKEEP = 8;
export const DAILY_STUDY_COIN_CAP = 60;
export const FEAST_COST = 80;
export const FEAST_DAILY_LIMIT = 2;
export const COMPOST_PACK_COST = 42;
export const COMPOST_PACK_QTY = 3;

export function restoreEconomy(raw: unknown, at: number): Economy {
  const v = (raw && typeof raw === 'object' ? raw : {}) as Partial<Economy>;
  const today = realDate(at);
  const maintenance =
    v.maintenance &&
    typeof v.maintenance === 'object' &&
    typeof v.maintenance.date === 'string' &&
    v.maintenance.date.length > 0
      ? {
          date: v.maintenance.date,
          paid: v.maintenance.paid === true,
          amount: finiteCount(v.maintenance.amount, 9999),
        }
      : undefined;
  const dailyStudyCoins =
    v.dailyStudyCoins &&
    typeof v.dailyStudyCoins === 'object' &&
    v.dailyStudyCoins.date === today
      ? {
          date: today,
          earned: finiteCount(v.dailyStudyCoins.earned, 9999),
        }
      : undefined;
  const feastCount =
    v.feastCount &&
    typeof v.feastCount === 'object' &&
    v.feastCount.date === today
      ? {
          date: today,
          count: finiteCount(v.feastCount.count, FEAST_DAILY_LIMIT),
        }
      : undefined;
  return {
    inventory: restoreInventory(v.inventory),
    kitchen: v.kitchen === true,
    irrigation: finiteCount(v.irrigation, 3),
    rescueDate: typeof v.rescueDate === 'string' ? v.rescueDate : '',
    orders: {
      date: today,
      claimed:
        v.orders?.date === today && Array.isArray(v.orders.claimed)
          ? [...new Set(v.orders.claimed.filter(isCropKind))]
          : [],
    },
    ...(maintenance ? { maintenance } : {}),
    ...(dailyStudyCoins ? { dailyStudyCoins } : {}),
    ...(feastCount ? { feastCount } : {}),
  };
}

export function computeDailyMaintenance(
  economy: Pick<Economy, 'irrigation' | 'kitchen'>,
  coop: Record<string, boolean | undefined>,
  level = 2,
): { total: number; breakdown: string[] } {
  const irrigation = finiteCount(economy.irrigation, 3);
  const coopItems = Object.values(coop ?? {}).filter(Boolean).length;
  const baseUpkeep = level < 2 ? 0 : DAILY_BASE_UPKEEP;
  const breakdown: string[] = [];
  if (baseUpkeep > 0) breakdown.push(`地税 ${baseUpkeep}`);
  if (irrigation > 0) breakdown.push(`灌溉 ${irrigation * 5}`);
  if (economy.kitchen) breakdown.push(`厨房 8`);
  if (coopItems > 0) breakdown.push(`鸡窝 ${coopItems * 3}`);
  const total = baseUpkeep + irrigation * 5 + (economy.kitchen ? 8 : 0) + coopItems * 3;
  return { total, breakdown };
}

export function isMaintenanceSuspended(economy: Economy, at: number): boolean {
  const today = realDate(at);
  return economy.maintenance?.date === today && economy.maintenance.paid === false;
}

export function settleDailyMaintenance(
  raw: Economy,
  coins: number,
  coop: Record<string, boolean | undefined>,
  at: number,
  level = 2,
): {
  economy: Economy;
  nextCoins: number;
  settled: boolean;
  paid: boolean;
  amount: number;
  breakdown: string[];
} {
  const current = restoreEconomy(raw, at);
  const today = realDate(at);
  const safeCoins = finiteCount(coins);
  if (current.maintenance?.date === today) {
    return {
      economy: current,
      nextCoins: safeCoins,
      settled: false,
      paid: current.maintenance.paid,
      amount: current.maintenance.amount,
      breakdown: [],
    };
  }
  const { total, breakdown } = computeDailyMaintenance(current, coop, level);
  if (total <= 0) {
    return {
      economy: {
        ...current,
        maintenance: { date: today, paid: true, amount: 0 },
      },
      nextCoins: safeCoins,
      settled: false,
      paid: true,
      amount: 0,
      breakdown: [],
    };
  }
  const paid = safeCoins >= total;
  const nextCoins = paid ? safeCoins - total : safeCoins;
  return {
    economy: {
      ...current,
      maintenance: { date: today, paid, amount: total },
    },
    nextCoins,
    settled: true,
    paid,
    amount: total,
    breakdown,
  };
}

export function applyDailyStudyCoinCap(
  raw: Economy,
  rawCoins: number,
  at: number,
): {
  nextEconomy: Economy;
  grantedCoins: number;
  cappedOut: boolean;
  remaining: number;
} {
  const current = restoreEconomy(raw, at);
  const today = realDate(at);
  const used = current.dailyStudyCoins?.date === today ? current.dailyStudyCoins.earned : 0;
  const safeRaw = Math.max(0, Math.floor(Number.isFinite(rawCoins) ? rawCoins : 0));
  const room = Math.max(0, DAILY_STUDY_COIN_CAP - used);
  const grantedCoins = Math.min(safeRaw, room);
  const nextEarned = used + grantedCoins;
  return {
    nextEconomy: {
      ...current,
      dailyStudyCoins: { date: today, earned: nextEarned },
    },
    grantedCoins,
    cappedOut: safeRaw > grantedCoins,
    remaining: Math.max(0, DAILY_STUDY_COIN_CAP - nextEarned),
  };
}
export const irrigationCost = (upgrade: number) => [120, 280, 520][finiteCount(upgrade, 3)] ?? 0;
export const wetDuration = (upgrade: number) => (30 + finiteCount(upgrade, 3) * 15) * minute;
// Versioned migration resets money once. Future loads preserve the earned balance.
export const migrateCoins = (version: unknown, coins: unknown) => version === 4 ? finiteCount(coins) : 120;
export function marketRate(kind: CropKind, at: number): number {
  const date = String(Math.floor(at / 3_600_000));
  const hash = [...date].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
  return [0.85, 1, 1.15][(hash + CROP_KINDS.indexOf(kind) * 7) % 3];
}
export const unitPrice = (kind: CropKind, premium: boolean, at: number) => Math.max(1, Math.round(CROP_META[kind].sell * marketRate(kind, at) * (premium ? 1.3 : 1)));
export const stockCount = (s: Stock) => s.normal + s.premium;
export const stockValue = (kind: CropKind, s: Stock, at: number) => s.normal * unitPrice(kind, false, at) + s.premium * unitPrice(kind, true, at);
export function consume(stock: Stock, count: number): Stock | null {
  if (!Number.isInteger(count) || count <= 0 || stockCount(stock) < count) return null;
  const normal = Math.min(stock.normal, count);
  return { normal: stock.normal - normal, premium: stock.premium - (count - normal) };
}
export function dailyOrder(kind: CropKind, at: number) {
  const quantity = 2 + ((new Date(at).getDate() + CROP_KINDS.indexOf(kind)) % 3);
  return { quantity, reward: Math.round(CROP_META[kind].sell * quantity * 1.45) };
}
export function deliverableOrders(economy: Economy, level: number, at: number): CropKind[] {
  const claimed = new Set(economy.orders.date === realDate(at) ? economy.orders.claimed : []);
  return CROP_KINDS.filter(kind => level >= CROP_META[kind].level && !claimed.has(kind) &&
    stockCount(economy.inventory[kind]) >= dailyOrder(kind, at).quantity);
}
export function completeOrder(raw: Economy, kind: CropKind, level: number, at: number): { economy: Economy; reward: number } | null {
  const current = restoreEconomy(raw, at);
  if (level < CROP_META[kind].level || current.orders.claimed.includes(kind)) return null;
  const order = dailyOrder(kind, at);
  const rest = consume(current.inventory[kind], order.quantity);
  if (!rest) return null;
  return { economy: { ...current, inventory: { ...current.inventory, [kind]: rest }, orders: { ...current.orders, claimed: [...current.orders.claimed, kind] } }, reward: order.reward };
}
export const RECIPES = [
  { id: 'bread', label: '麦香面包', inputs: { wheat: 3 }, fee: 6, sell: 64 },
  { id: 'jam', label: '莓果果酱', inputs: { berry: 3 }, fee: 10, sell: 112 },
  { id: 'soup', label: '田园浓汤', inputs: { carrot: 1, tomato: 2 }, fee: 14, sell: 152 },
  { id: 'pie', label: '南瓜派', inputs: { pumpkin: 1, wheat: 2 }, fee: 22, sell: 308 },
] as const;
export type Recipe = typeof RECIPES[number];
export function craftWithBonus(
  inventory: Inventory,
  recipe: Recipe,
  coins: number,
): { inventory: Inventory; sell: number; premiumUsed: number; totalInputs: number } | null {
  if (coins < recipe.fee) return null;
  const next = { ...inventory };
  let premiumUsed = 0;
  let totalInputs = 0;
  for (const [kind, count] of Object.entries(recipe.inputs) as [CropKind, number][]) {
    const before = next[kind];
    const rest = consume(before, count);
    if (!rest) return null;
    premiumUsed += Math.max(0, before.premium - rest.premium);
    totalInputs += count;
    next[kind] = rest;
  }
  const sell = premiumUsed > 0 && totalInputs > 0
    ? Math.round(recipe.sell * (1 + 0.25 * (premiumUsed / totalInputs)))
    : recipe.sell;
  return { inventory: next, sell, premiumUsed, totalInputs };
}
export function craft(inventory: Inventory, recipe: Recipe, coins: number): Inventory | null {
  return craftWithBonus(inventory, recipe, coins)?.inventory ?? null;
}
export function harvestResult(
  kind: CropKind,
  fertilized: boolean,
  plantedSeason: number,
  harvests = 0,
  options?: { freshness?: 'fresh' | 'wilted' | 'withered'; pestDamaged?: boolean; luckyCharm?: boolean; luckyRoll?: number },
) {
  const meta = CROP_META[kind];
  const freshness = options?.freshness ?? 'fresh';
  const pestDamaged = options?.pestDamaged === true;
  if (freshness === 'withered') {
    return { quantity: 0, premium: false, regrow: false, witheredCompost: 1, charmTriggered: false };
  }
  let quantity = meta.yield + (meta.seasons.includes(plantedSeason) ? 1 : 0);
  if (pestDamaged) quantity = Math.max(1, quantity - 1);
  if (freshness === 'wilted') quantity = Math.max(1, Math.floor(quantity * 0.5));
  const basePremium = fertilized && freshness === 'fresh' && !pestDamaged;
  const charmTriggered = !basePremium && options?.luckyCharm === true && freshness === 'fresh' && !pestDamaged && (options.luckyRoll ?? Math.random()) < 0.12;
  const premium = basePremium || charmTriggered;
  const regrow = freshness !== 'wilted' && harvests + 1 < meta.rounds;
  return { quantity, premium, regrow, witheredCompost: 0, charmTriggered };
}
