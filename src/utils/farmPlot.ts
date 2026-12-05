import { CROP_META, type CropKind } from "./farmEconomy";
import { farmPlotGrowth as plotGrowth } from "./farmWatering";
export interface PlotState {
  crop: CropKind | null;
  /** 上次结算时累计的生长毫秒 */
  growMs: number;
  /** 上次结算的时间戳（虚拟时间） */
  lastSync: number;
  /** 湿润截止时间（虚拟时间） */
  wetUntil: number;
  fertilized?: boolean;
  plantedSeason?: number;
  harvests?: number;
  pestCleared?: boolean;
  pestProne?: boolean;
  /** 首次出现虫害的虚拟时间戳 */
  pestSince?: number;
  /** 是否因虫害拖延或除虫失败而受损 */
  pestDamaged?: boolean;
  /** 作物成熟时的虚拟时间戳 */
  ripeSince?: number;
}

export const CROP_WILT_AFTER_MS = 24 * 60 * 60_000;
export const CROP_WITHER_AFTER_MS = 48 * 60 * 60_000;
export const PEST_DAMAGE_AFTER_MS = 6 * 60 * 60_000;
export type PlotFreshness = 'growing' | 'fresh' | 'wilted' | 'withered';

export function plotStage(p: PlotState, now: number) {
  if (!p.crop) return 0;
  const ratio = plotGrowth(p, now) / CROP_META[p.crop].growMs;
  return ratio >= 1 ? 2 : ratio >= 0.45 ? 1 : 0;
}

export function plotRipeElapsedMs(p: PlotState, now: number): number {
  if (!p.crop) return 0;
  const need = CROP_META[p.crop].growMs;
  if (plotGrowth(p, now) < need) return 0;
  if (typeof p.ripeSince !== "number" || !Number.isFinite(p.ripeSince)) return 0;
  return Math.max(0, now - p.ripeSince);
}

export function plotFreshness(p: PlotState, now: number): PlotFreshness {
  if (!p.crop) return 'growing';
  const need = CROP_META[p.crop].growMs;
  if (plotGrowth(p, now) < need) return 'growing';
  const elapsed = plotRipeElapsedMs(p, now);
  if (elapsed >= CROP_WITHER_AFTER_MS) return 'withered';
  if (elapsed >= CROP_WILT_AFTER_MS) return 'wilted';
  return 'fresh';
}

export function isPlotPestDamaged(p: PlotState, now: number): boolean {
  if (p.pestDamaged === true) return true;
  if (
    p.pestProne &&
    !p.pestCleared &&
    typeof p.pestSince === "number" &&
    Number.isFinite(p.pestSince) &&
    now - p.pestSince >= PEST_DAMAGE_AFTER_MS
  ) {
    return true;
  }
  return false;
}

export function isWet(p: PlotState, now: number) {
  return p.crop !== null && now < p.wetUntil;
}

