import type Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet } from "react-native";

import type { PetAnimationKind } from "@/components/PetAnimation";
import { useWhalePersona } from "@/store/useWhalePersona";
import type { WhaleCare } from "@/store/useWhalePet";
import type {
  AssistantAction,
  ChatMessage,
  PetActionKind,
  ScheduleAction,
  WhaleAction,
} from "@/types";
import { uid } from "@/utils/id";
import { renderPersonaText } from "@/utils/whalePersona";

export type PetFrame = PetAnimationKind;
export type PetMsg = ChatMessage;

export type PetSheetDetent = "compact" | "expanded";

export interface SheetMetrics {
  compactH: number;
  expandedH: number;
}

export const BASE_SIZE = 84;
/** 立绘高宽比（素材是竖构图 192:256） */
export const RATIO = 1.35;
export const EDGE = 10;
/** 底部操作栏预留：桌宠落地时停在胶囊栏上方，不挡按钮 */
export const FLOOR_RESERVE = 72;
/** 底部抽屉弹簧、舞台间距与小灰条手势阈值 */
export const SHEET_SPRING = { damping: 22, stiffness: 290, mass: 0.8 };
export const SHEET_STAGE_GAP = 12;
export const SHEET_FULLSCREEN_PULL_THRESHOLD = 72;
export const SHEET_CLOSE_PULL_THRESHOLD = 64;
export const SHEET_VELOCITY_THRESHOLD = 460;
export const SHEET_CLOSE_VELOCITY_THRESHOLD = 780;

export const IDLE_DELAY_MIN = 6_500;
export const IDLE_DELAY_MAX = 12_500;
export const SLEEP_AFTER = 125_000;
/** 甩出去的判定门槛（px/s），低于它就是轻轻放下 */
export const THROW_DEAD_ZONE = 480;
export const MAX_THROW_SPEED = 3600;

/** 各动作随口说的话 */
export const ACTION_LINES: Record<PetActionKind, string> = {
  dance: "♪ 扭一扭～{{user}}看好了！",
  spin: "转圈圈——晕了晕了…",
  eat: "团子！嗷呜——好吃！",
  drink: "吨吨吨…海盐奶盖珍珠真好喝！",
  study: "我陪你写，不吵你。",
  sleep: "那我也眯一小会儿…",
  jump: "嘿咻！",
  wave: "{{user}}～我在这儿呢",
  cuddle: "嘿嘿…蹭蹭{{user}}～",
  heart: "biu～接住我的小爱心！",
  pout: "哼！气鼓鼓跺脚给你看！",
  play_tail: "尾巴软乎乎的，自己抱一会儿～",
  stretch: "唔——伸个大懒腰好舒服！",
};

/** 浮层去重整合后的快捷互动胶囊（3×3 对称排列，覆盖高频与全新互动动作） */
export interface PetQuickActionDef {
  id: "feed" | "pat" | "drink" | "study" | "dance" | "heart" | "spin" | "stretch" | "wave";
  label: string;
  hungryLabel?: string;
  icon: keyof typeof Ionicons.glyphMap;
  accent: string;
}

export const PET_QUICK_ACTIONS: readonly PetQuickActionDef[] = [
  { id: "pat", label: "摸摸头", icon: "heart-outline", accent: "#EC4899" },
  { id: "feed", label: "抛团子", hungryLabel: "抛白饭", icon: "restaurant-outline", accent: "#F59E0B" },
  { id: "drink", label: "喝奶茶", icon: "cafe-outline", accent: "#06B6D4" },
  { id: "study", label: "陪学习", icon: "book-outline", accent: "#6366F1" },
  { id: "dance", label: "跳支舞", icon: "musical-notes-outline", accent: "#0EA5E9" },
  { id: "heart", label: "比个心", icon: "sparkles-outline", accent: "#F43F5E" },
  { id: "spin", label: "转个圈", icon: "refresh-outline", accent: "#10B981" },
  { id: "stretch", label: "伸懒腰", icon: "sunny-outline", accent: "#8B5CF6" },
  { id: "wave", label: "打招呼", icon: "hand-left-outline", accent: "#38BDF8" },
];

/** 本地动作口令：无 Key 时零延迟直接播 */
export const LOCAL_ACTIONS: { re: RegExp; action: PetActionKind; reply: string }[] = [
  { re: /转(个)?圈|旋转|转一转|spin/i, action: "spin", reply: "看好啦，转圈圈～" },
  {
    re: /跳舞|扭一扭|扭两下|来一段|dance/i,
    action: "dance",
    reply: "嘿嘿，今天换一支新舞跳给你看！",
  },
  { re: /奶茶|喝水|喝点|珍珠|下午茶|boba/i, action: "drink", reply: "耶！海盐珍珠奶茶最棒啦～" },
  { re: /吃|饭|团子|饿|零食/, action: "eat", reply: "团子我可不客气啦！" },
  {
    re: /学习|写作业|陪你(写|学)|一起学/,
    action: "study",
    reply: "好，我拿小本本陪你一起记笔记～",
  },
  { re: /睡|困|晚安|休息/, action: "sleep", reply: "那我抱上小鲸鱼枕眯一会儿…" },
  { re: /蹦|跳一下|跳跳/, action: "jump", reply: "嘿咻！" },
  { re: /打招呼|招手|^hi$|^hello$/i, action: "wave", reply: "{{user}}～我在这儿呢" },
  { re: /比心|爱心|喜欢你|爱你|么么/, action: "heart", reply: "biu～大肥鱼把心心送给{{user}}！" },
  { re: /生气|气鼓鼓|跺脚|哼|傲娇/, action: "pout", reply: "哼！再欺负我我就跺脚啦！" },
  { re: /尾巴|摸尾巴|玩尾巴/, action: "play_tail", reply: "我的大尾巴是不是超可爱～" },
  { re: /伸懒腰|累了|活动一下|腰酸/, action: "stretch", reply: "站起来一起伸个懒腰放松一下吧！" },
  { re: /摸摸|摸头|蹭蹭|贴贴|抱抱/, action: "cuddle", reply: "嘿嘿…再蹭一小会儿～" },
];

export const SCHEDULE_TYPES = new Set([
  "add",
  "remove",
  "update",
  "create_schedule",
  "merge_schedule",
  "add_task",
  "undo_schedule_change",
]);

export const isScheduleAction = (a: AssistantAction): a is ScheduleAction =>
  SCHEDULE_TYPES.has(a.type);

export const isWhaleAction = (a: AssistantAction): a is WhaleAction =>
  !SCHEDULE_TYPES.has(a.type);

export const rand = () => Math.random();
export const randBetween = (min: number, max: number) =>
  min + Math.random() * (max - min);
export const nowMs = () => Date.now();
export const clampNumber = (v: number, min: number, max: number) =>
  Math.min(Math.max(v, min), max);

/** 将 #RRGGBB 强调色转为带透明度的 rgba 玻璃填充或描边 */
export function tintHex(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return `rgba(56,189,248,${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return `rgba(56,189,248,${alpha})`;
  }
  return `rgba(${r},${g},${b},${alpha})`;
}

export const petMsg = (role: PetMsg["role"], text: string): PetMsg => ({
  id: uid(),
  role,
  content: role === "assistant" ? renderPersonaText(text, useWhalePersona.getState().persona) : text,
  timestamp: Date.now(),
});

/**
 * 清洗并柔化桌宠对话中的括号前缀：
 * 1. 彻底剔除生硬冗余的系统碰撞前缀（如 "(刚才撞到了屏幕下边框)"），兼容已持久化旧消息；
 * 2. 将温和神态描写（如 "（尾巴晃了晃）"）提炼为轻盈微标签，不再硬塞进正文。
 */
export function parsePetBubbleText(raw: string): { stageNote: string | null; body: string } {
  const trimmed = raw.trim();
  const withoutBump = trimmed.replace(/^[（(]\s*刚才撞到了屏幕[^）)]*[）)]\s*/u, "");
  const stageMatch = withoutBump.match(/^[（(]([^）)]{1,18})[）)]\s*(.+)$/su);
  if (stageMatch) {
    return {
      stageNote: stageMatch[1].trim(),
      body: stageMatch[2].trim(),
    };
  }
  return {
    stageNote: null,
    body: withoutBump || trimmed,
  };
}

/** 气泡太长就分页，一页一页说完，避免糊成一大坨 */
export function splitPages(text: string): string[] {
  const clean = text.trim();
  if (clean.length <= 36) return [clean];
  const out: string[] = [];
  for (let i = 0; i < clean.length; i += 32) out.push(clean.slice(i, i + 32));
  return out;
}

export function careHint(care: WhaleCare): string {
  const lines = [
    `饱食度 ${Math.round(care.fullness)}/100`,
    `心情 ${Math.round(care.mood)}/100`,
    `好感 ${Math.round(care.bond)}/100`,
  ];
  if (care.fullness < 25) lines.push("她现在很饿，说话会没力气");
  if (care.mood < 30) lines.push("她有点委屈，因为很久没人陪了");
  return lines.join("，");
}

export function computeSheetMetrics(params: {
  height: number;
  insetTop: number;
  insetBottom: number;
  petHeight: number;
}): SheetMetrics {
  const { height, insetTop, insetBottom, petHeight } = params;
  const safeBottom = Math.max(insetBottom, 8);
  const maxAllowedExpanded = Math.max(360, height - insetTop - petHeight - 34);
  const compactMin = Math.min(346 + safeBottom, Math.max(300, maxAllowedExpanded - 72));
  const compactMax = Math.min(372 + safeBottom, Math.max(300, maxAllowedExpanded - 72));
  const compactH = clampNumber(
    Math.round(height * 0.4) + safeBottom,
    Math.min(compactMin, compactMax),
    compactMax,
  );
  let expandedH = clampNumber(
    Math.round(height * 0.65),
    Math.min(456, maxAllowedExpanded),
    maxAllowedExpanded,
  );
  if (maxAllowedExpanded >= compactH + 72 && expandedH < compactH + 72) {
    expandedH = compactH + 72;
  }
  return { compactH, expandedH };
}

export const whalePetStyles = StyleSheet.create({
  snackPill: {
    position: "absolute",
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "rgba(255,255,255,0.96)",
    borderWidth: 1.5,
    borderColor: "#38BDF8",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 28,
    boxShadow: [
      { offsetX: 0, offsetY: 3, blurRadius: 8, color: "rgba(56,189,248,0.28)" },
    ],
  },
  snackEmoji: {
    fontSize: 13.5,
  },
  petContainer: {
    position: "absolute",
    left: 0,
    top: 0,
    zIndex: 27,
  },
  needBadge: {
    position: "absolute",
    top: -6,
    right: 0,
    width: 19,
    height: 19,
    borderRadius: 9.5,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.78)",
    zIndex: 4,
  },
  floatingBubble: {
    position: "absolute",
    width: 204,
    borderRadius: 16,
    borderCurve: "continuous",
    overflow: "hidden",
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderWidth: 1,
    zIndex: 7,
  },
  floatingBubbleText: {
    fontSize: 11,
    lineHeight: 16.5,
  },
  petShadow: {
    position: "absolute",
    bottom: 2,
    height: 6,
    borderRadius: 99,
    backgroundColor: "rgba(0,0,0,0.8)",
  },
  scrim: {
    zIndex: 25,
  },
  sheetOuter: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 30,
  },
  sheetCard: {
    flex: 1,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    borderCurve: "continuous",
    overflow: "hidden",
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderBottomWidth: 0,
  },
  grabberZone: {
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 9,
    paddingBottom: 7,
  },
  grabberPill: {
    width: 38,
    height: 4.5,
    borderRadius: 999,
  },
  pullHintPill: {
    marginTop: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderWidth: 1,
  },
  pullHintText: {
    fontSize: 10.5,
    fontWeight: "700",
    includeFontPadding: false,
  },
  expandChatBar: {
    marginTop: 7,
    marginHorizontal: 12,
    height: 28,
    borderRadius: 12,
    borderCurve: "continuous",
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingHorizontal: 10,
  },
  expandChatBarText: {
    fontSize: 11,
    fontWeight: "600",
    includeFontPadding: false,
  },
  quickStripScroll: {
    marginTop: 6,
    flexGrow: 0,
    flexShrink: 0,
  },
  quickStripContent: {
    paddingHorizontal: 12,
    gap: 6,
    alignItems: "center",
  },
  quickStripPill: {
    height: 30,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
  },
  avatarFrame: {
    width: 40,
    height: 40,
    borderRadius: 15,
    borderCurve: "continuous",
    marginRight: 9,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderWidth: 1.2,
  },
  headerInfo: {
    flex: 1,
    minWidth: 0,
    marginRight: 8,
  },
  headerName: {
    fontSize: 14.5,
    fontWeight: "800",
  },
  moodRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4.5,
    marginTop: 2.5,
  },
  moodDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  moodLabel: {
    fontSize: 10.5,
    fontWeight: "600",
  },
  headerControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexShrink: 0,
  },
  desktopPill: {
    height: 30,
    paddingHorizontal: 10,
    borderRadius: 15,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderWidth: 1,
  },
  desktopPillText: {
    fontSize: 10.5,
    fontWeight: "700",
    includeFontPadding: false,
  },
  roundIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  careRow: {
    flexDirection: "row",
    gap: 7,
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  careCard: {
    flex: 1,
    minWidth: 0,
    borderRadius: 12,
    borderCurve: "continuous",
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderWidth: 1,
  },
  careCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  careLabelGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    minWidth: 0,
  },
  careLabel: {
    fontSize: 9.5,
    fontWeight: "600",
    includeFontPadding: false,
  },
  careValue: {
    fontSize: 10,
    fontWeight: "800",
    includeFontPadding: false,
  },
  careTrack: {
    height: 4,
    borderRadius: 99,
    overflow: "hidden",
  },
  careFill: {
    height: "100%",
    borderRadius: 99,
  },
  chatListFrame: {
    marginTop: 8,
    marginHorizontal: 12,
    borderRadius: 18,
    borderCurve: "continuous",
    borderWidth: 1,
    paddingVertical: 3,
    overflow: "hidden",
  },
  chatListContent: {
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  chatEdgeFadeTop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 8,
    zIndex: 2,
  },
  chatEdgeFadeBottom: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: 8,
    zIndex: 2,
  },
  emptyBox: {
    alignItems: "center",
    paddingVertical: 18,
  },
  emptyText: {
    fontSize: 11,
    fontWeight: "600",
  },
  busyWrap: {
    alignItems: "flex-start",
    paddingBottom: 4,
  },
  busyPill: {
    borderRadius: 14,
    borderBottomLeftRadius: 4,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderWidth: 1,
  },
  busyText: {
    fontSize: 10.5,
    fontWeight: "600",
  },
  quickGrid: {
    paddingHorizontal: 12,
    paddingTop: 7,
    gap: 5,
    flexShrink: 0,
  },
  quickGridRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  quickPill: {
    flex: 1,
    minWidth: 0,
    height: 30,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4.5,
    borderRadius: 12,
    borderCurve: "continuous",
    borderWidth: 1,
    paddingHorizontal: 6,
  },
  quickPillText: {
    flexShrink: 1,
    fontSize: 10.5,
    fontWeight: "700",
    includeFontPadding: false,
  },
  utilityRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 1,
    flexShrink: 0,
  },
  utilityHintWrap: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 4.5,
  },
  utilityHintText: {
    flex: 1,
    minWidth: 0,
    fontSize: 10.5,
    fontWeight: "600",
    includeFontPadding: false,
  },
  dismissPill: {
    flexShrink: 0,
    height: 28,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
  },
  dismissPillText: {
    fontSize: 10.5,
    fontWeight: "700",
    includeFontPadding: false,
  },
});
