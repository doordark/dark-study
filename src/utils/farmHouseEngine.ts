import {
  HOUSE_FURNITURE,
  HOUSE_PLAYER_START,
  zoneForHousePoint,
  type HousePoint,
  type HouseSleepBedMeta,
  type HouseZoneId,
  type YujieClutterId,
} from '@/constants/farmHouseMap';
import { RESIDENT_IDS, type ResidentId } from './farmLife';
import { planHouseRoute, reserveHouseSeat, safeHousePoint } from './farmHouseNavigation';
import { TV_CHANNELS, type FarmHouseState, type TVChannelId } from './farmHouseState';
import type { IndoorActorAction, ResidentWorldPresence } from './farmWorldPresence';

export interface HouseMotion {
  id: number;
  from: HousePoint;
  points: HousePoint[];
  startedAt: number;
  speed: number;
}

export interface HousePlayerModel {
  position: HousePoint;
  zone: HouseZoneId;
  motion: HouseMotion | null;
  face: 1 | -1;
  action: IndoorActorAction;
  pendingTargetId?: string;
}

export interface HouseActorModel {
  id: ResidentId;
  visible: boolean;
  position: HousePoint;
  zone: HouseZoneId;
  motion: HouseMotion | null;
  face: 1 | -1;
  action: IndoorActorAction;
  targetAction: IndoorActorAction;
  sleeping: boolean;
  bubble: {
    text: string;
    until: number;
    kind: 'speech' | 'thought';
  } | null;
  destination: HousePoint | null;
}

export type HouseEngineEvent =
  | { type: 'clutter_picked'; itemId: YujieClutterId; at: number; allDone: boolean }
  | { type: 'player_arrived'; targetId?: string; position: HousePoint; at: number };

export interface HouseEngineSnapshot {
  player: HousePlayerModel;
  actors: HouseActorModel[];
}

const HOUSE_WALK_SPEED = 42;
const PLAYER_WALK_SPEED = 52;
const distance = (a: HousePoint, b: HousePoint) => Math.hypot(a.x - b.x, a.y - b.y);

function motionAt(m: HouseMotion, at: number): { position: HousePoint; done: boolean } {
  let remaining = (Math.max(0, at - m.startedAt) / 1000) * m.speed;
  let prev = m.from;
  for (const pt of m.points) {
    const len = distance(prev, pt);
    if (len > 0.01 && remaining < len) {
      return {
        position: {
          x: prev.x + ((pt.x - prev.x) * remaining) / len,
          y: prev.y + ((pt.y - prev.y) * remaining) / len,
        },
        done: false,
      };
    }
    remaining -= len;
    prev = pt;
  }
  return { position: { ...prev }, done: true };
}

function bedSleepCenter(id: ResidentId): HousePoint | null {
  if (id === 'door' || id === 'gu') {
    const slot = HOUSE_FURNITURE.beds.master.sleepSlots[id];
    return slot ? { x: slot.x + slot.w / 2, y: slot.y + slot.h / 2 } : null;
  }
  if (id === 'xiaoba' || id === 'yujie' || id === 'weigang') {
    const bed: HouseSleepBedMeta = HOUSE_FURNITURE.beds[id];
    const slot = bed.sleepSlots[id];
    return slot ? { x: slot.x + slot.w / 2, y: slot.y + slot.h / 2 } : null;
  }
  return null;
}

function bedApproachSpot(id: ResidentId): HousePoint {
  if (id === 'door' || id === 'gu') return HOUSE_FURNITURE.beds.master.approach;
  if (id === 'xiaoba' || id === 'yujie' || id === 'weigang') {
    return HOUSE_FURNITURE.beds[id].approach;
  }
  return HOUSE_FURNITURE.frontDoor.approach;
}

/** 多房间小屋 500ms 室内模拟引擎：驱动玩家点按走动、NPC 跨房间导航就座与玉洁依次拾取衣物动画。 */
export class FarmHouseEngine {
  player: HousePlayerModel;
  actors: Record<ResidentId, HouseActorModel>;
  private seq = 0;
  private events: HouseEngineEvent[] = [];
  private tidyQueue: YujieClutterId[] = [];
  private tidyActiveItem: YujieClutterId | null = null;
  private tidyPhase: 'idle' | 'walking' | 'picking' = 'idle';
  private tidyPickUntil = 0;

  constructor(at: number, initialPresence?: Record<ResidentId, ResidentWorldPresence>) {
    this.player = {
      position: { ...HOUSE_PLAYER_START },
      zone: zoneForHousePoint(HOUSE_PLAYER_START),
      motion: null,
      face: 1,
      action: 'idle',
    };

    const occupiedSeats: HousePoint[] = [];
    this.actors = Object.fromEntries(
      RESIDENT_IDS.map(id => {
        const p = initialPresence?.[id];
        const visible = p?.location === 'indoor';
        const action: IndoorActorAction = p?.indoorAction ?? 'idle';
        let pos: HousePoint = { ...HOUSE_FURNITURE.frontDoor.approach };
        if (visible) {
          pos = this.resolveTargetSpot(id, action, occupiedSeats, pos);
          occupiedSeats.push(pos);
        }
        return [
          id,
          {
            id,
            visible,
            position: pos,
            zone: zoneForHousePoint(pos),
            motion: null,
            face: 1,
            action: visible ? action : 'idle',
            targetAction: action,
            sleeping: visible && action === 'sleep_bed',
            bubble: null,
            destination: null,
          } satisfies HouseActorModel,
        ];
      }),
    ) as Record<ResidentId, HouseActorModel>;
  }

  drainEvents(): HouseEngineEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  snapshot(): HouseEngineSnapshot {
    return {
      player: { ...this.player, position: { ...this.player.position } },
      actors: RESIDENT_IDS.map(id => ({
        ...this.actors[id],
        position: { ...this.actors[id].position },
        bubble: this.actors[id].bubble ? { ...this.actors[id].bubble! } : null,
      })),
    };
  }

  walkPlayerTo(target: HousePoint, at: number, targetId?: string) {
    const safeTarget = safeHousePoint(target);
    this.player.action = 'walk';
    this.player.pendingTargetId = targetId;
    const points = planHouseRoute(this.player.position, safeTarget);
    if (!points.length) {
      this.player.motion = null;
      this.player.action = 'idle';
      this.events.push({
        type: 'player_arrived',
        targetId,
        position: { ...this.player.position },
        at,
      });
      this.player.pendingTargetId = undefined;
      return;
    }
    this.player.face = points[0].x >= this.player.position.x ? 1 : -1;
    this.player.motion = {
      id: ++this.seq,
      from: { ...this.player.position },
      points,
      startedAt: at,
      speed: PLAYER_WALK_SPEED,
    };
  }

  setPlayerAction(action: IndoorActorAction, face?: 1 | -1) {
    this.player.action = action;
    if (face) this.player.face = face;
  }

  /** 启动玉洁按序走过去把地上剩余衣物一件件拾起（每拾起一件触发 clutter_picked）。 */
  startYujieTidy(remainingItems: readonly YujieClutterId[], at: number): boolean {
    if (!remainingItems.length) return false;
    const yujie = this.actors.yujie;
    if (!yujie.visible) {
      yujie.visible = true;
      yujie.position = { ...HOUSE_FURNITURE.frontDoor.approach };
      yujie.zone = zoneForHousePoint(yujie.position);
    }
    if (yujie.sleeping) {
      yujie.sleeping = false;
      yujie.position = { ...HOUSE_FURNITURE.beds.yujie.approach };
    }
    this.tidyQueue = [...remainingItems];
    this.tidyActiveItem = null;
    this.tidyPhase = 'idle';
    this.advanceYujieTidy(at);
    return true;
  }

  notifyTvChannelChanged(channel: TVChannelId, on: boolean, at: number) {
    const meta = TV_CHANNELS[channel];
    for (const id of RESIDENT_IDS) {
      const actor = this.actors[id];
      if (!actor.visible || actor.sleeping || actor.zone !== 'living') continue;
      if (!on) {
        actor.bubble = { text: '咦，关电视准备歇啦？', until: at + 3800, kind: 'speech' };
        continue;
      }
      const reaction = meta.reactions[id];
      if (reaction) {
        actor.bubble = { text: reaction, until: at + 4400, kind: 'speech' };
      }
    }
  }

  private advanceYujieTidy(at: number) {
    const yujie = this.actors.yujie;
    const nextItem = this.tidyQueue.shift() ?? null;
    if (!nextItem) {
      this.tidyActiveItem = null;
      this.tidyPhase = 'idle';
      yujie.targetAction = 'listen_music';
      yujie.action = 'idle';
      yujie.bubble = { text: '搞定！房间地板亮堂堂的，本校草还是挺利索吧！', until: at + 4500, kind: 'speech' };
      return;
    }
    this.tidyActiveItem = nextItem;
    this.tidyPhase = 'walking';
    const slot = HOUSE_FURNITURE.yujieClutterSlots[nextItem];
    if (yujie.sleeping) {
      yujie.sleeping = false;
      yujie.position = { ...HOUSE_FURNITURE.beds.yujie.approach };
    }
    this.moveActorTo(yujie, slot.approach, 'tidy_clothes', at);
    if (!yujie.motion) {
      this.tidyPhase = 'picking';
      this.tidyPickUntil = at + 1150;
      yujie.action = 'tidy_clothes';
      yujie.bubble = { text: `捡起${slot.label}…`, until: at + 1800, kind: 'thought' };
    }
  }

  private resolveTargetSpot(
    id: ResidentId,
    action: IndoorActorAction,
    occupied: readonly HousePoint[],
    currentPos: HousePoint,
  ): HousePoint {
    if (action === 'sleep_bed') {
      return bedSleepCenter(id) ?? bedApproachSpot(id);
    }
    if (action === 'chicken_nap' || id === 'chicken') {
      return { ...HOUSE_FURNITURE.chickenMat.spot };
    }
    if (action === 'eat_meal') {
      return reserveHouseSeat(HOUSE_FURNITURE.dining.seats, occupied, currentPos, 14) ?? HOUSE_FURNITURE.dining.approach;
    }
    if (action === 'sit_tv') {
      return reserveHouseSeat(HOUSE_FURNITURE.tv.seats, occupied, currentPos, 14) ?? HOUSE_FURNITURE.tv.approach;
    }
    if (action === 'cook_stove') {
      return { ...HOUSE_FURNITURE.dining.stoveApproach };
    }
    if (action === 'work_pc' || action === 'tea_break') {
      return { ...HOUSE_FURNITURE.masterPc.approach };
    }
    if (action === 'draw_map') {
      return { ...HOUSE_FURNITURE.xiaobaDesk.approach };
    }
    if (action === 'listen_music') {
      return { ...HOUSE_FURNITURE.yujieDesk.approach };
    }
    if (action === 'gear_fish') {
      return { ...HOUSE_FURNITURE.weigangCorner.approach };
    }
    return { ...HOUSE_FURNITURE.frontDoor.approach };
  }

  private moveActorTo(
    actor: HouseActorModel,
    walkTarget: HousePoint,
    targetAction: IndoorActorAction,
    at: number,
  ) {
    const safeTarget = safeHousePoint(walkTarget);
    actor.targetAction = targetAction;
    actor.destination = safeTarget;
    if (distance(actor.position, safeTarget) <= 3) {
      actor.motion = null;
      actor.position = safeTarget;
      actor.zone = zoneForHousePoint(safeTarget);
      actor.action = targetAction;
      return;
    }
    const startFrom = actor.sleeping ? bedApproachSpot(actor.id) : actor.position;
    if (actor.sleeping) {
      actor.sleeping = false;
      actor.position = { ...startFrom };
    }
    const points = planHouseRoute(startFrom, safeTarget);
    if (!points.length) {
      actor.motion = null;
      actor.action = targetAction;
      return;
    }
    actor.action = 'walk';
    actor.face = points[0].x >= actor.position.x ? 1 : -1;
    actor.motion = {
      id: ++this.seq,
      from: { ...actor.position },
      points,
      startedAt: at,
      speed: actor.id === 'chicken' ? 30 : HOUSE_WALK_SPEED,
    };
  }

  tick(
    at: number,
    context: {
      worldPresence: Record<ResidentId, ResidentWorldPresence>;
      houseState?: FarmHouseState;
      reducedMotion?: boolean;
    },
  ) {
    const { worldPresence, reducedMotion = false } = context;

    // 1. 推进玩家寻路移动
    if (this.player.motion) {
      const step = reducedMotion
        ? { position: this.player.motion.points[this.player.motion.points.length - 1], done: true }
        : motionAt(this.player.motion, at);
      this.player.position = step.position;
      this.player.zone = zoneForHousePoint(step.position);
      if (step.done) {
        this.player.motion = null;
        this.player.action = 'idle';
        const targetId = this.player.pendingTargetId;
        this.player.pendingTargetId = undefined;
        this.events.push({
          type: 'player_arrived',
          targetId,
          position: { ...this.player.position },
          at,
        });
      }
    }

    // 2. 推进玉洁依次捡衣物状态机
    if (this.tidyPhase === 'picking' && at >= this.tidyPickUntil && this.tidyActiveItem) {
      const picked = this.tidyActiveItem;
      this.events.push({
        type: 'clutter_picked',
        itemId: picked,
        at,
        allDone: this.tidyQueue.length === 0,
      });
      this.advanceYujieTidy(at);
    }

    // 3. 推进各位屋内居民移动与目标对齐
    const occupiedSeats: HousePoint[] = [];
    for (const id of RESIDENT_IDS) {
      const actor = this.actors[id];
      if (actor.bubble && actor.bubble.until <= at) actor.bubble = null;
      if (actor.visible && actor.destination && !actor.sleeping) {
        occupiedSeats.push(actor.destination);
      }
    }

    for (const id of RESIDENT_IDS) {
      const actor = this.actors[id];
      const presence = worldPresence[id];
      const isTidyingYujie = id === 'yujie' && this.tidyPhase !== 'idle';

      if (!presence || (presence.location !== 'indoor' && !isTidyingYujie)) {
        actor.visible = false;
        actor.motion = null;
        actor.sleeping = false;
        actor.action = 'idle';
        actor.destination = null;
        actor.position = { ...HOUSE_FURNITURE.frontDoor.approach };
        actor.zone = zoneForHousePoint(actor.position);
        continue;
      }

      if (!actor.visible) {
        actor.visible = true;
        actor.position = { ...HOUSE_FURNITURE.frontDoor.approach };
        actor.zone = zoneForHousePoint(actor.position);
      }

      // 推进当前步行
      if (actor.motion) {
        const step = reducedMotion
          ? { position: actor.motion.points[actor.motion.points.length - 1], done: true }
          : motionAt(actor.motion, at);
        actor.position = step.position;
        actor.zone = zoneForHousePoint(step.position);
        if (step.done) {
          actor.motion = null;
          actor.destination = null;
          if (isTidyingYujie && this.tidyPhase === 'walking' && this.tidyActiveItem) {
            this.tidyPhase = 'picking';
            this.tidyPickUntil = at + 1150;
            actor.action = 'tidy_clothes';
            const slot = HOUSE_FURNITURE.yujieClutterSlots[this.tidyActiveItem];
            actor.bubble = { text: `收好${slot.label}！`, until: at + 1600, kind: 'thought' };
          } else if (actor.targetAction === 'sleep_bed') {
            const center = bedSleepCenter(id);
            if (center) actor.position = center;
            actor.sleeping = true;
            actor.action = 'sleep_bed';
          } else {
            actor.action = actor.targetAction;
          }
        }
        continue;
      }

      if (isTidyingYujie) continue;

      const desiredAction: IndoorActorAction = presence.indoorAction ?? 'idle';
      if (actor.targetAction !== desiredAction || actor.action !== desiredAction) {
        if (desiredAction === 'sleep_bed') {
          const walkTo = bedApproachSpot(id);
          if (distance(actor.position, walkTo) <= 4 || actor.sleeping) {
            const center = bedSleepCenter(id);
            if (center) actor.position = center;
            actor.targetAction = 'sleep_bed';
            actor.action = 'sleep_bed';
            actor.sleeping = true;
            actor.zone = zoneForHousePoint(actor.position);
          } else {
            this.moveActorTo(actor, walkTo, 'sleep_bed', at);
          }
          continue;
        }

        const targetSpot = this.resolveTargetSpot(id, desiredAction, occupiedSeats, actor.position);
        occupiedSeats.push(targetSpot);
        this.moveActorTo(actor, targetSpot, desiredAction, at);
      }
    }
  }
}
