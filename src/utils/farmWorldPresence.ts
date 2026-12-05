import type { WaypointId } from '@/constants/farmMap';
import type { HouseZoneId } from '@/constants/farmHouseMap';
import { RESIDENT_IDS, RESIDENTS, type ResidentId } from './farmLife';
import {
  computeSleepingResidents,
  roomForResident,
  type IndoorSleeperId,
  type NightSoloEvent,
} from './farmSleep';
import { isYardFeastActive, TV_CHANNELS, type FarmHouseState } from './farmHouseState';
import type { FarmPeriod, FarmWeather } from './farmTown';

export type IndoorActorAction =
  | 'idle'
  | 'walk'
  | 'sit_tv'
  | 'eat_meal'
  | 'work_pc'
  | 'tea_break'
  | 'cook_stove'
  | 'draw_map'
  | 'listen_music'
  | 'tidy_clothes'
  | 'gear_fish'
  | 'sleep_bed'
  | 'chicken_nap';

export type WorldPresenceReason =
  | 'night_sleep'
  | 'night_solo'
  | 'active_event'
  | 'yard_feast'
  | 'busy'
  | 'woken'
  | 'meal'
  | 'rain_shelter'
  | 'routine';

export interface ResidentWorldPresence {
  residentId: ResidentId;
  /** 严格单源位置真值：同一时刻只允许处于 outdoor 或 indoor 之一 */
  location: 'outdoor' | 'indoor';
  outdoorWaypoint?: WaypointId;
  houseZone?: HouseZoneId;
  indoorAction?: IndoorActorAction;
  /** 仅当 location === 'indoor' 且 indoorAction === 'sleep_bed' 时为 true */
  sleeping: boolean;
  reason: WorldPresenceReason;
  activityLabel: string;
}

export interface MealWindowInfo {
  active: boolean;
  prepForGu: boolean;
  kind: 'breakfast' | 'lunch' | 'dinner' | null;
  windowKey: string;
  label: string;
}

/** 判定当前时刻是否处于三餐时段（07:30-08:30、12:00-13:00、18:00-19:30）或顾提前 15 分钟备餐时段。 */
export function resolveMealWindow(hour: number, minute: number, day: number): MealWindowInfo {
  const h = Math.max(0, Math.min(23, Math.floor(hour)));
  const m = Math.max(0, Math.min(59, Math.floor(minute)));
  const mins = h * 60 + m;

  if (mins >= 7 * 60 + 30 && mins < 8 * 60 + 30) {
    return { active: true, prepForGu: false, kind: 'breakfast', windowKey: `d${day}#breakfast`, label: '早饭' };
  }
  if (mins >= 7 * 60 + 15 && mins < 7 * 60 + 30) {
    return { active: false, prepForGu: true, kind: 'breakfast', windowKey: `d${day}#breakfast`, label: '早饭' };
  }
  if (mins >= 12 * 60 && mins < 13 * 60) {
    return { active: true, prepForGu: false, kind: 'lunch', windowKey: `d${day}#lunch`, label: '午饭' };
  }
  if (mins >= 11 * 60 + 45 && mins < 12 * 60) {
    return { active: false, prepForGu: true, kind: 'lunch', windowKey: `d${day}#lunch`, label: '午饭' };
  }
  if (mins >= 18 * 60 && mins < 19 * 60 + 30) {
    return { active: true, prepForGu: false, kind: 'dinner', windowKey: `d${day}#dinner`, label: '晚饭' };
  }
  if (mins >= 17 * 60 + 45 && mins < 18 * 60) {
    return { active: false, prepForGu: true, kind: 'dinner', windowKey: `d${day}#dinner`, label: '晚饭' };
  }
  return { active: false, prepForGu: false, kind: null, windowKey: '', label: '' };
}

export interface ComputeWorldPresenceOptions {
  now: number;
  day: number;
  hour: number;
  minute?: number;
  period: FarmPeriod;
  weather: FarmWeather;
  rainbow: boolean;
  night: boolean;
  wokenIds?: readonly ResidentId[];
  activeEventParticipants?: readonly ResidentId[];
  activeEventHotspot?: WaypointId;
  activeEventTitle?: string;
  yardFeastActive?: boolean;
  busyResidentIds?: readonly ResidentId[];
  houseState?: FarmHouseState;
  soloEventOverride?: NightSoloEvent | null;
}

const DEFAULT_OUTDOOR_WAYPOINT: Record<ResidentId, Record<FarmPeriod, WaypointId>> = {
  door: { morning: 'houseDoor', noon: 'pondBench', evening: 'farmLeft', night: 'houseDoor' },
  gu: { morning: 'farmCenter', noon: 'houseDoor', evening: 'plaza', night: 'houseDoor' },
  xiaoba: { morning: 'plaza', noon: 'pondBench', evening: 'farmLeft', night: 'houseDoor' },
  yujie: { morning: 'marketDoor', noon: 'plaza', evening: 'pond', night: 'houseDoor' },
  weigang: { morning: 'pond', noon: 'pondBench', evening: 'pondWest', night: 'houseDoor' },
  chicken: { morning: 'coop', noon: 'farmRight', evening: 'plaza', night: 'coop' },
};

function indoorSpecialtyFor(
  id: Exclude<ResidentId, 'chicken'>,
  slot20: number,
  tvOn: boolean,
): { houseZone: HouseZoneId; indoorAction: IndoorActorAction; label: string } {
  const watchTv = tvOn && (slot20 + id.length) % 2 === 0;
  if (watchTv) {
    return { houseZone: 'living', indoorAction: 'sit_tv', label: '在客厅沙发上看电视' };
  }
  switch (id) {
    case 'door':
      return slot20 % 2 === 0
        ? { houseZone: 'master', indoorAction: 'work_pc', label: '在主卧电脑桌前写点东西' }
        : { houseZone: 'master', indoorAction: 'tea_break', label: '在主卧歇口气喝热茶' };
    case 'gu':
      return { houseZone: 'dining', indoorAction: 'cook_stove', label: '在灶台旁慢慢煲热汤' };
    case 'xiaoba':
      return { houseZone: 'xiaoba', indoorAction: 'draw_map', label: '在房间桌边画农场草图' };
    case 'yujie':
      return { houseZone: 'yujie', indoorAction: 'listen_music', label: '在房里戴耳机听歌哼曲' };
    case 'weigang':
      return { houseZone: 'weigang', indoorAction: 'gear_fish', label: '在房里擦鱼竿看小金鱼' };
  }
}

/**
 * 全农场单一世界存在真源（Single Source of Truth）。
 * 保证任何居民在任意时刻严格处于 `'outdoor'` 或 `'indoor'` 之一，绝不内外同时出现分身。
 */
export function computeFarmWorldPresence(
  options: ComputeWorldPresenceOptions,
): Record<ResidentId, ResidentWorldPresence> {
  const {
    now,
    day,
    hour,
    minute = 0,
    period,
    weather,
    rainbow,
    night,
    wokenIds = [],
    activeEventParticipants = [],
    activeEventHotspot,
    activeEventTitle,
    busyResidentIds = [],
    houseState,
  } = options;

  const yardFeastActive = options.yardFeastActive ?? isYardFeastActive(houseState, now);
  const meal = resolveMealWindow(hour, minute, day);
  const tvOn = houseState?.tv.on !== false;
  const slot20 = Math.floor((Math.max(0, hour) * 60 + Math.max(0, minute)) / 20);

  const sleepResult = computeSleepingResidents({
    night,
    day,
    wokenIds,
    weather,
    hour,
    minute,
    activeEventParticipants,
    yardFeastActive,
    busyResidentIds,
  });
  const sleepingSet = new Set<ResidentId>(sleepResult.sleeping);
  const soloEvent = options.soloEventOverride !== undefined ? options.soloEventOverride : sleepResult.soloEvent;
  const activeEventSet = new Set<ResidentId>(activeEventParticipants);
  const busySet = new Set<ResidentId>(busyResidentIds);
  const wokenSet = new Set<ResidentId>(wokenIds);

  const out = {} as Record<ResidentId, ResidentWorldPresence>;

  for (let idx = 0; idx < RESIDENT_IDS.length; idx++) {
    const id = RESIDENT_IDS[idx];

    // 1. 活跃奇遇事件参与者：强制户外在场，绝不入睡或进屋
    if (activeEventSet.has(id)) {
      out[id] = {
        residentId: id,
        location: 'outdoor',
        outdoorWaypoint: activeEventHotspot ?? 'plaza',
        sleeping: false,
        reason: 'active_event',
        activityLabel: activeEventTitle ? `正在参与「${activeEventTitle}」` : '在院子里参与随机奇遇',
      };
      continue;
    }

    // 2. 当前正与玩家聊天或执行玩家指令：保持户外可见
    if (busySet.has(id)) {
      out[id] = {
        residentId: id,
        location: 'outdoor',
        outdoorWaypoint: DEFAULT_OUTDOOR_WAYPOINT[id][period],
        sleeping: false,
        reason: 'busy',
        activityLabel: '正在院子里忙活或聊天',
      };
      continue;
    }

    // 3. 院子聚餐激活：全员移步广场户外聚餐
    if (yardFeastActive) {
      out[id] = {
        residentId: id,
        location: 'outdoor',
        outdoorWaypoint: 'plaza',
        sleeping: false,
        reason: 'yard_feast',
        activityLabel: id === 'chicken' ? '在广场餐桌旁捡玉米粒吃' : '在院子广场热闹聚餐中',
      };
      continue;
    }

    // 4. 三餐时段（07:30-08:30、12:00-13:00、18:00-19:30）及顾提前 15 分钟备餐
    if (meal.active || (meal.prepForGu && id === 'gu')) {
      if (id === 'chicken') {
        if (weather === 'rain') {
          out[id] = {
            residentId: id,
            location: 'indoor',
            houseZone: 'entry',
            indoorAction: 'chicken_nap',
            sleeping: false,
            reason: 'rain_shelter',
            activityLabel: '缩在玄关草垫上躲雨打盹',
          };
        } else {
          out[id] = {
            residentId: id,
            location: 'outdoor',
            outdoorWaypoint: 'houseDoor',
            sleeping: false,
            reason: 'meal',
            activityLabel: '蹲在屋门口等家人开饭顺便讨米粒',
          };
        }
        continue;
      }
      if (meal.active) {
        out[id] = {
          residentId: id,
          location: 'indoor',
          houseZone: 'dining',
          indoorAction: 'eat_meal',
          sleeping: false,
          reason: 'meal',
          activityLabel: `在餐桌前围坐吃${meal.label}`,
        };
        continue;
      }
      // meal.prepForGu && id === 'gu'
      out[id] = {
        residentId: id,
        location: 'indoor',
        houseZone: 'dining',
        indoorAction: 'cook_stove',
        sleeping: false,
        reason: 'meal',
        activityLabel: `在灶台边准备全家${meal.label}`,
      };
      continue;
    }

    // 5. 夜晚作息逻辑
    if (night) {
      if (id === 'chicken') {
        if (weather === 'rain') {
          out[id] = {
            residentId: id,
            location: 'indoor',
            houseZone: 'entry',
            indoorAction: 'chicken_nap',
            sleeping: false,
            reason: 'rain_shelter',
            activityLabel: '雨夜卷在玄关草垫上眯觉',
          };
        } else {
          out[id] = {
            residentId: id,
            location: 'outdoor',
            outdoorWaypoint: 'coop',
            sleeping: false,
            reason: 'night_sleep',
            activityLabel: '在鸡窝稻草里安稳睡觉',
          };
        }
        continue;
      }

      if (soloEvent && soloEvent.resident === id) {
        out[id] = {
          residentId: id,
          location: 'outdoor',
          outdoorWaypoint: soloEvent.waypoint,
          sleeping: false,
          reason: 'night_solo',
          activityLabel: `深夜${soloEvent.badge}`,
        };
        continue;
      }

      if (wokenSet.has(id)) {
        out[id] = {
          residentId: id,
          location: 'outdoor',
          outdoorWaypoint: 'houseDoor',
          sleeping: false,
          reason: 'woken',
          activityLabel: '披着外套在院子透透气',
        };
        continue;
      }

      if (sleepingSet.has(id)) {
        out[id] = {
          residentId: id,
          location: 'indoor',
          houseZone: roomForResident(id as IndoorSleeperId),
          indoorAction: 'sleep_bed',
          sleeping: true,
          reason: 'night_sleep',
          activityLabel: '在房间床铺上熟睡中',
        };
        continue;
      }

      // 19:00-20:29（及 20:30-21:29 未轮到上床者）：若出彩虹则在院看彩虹，否则在屋里休闲
      if (rainbow) {
        out[id] = {
          residentId: id,
          location: 'outdoor',
          outdoorWaypoint: id === 'door' || id === 'weigang' ? 'pondBench' : 'plaza',
          sleeping: false,
          reason: 'routine',
          activityLabel: '在院子里看傍晚彩虹',
        };
      } else {
        const spec = indoorSpecialtyFor(id as Exclude<ResidentId, 'chicken'>, slot20, tvOn);
        out[id] = {
          residentId: id,
          location: 'indoor',
          houseZone: spec.houseZone,
          indoorAction: spec.indoorAction,
          sleeping: false,
          reason: 'routine',
          activityLabel: spec.label,
        };
      }
      continue;
    }

    // 6. 白天彩虹：全员出门看彩虹
    if (rainbow) {
      out[id] = {
        residentId: id,
        location: 'outdoor',
        outdoorWaypoint: id === 'door' || id === 'weigang' ? 'pondBench' : 'plaza',
        sleeping: false,
        reason: 'routine',
        activityLabel: '在院子里看雨后彩虹',
      };
      continue;
    }

    // 7. 白天雨天：door/gu/xiaoba/yujie 进屋避雨，weigang 75% 进屋 / 25% 门廊观鱼，chicken 60% 玄关垫 / 40% 鸡窝
    if (weather === 'rain') {
      if (id === 'chicken') {
        const goIndoor = (day * 19 + slot20) % 5 < 3;
        if (goIndoor) {
          out[id] = {
            residentId: id,
            location: 'indoor',
            houseZone: 'entry',
            indoorAction: 'chicken_nap',
            sleeping: false,
            reason: 'rain_shelter',
            activityLabel: '蜷在玄关编织垫上躲雨打盹',
          };
        } else {
          out[id] = {
            residentId: id,
            location: 'outdoor',
            outdoorWaypoint: 'coop',
            sleeping: false,
            reason: 'rain_shelter',
            activityLabel: '缩回小鸡窝躲雨听雨滴',
          };
        }
        continue;
      }

      if (id === 'weigang') {
        const watchPorch = (day * 37 + slot20) % 4 === 0;
        if (watchPorch) {
          out[id] = {
            residentId: id,
            location: 'outdoor',
            outdoorWaypoint: 'pondBench',
            sleeping: false,
            reason: 'rain_shelter',
            activityLabel: '躲在树荫廊下观察雨天鱼群冒泡',
          };
          continue;
        }
      }

      const spec = indoorSpecialtyFor(id as Exclude<ResidentId, 'chicken'>, slot20, tvOn);
      out[id] = {
        residentId: id,
        location: 'indoor',
        houseZone: spec.houseZone,
        indoorAction: spec.indoorAction,
        sleeping: false,
        reason: 'rain_shelter',
        activityLabel: spec.label,
      };
      continue;
    }

    // 8. 晴朗白天：20 分钟确定性轮换（约 1/3 时段进屋休息或做个人爱好，约 2/3 时段在院子活动）
    if (id === 'chicken') {
      out[id] = {
        residentId: id,
        location: 'outdoor',
        outdoorWaypoint: DEFAULT_OUTDOOR_WAYPOINT.chicken[period],
        sleeping: false,
        reason: 'routine',
        activityLabel: '在院子里晒太阳抓虫子',
      };
      continue;
    }

    const goIndoorSunny = (day * 13 + slot20 + idx * 2) % 3 === 0;
    if (goIndoorSunny) {
      const spec = indoorSpecialtyFor(id as Exclude<ResidentId, 'chicken'>, slot20, tvOn);
      out[id] = {
        residentId: id,
        location: 'indoor',
        houseZone: spec.houseZone,
        indoorAction: spec.indoorAction,
        sleeping: false,
        reason: 'routine',
        activityLabel: spec.label,
      };
    } else {
      out[id] = {
        residentId: id,
        location: 'outdoor',
        outdoorWaypoint: DEFAULT_OUTDOOR_WAYPOINT[id][period],
        sleeping: false,
        reason: 'routine',
        activityLabel: '在院子里散步照料农田',
      };
    }
  }

  return out;
}

export interface WorldPresenceSummary {
  indoorIds: ResidentId[];
  outdoorIds: ResidentId[];
  sleepingIds: IndoorSleeperId[];
  porchBadgeText: string;
}

/** 汇总当前屋内与户外人数及状态摘要，用于农场小屋门口铭牌与 AI 上下文注入。 */
export function summarizeWorldPresence(
  presence: Record<ResidentId, ResidentWorldPresence>,
  houseState?: FarmHouseState,
): WorldPresenceSummary {
  const indoorIds: ResidentId[] = [];
  const outdoorIds: ResidentId[] = [];
  const sleepingIds: IndoorSleeperId[] = [];

  for (const id of RESIDENT_IDS) {
    const p = presence[id];
    if (!p) continue;
    if (p.location === 'indoor') {
      indoorIds.push(id);
      if (p.sleeping && id !== 'chicken') {
        sleepingIds.push(id as IndoorSleeperId);
      }
    } else {
      outdoorIds.push(id);
    }
  }

  let porchBadgeText = '屋内空着';
  if (indoorIds.length > 0) {
    const eatingCount = indoorIds.filter(id => presence[id]?.indoorAction === 'eat_meal').length;
    const tvCount = indoorIds.filter(id => presence[id]?.indoorAction === 'sit_tv').length;
    if (eatingCount >= 2) {
      porchBadgeText = `屋内 ${indoorIds.length} 人 · 围桌吃饭`;
    } else if (sleepingIds.length === indoorIds.length && sleepingIds.length > 0) {
      porchBadgeText = `屋内 ${sleepingIds.length} 人熟睡中`;
    } else if (tvCount >= 2 && houseState?.tv.on !== false) {
      const ch = houseState?.tv.channel ? TV_CHANNELS[houseState.tv.channel].shortLabel : '看电视';
      porchBadgeText = `屋内 ${indoorIds.length} 人 · 客厅看${ch}`;
    } else if (indoorIds.length === 1) {
      const who = RESIDENTS[indoorIds[0]].name;
      porchBadgeText = `屋内 · ${who}`;
    } else {
      porchBadgeText = `屋内 ${indoorIds.length} 人在屋里`;
    }
  }

  return { indoorIds, outdoorIds, sleepingIds, porchBadgeText };
}
