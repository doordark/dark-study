import { useEffect, useRef } from "react";

import { eventTime, VENDOR_MEMORY_KEYS } from "@/components/farm/farmScreenConstants";
import { CROP_ART } from "@/components/farm/sprites";
import { playSfx } from "@/services/soundEffects";
import { COOP_SUPPLIES, type CoopSupply } from "@/utils/farmCoop";
import {
  COMPOST_PACK_COST,
  COMPOST_PACK_QTY,
  CROP_KINDS,
  CROP_LABELS,
  CROP_META,
  completeOrder,
  craftWithBonus,
  deliverableOrders,
  irrigationCost,
  isMaintenanceSuspended,
  marketRate,
  stockCount,
  stockValue,
  unitPrice,
  type CropKind,
  type Economy,
  type Recipe,
} from "@/utils/farmEconomy";
import {
  BAG_TIERS,
  CAN_TIERS,
  EXTRA_NAMES,
  MAX_HAGGLE_ATTEMPTS,
  UPGRADE_PRICES,
  bagStacks,
  haggleRemainingAttempts,
  marketOffers,
  negotiateVendorDeal,
  offerLevel,
  planMarketPurchase,
  rareOffer,
  toolRepairCost,
  vendorAvailable,
  vendorCanTrade,
  vendorPriceBreakdown,
  vendorQuotedPrice,
  type FarmGear,
  type Offer,
  type Vendor,
} from "@/utils/farmMarket";
import type { FarmMemories, ResidentMemory } from "@/utils/farmMemory";
import type { PlotState } from "@/utils/farmPlot";
import { realDate } from "@/utils/farmProgress";

type Update<T> = (value: T | ((previous: T) => T)) => void;

interface FarmMarketOptions {
  shopOpen: boolean;
  now: number;
  level: number;
  coins: number;
  seeds: Record<CropKind, number>;
  economy: Economy;
  gear: FarmGear;
  compost: number;
  bagCap: number;
  plots: readonly PlotState[];
  canUpgrade: number;
  vendorMemories: FarmMemories;
  setVendorMemories: Update<FarmMemories>;
  beginAction: () => boolean;
  showToast: (message: string) => void;
  setCoins: Update<number>;
  setSeeds: Update<Record<CropKind, number>>;
  setEconomy: Update<Economy>;
  setGear: Update<FarmGear>;
  setCompost: Update<number>;
  setCanUpgrade: Update<number>;
}

export function useFarmMarketActions({
  shopOpen, now, level, coins, seeds, economy, gear, compost, bagCap, plots, canUpgrade,
  vendorMemories, setVendorMemories, beginAction, showToast,
  setCoins, setSeeds, setEconomy, setGear, setCompost, setCanUpgrade,
}: FarmMarketOptions) {
  const priceDealsRef = useRef(gear.priceDeals);
  useEffect(() => {
    priceDealsRef.current = gear.priceDeals;
  }, [gear.priceDeals]);

  const vendorMemoryRef = useRef(vendorMemories);
  useEffect(() => {
    vendorMemoryRef.current = vendorMemories;
  }, [vendorMemories]);

  const updateVendorMemory = (
    vendor: Vendor,
    memory: ResidentMemory,
  ) => {
    const next = {
      ...vendorMemoryRef.current,
      [VENDOR_MEMORY_KEYS[vendor]]: memory,
    };
    vendorMemoryRef.current = next;
    setVendorMemories(next);
  };

  const beginVendorAction = (vendor: Vendor) => {
    if (
      !shopOpen ||
      !vendorAvailable(vendor, eventTime()) ||
      !vendorCanTrade(vendorMemoryRef.current[VENDOR_MEMORY_KEYS[vendor]])
    ) {
      showToast("店主暂停交易，请先好好沟通");
      return false;
    }
    return beginAction();
  };

  const vendorPrice = (vendor: Vendor, price: number) =>
    vendorQuotedPrice(
      vendor,
      price,
      vendorMemories[VENDOR_MEMORY_KEYS[vendor]],
      eventTime(),
      gear.priceDeals[vendor],
    );

  const vendorPriceDetail = (vendor: Vendor, price: number) =>
    vendorPriceBreakdown(
      vendor,
      price,
      vendorMemories[VENDOR_MEMORY_KEYS[vendor]],
      eventTime(),
      gear.priceDeals[vendor],
    );

  const liveVendorPrice = (vendor: Vendor, price: number, at = eventTime()) =>
    vendorQuotedPrice(vendor, price, vendorMemoryRef.current[VENDOR_MEMORY_KEYS[vendor]], at, priceDealsRef.current[vendor]);

  const haggleInfoFor = (vendor: Vendor, at = eventTime()) =>
    vendorPriceBreakdown(
      vendor,
      100,
      vendorMemories[VENDOR_MEMORY_KEYS[vendor]],
      at,
      gear.priceDeals[vendor],
    );

  const stallContextFor = (vendor: Vendor, at = eventTime()): string => {
    const mem = vendorMemoryRef.current[VENDOR_MEMORY_KEYS[vendor]];
    const deal = priceDealsRef.current[vendor];
    const quote = (base: number) => vendorQuotedPrice(vendor, base, mem, at, deal);

    if (vendor === "smith") {
      const services = [
        { label: `升级至${BAG_TIERS[gear.bag + 1] ?? ""}`, price: UPGRADE_PRICES[gear.bag] },
        { label: `升级水壶至${CAN_TIERS[canUpgrade + 1] ?? ""}`, price: UPGRADE_PRICES[canUpgrade] },
        { label: "维修背包", price: toolRepairCost("bagRepair", gear, canUpgrade) },
        { label: "水壶除锈", price: toolRepairCost("canRepair", gear, canUpgrade) },
        { label: "修理锄头", price: toolRepairCost("hoe", gear, canUpgrade) },
      ]
        .filter((item) => Boolean(item.price))
        .map((item) => `${item.label}：${quote(item.price)}dark币`);
      if (economy.irrigation < 3) {
        services.push(`保水改良(需Lv.${economy.irrigation + 2})：${irrigationCost(economy.irrigation)}dark币`);
      }
      return `玩家当前装备：${BAG_TIERS[gear.bag]}背包(磨损${gear.bagWear}%)、${CAN_TIERS[canUpgrade]}水壶(锈蚀${gear.rust}%)、锄头耐久${gear.hoe}/40。铁匠铺当前服务报价：${services.join("；") || "工具状态完好，暂无待办项目"}`;
    }

    const offerList = marketOffers(vendor, at).map((offer) => {
      const label = offer.crop ? `${CROP_LABELS[offer.crop]}种子` : offer.extra ? EXTRA_NAMES[offer.extra] : offer.id;
      const unlock = level < offerLevel(offer) ? `(Lv.${offerLevel(offer)}解锁)` : "";
      const rareTag = rareOffer(offer) ? "(稀有每日限购1)" : "";
      return `${label}${unlock}${rareTag}：${quote(offer.price)}dark币`;
    });

    if (vendor === "farmer") {
      const coopList = (Object.keys(COOP_SUPPLIES) as CoopSupply[])
        .filter((id) => !gear.coop[id])
        .map((id) => `${COOP_SUPPLIES[id].label}：${quote(COOP_SUPPLIES[id].price)}dark币`);
      const hotCrops = CROP_KINDS
        .filter((k) => CROP_META[k].level <= level && marketRate(k, at) > 1)
        .map((k) => `${CROP_LABELS[k]}(${unitPrice(k, false, at)}币)`);
      const readyOrders = deliverableOrders(economy, level, at).map((k) => CROP_LABELS[k]);
      return [
        `在售种子：${offerList.join("；") || "暂无"}`,
        coopList.length ? `鸡窝用品：${coopList.join("；")}` : "鸡窝用品：已全部装齐",
        hotCrops.length ? `本小时高价收购(115%)：${hotCrops.join("、")}` : "本小时暂无115%高价作物，可关注常规行情或加工工坊",
        readyOrders.length ? `可立刻交付采购单：${readyOrders.join("、")}` : "",
      ].filter(Boolean).join("。");
    }

    if (vendor === "chemist") {
      offerList.push(`农协精制有机肥包×${COMPOST_PACK_QTY}：${quote(COMPOST_PACK_COST)}dark币`);
      return `药铺在售：${offerList.join("；")}（杀虫剂可一键清全场虫害，催熟剂推进60%进度）`;
    }

    return `旅行商人在售：${offerList.join("；") || "本小时暂未摆摊"}（铜铃纪念品持有可使收获+12%概率升为优质品，也可送家人+8好感）`;
  };

  const agreeVendorDiscount = (
    vendor: Vendor,
    percent: number,
    memoryOverride?: ResidentMemory,
    spokenReply?: string,
  ) => {
    const at = eventTime();
    if (!shopOpen || !vendorAvailable(vendor, at))
      return "这次没能调整价格，等店铺营业时再谈吧。";
    const activeMemory = memoryOverride ?? vendorMemoryRef.current[VENDOR_MEMORY_KEYS[vendor]];
    const existing = priceDealsRef.current[vendor];
    const remaining = haggleRemainingAttempts(existing, at);
    if (remaining <= 0 && percent > 0) {
      const current = vendorPriceBreakdown(vendor, 100, activeMemory, at, existing);
      const receipt = current.dealPercent > 0
        ? `【本轮 ${MAX_HAGGLE_ATTEMPTS} 次议价次数已用完，维持额外 -${current.dealPercent}%（合计 -${current.totalDiscountPercent}%）】`
        : `【本轮 ${MAX_HAGGLE_ATTEMPTS} 次议价次数已用完，下轮刷新后可再谈】`;
      return spokenReply ? `${spokenReply.trim()}\n${receipt}` : receipt;
    }
    const deal = negotiateVendorDeal(
      vendor,
      activeMemory,
      percent,
      at,
      existing,
    );
    if (!deal) {
      return spokenReply
        ? `${spokenReply.trim()}\n【当前暂不享受额外议价折扣】`
        : "我现在不给优惠，先按店里的标价来吧。";
    }
    const next = { ...priceDealsRef.current, [vendor]: deal };
    priceDealsRef.current = next;
    setGear((previous) => ({ ...previous, priceDeals: next }));
    const breakdown = vendorPriceBreakdown(vendor, 100, activeMemory, at, deal);
    const receipt = deal.discountPercent > 0
      ? `【议价生效：本轮额外 -${deal.discountPercent}% · 合计优惠 -${breakdown.totalDiscountPercent}% · 本轮剩 ${breakdown.attemptsLeft}/${MAX_HAGGLE_ATTEMPTS} 次议价】`
      : "【本轮已恢复常规报价】";
    if (spokenReply?.trim()) {
      return `${spokenReply.trim()}\n${receipt}`;
    }
    return deal.discountPercent > 0
      ? `这轮给你的议价优惠定为${deal.discountPercent}%（合计-${breakdown.totalDiscountPercent}%），已经计入店里的标价。商品下次整点刷新后恢复。`
      : "这一轮恢复通常报价，店里的价格已经更新了。";
  };

  const sellStock = (kind: CropKind) => {
    if (!beginVendorAction("farmer")) return;
    const gain = stockValue(kind, economy.inventory[kind], eventTime());
    if (!gain) return;
    setCoins((c) => c + gain);
    setEconomy((e) => ({
      ...e,
      inventory: { ...e.inventory, [kind]: { normal: 0, premium: 0 } },
    }));
    playSfx("farm_coin", { volume: 0.72 });
    showToast(`出售${CROP_ART[kind].label} · +${gain} dark币`);
  };

  const deliverOrder = (kind: CropKind) => {
    if (!beginVendorAction("farmer") || level < CROP_META[kind].level) return;
    const result = completeOrder(economy, kind, level, eventTime());
    if (!result) {
      showToast("订单已交付或库存不足");
      return;
    }
    setEconomy(result.economy);
    setCoins((c) => c + result.reward);
    const rewardFits =
      bagStacks(seeds, result.economy.inventory, gear.extras, compost + 1)
        .length <= bagCap;
    if (rewardFits) setCompost((c) => c + 1);
    playSfx("farm_level_up", { volume: 0.72 });
    showToast(
      "订单完成 · +" +
        result.reward +
        " dark币" +
        (rewardFits ? "，+1 肥料" : " · 背包没空位放肥料"),
    );
  };

  const improveIrrigation = (vendor: Vendor = "farmer") => {
    if (!beginVendorAction(vendor) || economy.irrigation >= 3) return;
    const reqLevel = economy.irrigation + 2;
    const cost = irrigationCost(economy.irrigation);
    if (level < reqLevel) {
      showToast(`土壤保水改良需要农场 Lv.${reqLevel}`);
      return;
    }
    if (coins < cost) {
      showToast(`保水改良需要 ${cost} dark币`);
      return;
    }
    setCoins((c) => c - cost);
    setEconomy((e) => ({ ...e, irrigation: e.irrigation + 1 }));
    playSfx("farm_level_up", { volume: 0.7 });
    showToast("保水改良完成 · 此后每次浇水多保持湿润 15 分钟");
  };

  const makeRecipe = (recipe: Recipe) => {
    if (!beginVendorAction("farmer") || !economy.kitchen) return;
    if (isMaintenanceSuspended(economy, eventTime())) {
      showToast("今日维护费未缴，厨房暂停营业，请先补缴维护费");
      return;
    }
    const crafted = craftWithBonus(economy.inventory, recipe, coins);
    if (!crafted) {
      showToast("食材或加工费不足");
      return;
    }
    const net = crafted.sell - recipe.fee;
    setEconomy((e) => ({ ...e, inventory: crafted.inventory }));
    setCoins((c) => c + net);
    playSfx("farm_cook", { volume: 0.74 });
    showToast(
      `${crafted.premiumUsed > 0 ? "精品" : ""}${recipe.label}已售出${crafted.premiumUsed > 0 ? "（含优质溢价）" : ""} · 扣费后 +${net} dark币`,
    );
  };

  const payMaintenance = () => {
    if (!beginAction()) return;
    const at = eventTime();
    const today = realDate(at);
    const bill = economy.maintenance;
    if (!bill || bill.date !== today || bill.paid) {
      showToast("今日维护费已结清");
      return;
    }
    if (coins < bill.amount) {
      showToast(`补缴维护费需要 ${bill.amount} dark币`);
      return;
    }
    setCoins((c) => Math.max(0, c - bill.amount));
    setEconomy((e) => ({
      ...e,
      maintenance: { date: today, paid: true, amount: bill.amount },
    }));
    playSfx("farm_level_up", { volume: 0.68 });
    showToast(`已补缴今日维护费 ${bill.amount} dark币，农场设施加成已恢复`);
  };

  const buyCompostPack = () => {
    if (!beginVendorAction("chemist")) return;
    const price = liveVendorPrice("chemist", COMPOST_PACK_COST);
    if (coins < price) {
      showToast(`农协有机肥包需要 ${price} dark币`);
      return;
    }
    if (
      gear.bagWear >= 100 ||
      bagStacks(seeds, economy.inventory, gear.extras, compost + COMPOST_PACK_QTY)
        .length > bagCap
    ) {
      showToast("背包已满或需维修，放不下更多有机肥");
      return;
    }
    setCoins((c) => Math.max(0, c - price));
    setCompost((c) => c + COMPOST_PACK_QTY);
    playSfx("farm_gift", { volume: 0.65 });
    showToast(`购入农协精制有机肥包 · +${COMPOST_PACK_QTY} 有机肥（-${price} dark币）`);
  };

  const buildKitchen = () => {
    if (
      !beginVendorAction("farmer") ||
      economy.kitchen ||
      level < 3 ||
      coins < 280
    )
      return;
    setCoins((c) => c - 280);
    setEconomy((e) => ({ ...e, kitchen: true }));
    playSfx("farm_level_up", { volume: 0.76 });
    showToast("厨房建好了，试着把收成做成料理吧");
  };

  const rescueSeeds = () => {
    if (!beginVendorAction("farmer")) return;
    const at = eventTime();
    const date = realDate(at);
    if (economy.rescueDate === date) {
      showToast("今天已领过起步种子，明天再来");
      return;
    }
    const radishOffer = marketOffers("farmer", at).find((o) => o.crop === "radish");
    const minRadishPrice = liveVendorPrice(
      "farmer",
      radishOffer?.price ?? CROP_META.radish.price,
      at,
    );
    if (
      coins >= minRadishPrice ||
      plots.some((p) => p.crop) ||
      CROP_KINDS.some(
        (k) => seeds[k] > 0 || stockCount(economy.inventory[k]) > 0,
      )
    ) {
      showToast("还有可用资金、种子或作物，先经营一下吧");
      return;
    }
    setSeeds((s) => ({ ...s, radish: 3 }));
    setEconomy((e) => ({ ...e, rescueDate: date }));
    showToast("顾送来 3 包萝卜种子，重新出发吧");
  };

  const buyCoopSupply = (id: CoopSupply) => {
    if (!beginVendorAction("farmer") || gear.coop[id]) return;
    const price = liveVendorPrice("farmer", COOP_SUPPLIES[id].price);
    if (coins < price) return;
    setCoins((value) => value - price);
    setGear((value) => ({ ...value, coop: { ...value.coop, [id]: true } }));
    showToast("鸡窝已安装" + COOP_SUPPLIES[id].label);
  };

  const buyOffer = (vendor: Vendor, offer: Offer) => {
    if (!beginVendorAction(vendor)) return;
    const at = eventTime();
    const purchase = planMarketPurchase({
      vendor,
      offerId: offer.id,
      renderedAt: now,
      at,
      level,
      coins,
      seeds,
      gear,
      inventory: economy.inventory,
      compost,
      bagCap,
      quote: basePrice => liveVendorPrice(vendor, basePrice, at),
    });
    if (!purchase) return;
    setSeeds(purchase.seeds);
    setCoins(value => value - purchase.price);
    setGear(value => ({ ...value, ...purchase.gear }));
  };

  const smithService = (
    service: "bag" | "can" | "bagRepair" | "canRepair" | "hoe",
  ) => {
    if (!beginVendorAction("smith")) return;
    const prices = {
      bag: UPGRADE_PRICES[gear.bag],
      can: UPGRADE_PRICES[canUpgrade],
      bagRepair: toolRepairCost("bagRepair", gear, canUpgrade),
      canRepair: toolRepairCost("canRepair", gear, canUpgrade),
      hoe: toolRepairCost("hoe", gear, canUpgrade),
    };
    const base = prices[service];
    if (!base) return;
    const price = liveVendorPrice("smith", base);
    if (coins < price) return;
    setCoins((c) => c - price);
    if (service === "can") {
      setCanUpgrade((c) => c + 1);
      setGear((g) => ({ ...g, rust: 0 }));
    } else
      setGear((g) =>
        service === "bag"
          ? { ...g, bag: g.bag + 1, bagWear: 0 }
          : service === "bagRepair"
            ? { ...g, bagWear: 0 }
            : service === "canRepair"
              ? { ...g, rust: 0 }
              : { ...g, hoe: 40 },
      );
  };

  return {
    beginVendorAction,
    vendorPrice,
    vendorPriceDetail,
    haggleInfoFor,
    stallContextFor,
    agreeVendorDiscount,
    updateVendorMemory,
    sellStock,
    deliverOrder,
    improveIrrigation,
    makeRecipe,
    payMaintenance,
    buyCompostPack,
    buildKitchen,
    rescueSeeds,
    buyCoopSupply,
    buyOffer,
    smithService,
  };
}
