import { useEffect, useState } from "react";
import { View } from "react-native";
import { tapHaptic } from "@/utils/haptics";
import { FarmCloseButton, FarmIconBadge, FarmPressable, FarmText as Text } from "./FarmSkin";
import { CropSprite, FarmBoardIcon, FarmUiIcon } from "./CropSprite";
import { CROP_LABELS, type CropKind } from "@/utils/farmEconomy";

export interface FarmReturnItems {
  mature: number[];
  orders: CropKind[];
  reports: number;
  focusReward?: { minutes: number; coins: number } | null;
}

export function FarmReturnSummary({ items, hidden, manuallyOpen, onClose, onCrops, onOrders, onReports, onVisibleChange }: {
  items: FarmReturnItems; hidden: boolean; manuallyOpen: boolean; onClose: () => void;
  onCrops: (plot: number) => void; onOrders: () => void; onReports: () => void;
  onVisibleChange?: (shown: boolean) => void;
}) {
  const hasFocus = Boolean(items.focusReward && items.focusReward.minutes > 0);
  const [showOnArrival] = useState(() => Boolean(items.mature.length || items.orders.length || items.reports || hasFocus));
  const [dismissed, setDismissed] = useState(false);
  const empty = !items.mature.length && !items.orders.length && !items.reports && !hasFocus;
  const shown = !(hidden || (!manuallyOpen && (dismissed || !showOnArrival || empty)));
  useEffect(() => {
    onVisibleChange?.(shown);
  }, [shown, onVisibleChange]);
  if (!shown) return null;
  const close = () => {
    setDismissed(true);
    onClose();
  };
  const rows = [
    items.focusReward && items.focusReward.minutes > 0 ? {
      key: "focus",
      icon: <FarmUiIcon name="coin" size={18} />,
      text: `今日专注 ${items.focusReward.minutes} 分钟 · 农场获 +${items.focusReward.coins} dark币与生长加速`,
      action: onReports,
    } : null,
    items.mature.length ? {
      key: "mature",
      icon: <CropSprite kind="star" size={18} />,
      text: `${items.mature.length} 格作物已成熟`,
      action: () => onCrops(items.mature[0]),
    } : null,
    items.orders.length ? {
      key: "orders",
      icon: <FarmUiIcon name="wish" size={18} />,
      text: `${items.orders.length} 份订单可交付 · ${items.orders.slice(0, 2).map(kind => CROP_LABELS[kind]).join("、")}`,
      action: onOrders,
    } : null,
    items.reports ? {
      key: "reports",
      icon: <FarmBoardIcon name="report" size={18} />,
      text: `${items.reports} 份未读委托汇报`,
      action: onReports,
    } : manuallyOpen ? {
      key: "reports-empty",
      icon: <FarmBoardIcon name="report" size={18} />,
      text: "委托汇报 · 无未读",
      action: onReports,
    } : null,
  ];
  return <View style={{
    position: "absolute", top: 9, right: 10, left: 10, zIndex: 1600, maxWidth: 420,
    backgroundColor: "#FFF6E3", borderColor: "#CFAF7E", borderWidth: 1.5, borderBottomWidth: 3, borderRadius: 16, padding: 12, gap: 6,
    shadowColor: "#3D2A15", shadowOpacity: 0.16, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 5,
  }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: "#E8D7BC" }}>
      <FarmIconBadge size={26} tone="amber">
        <FarmUiIcon name="memory" size={16} />
      </FarmIconBadge>
      <Text variant="title" style={{ flex: 1, fontSize: 14.5, color: "#5A3F25" }}>归来小结</Text>
      <FarmCloseButton onPress={close} label="收起归来小结" />
    </View>
    {rows.map(item => item ? (
      <FarmPressable
        key={item.key}
        accessibilityRole="button"
        onPress={() => { tapHaptic(); close(); item.action(); }}
        style={{
          minHeight: 40,
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          paddingVertical: 5,
          paddingHorizontal: 8,
          borderRadius: 11,
          backgroundColor: "#FAF0DC",
          borderWidth: 1,
          borderColor: "#EADAC0",
        }}
        pressedStyle={{ opacity: 0.78, backgroundColor: "#F2E3C6" }}
      >
        <FarmIconBadge size={30} tone="warm">{item.icon}</FarmIconBadge>
        <Text numberOfLines={2} style={{ flex: 1, fontSize: 12, lineHeight: 17, color: "#5D4932", fontWeight: "700" }}>{item.text}</Text>
        <View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 99, backgroundColor: "#E3EDD2", borderWidth: 1, borderColor: "#B5CA96" }}>
          <Text style={{ color: "#3F5829", fontSize: 11, fontWeight: "800" }}>查看 ›</Text>
        </View>
      </FarmPressable>
    ) : null)}
    {manuallyOpen && empty ? <Text style={{ color: "#786044", fontSize: 12, paddingTop: 2 }}>还没有成熟作物或可交付订单。</Text> : null}
  </View>;
}
