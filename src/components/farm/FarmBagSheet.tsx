import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import { AtlasSprite } from "@/components/AtlasSprite";
import { CropSprite } from "@/components/farm/CropSprite";
import { GearIcon, MarketIcon } from "@/components/farm/FarmMarket";
import { FarmNPCSheet } from "@/components/farm/FarmNPCSheet";
import {
  FARM_BODY_FONT,
  FARM_INK,
  FarmButton,
  FarmCloseButton,
  FarmParchmentCard,
  FarmPressable,
  FarmText as Text,
} from "@/components/farm/FarmSkin";
import { selectHaptic } from "@/utils/haptics";
import { CROP_ART, type CropKind } from "@/components/farm/sprites";
import { CROP_META, SEASON_NAMES, unitPrice } from "@/utils/farmEconomy";
import {
  BAG_TIERS,
  CAN_TIERS,
  EXTRA_NAMES,
  QUALITY,
  STACK_LIMIT,
  qualityOf,
  type BagStack,
} from "@/utils/farmMarket";

export type FarmBagCategory = "all" | "seed" | "tool" | "crop";

const BAG_SLOT_SKIN = require("../../../assets/images/farm-bag-slots-v6.png");

const CATEGORY_TABS: readonly { key: FarmBagCategory; label: string }[] = [
  { key: "all", label: "全部" },
  { key: "seed", label: "种子" },
  { key: "tool", label: "工具耗材" },
  { key: "crop", label: "作物" },
];

export interface FarmBagSheetProps {
  visible: boolean;
  onClose: () => void;
  onExited?: () => void;
  bagTier: number;
  canTier: number;
  capacity: number;
  bagWear: number;
  hoeDurability: number;
  water: number;
  waterCap: number;
  canRust: number;
  level: number;
  season: number;
  now: number;
  stacks: BagStack[];
  selectedSeed: CropKind | null;
  fertilizing: boolean;
  supply: "repellent" | "growth" | null;
  initialCategory?: FarmBagCategory;
  promptPlotIndex?: number | null;
  ripeCount: number;
  dryCount: number;
  onEquipSeed: (kind: CropKind) => void;
  onPickSeedForPlot: (kind: CropKind, plotIndex: number) => void;
  onEquipCompost: () => void;
  onEquipSupply: (extra: "repellent" | "growth") => void;
  onClearTool: () => void;
  onBulkHarvest: () => void;
  onBulkWater: () => void;
  onFetchWater: () => void;
  onGoToMarket: () => void;
}

function stackLabel(item: BagStack): string {
  if (item.kind) {
    return CROP_ART[item.kind].label + (item.type === "seed" ? "种子" : "");
  }
  if (item.extra) return EXTRA_NAMES[item.extra];
  if (item.type === "hoe") return "锄头";
  if (item.type === "compost") return "有机肥";
  return "水壶";
}

function stackQuality(item: BagStack): number {
  if (!item.kind) return 0;
  return Math.min(4, qualityOf(item.kind) + (item.type === "premium" ? 1 : 0));
}

function matchesCategory(item: BagStack, category: FarmBagCategory): boolean {
  if (category === "all") return true;
  if (category === "seed") return item.type === "seed";
  if (category === "tool") {
    return (
      item.type === "hoe" ||
      item.type === "can" ||
      item.type === "compost" ||
      item.type === "extra"
    );
  }
  return item.type === "crop" || item.type === "premium";
}

function formatGrowDuration(growMs: number): string {
  const mins = Math.max(1, Math.round(growMs / 60_000));
  return `${mins} 分钟成熟`;
}

export function FarmBagSheet({
  visible,
  onClose,
  onExited,
  bagTier,
  canTier,
  capacity,
  bagWear,
  hoeDurability,
  water,
  waterCap,
  canRust,
  level,
  season,
  now,
  stacks,
  selectedSeed,
  fertilizing,
  supply,
  initialCategory = "all",
  promptPlotIndex = null,
  ripeCount,
  dryCount,
  onEquipSeed,
  onPickSeedForPlot,
  onEquipCompost,
  onEquipSupply,
  onClearTool,
  onBulkHarvest,
  onBulkWater,
  onFetchWater,
  onGoToMarket,
}: FarmBagSheetProps) {
  const { width } = useWindowDimensions();
  const [category, setCategory] = useState<FarmBagCategory>(initialCategory);
  const [inspectedId, setInspectedId] = useState<string | null>(() => {
    if (selectedSeed) return `seed:${selectedSeed}:0`;
    if (fertilizing) return stacks.find((s) => s.type === "compost")?.id ?? null;
    if (supply) return stacks.find((s) => s.extra === supply)?.id ?? null;
    return null;
  });
  const [gridWidth, setGridWidth] = useState(0);

  const filteredStacks = useMemo(
    () => stacks.filter((item) => matchesCategory(item, category)),
    [stacks, category],
  );

  const inspected = useMemo(
    () => stacks.find((item) => item.id === inspectedId) ?? null,
    [stacks, inspectedId],
  );

  const cells: (BagStack | undefined)[] = useMemo(() => {
    if (category !== "all") return filteredStacks;
    return Array.from(
      { length: Math.max(capacity, filteredStacks.length) },
      (_, index) => filteredStacks[index],
    );
  }, [category, capacity, filteredStacks]);

  const categoryCounts = useMemo(() => {
    const counts: Record<FarmBagCategory, number> = {
      all: stacks.length,
      seed: 0,
      tool: 0,
      crop: 0,
    };
    for (const item of stacks) {
      if (matchesCategory(item, "seed")) counts.seed += 1;
      else if (matchesCategory(item, "tool")) counts.tool += 1;
      else if (matchesCategory(item, "crop")) counts.crop += 1;
    }
    return counts;
  }, [stacks]);

  const capacityRows = Math.max(2, Math.ceil(Math.max(capacity, stacks.length) / 4));
  const bagHeightRatio = capacityRows <= 2 ? 0.60 : capacityRows === 3 ? 0.70 : 0.82;

  const cellSize = Math.max(
    52,
    Math.floor((Math.max(240, gridWidth || width - 56) - 18) / 4),
  );
  const itemSize = Math.max(18, Math.min(28, Math.round(cellSize * 0.34)));
  const labelSize = cellSize < 72 ? 8.5 : 9.5;
  const seasonName = SEASON_NAMES[season] ?? "春";

  const isStackEquipped = (item: BagStack) =>
    (item.type === "seed" && item.kind === selectedSeed) ||
    (item.type === "compost" && fertilizing) ||
    (item.type === "extra" && item.extra !== undefined && item.extra === supply);

  const handlePressSlot = (item: BagStack) => {
    if (
      promptPlotIndex !== null &&
      promptPlotIndex !== undefined &&
      item.type === "seed" &&
      item.kind
    ) {
      if (CROP_META[item.kind].level <= level && hoeDurability > 0) {
        onPickSeedForPlot(item.kind, promptPlotIndex);
        return;
      }
      setInspectedId(item.id);
      return;
    }

    if (inspectedId === item.id) {
      if (item.type === "seed" && item.kind) {
        if (CROP_META[item.kind].level <= level && hoeDurability > 0) {
          onEquipSeed(item.kind);
          onClose();
          return;
        }
      } else if (item.type === "compost") {
        onEquipCompost();
        onClose();
        return;
      } else if (
        item.type === "extra" &&
        (item.extra === "repellent" || item.extra === "growth")
      ) {
        onEquipSupply(item.extra);
        onClose();
        return;
      }
    }

    setInspectedId(item.id);
  };

  const renderDetailBar = () => {
    if (!inspected) {
      return (
        <FarmParchmentCard tone="warm" style={styles.detailCard}>
          <View style={styles.quickActionWrap}>
            <Text style={styles.detailSub}>
              {selectedSeed
                ? `当前手持：${CROP_ART[selectedSeed].label}种子（点背包格子可查看详情或换种）`
                : fertilizing
                  ? "当前手持：有机肥（点击任意在种地块即可施肥）"
                  : supply
                    ? `当前手持：${EXTRA_NAMES[supply]}（点击对应地块可使用）`
                    : "点击格子查看详情，再次点击种子或肥料即可手持使用。"}
            </Text>
            <View style={styles.quickBtnRow}>
              <FarmButton
                size="sm"
                label={ripeCount > 0 ? `收成熟 (${ripeCount})` : "收成熟作物"}
                tone="sage"
                disabled={ripeCount <= 0}
                onPress={onBulkHarvest}
                style={styles.quickBtn}
              />
              {canRust >= 100 ? (
                <FarmButton
                  size="sm"
                  label="集市除锈"
                  tone="rose"
                  onPress={() => {
                    onClose();
                    onGoToMarket();
                  }}
                  style={styles.quickBtn}
                />
              ) : water <= 0 ? (
                <FarmButton
                  size="sm"
                  label="去打水"
                  tone="blue"
                  onPress={() => {
                    onFetchWater();
                    onClose();
                  }}
                  style={styles.quickBtn}
                />
              ) : (
                <FarmButton
                  size="sm"
                  label={dryCount > 0 ? `浇水 (${dryCount})` : "去打水"}
                  tone="blue"
                  onPress={() => {
                    if (dryCount > 0) onBulkWater();
                    else {
                      onFetchWater();
                      onClose();
                    }
                  }}
                  style={styles.quickBtn}
                />
              )}
              <FarmButton
                size="sm"
                label="逛集市"
                tone="paper"
                onPress={() => {
                  onClose();
                  onGoToMarket();
                }}
                style={styles.quickBtn}
              />
            </View>
          </View>
        </FarmParchmentCard>
      );
    }

    const label = stackLabel(inspected);
    const quality = stackQuality(inspected);
    const equipped = isStackEquipped(inspected);

    let subText = "";
    let primaryBtn: { label: string; tone: "paper" | "sage" | "rose" | "blue"; disabled?: boolean; onPress: () => void } | null = null;

    if (inspected.type === "seed" && inspected.kind) {
      const meta = CROP_META[inspected.kind];
      const inSeason = meta.seasons.includes(season);
      const locked = meta.level > level;
      subText = `${formatGrowDuration(meta.growMs)} · ${
        inSeason ? `${seasonName}季丰产(+1)` : "跨季常规产量"
      } · 需 Lv.${meta.level}`;
      if (equipped) {
        primaryBtn = { label: "放下手持", tone: "paper", onPress: onClearTool };
      } else if (locked) {
        primaryBtn = {
          label: `Lv.${meta.level} 解锁`,
          tone: "paper",
          disabled: true,
          onPress: () => {},
        };
      } else if (hoeDurability <= 0) {
        primaryBtn = {
          label: "去修锄头",
          tone: "rose",
          onPress: () => {
            onClose();
            onGoToMarket();
          },
        };
      } else if (promptPlotIndex !== null && promptPlotIndex !== undefined) {
        primaryBtn = {
          label: `种到第 ${promptPlotIndex + 1} 块地`,
          tone: "sage",
          onPress: () => onPickSeedForPlot(inspected.kind!, promptPlotIndex),
        };
      } else {
        primaryBtn = {
          label: "手持播种",
          tone: "sage",
          onPress: () => {
            onEquipSeed(inspected.kind!);
            onClose();
          },
        };
      }
    } else if (inspected.type === "hoe") {
      subText =
        hoeDurability > 0
          ? `剩余耐久 ${hoeDurability}/40 · 每次播种消耗 1 点`
          : "锄头已经坏了，需要找铁匠阿锻修理";
      if (hoeDurability < 40) {
        primaryBtn = {
          label: "去集市修理",
          tone: hoeDurability <= 0 ? "rose" : "paper",
          onPress: () => {
            onClose();
            onGoToMarket();
          },
        };
      }
    } else if (inspected.type === "can") {
      subText = `${CAN_TIERS[canTier]} · 水量 ${water}/${waterCap} · 锈蚀 ${canRust}%`;
      if (canRust >= 100) {
        primaryBtn = {
          label: "去集市除锈",
          tone: "rose",
          onPress: () => {
            onClose();
            onGoToMarket();
          },
        };
      } else if (water <= 0) {
        primaryBtn = {
          label: "去水池打水",
          tone: "blue",
          onPress: () => {
            onFetchWater();
            onClose();
          },
        };
      } else if (dryCount > 0) {
        primaryBtn = {
          label: `一键浇水 (${dryCount})`,
          tone: "blue",
          onPress: onBulkWater,
        };
      } else {
        primaryBtn = {
          label: "灌满水壶",
          tone: "blue",
          disabled: water >= waterCap,
          onPress: () => {
            onFetchWater();
            onClose();
          },
        };
      }
    } else if (inspected.type === "compost") {
      subText = `剩余 ${inspected.count} 份 · 生长进度 +25%，收获升为优质品`;
      primaryBtn = equipped
        ? { label: "放下手持", tone: "paper", onPress: onClearTool }
        : {
            label: "手持施肥",
            tone: "sage",
            onPress: () => {
              onEquipCompost();
              onClose();
            },
          };
    } else if (inspected.type === "extra" && inspected.extra) {
      if (inspected.extra === "repellent") {
        subText = `剩余 ${inspected.count} 瓶 · 一键清除全场作物虫害`;
        primaryBtn = equipped
          ? { label: "放下手持", tone: "paper", onPress: onClearTool }
          : {
              label: "手持使用",
              tone: "sage",
              onPress: () => {
                onEquipSupply("repellent");
                onClose();
              },
            };
      } else if (inspected.extra === "growth") {
        subText = `剩余 ${inspected.count} 瓶 · 立即推进作物成长 60%（可与有机肥叠加）`;
        primaryBtn = equipped
          ? { label: "放下手持", tone: "paper", onPress: onClearTool }
          : {
              label: "手持使用",
              tone: "sage",
              onPress: () => {
                onEquipSupply("growth");
                onClose();
              },
            };
      } else {
        subText = "旅行商人的铜铃纪念品 · 放在背包时收获有 12% 概率出优质品，也可在聊天送礼栏送给家人（+8 好感）";
      }
    } else if (inspected.kind) {
      const price = unitPrice(inspected.kind, inspected.type === "premium", now);
      subText = `${QUALITY[quality].label} · 集市参考价 ${price} dark币/个`;
      primaryBtn = {
        label: "去集市出售",
        tone: "paper",
        onPress: () => {
          onClose();
          onGoToMarket();
        },
      };
    }

    return (
      <FarmParchmentCard tone="warm" style={styles.detailCard}>
        <View style={styles.detailRow}>
          <View style={styles.detailTextWrap}>
            <View style={styles.detailTitleRow}>
              <Text style={styles.detailTitle}>{label}</Text>
              <View style={styles.qualityPill}>
                <Text style={styles.qualityPillText}>{QUALITY[quality].label}</Text>
              </View>
              {equipped ? (
                <View style={styles.equippedPill}>
                  <Text style={styles.equippedPillText}>手持中</Text>
                </View>
              ) : null}
            </View>
            <Text style={styles.detailSub}>{subText}</Text>
          </View>
          {primaryBtn ? (
            <FarmButton
              label={primaryBtn.label}
              tone={primaryBtn.tone}
              disabled={primaryBtn.disabled}
              onPress={primaryBtn.onPress}
              style={styles.detailActionBtn}
            />
          ) : null}
        </View>
      </FarmParchmentCard>
    );
  };

  return (
    <FarmNPCSheet
      visible={visible}
      onClose={onClose}
      onExited={onExited}
      surfaceColor="#FFF8EB"
      dismissLabel="关闭背包"
      heightRatio={bagHeightRatio}
    >
      <View style={styles.container}>
        <View style={styles.header}>
          <View style={styles.headerTopRow}>
            <GearIcon tier={bagTier} size={30} />
            <View style={styles.headerTitleWrap}>
              <Text variant="title" style={styles.headerTitle}>
                {BAG_TIERS[bagTier]}背包
              </Text>
              <Text style={styles.headerMeta}>
                {stacks.length}/{capacity} 格 · 每格上限 {STACK_LIMIT} · 磨损 {bagWear}%
              </Text>
            </View>
            <FarmCloseButton onPress={onClose} label="关闭背包" />
          </View>

          {promptPlotIndex !== null && promptPlotIndex !== undefined ? (
            <View style={styles.promptBanner}>
              <Ionicons name="leaf" size={14} color="#3E5B24" />
              <Text style={styles.promptText}>
                为第 {promptPlotIndex + 1} 块空地选种 · 点击可用种子立即种下并保持手持
              </Text>
            </View>
          ) : null}

          {bagWear >= 100 ? (
            <View style={styles.warnBanner}>
              <Ionicons name="alert-circle" size={14} color="#9B3F2B" />
              <Text style={styles.warnText}>背包磨损已满，请前往集市找铁匠修补后再采收新物品</Text>
            </View>
          ) : stacks.length > capacity ? (
            <View style={styles.warnBanner}>
              <Ionicons name="information-circle" size={14} color="#8D5D1E" />
              <Text style={styles.warnText}>旧存档物品已保留，请先消耗或出售一些腾出格子</Text>
            </View>
          ) : null}

          <View style={styles.tabBar}>
            {CATEGORY_TABS.map((tab) => {
              const active = category === tab.key;
              const count = categoryCounts[tab.key];
              return (
                <FarmPressable
                  key={tab.key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    selectHaptic();
                    setCategory(tab.key);
                  }}
                  style={[styles.tabBtn, active && styles.tabBtnActive]}
                  pressedStyle={{ opacity: 0.78 }}
                >
                  <Text numberOfLines={1} style={[styles.tabText, active && styles.tabTextActive]}>
                    {count > 0 ? `${tab.label} ${count}` : tab.label}
                  </Text>
                </FarmPressable>
              );
            })}
          </View>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          onLayout={(e) => setGridWidth(e.nativeEvent.layout.width - 32)}
        >
          {cells.length === 0 ? (
            <FarmParchmentCard tone="cream" style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>
                {category === "seed"
                  ? "背包里暂时没有种子啦"
                  : category === "crop"
                    ? "还没有收获的作物"
                    : "这个分类暂时空空的"}
              </Text>
              <Text style={styles.emptySub}>
                {category === "seed"
                  ? "去 dark 集市找农民·禾姨挑选应季种子，回来就能直接播种。"
                  : "去田地里种菜、收获或参加抓虫小游戏来充实背包吧。"}
              </Text>
              {category === "seed" ? (
                <FarmButton
                  label="去集市买种子"
                  tone="sage"
                  onPress={() => {
                    onClose();
                    onGoToMarket();
                  }}
                />
              ) : null}
            </FarmParchmentCard>
          ) : (
            <View style={styles.grid}>
              {cells.map((item, idx) => {
                if (!item) {
                  return (
                    <View key={`empty-${idx}`} style={{ width: cellSize, height: cellSize }}>
                      <AtlasSprite
                        source={BAG_SLOT_SKIN}
                        columns={6}
                        rows={2}
                        column={0}
                        row={0}
                        width={cellSize}
                      />
                    </View>
                  );
                }

                const quality = stackQuality(item);
                const label = stackLabel(item);
                const equipped = isStackEquipped(item);
                const isInspected = inspectedId === item.id;
                const locked =
                  item.type === "seed" &&
                  item.kind !== undefined &&
                  CROP_META[item.kind].level > level;

                return (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${label}，${QUALITY[quality].label}，${item.count} 个${equipped ? "，手持中" : ""}`}
                    accessibilityState={{ selected: equipped || isInspected }}
                    onPress={() => handlePressSlot(item)}
                    style={[
                      styles.cell,
                      {
                        width: cellSize,
                        height: cellSize,
                        padding: Math.round(cellSize * 0.08),
                        opacity: locked ? 0.62 : 1,
                      },
                    ]}
                  >
                    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                      <AtlasSprite
                        source={BAG_SLOT_SKIN}
                        columns={6}
                        rows={2}
                        column={quality + 1}
                        row={equipped || isInspected ? 1 : 0}
                        width={cellSize}
                      />
                    </View>

                    {equipped ? (
                      <View pointerEvents="none" style={styles.topLeftBadge}>
                        <Text style={styles.topLeftBadgeText}>持</Text>
                      </View>
                    ) : null}

                    {item.type === "seed" && item.kind ? (
                      <View
                        pointerEvents="none"
                        style={[
                          styles.topRightBadge,
                          locked ? styles.badgeLock : styles.badgeSeed,
                        ]}
                      >
                        <Text
                          style={[
                            styles.topRightBadgeText,
                            locked ? styles.badgeLockText : styles.badgeSeedText,
                          ]}
                        >
                          {locked ? `Lv${CROP_META[item.kind].level}` : "种"}
                        </Text>
                      </View>
                    ) : item.type === "premium" ? (
                      <View pointerEvents="none" style={[styles.topRightBadge, styles.badgePremium]}>
                        <Text style={[styles.topRightBadgeText, styles.badgePremiumText]}>优</Text>
                      </View>
                    ) : item.type === "can" ? (
                      <View pointerEvents="none" style={[styles.topRightBadge, styles.badgeWater]}>
                        <Text style={[styles.topRightBadgeText, styles.badgeWaterText]}>
                          {canRust >= 100 ? "锈" : `${water}/${waterCap}`}
                        </Text>
                      </View>
                    ) : null}

                    {item.kind ? (
                      <CropSprite kind={item.kind} stage={2} size={itemSize} />
                    ) : item.type === "can" ? (
                      <GearIcon tier={canTier} can size={itemSize} />
                    ) : (
                      <MarketIcon
                        index={
                          item.type === "hoe"
                            ? 3
                            : item.extra === "repellent"
                              ? 4
                              : item.extra === "growth" || item.type === "compost"
                                ? 5
                                : 6
                        }
                        size={itemSize}
                      />
                    )}

                    <Text
                      numberOfLines={2}
                      style={[
                        styles.cellLabel,
                        { fontSize: labelSize, lineHeight: labelSize + 2 },
                      ]}
                    >
                      {label}
                    </Text>
                    <Text
                      style={[
                        styles.cellCount,
                        { fontSize: labelSize, lineHeight: labelSize + 2 },
                      ]}
                    >
                      {item.type === "hoe"
                        ? `${hoeDurability}/40`
                        : item.type === "can"
                          ? canRust >= 100
                            ? "已锈"
                            : `水${water}`
                          : `×${item.count}`}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        </ScrollView>

        <View style={styles.footer}>{renderDetailBar()}</View>
      </View>
    </FarmNPCSheet>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#EBDDC8",
    gap: 8,
  },
  headerTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  headerTitleWrap: {
    flex: 1,
    minWidth: 0,
  },
  headerTitle: {
    color: FARM_INK,
    fontFamily: FARM_BODY_FONT,
    fontSize: 18,
    fontWeight: "800",
  },
  headerMeta: {
    color: "#867054",
    fontSize: 11.5,
    marginTop: 1,
  },
  promptBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 11,
    backgroundColor: "#E7F0D9",
    borderWidth: 1,
    borderColor: "#B7CCA0",
  },
  promptText: {
    flex: 1,
    color: "#395222",
    fontSize: 11.5,
    fontWeight: "700",
  },
  warnBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: "#F9E7DD",
    borderWidth: 1,
    borderColor: "#E2BAAB",
  },
  warnText: {
    flex: 1,
    color: "#8F402C",
    fontSize: 11.5,
    fontWeight: "600",
  },
  tabBar: {
    flexDirection: "row",
    backgroundColor: "#EFE3D0",
    borderRadius: 13,
    borderWidth: 1,
    borderColor: "#E0CEB3",
    padding: 4,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    minHeight: 34,
    paddingHorizontal: 6,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  tabBtnActive: {
    backgroundColor: "#FFFDF7",
    borderWidth: 1,
    borderColor: "#D6C19D",
    boxShadow: [{ offsetX: 0, offsetY: 1, blurRadius: 3, color: "rgba(79,58,38,0.12)" }],
  },
  tabText: {
    fontSize: 11.5,
    fontWeight: "600",
    color: "#867257",
    textAlign: "center",
  },
  tabTextActive: {
    color: "#4B6435",
    fontWeight: "800",
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  cell: {
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  cellLabel: {
    textAlign: "center",
    maxWidth: "100%",
    fontWeight: "700",
    color: FARM_INK,
    marginTop: 1,
  },
  cellCount: {
    fontWeight: "700",
    color: "#776045",
  },
  topLeftBadge: {
    position: "absolute",
    left: 4,
    top: 4,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 6,
    backgroundColor: "#5C7D3F",
  },
  topLeftBadgeText: {
    fontSize: 8,
    fontWeight: "800",
    color: "#FFFDF7",
  },
  topRightBadge: {
    position: "absolute",
    right: 4,
    top: 4,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 6,
    borderWidth: 1,
  },
  topRightBadgeText: {
    fontSize: 8,
    fontWeight: "800",
  },
  badgeSeed: {
    backgroundColor: "#E4EED3",
    borderColor: "#A6BE82",
  },
  badgeSeedText: {
    color: "#3A5424",
  },
  badgeLock: {
    backgroundColor: "#F6E2D5",
    borderColor: "#DCA98B",
  },
  badgeLockText: {
    color: "#8B4B28",
  },
  badgePremium: {
    backgroundColor: "#F9E7B4",
    borderColor: "#D9B35C",
  },
  badgePremiumText: {
    color: "#7B5312",
  },
  badgeWater: {
    backgroundColor: "#E0F0F7",
    borderColor: "#9EC8DC",
  },
  badgeWaterText: {
    color: "#2B5B73",
  },
  emptyCard: {
    alignItems: "center",
    gap: 8,
    paddingVertical: 20,
  },
  emptyTitle: {
    fontSize: 14.5,
    fontWeight: "800",
    color: FARM_INK,
  },
  emptySub: {
    fontSize: 12,
    lineHeight: 18,
    color: "#7D694D",
    textAlign: "center",
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 12,
    borderTopWidth: 1,
    borderTopColor: "#EBDDC8",
  },
  detailCard: {
    padding: 11,
  },
  detailRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  detailTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  detailTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
  },
  detailTitle: {
    fontSize: 13.5,
    fontWeight: "800",
    color: FARM_INK,
  },
  qualityPill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 99,
    backgroundColor: "#EFE2CB",
  },
  qualityPillText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#72593B",
  },
  equippedPill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 99,
    backgroundColor: "#DCE8CA",
  },
  equippedPillText: {
    fontSize: 10,
    fontWeight: "800",
    color: "#3F5829",
  },
  detailSub: {
    fontSize: 11.5,
    lineHeight: 16.5,
    color: "#776247",
  },
  detailActionBtn: {
    minHeight: 38,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  quickActionWrap: {
    gap: 8,
  },
  quickBtnRow: {
    flexDirection: "row",
    gap: 8,
  },
  quickBtn: {
    flex: 1,
    minWidth: 0,
    minHeight: 36,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
});
