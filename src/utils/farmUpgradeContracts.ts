/**
 * 农场五路并发升级（v15）共享纯类型契约。
 *
 * 约定与红线：
 * 1. 本文件仅包含 TypeScript 类型定义（零运行时代码、零循环依赖），各开发轨道仅允许 `import type`。
 * 2. 所有接入既有存档（ResidentModel / ResidentMemory / FarmFocusStats / FarmTownState）的字段均为可选 `?`，
 *    确保旧存档无损迁移。
 * 3. 所有持久化数组/映射均在注释中标注严格上限，严守 Android SQLite CursorWindow 2MB 单键读取红线。
 */

import type { FarmPoint, WaypointId } from '../constants/farmMap';
import type { ResidentId } from '../constants/farmResidentsMeta';
import type { DecorId } from './farmDecor';
import type { FarmPeriod, FarmWeather } from './farmTown';

/* -------------------------------------------------------------------------- */
/*  Track 1：NPC 自主大脑底盘（Utility AI + 轻量 GOAP + 局部目击感知）          */
/* -------------------------------------------------------------------------- */

/** 居民内部连续驱动值（纯本地计算，0 LLM Token 消耗） */
export interface ResidentDrives {
  /** 精力值 0..100（低精力倾向休息/回屋） */
  energy: number;
  /** 社交欲 0..100（高社交欲倾向主动找同伴聊天或凑热闹） */
  social: number;
  /** 好奇与干活欲 0..100（驱动巡田、钓鱼、个人小项目） */
  curiosity: number;
  /** 情绪惯性 -100..100（负值偏低落/不服气，正值偏开心，避免到点生硬归零） */
  moodMomentum: number;
  /** 最近一次驱动更新时间戳（ms） */
  updatedAt: number;
}

export type UtilityGoalKind =
  | 'rest'
  | 'socialize'
  | 'duty'
  | 'project'
  | 'explore'
  | 'react_event'
  | 'seek_help';

export interface UtilityGoalScore {
  kind: UtilityGoalKind;
  /** 归一化效用分 0..100 */
  score: number;
  /** 简短可读原因（用于心声面板展示，<= 36 字） */
  reason: string;
  targetWaypoint?: WaypointId;
  targetResident?: ResidentId;
}

export type GoapStepStatus = 'done' | 'active' | 'pending' | 'blocked';

export type GoapActionKind =
  | 'walk'
  | 'ask_help'
  | 'wait_peer'
  | 'repair_can'
  | 'fetch_water'
  | 'water_crops'
  | 'harvest_crops'
  | 'fish'
  | 'catch_bugs'
  | 'chat'
  | 'rest'
  | 'project_step';

export interface GoapStep {
  id: string;
  kind: GoapActionKind;
  /** 简短中文步骤说明（<= 24 字） */
  label: string;
  status: GoapStepStatus;
  targetWaypoint?: WaypointId;
  targetResident?: ResidentId;
}

/** 当前正在执行的多步意图链摘要（运行时驻留内存，不写入大体积历史存档；steps <= 6） */
export interface GoapPlanSummary {
  id: string;
  goalLabel: string;
  steps: GoapStep[];
  startedAt: number;
  expiresAt: number;
  interruptedReason?: string;
}

export type WorldPerceptionKind =
  | 'player_water'
  | 'player_harvest'
  | 'player_plant'
  | 'player_gift'
  | 'player_late_night'
  | 'decor_placed'
  | 'vendor_conflict'
  | 'coop_bug_caught'
  | 'weather_shift'
  | 'npc_help'
  | 'npc_conflict'
  | 'focus_completed'
  | 'project_progress';

/** 外部世界向 FarmResidentEngine 广播的目击事件输入 */
export interface WorldPerceptionInput {
  kind: WorldPerceptionKind;
  actorId: ResidentId | 'player' | 'vendor' | 'system';
  targetId?: ResidentId | 'player';
  location: FarmPoint;
  /** 客观陈述（<= 64 字，禁止包含隐私/密钥） */
  summary: string;
  /** 重要度 1..10 */
  importance: number;
  at: number;
  /** 感知半径（逻辑像素，默认由 farmPerception 按事件类型决定） */
  radius?: number;
  /** 可选去重键，防止短时间重复刷屏 */
  dedupeKey?: string;
}

/** 经半径过滤与冷却去重后，归属某位目击居民的记忆事件（每名居民近期缓冲 <= 8 条） */
export interface ResidentPerceptionRecord {
  id: string;
  witness: ResidentId;
  kind: WorldPerceptionKind;
  actorId: WorldPerceptionInput['actorId'];
  targetId?: ResidentId | 'player';
  text: string;
  importance: number;
  at: number;
}

/** 引擎向 UI 层输出的只读心智快照 */
export interface ResidentMindSnapshot {
  residentId: ResidentId;
  mood: string;
  currentActivity: string;
  drives: ResidentDrives;
  topGoal?: UtilityGoalScore;
  activePlan?: GoapPlanSummary;
  /** 最近目击的小事（<= 5 条） */
  recentPerceptions: ResidentPerceptionRecord[];
  /** 来自记忆层的长期信念（<= 6 条） */
  beliefs?: string[];
  /** 来自反思层的当日个人目标 */
  dailyGoal?: DailyPersonalGoal;
}

/* -------------------------------------------------------------------------- */
/*  Track 2：语义主题聚类、层次信念、二维关系张力与睡前批量反思                 */
/* -------------------------------------------------------------------------- */

export type MemoryClusterId =
  | 'late_sleep'
  | 'heavy_study'
  | 'focus_streak'
  | 'farm_care'
  | 'cooking_meal'
  | 'fishing_pond'
  | 'music_singing'
  | 'art_design'
  | 'market_trade'
  | 'weather_mood'
  | 'family_care'
  | 'pet_chicken'
  | 'conflict_apology'
  | 'gift_gratitude'
  | 'festival_gathering';

/** 对既有 PeerImpression 的可选二维关系数值扩展（向后兼容旧存档） */
export interface PeerRelationMetrics {
  /** 亲近度 0..100（默认 55） */
  closeness: number;
  /** 小别扭/拌嘴张力 0..100（默认 10，随和好自然衰减） */
  tension: number;
  /** 最近一次关系变动的简短原因（<= 48 字） */
  lastShiftReason?: string;
  lastShiftAt?: number;
}

/** 睡前反思生成的次日日程偏移槽（每名居民每日 <= 2 条） */
export interface DailyScheduleOverride {
  period: FarmPeriod;
  waypoint: WaypointId;
  /** 覆盖活动文案（<= 28 字） */
  activity: string;
  /** 为何改去这里的简短心声（<= 48 字） */
  reason: string;
}

/** 动态演化的个人目标（替代完全写死的单条静态目标，支持跨日推进） */
export interface DailyPersonalGoal {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  /** 目标内容（<= 48 字） */
  goal: string;
  /** 触发原因（<= 56 字） */
  reason: string;
  preferredWaypoint: WaypointId;
  /** 完成进度 0..100 */
  progress: number;
  completed?: boolean;
  targetPeer?: ResidentId;
}

export interface ResidentDailyReflectionItem {
  residentId: ResidentId;
  dailyGoal: DailyPersonalGoal;
  /** 最多 2 条，严格控制体积 */
  scheduleOverrides: DailyScheduleOverride[];
  /** 新沉淀的长期信念（可选，<= 60 字） */
  newBelief?: string;
  /** 同伴关系微调（可选，单次变动幅度应受控在 [-15, 15]） */
  peerShift?: {
    peer: ResidentId;
    closenessDelta: number;
    tensionDelta: number;
    reason: string;
  };
}

/** 每日 1 次聚合反思结果（全员 6 人打包在单次请求中；离线由本地规则生成） */
export interface DailyReflectionBatch {
  /** YYYY-MM-DD */
  date: string;
  generatedAt: number;
  source: 'online' | 'local';
  items: Partial<Record<ResidentId, ResidentDailyReflectionItem>>;
}

/** 对既有 PersonaMemoryFields 的可选持久化扩展（严格控量防超 2MB 红线） */
export interface PersonaMemoryUpgradeFields {
  /** 层次压缩后的长期信念（<= 6 条，每条 <= 60 字） */
  beliefs?: string[];
  /** 当前动态个人目标 */
  dailyGoal?: DailyPersonalGoal;
  /** 当日动态日程偏移（<= 2 条） */
  scheduleOverrides?: DailyScheduleOverride[];
  /** 上次完成反思的日期 YYYY-MM-DD */
  lastReflectedDate?: string;
}

/* -------------------------------------------------------------------------- */
/*  Track 3：NPC 心声因果透明面板 & 关系张力 UI Props 契约                     */
/* -------------------------------------------------------------------------- */

export interface FarmMindPanelPlanStep {
  id?: string;
  label: string;
  status: GoapStepStatus;
}

export interface FarmMindPanelProps {
  residentId: ResidentId;
  residentName: string;
  mood: string;
  currentActivity?: string;
  drives?: Pick<ResidentDrives, 'energy' | 'social' | 'curiosity'>;
  activePlan?: Pick<GoapPlanSummary, 'goalLabel' | 'steps'>;
  dailyGoal?: Pick<DailyPersonalGoal, 'goal' | 'reason' | 'progress'>;
  recentPerceptions?: Pick<ResidentPerceptionRecord, 'id' | 'text' | 'at'>[];
  beliefs?: string[];
  defaultExpanded?: boolean;
  isDark?: boolean;
}

/** 关系网组件用于展示二维关系张力与成因的轻量边摘要 */
export interface RelationEdgeSummary {
  from: ResidentId;
  to: ResidentId;
  stance: string;
  closeness: number;
  tension: number;
  reason?: string;
  sharedTopicLabel?: string;
}

/* -------------------------------------------------------------------------- */
/*  Track 4：自习共学并行手作 & 氛围配方奇遇发现                                */
/* -------------------------------------------------------------------------- */

export type FocusCraftKind =
  | 'sketch'
  | 'slow_soup'
  | 'mini_gadget'
  | 'chorus_demo'
  | 'bobber_charm'
  | 'warm_egg';

export type FocusCraftBuffKind =
  | 'auto_water_boost'
  | 'family_mood_warmth'
  | 'crop_growth_gentle'
  | 'fishing_luck'
  | 'bug_shield'
  | 'market_cheer';

/** 进行中的共学手作（中途退出专注绝不惩罚，保留累计分钟数供下次续做） */
export interface FocusCraftInProgress {
  id: string;
  companion: ResidentId;
  kind: FocusCraftKind;
  title: string;
  targetMinutes: number;
  accumulatedMinutes: number;
  startedAt: number;
  lastUpdatedAt: number;
  interruptedCount: number;
}

/** 专注完成交付的实体手作纪念品（存档上限 <= 24 件） */
export interface FocusCraftArtifact {
  id: string;
  companion: ResidentId;
  kind: FocusCraftKind;
  title: string;
  note: string;
  completedAt: number;
  buffKind: FocusCraftBuffKind;
  buffExpiresAt?: number;
}

export interface FocusActiveBuff {
  kind: FocusCraftBuffKind;
  label: string;
  expiresAt: number;
}

/** 对既有 FarmFocusStats 的可选持久化扩展 */
export interface FocusUpgradeFields {
  inProgressCraft?: FocusCraftInProgress | null;
  /** 最近完成的实体手作收藏（<= 24 件） */
  completedCrafts?: FocusCraftArtifact[];
  /** 当前生效的轻量农场增益（<= 3 条） */
  activeBuffs?: FocusActiveBuff[];
}

/** 用于匹配隐藏氛围配方的环境快照 */
export interface AtmosphereSnapshot {
  period: FarmPeriod;
  weather: FarmWeather;
  rainbow: boolean;
  placedDecors: readonly DecorId[];
  focusActive: boolean;
  hasWarmMeal: boolean;
  /** 可选白噪音/音乐标签（无播放时省略） */
  ambientSound?: string;
  day: number;
}

export interface AtmosphereRecipeDef {
  id: string;
  title: string;
  /** 未解锁时在图鉴显示的模糊线索（<= 48 字） */
  clue: string;
  /** 解锁后的治愈叙事文案（<= 90 字） */
  story: string;
  /** 参与的常驻家人或特别氛围角色 */
  featuredResidents: readonly ResidentId[];
  rewardCoins: number;
  rewardCompost?: number;
}

export interface AtmosphereRecipeUnlock {
  id: string;
  unlockedAt: number;
  triggerCount: number;
  lastTriggeredAt: number;
}

/** 氛围配方发现持久化状态（最多约 20 条记录，体积极小） */
export interface FarmAtmosphereState {
  unlocked: Record<string, AtmosphereRecipeUnlock>;
  lastCheckedAt?: number;
}

/* -------------------------------------------------------------------------- */
/*  Track 5：温柔叙事导演、周五连载聚会、院落共建工程与 TownState 增量          */
/* -------------------------------------------------------------------------- */

export type StorytellerMode = 'soothe' | 'balanced' | 'lively';

export type StorytellerEventKind = 'healing' | 'slice_of_life' | 'festive' | 'challenge';

/** 温柔叙事导演基于现实学业负载与农场状态给出的节奏指令 */
export interface StorytellerDirective {
  mode: StorytellerMode;
  reason: string;
  /** 居民主动帮干农活倍率（如满课/熬夜期 1.35，正常 1.0） */
  dutyAssistMultiplier: number;
  recommendedEventKind: StorytellerEventKind;
  cooldownMs: number;
  evaluatedAt: number;
}

export type WeeklySerialId =
  | 'rooftop_concert'
  | 'xiaoba_comic'
  | 'glowing_fish_legend';

export interface WeeklySerialEpisodeState {
  id: WeeklySerialId;
  title: string;
  /** 当前已推进到的集数（0 表示未开始，1..totalChapters） */
  chapter: number;
  totalChapters: number;
  /** 最近一次推进的 ISO 周标识（如 2026-W49），防止同周重复推进 */
  lastPlayedWeekKey?: string;
  /** 已解锁的精选瞬间摘要（<= 6 条，每条 <= 60 字） */
  unlockedMoments: string[];
  completed: boolean;
}

export interface FarmWeeklySerialsState {
  series: Record<WeeklySerialId, WeeklySerialEpisodeState>;
  lastGatheringAt?: number;
}

export type TownProjectId =
  | 'old_waterwheel'
  | 'living_bookshelf'
  | 'market_canopy'
  | 'mini_greenhouse';

export type TownProjectPerkKind =
  | 'water_regen'
  | 'bookshelf_topics'
  | 'market_rain_discount'
  | 'greenhouse_frost_shield';

export interface TownProjectProgress {
  id: TownProjectId;
  /** 当前建设阶段 0..maxStage */
  stage: number;
  maxStage: number;
  contributedCoins: number;
  targetCoins: number;
  residentContributionDays: number;
  lastResidentContribDate?: string;
  completedAt?: number;
  perk: TownProjectPerkKind;
}

export interface FarmTownProjectsState {
  activeId: TownProjectId | null;
  projects: Record<TownProjectId, TownProjectProgress>;
}

/** 对既有 FarmTownState 的可选增量扩展（全部可选，旧存档零破坏） */
export interface FarmTownUpgradeFields {
  reflection?: DailyReflectionBatch;
  atmosphere?: FarmAtmosphereState;
  weeklySerials?: FarmWeeklySerialsState;
  projects?: FarmTownProjectsState;
  storyteller?: StorytellerDirective;
}
