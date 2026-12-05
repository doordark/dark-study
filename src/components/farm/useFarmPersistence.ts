import {
  useEffect,
  useMemo,
  useRef,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";

import {
  MINUTE,
  PLOT_COUNT,
  SEASONS,
  WAKE_HOUR,
  WET_MS,
  chatId,
  emptyPlot,
  eventTime,
  type FarmChatMsg,
  type Speaker,
} from "@/components/farm/farmScreenConstants";
import { CROP_ART, type CropKind } from "@/components/farm/sprites";
import { BUG_PASS_SCORE } from "./BugGame";
import { useFarmMarketActions } from "./useFarmMarketActions";
import { useFarmSave } from "./useFarmSave";
import { POND, plotApproach } from "@/constants/farmMap";
import type { HousePhotoFrameId, YujieClutterId } from "@/constants/farmHouseMap";
import { playSfx, risingRate } from "@/services/soundEffects";
import { useActiveSchedule, useStore } from "@/store/useStore";
import { useStudyProgress } from "@/store/useStudyProgress";
import { useWhaleMemory } from "@/store/useWhaleMemory";
import { useWhalePersona } from "@/store/useWhalePersona";
import { useWhalePet } from "@/store/useWhalePet";
import type { NpcAction } from "@/utils/farmActions";
import { coopComfort } from "@/utils/farmCoop";
import {
  buildDecorAnnouncementEvent,
  emptyDecorState,
  getDecorMeta,
  type DecorId,
} from "@/utils/farmDecor";
import {
  CROP_KINDS,
  CROP_META,
  FEAST_COST,
  FEAST_DAILY_LIMIT,
  applyDailyStudyCoinCap,
  consume,
  craft,
  deliverableOrders,
  harvestResult,
  isMaintenanceSuspended,
  settleDailyMaintenance,
  wetDuration,
  type Recipe,
} from "@/utils/farmEconomy";
import {
  farmDeltaToWhaleEmotionDelta,
  sleepTransitionEmotionDelta,
  weatherEmotionPulse,
} from "@/utils/farmEmotion";
import { detectAvailableFestival, hostCampfireGathering } from "@/utils/farmFestivals";
import {
  FISHING_BAIT_COIN_COST,
  FISHING_DAILY_CAST_LIMIT,
  FISHING_MISS_BREAK_CHANCE,
  FISHING_ROD_REPAIR_COST,
  FISH_META,
  applyFishingCatch,
  cookFishSoupFromBook,
  emptyFishingBook,
  fishingDailyRemaining,
  recordFishingCast,
  sellFishFromBook,
  type CatchOutcome,
  type FishKind,
} from "@/utils/farmFishing";
import { emptyFocusStats, settleFocusSession } from "@/utils/farmFocus";
import { RESIDENTS, RESIDENT_IDS, type ResidentId } from "@/utils/farmLife";
import {
  BAG_SLOTS,
  CAN_TIERS,
  QUALITY,
  bagHarvestWear,
  bagStacks,
  canCapacity,
  canWaterRust,
  pestAt,
  qualityOf,
  type BagStack,
} from "@/utils/farmMarket";
import { shiftResidentMemoryEmotion } from "@/utils/farmMemory";
import { appendEpisode, extractMemoryTags, recordVerifiedGiftMemory } from "@/utils/farmPersonaMemory";
import {
  PEST_DAMAGE_AFTER_MS,
  isPlotPestDamaged,
  plotFreshness,
  type PlotState,
} from "@/utils/farmPlot";
import {
  compostReward,
  farmLevel,
  fertilizedGrowth,
  realDate,
  recordActivity,
  type FarmActivity,
} from "@/utils/farmProgress";
import {
  claimRandomEventMilestone,
  computeRandomEventReward,
  emptyRandomEventState,
  formatRandomEventEpisode,
  getRandomEventById,
  isRandomEventCompatible,
  pickFarmRandomEvent,
  recordRandomEventCompletion,
  type FarmRandomEventChoice,
  type FarmRandomEventDef,
  type RandomEventStars,
} from "@/utils/farmRandomEvents";
import {
  TUCK_IN_REACTIONS,
  WAKE_UP_LINES,
  computeSleepingResidents,
  resolvePlayerSleep,
} from "@/utils/farmSleep";
import {
  TV_CHANNELS,
  cycleHouseTvChannel,
  emptyHouseState,
  isYardFeastActive,
  markMealEaten,
  markPhotoFrameViewed,
  markSoupCooked,
  removeYujieClutterItem,
  syncDailyYujieClutter,
  toggleHouseTv,
  triggerYardFeast,
  type TVChannelId,
} from "@/utils/farmHouseState";
import {
  computeFarmWorldPresence,
  resolveMealWindow,
  summarizeWorldPresence,
} from "@/utils/farmWorldPresence";
import {
  evaluateResidentGift,
  generateDailyWishes,
  giftLabel,
  type GiftItemId,
  type ResidentWish,
} from "@/utils/farmSocial";
import {
  appendEncounterAlbumMoment,
  claimStoryChapter,
  emptyStoryProgress,
  nextUnlockableChapter,
} from "@/utils/farmStories";
import {
  summarizeStudyDay,
} from "@/utils/farmStudyLink";
import { farmTime } from "@/utils/farmTime";
import {
  RESIDENT_DUTIES,
  type FarmNeedsSnapshot,
  type ResidentDuty,
} from "@/utils/farmTown";
import {
  applySleepDeprivationRecovery,
  computeHorrorSleepDeprivation,
  emptyVisitorState,
  evaluateVisitorGift,
  recordHorrorAftermathToFamily,
  resolveHorrorBanish,
  resolveSleepDeprivationStatus,
  resolveVisitorDisplayProfile,
  resolveVisitorVisit,
  type HorrorBanishMethod,
  type NormalVisitorId,
  type VisitorId,
  type WhaleVisitorSyncContext,
} from "@/utils/farmVisitors";
import {
  farmPlotGrowth as plotGrowth,
  waterFarmPlots,
} from "@/utils/farmWatering";
import {
  buildStarDewTownEvent,
  consumeStarDewBlessing,
} from "@/utils/nightSkyData";
import {
  getAttendanceRiskCourses,
  getTodayFocusSummary,
} from "@/utils/studyProgress";

export interface UseFarmPersistenceOptions {
  focused: boolean;
  entranceFinished: boolean;
  blessingWrite?: Promise<void>;
  now: number;
  shopOpen: boolean;
  showToast: (text: string, durationMs?: number) => void;
  moveTo: (
    x: number,
    y: number,
    opts?: { showRipple?: boolean; faceTowardX?: number },
  ) => number;
  onHeroHappyPulse: () => void;
  onCloseBag: () => void;
  onOpenBagForPlot: (plotIndex: number) => void;
  onCloseHouse: () => void;
  onCloseTown: () => void;
  onOpenRandomEventModal: () => void;
  onCloseRandomEventModal: () => void;
  selected: CropKind | null;
  setSelected: Dispatch<SetStateAction<CropKind | null>>;
  supply: "repellent" | "growth" | null;
  setSupply: Dispatch<SetStateAction<"repellent" | "growth" | null>>;
  fertilizing: boolean;
  setFertilizing: Dispatch<SetStateAction<boolean>>;
  setBagDetail: Dispatch<SetStateAction<string>>;
  setInspectCan: Dispatch<SetStateAction<boolean>>;
  setThreads: Dispatch<SetStateAction<Record<Speaker, FarmChatMsg[]>>>;
  setVisitorThreads: Dispatch<SetStateAction<Record<VisitorId, FarmChatMsg[]>>>;
  setWokenNightState: Dispatch<
    SetStateAction<{ day: number; ids: ResidentId[] }>
  >;
  wokenNightState?: { day: number; ids: ResidentId[] };
  busyResident?: ResidentId | null;
  pestPlotRef: RefObject<number | null>;
  gameToken: number;
  settledGameRef: RefObject<number>;
}

export function useFarmPersistence({
  focused,
  entranceFinished,
  blessingWrite,
  now,
  shopOpen,
  showToast,
  moveTo,
  onHeroHappyPulse,
  onCloseBag,
  onOpenBagForPlot,
  onCloseHouse,
  onCloseTown,
  onOpenRandomEventModal,
  onCloseRandomEventModal,
  selected,
  setSelected,
  supply,
  setSupply,
  fertilizing,
  setFertilizing,
  setBagDetail,
  setInspectCan,
  setThreads,
  setVisitorThreads,
  setWokenNightState,
  wokenNightState,
  busyResident = null,
  pestPlotRef,
  gameToken,
  settledGameRef,
}: UseFarmPersistenceOptions) {
  const {
    loaded,
    loadFailed,
    saveError,
    timeShift,
    setTimeShift,
    epoch,
    coins,
    setCoins,
    seeds,
    setSeeds,
    economy,
    setEconomy,
    plots,
    setPlots,
    harvested,
    setHarvested,
    gear,
    setGear,
    vendorMemories,
    setVendorMemories,
    water,
    setWater,
    canUpgrade,
    setCanUpgrade,
    compost,
    setCompost,
    journal,
    setJournal,
    recapSeenAt,
    recapReadIds,
    setRecapReadIds,
    memories,
    setMemories,
    groupMembers,
    setGroupMembers,
    groupMessages,
    setGroupMessages,
    town,
    setTown,
    pendingRewardCount,
    resetFarmSave,
  } = useFarmSave(focused, showToast);

  const waterCap = canCapacity(canUpgrade);
  const stacks = useMemo(
    () => bagStacks(seeds, economy.inventory, gear.extras, compost),
    [seeds, economy.inventory, gear.extras, compost],
  );
  const bagCap = BAG_SLOTS[gear.bag];
  const level = farmLevel(harvested);

  const prevLevelRef = useRef<number | null>(null);
  useEffect(() => {
    if (!loaded || loadFailed) return;
    if (prevLevelRef.current !== null && level > prevLevelRef.current) {
      playSfx("farm_level_up", { ignoreCooldown: true, volume: 0.78 });
    }
    prevLevelRef.current = level;
  }, [loaded, loadFailed, level]);

  const actionBusy = useRef(false);
  useEffect(() => {
    actionBusy.current = false;
  });
  const beginAction = () => {
    if (!loaded || loadFailed || actionBusy.current) return false;
    actionBusy.current = true;
    queueMicrotask(() => {
      actionBusy.current = false;
    });
    return true;
  };
  const equipSeed = (kind: CropKind) => {
    setSelected(kind);
    setSupply(null);
    setFertilizing(false);
  };
  const equipCompost = () => {
    setSelected(null);
    setSupply(null);
    setFertilizing(true);
  };
  const equipSupply = (extra: "repellent" | "growth") => {
    setSelected(null);
    setFertilizing(false);
    setSupply(extra);
  };
  const clearTool = () => {
    setSelected(null);
    setFertilizing(false);
    setSupply(null);
  };
  const record = (kind: FarmActivity, amount = 1) =>
    setJournal((j) => recordActivity(j, kind, amount, eventTime()));

  const maintenanceSuspended = isMaintenanceSuspended(economy, now);

  const workResources = useRef({
    plots,
    water,
    waterCap,
    timeShift,
    irrigation: maintenanceSuspended ? 0 : economy.irrigation,
    rust: gear.rust,
    canTier: canUpgrade,
  });
  const settledResidentWork = useRef(new Set<string>());
  useEffect(() => {
    workResources.current = {
      plots,
      water,
      waterCap,
      timeShift,
      irrigation: maintenanceSuspended ? 0 : economy.irrigation,
      rust: gear.rust,
      canTier: canUpgrade,
    };
  }, [
    plots,
    water,
    waterCap,
    timeShift,
    maintenanceSuspended,
    economy.irrigation,
    gear.rust,
    canUpgrade,
  ]);

  /* ---------------- 跨模块状态同步（课表学习进度 + 大肥鱼人设记忆） ---------------- */
  const whalePersona = useWhalePersona((s) => s.persona);
  const whaleFacts = useWhaleMemory((s) => s.facts);
  const whaleEpisodes = useWhaleMemory((s) => s.episodes);
  const whaleOpenLoops = useWhaleMemory((s) => s.openLoops);
  const whaleReflections = useWhaleMemory((s) => s.reflections);
  const whaleMessages = useWhaleMemory((s) => s.messages);
  const whaleMemoryMsgs = useWhaleMemory((s) => s.memory);
  const whalePetMessages = useWhaleMemory((s) => s.petMessages);
  const whaleEmotion = useWhaleMemory((s) => s.emotion);
  const whaleBond = useWhaleMemory((s) => s.bond);
  const whaleCare = useWhalePet((s) => s.care);

  const activeSchedule = useActiveSchedule();
  const studyGrades = useStore((s) => s.grades);
  const studyFocusLogs = useStudyProgress((s) => s.focusLogs);
  const studyAttendanceByCourse = useStudyProgress((s) => s.attendanceByCourse);
  const studyCustomAbsenceLimits = useStudyProgress(
    (s) => s.customAbsenceLimits,
  );
  const {
    growthNow: vNow,
    night,
    period,
    weather,
    rainbow,
    day,
    season,
    clock,
    sceneVariant,
  } = farmTime(now, timeShift, epoch);
  const seasonName = SEASONS[season];

  const grown = plots.map((plot) => plotGrowth(plot, vNow));
  const growing = plots.filter(
    (p, i) => p.crop && grown[i] < CROP_META[p.crop].growMs,
  ).length;
  const ripe = plots.filter(
    (plot, index) => plot.crop && grown[index] >= CROP_META[plot.crop].growMs,
  ).length;
  const dryPlots = plots.filter(
    (plot, index) =>
      plot.crop &&
      grown[index] < CROP_META[plot.crop].growMs &&
      plot.wetUntil <= vNow,
  ).length;

  const farmNeeds: FarmNeedsSnapshot = {
    dryPlots,
    ripePlots: ripe,
    water,
    waterCap,
    canRust: gear.rust,
    coopComfort: maintenanceSuspended ? 0 : coopComfort(gear.coop),
    period,
    weather,
    rainbow,
    day,
    season,
  };

  const todayFocusSummary = getTodayFocusSummary(studyFocusLogs, now);
  const todayFocusMinutes = todayFocusSummary.minutes;
  const attendanceDangerCourses = getAttendanceRiskCourses(
    activeSchedule,
    studyAttendanceByCourse,
    studyCustomAbsenceLimits,
  ).map((item) => item.courseName);
  const studyContext = summarizeStudyDay(
    activeSchedule,
    studyGrades,
    now,
    town.studyLinkEnabled !== false,
    {
      todayFocusMinutes,
      todayFocusCoins: todayFocusSummary.coins,
      attendanceDangerCourses,
      pendingRewardCount,
    },
  );

  const todayStr = realDate(now);
  const dailyWishes =
    town.wishes && town.wishes.length > 0 && town.wishes[0].date === todayStr
      ? town.wishes
      : generateDailyWishes(level, now);
  const focusStats = town.focus ?? emptyFocusStats();
  const postcards = town.postcards ?? [];
  const fishingBook = town.fishing ?? emptyFishingBook();
  const storyProgress = town.stories ?? emptyStoryProgress();
  const decorState = town.decor ?? emptyDecorState();
  const whaleSyncEnabled = town.whaleSyncEnabled !== false;
  const randomEventsEnabled = town.randomEventsEnabled !== false;
  const emotionSpritesEnabled = town.emotionSpritesEnabled !== false;

  const whaleSync = useMemo<WhaleVisitorSyncContext>(
    () => ({
      enabled: whaleSyncEnabled,
      persona: whalePersona,
      facts: whaleFacts,
      episodes: whaleEpisodes,
      openLoops: whaleOpenLoops,
      reflections: whaleReflections,
      logs: [...whaleMemoryMsgs, ...whaleMessages, ...whalePetMessages].slice(
        -36,
      ),
      emotion: whaleEmotion,
      bond: whaleBond,
      care: whaleCare,
    }),
    [
      whaleSyncEnabled,
      whalePersona,
      whaleFacts,
      whaleEpisodes,
      whaleOpenLoops,
      whaleReflections,
      whaleMemoryMsgs,
      whaleMessages,
      whalePetMessages,
      whaleEmotion,
      whaleBond,
      whaleCare,
    ],
  );

  const randomEventState = town.randomEvents ?? emptyRandomEventState();
  const rawActiveRandomEvent = getRandomEventById(randomEventState.activeEventId);
  const activeRandomEvent = isRandomEventCompatible(rawActiveRandomEvent, {
    weather,
    rainbow,
    period,
    season,
    activeEventId: randomEventState.activeEventId,
  })
    ? rawActiveRandomEvent
    : null;
  const tuckedIdsToday = town.tuckedIn?.day === day ? town.tuckedIn.ids : [];
  const visitorState = town.visitors ?? emptyVisitorState();
  const activeVisitorVisit = resolveVisitorVisit(visitorState, now);
  const activeNormalVisitor = activeVisitorVisit?.who ?? null;
  const clockDate = new Date(now);
  const hour = clockDate.getHours();
  const minute = clockDate.getMinutes();
  const wokenIdsToday =
    night && wokenNightState && wokenNightState.day === day ? wokenNightState.ids : [];
  const busyResidentIds = busyResident ? [busyResident] : [];
  const houseState = syncDailyYujieClutter(town.house ?? emptyHouseState(day), day);
  const yardFeastActive = isYardFeastActive(houseState, now);
  const mealWindow = resolveMealWindow(hour, minute, day);
  const { sleeping: sleepingResidents, soloEvent: nightSoloEvent } =
    computeSleepingResidents({
      night,
      day,
      wokenIds: wokenIdsToday,
      weather,
      hour,
      minute,
      activeEventParticipants: activeRandomEvent?.participants,
      yardFeastActive,
      busyResidentIds,
    });
  const worldPresence = computeFarmWorldPresence({
    now,
    day,
    hour,
    minute,
    period,
    weather,
    rainbow,
    night,
    wokenIds: wokenIdsToday,
    activeEventParticipants: activeRandomEvent?.participants,
    activeEventHotspot: activeRandomEvent?.hotspot,
    activeEventTitle: activeRandomEvent?.title,
    yardFeastActive,
    busyResidentIds,
    houseState,
    soloEventOverride: nightSoloEvent,
  });
  const worldPresenceSummary = summarizeWorldPresence(worldPresence, houseState);
  const sleepStatus = resolveSleepDeprivationStatus(visitorState, now, day);
  const sleepDeprived = sleepStatus.active;

  useEffect(() => {
    if (!loaded || loadFailed) return;
    const cur = town.house;
    if (!cur || day > cur.yujieClutter.lastDropDay) {
      setTown((prev) => ({
        ...prev,
        house: syncDailyYujieClutter(prev.house ?? emptyHouseState(day), day),
      }));
    }
  }, [loaded, loadFailed, day, town.house, setTown]);
  const activeFestival = detectAvailableFestival({
    day,
    seasonIndex: season,
    rainbow,
    period,
    at: now,
  });
  const storyBadgeCount = RESIDENT_IDS.filter(
    (id) => nextUnlockableChapter(id, storyProgress, memories) !== null,
  ).length;
  const deliverableOrderList = deliverableOrders(economy, level, now);

  /* ---------------- 夜空星露祝福消费 ---------------- */
  const starDewCheckedRef = useRef(false);
  useEffect(() => {
    if (!entranceFinished || !loaded || loadFailed || starDewCheckedRef.current) return;
    let alive = true;
    void Promise.resolve(blessingWrite)
      .then(() => {
        if (!alive || starDewCheckedRef.current) return null;
        starDewCheckedRef.current = true;
        return consumeStarDewBlessing(new Date());
      })
      .then((res) => {
        if (!alive || !res) return;
        const at = eventTime();
        const vAt = at + workResources.current.timeShift;
        let wateredCount = 0;
        if (res.canWaterToday) {
          wateredCount = waterFarmPlots(
            workResources.current.plots,
            4,
            vAt,
            WET_MS,
          ).ids.length;
          if (wateredCount > 0) {
            setPlots((prev) => waterFarmPlots(prev, 4, vAt, WET_MS).plots);
          }
        }
        const ev = buildStarDewTownEvent(res.blessing, at);
        setTown((prev) => ({
          ...prev,
          events: [
            ...prev.events.filter(
              (e) => e.expiresAt > at && e.title !== ev.title,
            ),
            ev,
          ].slice(-12),
        }));
        playSfx("star_constellation", { volume: 0.68 });
        showToast(
          wateredCount > 0
            ? `✦ 「${res.blessing.constellationName}」星露降临，替你润湿了 ${wateredCount} 块干土`
            : `✦ 「${res.blessing.constellationName}」的星光正轻照doordoor农场`,
        );
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [entranceFinished, blessingWrite, loaded, loadFailed, showToast, setPlots, setTown]);

  /* ---------------- 天气/时段切换推动全家情绪 ---------------- */
  const lastWeatherPulseKey = useRef<string>("");
  useEffect(() => {
    if (!loaded || loadFailed) return;
    const key = `${day}-${period}-${weather}-${rainbow ? 1 : 0}`;
    if (lastWeatherPulseKey.current === key) return;
    const isInitial = lastWeatherPulseKey.current === "";
    lastWeatherPulseKey.current = key;
    if (isInitial) return;
    const nowAt = eventTime();
    setMemories((prev) => {
      const next = { ...prev };
      for (const id of RESIDENT_IDS) {
        next[id] = shiftResidentMemoryEmotion(
          next[id],
          id,
          weatherEmotionPulse(id, weather, rainbow, period),
          nowAt,
        );
      }
      return next;
    });
  }, [loaded, loadFailed, day, period, weather, rainbow, setMemories]);

  useEffect(() => {
    if (!loaded || loadFailed) return;
    setPlots((prev) => {
      let changed = false;
      const next = prev.map((plot) => {
        if (!plot.crop) return plot;
        const need = CROP_META[plot.crop].growMs;
        const g = plotGrowth(plot, vNow);
        const hasPest = Boolean(
          plot.pestProne && pestAt(g, need, plot.pestCleared),
        );
        const isRipe = g >= need;
        let updated = plot;
        if (hasPest && updated.pestSince === undefined) {
          updated = { ...updated, pestSince: vNow };
          changed = true;
        }
        if (
          hasPest &&
          updated.pestSince !== undefined &&
          vNow - updated.pestSince >= PEST_DAMAGE_AFTER_MS &&
          !updated.pestDamaged
        ) {
          updated = { ...updated, pestDamaged: true, fertilized: false };
          changed = true;
        }
        if (isRipe && updated.ripeSince === undefined) {
          updated = { ...updated, ripeSince: vNow };
          changed = true;
        }
        return updated;
      });
      return changed ? next : prev;
    });
  }, [loaded, loadFailed, vNow, setPlots]);

  const maintenanceCheckedDateRef = useRef<string>("");
  useEffect(() => {
    if (!loaded || loadFailed) return;
    const at = eventTime();
    const today = realDate(at);
    if (maintenanceCheckedDateRef.current === today) return;
    maintenanceCheckedDateRef.current = today;
    const res = settleDailyMaintenance(economy, coins, gear.coop, at, level);
    if (!res.settled) return;
    setEconomy(res.economy);
    if (res.paid) {
      setCoins((c) => Math.max(0, c - res.amount));
    }
    const detailText = res.paid
      ? `今日农场维护费自动扣除 ${res.amount} dark币（${res.breakdown.join(" + ")}）。`
      : `今日维护费需 ${res.amount} dark币（${res.breakdown.join(" + ")}），余额不足已暂停灌溉/厨房/鸡窝加成，可随时在集市补缴。`;
    setTown((prev) => ({
      ...prev,
      events: [
        ...prev.events.filter(
          (e) => e.expiresAt > at && e.id !== `upkeep-${today}`,
        ),
        {
          id: `upkeep-${today}`,
          title: res.paid
            ? `每日维护账单 -${res.amount} dark币`
            : "维护费欠缴 · 设施加成暂停",
          detail: detailText,
          kind: "director" as const,
          knownBy: [...RESIDENT_IDS],
          hotspot: "houseDoor" as const,
          createdAt: at,
          expiresAt: at + 18 * 3600_000,
        },
      ].slice(-12),
    }));
    showToast(
      res.paid
        ? `今日农场维护费已结算：-${res.amount} dark币`
        : `今日维护费 ${res.amount} dark币余额不足，设施加成暂歇`,
      3200,
    );
  }, [
    loaded,
    loadFailed,
    now,
    level,
    economy,
    coins,
    gear.coop,
    setEconomy,
    setCoins,
    setTown,
    showToast,
  ]);

  const horrorOvernightCheckedDayRef = useRef<number>(0);
  useEffect(() => {
    if (!loaded || loadFailed) return;
    if (horrorOvernightCheckedDayRef.current === day) return;
    horrorOvernightCheckedDayRef.current = day;
    const curV = town.visitors;
    if (
      !curV?.horrorActive ||
      !curV.lastHorrorDay ||
      day <= curV.lastHorrorDay ||
      curV.horrorPenaltyDay === day
    ) {
      return;
    }
    const at = eventTime();
    setCoins((c) => Math.max(0, c - 25));
    setTown((prev) => {
      const prevV = prev.visitors ?? emptyVisitorState();
      const deprivation = computeHorrorSleepDeprivation({
        triggeredAt: prevV.horrorTriggeredAt || at,
        banishedAt: at,
        day,
        ignored: true,
      });
      return {
        ...prev,
        visitors: {
          ...prevV,
          horrorActive: false,
          ...deprivation,
          horrorPenaltyDay: day,
        },
        events: [
          ...prev.events.filter(
            (e) => e.expiresAt > at && e.id !== `horror-overnight-${day}`,
          ),
          {
            id: `horror-overnight-${day}`,
            title: "昨夜未驱逐恐怖徐睡阴善后支出 -25 dark币",
            detail:
              "昨晚放任恐怖徐睡阴打瓦吵到天亮，清晨修电路与补电费支出 25 dark币，家人今天困得暂不帮忙干活。",
            kind: "rumor" as const,
            knownBy: [...RESIDENT_IDS],
            hotspot: "plaza" as const,
            createdAt: at,
            expiresAt: at + 18 * 3600_000,
          },
        ].slice(-12),
      };
    });
    showToast(
      "昨晚未赶走恐怖徐睡阴，善后电费维修 -25 dark币，家人今天困得暂不帮忙",
      3600,
    );
  }, [loaded, loadFailed, day, town.visitors, setCoins, setTown, showToast]);

  /* ---------------- 核心田地、集市、居民协办与扩展事务 ---------------- */
  const collectHarvest = (
    indices: number[],
    t: number,
    sourcePlots?: PlotState[],
  ): { harvestedPlots: number; harvestedItems: number; plots: PlotState[] } => {
    const currentPlots = sourcePlots ?? plots;
    const next = { ...economy.inventory };
    let count = 0;
    let harvestedPlotsCount = 0;
    let witheredCount = 0;
    let damagedCount = 0;
    let charmUpgrades = 0;
    const hasLuckyCharm = gear.extras.charm > 0;
    const newPlots = currentPlots.map((plot, i) => {
      if (!indices.includes(i) || !plot.crop) return plot;
      const kind = plot.crop;
      const freshness = plotFreshness(plot, t);
      const pestDamaged = isPlotPestDamaged(plot, t);
      const result = harvestResult(
        kind,
        plot.fertilized === true,
        plot.plantedSeason ?? season,
        plot.harvests,
        {
          freshness: freshness === "growing" ? "fresh" : freshness,
          pestDamaged,
          luckyCharm: hasLuckyCharm,
        },
      );
      if (freshness === "withered") {
        witheredCount += 1;
        return emptyPlot(t);
      }
      if (freshness === "wilted" || pestDamaged) {
        damagedCount += 1;
      }
      if (result.charmTriggered) charmUpgrades += 1;
      const quality = result.premium ? "premium" : "normal";
      next[kind] = {
        ...next[kind],
        [quality]: next[kind][quality] + result.quantity,
      };
      count += result.quantity;
      harvestedPlotsCount += 1;
      return result.regrow
        ? {
            ...plot,
            growMs: CROP_META[kind].growMs * 0.5,
            lastSync: t,
            harvests: (plot.harvests ?? 0) + 1,
            fertilized: false,
            ripeSince: undefined,
            pestSince: undefined,
            pestDamaged: false,
            pestCleared: false,
          }
        : emptyPlot(t);
    });
    if (
      harvestedPlotsCount > 0 &&
      (gear.bagWear >= 100 ||
        bagStacks(seeds, next, gear.extras, compost).length > bagCap)
    ) {
      showToast("背包已满或需要维修，收成留在地里");
      return { harvestedPlots: 0, harvestedItems: 0, plots: currentPlots };
    }
    if (harvestedPlotsCount === 0 && witheredCount === 0) {
      return { harvestedPlots: 0, harvestedItems: 0, plots: currentPlots };
    }
    const compostGain =
      witheredCount > 0 &&
      bagStacks(seeds, next, gear.extras, compost + witheredCount).length <= bagCap
        ? witheredCount
        : witheredCount > 0 &&
            bagStacks(seeds, next, gear.extras, compost + 1).length <= bagCap
          ? 1
          : 0;
    if (harvestedPlotsCount > 0) {
      const wear = bagHarvestWear(gear.bag);
      setGear((g) => ({
        ...g,
        bagWear: Math.min(100, g.bagWear + harvestedPlotsCount * wear),
      }));
    }
    if (compostGain > 0) setCompost((c) => c + compostGain);
    setEconomy((e) => ({ ...e, inventory: next }));
    setPlots(newPlots);
    if (harvestedPlotsCount > 0) {
      setHarvested((h) => h + harvestedPlotsCount);
      record("harvest", harvestedPlotsCount);
    }
    playSfx("farm_harvest", {
      rate: risingRate(Math.min(Math.max(0, indices.length - 1), 5), 0.04, 0.96),
      volume: 0.74,
    });
    const charmNote = charmUpgrades > 0 ? ` · 铜铃好运触发 +${charmUpgrades} 优质` : "";
    if (witheredCount > 0 && count === 0) {
      showToast(
        compostGain > 0
          ? `已铲除 ${witheredCount} 株枯萎作物，回收 +${compostGain} 份有机肥`
          : `已铲除 ${witheredCount} 株枯萎作物（背包已满未能保留有机肥）`,
      );
    } else if (damagedCount > 0 || witheredCount > 0) {
      showToast(
        `收获 ${count} 份${witheredCount ? `（清理枯萎 ${witheredCount} 株）` : ""}${charmNote} · 部分作物因过熟或虫害受损减产`,
      );
    } else {
      showToast(`收获 ${count} 份已放进背包${charmNote} · 可去集市出售`);
    }
    return {
      harvestedPlots: harvestedPlotsCount,
      harvestedItems: count,
      plots: newPlots,
    };
  };

  function executeResidentWork(
    actor: ResidentId,
    action: NpcAction,
    id: string,
  ): string {
    const settlement = `${actor}:${id}`;
    if (settledResidentWork.current.has(settlement))
      return "这件事已经办好了。";
    if (actionBusy.current) return "你正在操作田地，忙完后再叫我吧。";
    settledResidentWork.current.add(settlement);
    if (settledResidentWork.current.size > 100)
      settledResidentWork.current.delete(
        settledResidentWork.current.values().next().value!,
      );
    const resources = workResources.current;
    if (
      (action.type === "fetch_water" || action.type === "water_crops") &&
      resources.rust >= 100
    )
      return "水壶锈住了，先请铁匠清理吧。";
    if (action.type === "fetch_water") {
      if (resources.water >= resources.waterCap)
        return "水壶本来就是满的，不用再打水啦。";
      workResources.current = { ...resources, water: resources.waterCap };
      setWater(resources.waterCap);
      return "我把水壶装满了，可以照料田地啦。";
    }
    if (action.type === "water_crops") {
      if (resources.water <= 0) return "水壶空了，先让我去打点水吧。";
      const wear = canWaterRust(resources.canTier);
      const usable = Math.min(
        resources.water,
        Math.ceil((100 - resources.rust) / wear),
      );
      const result = waterFarmPlots(
        resources.plots,
        usable,
        eventTime() + resources.timeShift,
        wetDuration(resources.irrigation),
      );
      if (!result.ids.length) return "田地都湿润了，或暂时没有要照料的苗。";
      const remainingWater = resources.water - result.ids.length;
      const rust = Math.min(100, resources.rust + result.ids.length * wear);
      workResources.current = {
        ...resources,
        plots: result.plots,
        water: remainingWater,
        rust,
      };
      setPlots(result.plots);
      setWater(remainingWater);
      record("water", result.ids.length);
      setGear((g) => ({ ...g, rust }));
      return `照料了 ${result.ids.length} 块田地，水壶还剩 ${remainingWater} 次。`;
    }
    return "这件事已经安排好了。";
  }

  function executeAutonomousDuty(
    actor: ResidentId,
    duty: ResidentDuty,
    id: string,
  ): string {
    const settlement = `auto:${actor}:${id}`;
    if (settledResidentWork.current.has(settlement)) return "已经顺手帮着办好啦。";
    if (actionBusy.current) return "看你正忙着照料田地，我晚点再来搭把手。";
    settledResidentWork.current.add(settlement);
    if (settledResidentWork.current.size > 100) {
      settledResidentWork.current.delete(
        settledResidentWork.current.values().next().value!,
      );
    }
    const resources = workResources.current;
    const nowAt = eventTime();
    const recordHelperDeed = (summary: string) => {
      setTown((prev) => ({
        ...prev,
        helperLog: [
          ...prev.helperLog,
          { id: `help-${nowAt}-${actor}`, actor, duty, summary, at: nowAt },
        ].slice(-16),
      }));
      setMemories((prev) => ({
        ...prev,
        [actor]: appendEpisode(prev[actor], {
          id: `duty-${nowAt}-${actor}`,
          kind: "npc_talk",
          text: `我顺手帮客人照料农场：${summary}`,
          actors: ["player"],
          tags: [RESIDENT_DUTIES[duty].short, "帮干活", "农场"],
          importance: 5,
          privacy: "public",
          at: nowAt,
        }),
      }));
    };

    if (duty === "water") {
      if (resources.water <= 0) {
        workResources.current = { ...resources, water: resources.waterCap };
        setWater(resources.waterCap);
        const msg = "顺手去池塘把水壶打满了，待会浇水更方便。";
        recordHelperDeed(msg);
        return msg;
      }
      const wear = canWaterRust(resources.canTier);
      const usable = Math.min(
        2,
        resources.water,
        Math.ceil((100 - resources.rust) / wear),
      );
      const result = waterFarmPlots(
        resources.plots,
        usable,
        nowAt + resources.timeShift,
        wetDuration(resources.irrigation),
      );
      if (!result.ids.length) return "田里的土都还湿润着呢，我巡了一圈回来啦。";
      const remainingWater = resources.water - result.ids.length;
      const rust = Math.min(100, resources.rust + result.ids.length * wear);
      workResources.current = {
        ...resources,
        plots: result.plots,
        water: remainingWater,
        rust,
      };
      setPlots(result.plots);
      setWater(remainingWater);
      record("water", result.ids.length);
      setGear((g) => ({ ...g, rust }));
      const msg = `看土干了，顺手帮忙浇了 ${result.ids.length} 块田地。`;
      recordHelperDeed(msg);
      return msg;
    }

    if (duty === "repair") {
      if (resources.rust < 10) return "水壶看着还挺亮堂的，暂不用大修。";
      const nextRust = Math.max(0, resources.rust - 10);
      workResources.current = { ...resources, rust: nextRust };
      setGear((g) => ({ ...g, rust: nextRust }));
      const msg = `顺手给水壶擦洗除锈，锈迹降到了 ${nextRust}%。`;
      recordHelperDeed(msg);
      return msg;
    }

    if (duty === "harvest") {
      const vAt = nowAt + resources.timeShift;
      const ripeIds = resources.plots
        .map((plot, idx) =>
          plot.crop &&
          plotGrowth(plot, vAt) >= CROP_META[plot.crop].growMs &&
          (!plot.pestProne || plot.pestCleared)
            ? idx
            : -1,
        )
        .filter((idx) => idx >= 0)
        .slice(0, 2);
      if (!ripeIds.length) return "地里暂时还没有熟透的作物，过会儿再来看。";
      const harvestRes = collectHarvest(ripeIds, vAt, resources.plots);
      if (harvestRes.harvestedPlots <= 0) {
        return "背包已满或需要维修，熟菜先留在地里等你来收。";
      }
      workResources.current = { ...resources, plots: harvestRes.plots };
      const msg = `巡田看见菜熟了，顺手帮忙收了 ${harvestRes.harvestedPlots} 块田的熟菜进仓库。`;
      recordHelperDeed(msg);
      return msg;
    }

    if (duty === "fish") {
      setTown((prev) => {
        const curBook = prev.fishing ?? emptyFishingBook();
        return {
          ...prev,
          fishing: applyFishingCatch(curBook, {
            kind: "fish",
            fish: "crucian",
            luckyBonus: false,
            isNewRecord: (curBook.caughtCounts.crucian ?? 0) === 0,
          }),
        };
      });
      const msg =
        actor === "weigang"
          ? "在池边守漂钓上一条银鲫，放进了鱼篓里。"
          : "在池塘边碰运气钓上一条银鲫，放进了鱼篓！";
      recordHelperDeed(msg);
      return msg;
    }

    if (duty === "bugs") {
      const fits =
        bagStacks(seeds, economy.inventory, gear.extras, compost + 1).length <= bagCap;
      if (fits) setCompost((c) => c + 1);
      const msg =
        actor === "chicken"
          ? fits
            ? "咕咕！巡田抓了一小堆虫子，帮着攒出 1 份有机肥！"
            : "咕咕！巡田帮忙抓了一堆虫子，不过背包已经满啦！"
          : fits
            ? "在菜地抓了几只小虫子，顺手堆出 1 份有机肥。"
            : "在菜地抓了几只小虫子，不过背包已满暂没堆出肥料。";
      recordHelperDeed(msg);
      return msg;
    }

    return "顺手搭了把手。";
  }

  const market = useFarmMarketActions({
    shopOpen, now, level, coins, seeds, economy, gear, compost, bagCap, plots, canUpgrade,
    vendorMemories, setVendorMemories,
    beginAction, showToast,
    setCoins, setSeeds, setEconomy, setGear, setCompost, setCanUpgrade,
  });

  const plantPlotWithSeed = (index: number, kind: CropKind, t: number): boolean => {
    const target = plots[index];
    if (!target || target.crop) return false;
    if (gear.hoe <= 0) {
      showToast("锄头坏了，去集市找铁匠修理");
      return false;
    }
    if (CROP_META[kind].level > level) {
      showToast(`需要农场 Lv.${CROP_META[kind].level} 才能种植${CROP_ART[kind].label}`);
      return false;
    }
    if (seeds[kind] <= 0) {
      showToast("种子用完了，去集市找农民吧");
      return false;
    }
    record("plant");
    setGear((g) => ({ ...g, hoe: Math.max(0, g.hoe - 1) }));
    setSeeds((s) => ({ ...s, [kind]: Math.max(0, s[kind] - 1) }));
    setPlots((ps) =>
      ps.map((p, i) =>
        i === index
          ? {
              crop: kind,
              growMs: 0,
              lastSync: t,
              wetUntil: 0,
              plantedSeason: season,
              harvests: 0,
              pestProne: (index + Math.floor(t / MINUTE)) % 3 === 0,
            }
          : p,
      ),
    );
    playSfx("farm_plant", { volume: 0.72 });

    const remaining = seeds[kind] - 1;
    if (remaining > 0) {
      equipSeed(kind);
      showToast(`种下了${CROP_ART[kind].label} · 剩 ${remaining} 颗`);
    } else {
      const nextKind = CROP_KINDS.find(
        (candidate) =>
          candidate !== kind &&
          CROP_META[candidate].level <= level &&
          seeds[candidate] > 0,
      );
      if (nextKind) {
        equipSeed(nextKind);
        showToast(
          `种下了最后一颗${CROP_ART[kind].label}，已切换为${CROP_ART[nextKind].label}种子`,
        );
      } else {
        clearTool();
        showToast(`种下了最后一颗${CROP_ART[kind].label}，去集市再买些种子吧`);
      }
    }
    return true;
  };

  const actOnPlot = (index: number) => {
    if (!beginAction()) return;
    const t = eventTime() + timeShift;
    const plot = plots[index];
    const approach = plotApproach(index);
    moveTo(approach.x, approach.y);

    if (supply) {
      if (gear.extras[supply] <= 0) {
        setSupply(null);
        showToast("药剂已经用完");
        return;
      }
      if (supply === "repellent") {
        const pestIndices = plots
          .map((p, i) =>
            p.crop && p.pestProne && pestAt(plotGrowth(p, t), CROP_META[p.crop].growMs, p.pestCleared)
              ? i
              : -1,
          )
          .filter((i) => i >= 0);
        if (!pestIndices.length) {
          showToast("当前田地没有虫害");
          return;
        }
        const nextSupplyCount = gear.extras.repellent - 1;
        setGear((g) => ({
          ...g,
          extras: { ...g.extras, repellent: nextSupplyCount },
        }));
        setPlots((ps) =>
          ps.map((p, i) =>
            pestIndices.includes(i) ? { ...p, pestCleared: true } : p,
          ),
        );
        if (nextSupplyCount <= 0) setSupply(null);
        showToast(`驱虫喷雾生效，已清除全场 ${pestIndices.length} 块田的虫害`);
        return;
      }
      if (!plot.crop) {
        showToast("请点选种有作物的地块");
        return;
      }
      const need = CROP_META[plot.crop].growMs;
      const progress = plotGrowth(plot, t);
      if (progress >= need) {
        showToast("这株已经成熟");
        return;
      }
      const nextSupplyCount = gear.extras.growth - 1;
      setGear((g) => ({
        ...g,
        extras: { ...g.extras, growth: nextSupplyCount },
      }));
      setPlots((ps) =>
        ps.map((p, i) =>
          i !== index
            ? p
            : {
                ...p,
                growMs: Math.min(need, progress + need * 0.6),
                lastSync: t,
              },
        ),
      );
      if (nextSupplyCount <= 0) setSupply(null);
      showToast("成长进度增加 60%");
      return;
    }
    if (fertilizing) {
      if (!plot.crop) {
        showToast("先播种，再施肥");
        return;
      }
      const need = CROP_META[plot.crop].growMs;
      if (plotGrowth(plot, t) >= need) {
        showToast("这株已经成熟，可以收获啦");
        return;
      }
      if (plot.fertilized) {
        showToast("这轮已经施过肥啦");
        return;
      }
      if (compost <= 0) {
        setFertilizing(false);
        showToast("肥料不足，抓 4 只虫可制作 1 份");
        return;
      }
      const nextCompost = compost - 1;
      setCompost(nextCompost);
      setPlots((ps) =>
        ps.map((p, i) =>
          i === index
            ? {
                ...p,
                growMs: fertilizedGrowth(plotGrowth(p, t), need),
                lastSync: t,
                fertilized: true,
              }
            : p,
        ),
      );
      if (nextCompost <= 0) setFertilizing(false);
      showToast("施肥完成 · 成长 +25%，收获为优质品");
      return;
    }

    if (!plot.crop) {
      if (!selected) {
        onOpenBagForPlot(index);
        return;
      }
      if (seeds[selected] <= 0) {
        clearTool();
        onOpenBagForPlot(index);
        showToast("该种子已用完，请重选种子或去集市补货");
        return;
      }
      plantPlotWithSeed(index, selected, t);
      return;
    }

    const kind = plot.crop;
    const need = CROP_META[kind].growMs;
    const g = plotGrowth(plot, t);

    if (plotFreshness(plot, t) === "withered") {
      const fitsCompost =
        bagStacks(seeds, economy.inventory, gear.extras, compost + 1).length <=
        bagCap;
      setPlots((ps) => ps.map((p, i) => (i === index ? emptyPlot(t) : p)));
      setGear((prev) => ({ ...prev, hoe: Math.max(0, prev.hoe - 1) }));
      if (fitsCompost) setCompost((c) => c + 1);
      playSfx("farm_harvest", { volume: 0.55, rate: 0.84 });
      showToast(
        fitsCompost
          ? "作物已枯萎，已铲除并回收 1 份有机肥"
          : "作物已枯萎已铲除（背包已满未能保留有机肥）",
      );
      return;
    }

    if (plot.pestProne && pestAt(g, need, plot.pestCleared)) {
      showToast("点作物上方的小虫气泡，或使用杀虫剂");
      return;
    }

    if (g >= need) {
      collectHarvest([index], t);
      return;
    }

    if (t < plot.wetUntil) {
      showToast(
        `${CROP_ART[kind].label} · 土壤湿润 · 水壶 ${water}/${waterCap}`,
      );
      return;
    }

    if (gear.rust >= 100) {
      showToast("水壶锈住了，请找铁匠清理");
      return;
    }
    if (water <= 0) {
      showToast("水壶空了，先去水池打水");
      return;
    }

    const result = waterFarmPlots(
      plots,
      water,
      t,
      wetDuration(maintenanceSuspended ? 0 : economy.irrigation),
      [index],
    );
    setWater(result.water);
    setPlots(result.plots);
    record("water", result.ids.length);
    if (result.ids.length)
      setGear((prevGear) => ({
        ...prevGear,
        rust: Math.min(100, prevGear.rust + canWaterRust(canUpgrade)),
      }));
    showToast(`浇水了，接下来长得很快 · 水壶还剩 ${result.water} 次`);
  };

  const fetchWater = () => {
    if (!beginAction()) return;
    if (gear.rust >= 100) {
      showToast("水壶锈住了，请找铁匠清理");
      return;
    }
    moveTo(POND.approach.x, POND.approach.y);
    if (water >= waterCap) {
      showToast("水壶已经是满的");
      return;
    }
    setWater(waterCap);
    showToast("打满了水壶");
  };

  const doSleep = (mode: "nap" | "full" = "full") => {
    if (!beginAction()) return;
    const at = eventTime();
    const t = at + timeShift;
    const outcome = resolvePlayerSleep({
      mode,
      currentGrowthNow: t,
      epoch,
      wakeHour: WAKE_HOUR,
      sleepDeprived,
    });
    setTimeShift((s) => s + outcome.jumpMs);
    setTown((prev) => ({
      ...prev,
      visitors: applySleepDeprivationRecovery(
        prev.visitors ?? emptyVisitorState(),
        mode === "full" ? "full_sleep" : "nap",
        at,
      ),
    }));
    setMemories((prev) => {
      const next = { ...prev };
      for (const id of RESIDENT_IDS) {
        next[id] = shiftResidentMemoryEmotion(
          next[id],
          id,
          sleepTransitionEmotionDelta({
            actorId: id,
            action: mode === "full" ? "full_sleep" : "nap",
          }),
          at,
        );
      }
      return next;
    });
    onCloseHouse();
    showToast(outcome.summary);
  };

  const finishBugGame = (score: number, jumpMs: number) => {
    if (settledGameRef.current === gameToken) return;
    settledGameRef.current = gameToken;
    const index = pestPlotRef.current;
    if (score < BUG_PASS_SCORE) {
      if (index !== null) {
        setPlots((ps) =>
          ps.map((plot, i) =>
            i === index
              ? { ...plot, pestDamaged: true, fertilized: false }
              : plot,
          ),
        );
      }
      showToast(
        `仅抓到 ${score}/${BUG_PASS_SCORE} 只虫，除虫失败！虫害仍在且该株失去优质品资格`,
      );
      return;
    }
    if (index !== null)
      setPlots((ps) =>
        ps.map((plot, i) =>
          i === index ? { ...plot, pestCleared: true } : plot,
        ),
      );
    const earned = compostReward(score);
    const reward =
      bagStacks(seeds, economy.inventory, gear.extras, compost + earned)
        .length <= bagCap
        ? earned
        : 0;
    setCompost((c) => c + reward);
    setTimeShift((s) => s + jumpMs);
    const mins = Math.max(1, Math.round(jumpMs / MINUTE));
    showToast(`除虫成功！抓了 ${score} 只虫 · 肥料 +${reward} · 生长加速 ${mins} 分钟`);
  };

  const plantFromBag = (kind: CropKind, plotIndex: number): boolean => {
    if (!beginAction()) return false;
    const t = eventTime() + timeShift;
    const target = plots[plotIndex];
    if (!target || target.crop) {
      showToast("这块地已经种了作物");
      return false;
    }
    const approach = plotApproach(plotIndex);
    moveTo(approach.x, approach.y);
    const planted = plantPlotWithSeed(plotIndex, kind, t);
    if (planted) onCloseBag();
    return planted;
  };

  const pickStack = (stack: BagStack) => {
    setInspectCan(stack.type === "can");
    if (stack.type === "seed" && stack.kind) {
      equipSeed(stack.kind);
      onCloseBag();
      showToast("已选中 " + CROP_ART[stack.kind].label + "种子");
    } else if (stack.type === "can")
      setBagDetail(
        CAN_TIERS[canUpgrade] +
          " · 水量 " +
          water +
          "/" +
          waterCap +
          " · 锈蚀 " +
          gear.rust +
          "%",
      );
    else if (stack.type === "hoe") setBagDetail("锄头耐久 " + gear.hoe + "/40");
    else if (stack.type === "compost") {
      equipCompost();
      onCloseBag();
      showToast("请选择要施肥的作物");
    } else if (stack.extra === "growth" || stack.extra === "repellent") {
      equipSupply(stack.extra);
      onCloseBag();
      showToast("请选择要用药的作物");
    } else
      setBagDetail(
        stack.kind
          ? CROP_ART[stack.kind].label +
              " · " +
              QUALITY[
                Math.min(
                  4,
                  qualityOf(stack.kind) + (stack.type === "premium" ? 1 : 0),
                )
              ].label
          : "旅行商人的铜铃纪念品",
      );
  };

  const resetFarm = async () => {
    const syncFreshRefs = (at: number) => {
      workResources.current = {
        plots: Array.from({ length: PLOT_COUNT }, () => emptyPlot(at)),
        water: 0,
        waterCap: canCapacity(0),
        timeShift: 0,
        irrigation: 0,
        rust: 0,
        canTier: 0,
      };
      prevLevelRef.current = 1;
      actionBusy.current = false;
      settledResidentWork.current.clear();
      lastWeatherPulseKey.current = "";
      maintenanceCheckedDateRef.current = "";
      horrorOvernightCheckedDayRef.current = 0;
    };
    syncFreshRefs(eventTime());
    await resetFarmSave();
    syncFreshRefs(eventTime());
  };

  const bulkHarvest = () => {
    if (!beginAction()) return;
    const t = eventTime() + timeShift;
    const ready = plots.flatMap((plot, i) =>
      plot.crop &&
      plotGrowth(plot, t) >= CROP_META[plot.crop].growMs &&
      (!plot.pestProne || plot.pestCleared)
        ? [i]
        : [],
    );
    onCloseBag();
    if (ready.length) collectHarvest(ready, t);
    else showToast("没有可直接收获的作物");
  };

  const bulkWater = () => {
    if (!beginAction()) return;
    onCloseBag();
    if (gear.rust >= 100) {
      showToast("水壶锈住了，请找铁匠清理");
      return;
    }
    const wear = canWaterRust(canUpgrade);
    const usable = Math.min(water, Math.ceil((100 - gear.rust) / wear));
    const result = waterFarmPlots(
      plots,
      usable,
      eventTime() + timeShift,
      wetDuration(maintenanceSuspended ? 0 : economy.irrigation),
    );
    if (!result.ids.length) {
      showToast("没有可浇的田地，或水壶已空");
      return;
    }
    setPlots(result.plots);
    setWater(water - result.ids.length);
    setGear((g) => ({
      ...g,
      rust: Math.min(100, g.rust + result.ids.length * wear),
    }));
    record("water", result.ids.length);
    playSfx("farm_water", { volume: 0.74, rate: 1.05 });
    showToast(`已照料 ${result.ids.length} 块田地`);
  };

  function applyGiftToResident(who: ResidentId, item: GiftItemId) {
    const nowAt = eventTime();
    const dateKey = realDate(nowAt);
    const giftedToday =
      town.giftCounts?.date === dateKey
        ? (town.giftCounts.counts[who] ?? 0)
        : 0;
    const outcome = evaluateResidentGift(
      who,
      item,
      memories[who],
      giftedToday,
      nowAt,
    );
    setMemories((prev) => ({ ...prev, [who]: outcome.nextMemory }));
    const itemText = giftLabel(item);
    setThreads((prev) => ({
      ...prev,
      [who]: [
        ...prev[who],
        {
          id: `gift-${chatId()}`,
          role: "user" as const,
          text: `（送给你一份${itemText}）`,
          gift: {
            kind: "gift" as const,
            itemLabel: itemText,
            itemId: item,
            quantity: 1,
            recipientName: RESIDENTS[who].name,
            tier: outcome.tier,
            affinityDelta: outcome.affinityDelta,
            rewardLabel: outcome.reward?.label,
            inventoryConsumed: true,
          },
        },
        {
          id: `${chatId()}-gift`,
          role: "assistant" as const,
          text: outcome.reply,
        },
      ].slice(-40),
    }));
    setTown((prev) => {
      const baseCounts =
        prev.giftCounts?.date === dateKey ? prev.giftCounts.counts : {};
      const nextEvents = outcome.rumor
        ? [
            ...prev.events.filter(
              (ev) => ev.expiresAt > nowAt && ev.title !== outcome.rumor!.title,
            ),
            outcome.rumor,
          ].slice(-12)
        : prev.events;
      return {
        ...prev,
        events: nextEvents,
        giftCounts: {
          date: dateKey,
          counts: { ...baseCounts, [who]: outcome.countsToday },
        },
      };
    });
    if (outcome.reward) {
      const reward = outcome.reward;
      if (reward.kind === "coins") setCoins((c) => c + reward.amount);
      else if (reward.kind === "compost") {
        if (bagStacks(seeds, economy.inventory, gear.extras, compost + reward.amount).length <= bagCap) {
          setCompost((c) => c + reward.amount);
        }
      } else if (reward.kind === "seed" && reward.crop) {
        const rewardCrop = reward.crop;
        setSeeds((s) => ({
          ...s,
          [rewardCrop]: s[rewardCrop] + reward.amount,
        }));
      }
    }
    const deltaNote =
      outcome.affinityDelta > 0
        ? `好感 +${outcome.affinityDelta}`
        : "今日送礼好感已达上限";
    const rewardNote = outcome.reward ? ` · 回礼：${outcome.reward.label}` : "";
    playSfx("farm_gift", { volume: 0.74 });
    showToast(
      `送给${RESIDENTS[who].name}「${itemText}」· ${deltaNote}${rewardNote}`,
    );
  }

  function handleGiveCrop(who: ResidentId, crop: CropKind) {
    if (!loaded || loadFailed) return;
    const rest = consume(economy.inventory[crop], 1);
    if (!rest) {
      showToast(`仓库里没有足够的${giftLabel(crop)}`);
      return;
    }
    setEconomy((prev) => ({
      ...prev,
      inventory: { ...prev.inventory, [crop]: rest },
    }));
    applyGiftToResident(who, crop);
  }

  function handleGiveDish(who: ResidentId, recipe: Recipe) {
    if (!loaded || loadFailed) return;
    if (isMaintenanceSuspended(economy, eventTime())) {
      showToast("今日维护费未缴，厨房暂停营业，请先在集市补缴");
      return;
    }
    const nextInventory = craft(economy.inventory, recipe, coins);
    if (!nextInventory) {
      showToast(`材料或dark币不足，暂无法现做${recipe.label}`);
      return;
    }
    setCoins((c) => Math.max(0, c - recipe.fee));
    setEconomy((prev) => ({ ...prev, inventory: nextInventory }));
    applyGiftToResident(who, recipe.id);
  }

  function handleGiveCharm(who: ResidentId) {
    if (!loaded || loadFailed || gear.extras.charm <= 0) return;
    setGear((prev) => ({
      ...prev,
      extras: { ...prev.extras, charm: Math.max(0, prev.extras.charm - 1) },
    }));
    applyGiftToResident(who, "charm");
  }

  function handleFulfillWish(wish: ResidentWish) {
    if (!beginAction()) return;
    const latestWish = dailyWishes.find((w) => w.id === wish.id);
    if (!latestWish || latestWish.fulfilled || wish.fulfilled) return;
    const rest = consume(economy.inventory[latestWish.crop], latestWish.quantity);
    if (!rest) {
      showToast(`仓库里${giftLabel(latestWish.crop)}不足 ${latestWish.quantity} 份`);
      return;
    }
    const nowAt = eventTime();
    const nextInv = { ...economy.inventory, [latestWish.crop]: rest };
    setEconomy((prev) => {
      const latestRest = consume(prev.inventory[latestWish.crop], latestWish.quantity);
      if (!latestRest) return prev;
      return {
        ...prev,
        inventory: { ...prev.inventory, [latestWish.crop]: latestRest },
      };
    });
    setCoins((c) => c + latestWish.rewardCoins);
    if (bagStacks(seeds, nextInv, gear.extras, compost + 1).length <= bagCap) {
      setCompost((c) => c + 1);
    }
    setMemories((prev) => {
      const current = prev[latestWish.resident];
      const boosted = recordVerifiedGiftMemory(
        {
          ...current,
          affinity: Math.min(100, current.affinity + 8),
          mood: "开心",
        },
        {
          who: latestWish.resident,
          itemId: latestWish.crop,
          itemLabel: giftLabel(latestWish.crop),
          quantity: latestWish.quantity,
          tier: "loved",
          source: "wish",
          note: `客人帮我实现了今日心愿，从背包实际送来 ${latestWish.quantity} 份${giftLabel(latestWish.crop)}（${latestWish.reason}），特别暖心。`,
          at: nowAt,
        },
      );
      return { ...prev, [latestWish.resident]: boosted };
    });
    const thankLine =
      latestWish.resident === "chicken"
        ? `咕咕咕！太好啦，收到 ${latestWish.quantity} 份${giftLabel(latestWish.crop)}，坤坤把小奖励偷偷塞给你！`
        : `哇，真的送来 ${latestWish.quantity} 份${giftLabel(latestWish.crop)}啦！正好派上大用场，这 ${latestWish.rewardCoins} dark币和有机肥你一定要收下！`;
    setThreads((prev) => ({
      ...prev,
      [latestWish.resident]: [
        ...prev[latestWish.resident],
        {
          id: `wish-${chatId()}`,
          role: "user" as const,
          text: `（帮你实现心愿：送来 ${latestWish.quantity} 份${giftLabel(latestWish.crop)}）`,
          gift: {
            kind: "wish" as const,
            itemLabel: giftLabel(latestWish.crop),
            itemId: latestWish.crop,
            quantity: latestWish.quantity,
            recipientName: RESIDENTS[latestWish.resident].name,
            tier: "loved" as const,
            affinityDelta: 8,
            rewardLabel: `${latestWish.rewardCoins} dark币 · 1 有机肥`,
            inventoryConsumed: true,
          },
        },
        {
          id: `${chatId()}-wish`,
          role: "assistant" as const,
          text: thankLine,
        },
      ].slice(-40),
    }));
    setTown((prev) => {
      const baseWishes =
        prev.wishes &&
        prev.wishes.length > 0 &&
        prev.wishes[0].date === latestWish.date
          ? prev.wishes
          : dailyWishes;
      if (baseWishes.some((w) => w.id === latestWish.id && w.fulfilled)) return prev;
      const nextWishes = baseWishes.map((w) =>
        w.id === latestWish.id ? { ...w, fulfilled: true } : w,
      );
      const rumor = {
        id: `wish-rumor-${nowAt}-${latestWish.resident}`,
        title: `${RESIDENTS[latestWish.resident].name}的今日心愿实现啦`,
        detail: `客人贴心送来 ${latestWish.quantity} 份${giftLabel(latestWish.crop)}，${RESIDENTS[latestWish.resident].name}乐得合不拢嘴。`,
        kind: "rumor" as const,
        knownBy: [latestWish.resident],
        hotspot: "plaza" as const,
        createdAt: nowAt,
        expiresAt: nowAt + 12 * 3600_000,
      };
      return {
        ...prev,
        wishes: nextWishes,
        events: [
          ...prev.events.filter(
            (ev) => ev.expiresAt > nowAt && ev.title !== rumor.title,
          ),
          rumor,
        ].slice(-12),
      };
    });
    showToast(
      `实现${RESIDENTS[latestWish.resident].name}的心愿！+${latestWish.rewardCoins} dark币 · +1 有机肥 · +8 好感`,
    );
  }

  function handleCompleteFocus(
    minutes: number,
    companions: ResidentId[],
    topic: string,
  ) {
    const nowAt = eventTime();
    const res = settleFocusSession({
      stats: focusStats,
      memories,
      minutes,
      companions,
      topic,
      at: nowAt,
    });
    const capped = applyDailyStudyCoinCap(economy, res.rewardCoins, nowAt);
    setEconomy((prev) =>
      applyDailyStudyCoinCap(prev, res.rewardCoins, nowAt).nextEconomy,
    );
    setMemories(res.nextMemories);
    if (capped.grantedCoins > 0) setCoins((c) => c + capped.grantedCoins);
    if (res.rewardCompost > 0 && bagStacks(seeds, economy.inventory, gear.extras, compost + res.rewardCompost).length <= bagCap)
      setCompost((c) => c + res.rewardCompost);
    setTimeShift((s) => s + res.growthBoostMs);
    setTown((prev) => ({ ...prev, focus: res.nextStats }));
    const coinText =
      capped.grantedCoins > 0
        ? `+${capped.grantedCoins} dark币`
        : "今日学习领币已达 60 上限";
    showToast(
      `伴读完成！${coinText}${res.rewardCompost ? " · +1 有机肥" : ""} · 作物加速生长${capped.cappedOut && capped.grantedCoins > 0 ? "（已达每日 60 币上限）" : ""}`,
    );
    return res.note;
  }

  function handleHostFestival(recipe?: Recipe) {
    if (!loaded || loadFailed) return null;
    if (recipe) {
      const nextInv = craft(economy.inventory, recipe, coins);
      if (!nextInv) {
        showToast(`材料或dark币不足，暂无法现做${recipe.label}`);
        return null;
      }
      setCoins((c) => Math.max(0, c - recipe.fee));
      setEconomy((prev) => ({ ...prev, inventory: nextInv }));
    }
    const nowAt = eventTime();
    const res = hostCampfireGathering({
      festival: activeFestival,
      day,
      memories,
      dishLabel: recipe?.label,
      at: nowAt,
    });
    setMemories(res.nextMemories);
    setTown((prev) => ({
      ...prev,
      postcards: [...(prev.postcards ?? []), res.postcard].slice(-16),
      events: [
        ...prev.events.filter(
          (ev) => ev.expiresAt > nowAt && ev.title !== res.townEvent.title,
        ),
        res.townEvent,
      ].slice(-12),
    }));
    showToast(
      `「${activeFestival.title}」点亮广场篝火！全家好感 +${res.affinityBoost}，已收藏纪念明信片`,
    );
    return res.postcard;
  }

  function handleSpendFishingBait(): { ok: boolean; label: string } {
    if (fishingBook.rodBroken) {
      return { ok: false, label: `鱼竿断线中，需花 ${FISHING_ROD_REPAIR_COST} dark币修好后再甩竿` };
    }
    const nowAt = eventTime();
    if (fishingDailyRemaining(fishingBook, nowAt) <= 0) {
      return { ok: false, label: `今日鱼群已歇息（${FISHING_DAILY_CAST_LIMIT}/${FISHING_DAILY_CAST_LIMIT} 竿），明天再来吧` };
    }
    if (economy.inventory.wheat.normal > 0) {
      const rest = consume(economy.inventory.wheat, 1);
      if (rest) {
        setEconomy((prev) => ({ ...prev, inventory: { ...prev.inventory, wheat: rest } }));
        setTown((prev) => ({ ...prev, fishing: recordFishingCast(prev.fishing ?? emptyFishingBook(), nowAt) }));
        return { ok: true, label: "1 份普通小麦作饵" };
      }
    }
    if (coins >= FISHING_BAIT_COIN_COST) {
      setCoins((c) => Math.max(0, c - FISHING_BAIT_COIN_COST));
      setTown((prev) => ({ ...prev, fishing: recordFishingCast(prev.fishing ?? emptyFishingBook(), nowAt) }));
      return { ok: true, label: `${FISHING_BAIT_COIN_COST} dark币购买鱼饵` };
    }
    return {
      ok: false,
      label: `没有普通小麦，且不足 ${FISHING_BAIT_COIN_COST} dark币买饵`,
    };
  }

  function handleFishingMiss(): { rodBroken: boolean } {
    const rodBroken = Math.random() < FISHING_MISS_BREAK_CHANCE;
    setTown((prev) => ({
      ...prev,
      fishing: {
        ...(prev.fishing ?? emptyFishingBook()),
        totalCasts: (prev.fishing?.totalCasts ?? 0) + 1,
        ...(rodBroken ? { rodBroken: true } : {}),
      },
    }));
    if (rodBroken) {
      showToast(`鱼挣脱把鱼线扯断了！需 ${FISHING_ROD_REPAIR_COST} dark币修竿`);
    }
    return { rodBroken };
  }

  function handleRepairFishingRod(): boolean {
    if (!beginAction()) return false;
    if (!fishingBook.rodBroken) return false;
    if (coins < FISHING_ROD_REPAIR_COST) {
      showToast(`修竿需要 ${FISHING_ROD_REPAIR_COST} dark币`);
      return false;
    }
    setCoins((c) => Math.max(0, c - FISHING_ROD_REPAIR_COST));
    setTown((prev) => {
      const curBook = prev.fishing ?? emptyFishingBook();
      if (!curBook.rodBroken) return prev;
      return {
        ...prev,
        fishing: {
          ...curBook,
          rodBroken: false,
        },
      };
    });
    playSfx("farm_level_up", { volume: 0.65 });
    showToast(`鱼竿已换新线（-${FISHING_ROD_REPAIR_COST} dark币）`);
    return true;
  }

  function handleFishingCatch(outcome: CatchOutcome) {
    const nextBook = applyFishingCatch(fishingBook, outcome);
    setTown((prev) => ({ ...prev, fishing: nextBook }));
    if (outcome.kind === "bottle") {
      const canAddCompost =
        outcome.isNewBottle &&
        bagStacks(seeds, economy.inventory, gear.extras, compost + 1).length <= bagCap;
      if (canAddCompost) {
        setCompost((c) => c + 1);
      }
      showToast(
        outcome.isNewBottle
          ? `捞到新漂流瓶「${outcome.bottle.title}」${canAddCompost ? " · +1 有机肥" : " · 已入图鉴"}`
          : `再次捞到「${outcome.bottle.title}」，重温了一份温柔纸条`,
      );
    } else {
      if (outcome.luckyBonus) {
        setMemories((prev) => ({
          ...prev,
          weigang: {
            ...prev.weigang,
            affinity: Math.min(100, prev.weigang.affinity + 1),
          },
        }));
      }
      showToast(
        `钓起 ${FISH_META[outcome.fish].label}${outcome.isNewRecord ? "（新图鉴！）" : ""}`,
      );
    }
  }

  function handleSellFish(fish: FishKind) {
    if (!beginAction()) return;
    const res = sellFishFromBook(fishingBook, fish);
    if (res.sold <= 0) return;
    setTown((prev) => {
      const curBook = prev.fishing ?? emptyFishingBook();
      const latestRes = sellFishFromBook(curBook, fish);
      if (latestRes.sold <= 0) return prev;
      return { ...prev, fishing: latestRes.nextBook };
    });
    setCoins((c) => c + res.earned);
    showToast(`出售 ${res.sold} 条${FISH_META[fish].label} · +${res.earned} dark币`);
  }

  function handleCookFishSoup() {
    if (!beginAction()) return;
    const res = cookFishSoupFromBook(fishingBook);
    if (!res.ok) {
      showToast("鱼篓里没有可用于煲汤的银鲫或锦鲤");
      return;
    }
    const nowAt = eventTime();
    const today = realDate(nowAt);
    const alreadySoupToday = fishingBook.soupDate === today;
    setMemories((prev) => {
      const next = { ...prev };
      for (const id of RESIDENT_IDS) {
        const shifted = shiftResidentMemoryEmotion(
          next[id],
          id,
          { joy: 10, energy: 6, calm: 6, social: 8, reason: "喝了刚炖好的鲜鱼豆腐汤" },
          nowAt,
        );
        next[id] = {
          ...shifted,
          affinity: alreadySoupToday ? shifted.affinity : Math.min(100, shifted.affinity + 2),
          mood: "开心",
        };
      }
      return next;
    });
    setTown((prev) => {
      const curBook = prev.fishing ?? emptyFishingBook();
      const latestRes = cookFishSoupFromBook(curBook);
      if (!latestRes.ok) return prev;
      return {
        ...prev,
        fishing: { ...latestRes.nextBook, soupDate: today },
        events: [
          ...prev.events.filter((ev) => ev.expiresAt > nowAt),
          {
            id: `fish-soup-${nowAt}`,
            title: "院子里飘起鲜鱼豆腐汤的香味",
            detail:
              "顾用刚从池塘钓起的新鲜河鱼熬了一大锅奶白鲜鱼汤，全家人都闻香而来。",
            kind: "rumor" as const,
            knownBy: ["gu", "weigang"] as ResidentId[],
            hotspot: "houseDoor" as const,
            createdAt: nowAt,
            expiresAt: nowAt + 12 * 3600_000,
          },
        ].slice(-12),
      };
    });
    playSfx("farm_cook", { volume: 0.76 });
    showToast(
      alreadySoupToday
        ? "又炖好一锅鲜鱼豆腐汤！大家心情愉悦（今日全员好感加成已生效过）"
        : "炖好一锅鲜鱼豆腐汤！全员好感 +2 · 心情大好",
    );
  }

  function handleClaimStoryChapter(who: ResidentId) {
    if (!beginAction()) return;
    const nowAt = eventTime();
    const res = claimStoryChapter({
      who,
      progress: storyProgress,
      memories,
      day,
      at: nowAt,
    });
    if (!res) return;
    setMemories(res.nextMemories);
    setTown((prev) => {
      const curStories = prev.stories ?? emptyStoryProgress();
      if ((curStories.acts[who] ?? 0) >= res.chapter.act) return prev;
      return { ...prev, stories: res.nextProgress };
    });
    if (res.chapter.rewardCoins > 0) {
      setCoins((c) => c + res.chapter.rewardCoins);
    }
    if (res.chapter.rewardCompost > 0 && bagStacks(seeds, economy.inventory, gear.extras, compost + res.chapter.rewardCompost).length <= bagCap)
      setCompost((c) => c + res.chapter.rewardCompost);
    if (res.chapter.rewardGrowthMin && res.chapter.rewardGrowthMin > 0) {
      setTimeShift((s) => s + res.chapter.rewardGrowthMin! * MINUTE);
    }
    playSfx("farm_level_up", { volume: 0.74 });
    const parts = [
      res.chapter.rewardCompost > 0 ? `+${res.chapter.rewardCompost} 有机肥` : "",
      res.chapter.rewardGrowthMin ? `生长加速 ${res.chapter.rewardGrowthMin} 分钟` : "",
    ].filter(Boolean);
    showToast(
      `解锁${RESIDENTS[who].name}第 ${res.chapter.act} 幕「${res.chapter.title}」${parts.length ? ` · ${parts.join(" · ")}` : ""}`,
    );
  }

  function handleHostFamilyFeast() {
    if (!beginAction()) return;
    const nowAt = eventTime();
    const today = realDate(nowAt);
    const used = economy.feastCount?.date === today ? economy.feastCount.count : 0;
    if (used >= FEAST_DAILY_LIMIT) {
      showToast(`今天已经举办过 ${FEAST_DAILY_LIMIT} 次丰盛加餐了，明天再来`);
      return;
    }
    if (coins < FEAST_COST) {
      showToast(`全家丰盛加餐需要 ${FEAST_COST} dark币`);
      return;
    }
    setCoins((c) => Math.max(0, c - FEAST_COST));
    setEconomy((prev) => ({
      ...prev,
      feastCount: { date: today, count: used + 1 },
    }));
    setTimeShift((s) => s + 45 * MINUTE);
    setMemories((prev) => {
      const next = { ...prev };
      for (const id of RESIDENT_IDS) {
        const shifted = shiftResidentMemoryEmotion(
          next[id],
          id,
          { joy: 16, energy: 18, calm: 12, social: 14, reason: "全家围坐享用了丰盛加餐" },
          nowAt,
        );
        next[id] = {
          ...shifted,
          affinity: Math.min(100, shifted.affinity + 3),
          mood: "开心",
        };
      }
      return next;
    });
    setTown((prev) => ({
      ...prev,
      visitors: applySleepDeprivationRecovery(
        prev.visitors ?? emptyVisitorState(),
        "meal",
        nowAt,
      ),
      events: [
        ...prev.events.filter((ev) => ev.expiresAt > nowAt),
        {
          id: `family-feast-${nowAt}`,
          title: "院子里办了一场丰盛加餐",
          detail: "客人掏腰包置办了一大桌好菜，一家人吃得暖融融，干活更有干劲了。",
          kind: "rumor" as const,
          knownBy: [...RESIDENT_IDS],
          hotspot: "plaza" as const,
          createdAt: nowAt,
          expiresAt: nowAt + 14 * 3600_000,
        },
      ].slice(-12),
    }));
    playSfx("farm_cook", { volume: 0.78 });
    showToast(`全家丰盛加餐开席！-${FEAST_COST} dark币 · 全员好感+3 · 作物加速 45 分钟`);
  }

  function handleBuyDecor(id: DecorId) {
    if (!beginAction() || decorState.owned.includes(id)) return;
    const item = getDecorMeta(id);
    if (coins < item.price) {
      showToast(`dark币不足，需要 ${item.price} dark币`);
      return;
    }
    const nowAt = eventTime();
    const firstNoticer =
      id === "pond_lantern"
        ? "weigang"
        : id === "windmill"
          ? "xiaoba"
          : id === "campfire_ring"
            ? "yujie"
            : "gu";
    const ev = buildDecorAnnouncementEvent(id, firstNoticer, nowAt);
    setCoins((c) => Math.max(0, c - item.price));
    setTown((prev) => {
      const curDecor = prev.decor ?? emptyDecorState();
      if (curDecor.owned.includes(id)) return prev;
      return {
        ...prev,
        decor: {
          owned: [...curDecor.owned, id],
          placed: curDecor.placed.includes(id)
            ? curDecor.placed
            : [...curDecor.placed, id],
          announced: curDecor.announced.includes(id)
            ? curDecor.announced
            : [...curDecor.announced, id],
        },
        events: [
          ...prev.events.filter((e) => e.expiresAt > nowAt && e.title !== ev.title),
          ev,
        ].slice(-12),
      };
    });
    showToast(
      `已购置并摆出「${item.label}」！${RESIDENTS[firstNoticer].name}一眼就注意到啦`,
    );
  }

  function handleToggleDecor(id: DecorId) {
    if (!decorState.owned.includes(id)) return;
    const isPlaced = decorState.placed.includes(id);
    const nextPlaced = isPlaced
      ? decorState.placed.filter((x) => x !== id)
      : [...decorState.placed, id];
    setTown((prev) => ({
      ...prev,
      decor: { ...decorState, placed: nextPlaced },
    }));
    showToast(
      isPlaced
        ? `已暂时收起「${getDecorMeta(id).label}」`
        : `已将「${getDecorMeta(id).label}」摆进院子`,
    );
  }

  function handleWakeResident(who: Exclude<ResidentId, "chicken">) {
    const nowAt = eventTime();
    setWokenNightState((prev) => {
      const list = prev.day === day ? prev.ids : [];
      if (list.includes(who)) return prev;
      return { day, ids: [...list, who] };
    });
    setMemories((prev) => ({
      ...prev,
      [who]: shiftResidentMemoryEmotion(
        prev[who],
        who,
        sleepTransitionEmotionDelta({ actorId: who, action: "wake_up" }),
        nowAt,
      ),
    }));
    const line = WAKE_UP_LINES[who];
    setThreads((prev) => ({
      ...prev,
      [who]: [
        ...prev[who],
        { id: `${chatId()}-wake`, role: "assistant" as const, text: line },
      ].slice(-40),
    }));
    onCloseHouse();
    showToast(`叫醒了${RESIDENTS[who].name}：「${line.slice(0, 26)}…」`);
  }

  function handleTuckInResident(who: Exclude<ResidentId, "chicken">) {
    const nowAt = eventTime();
    if (tuckedIdsToday.includes(who)) return;
    setTown((prev) => {
      const curIds = prev.tuckedIn?.day === day ? prev.tuckedIn.ids : [];
      if (curIds.includes(who)) return prev;
      return {
        ...prev,
        tuckedIn: { day, ids: [...curIds, who] },
        visitors: applySleepDeprivationRecovery(
          prev.visitors ?? emptyVisitorState(),
          "tuck_in",
          nowAt,
        ),
      };
    });
    setMemories((prev) => ({
      ...prev,
      [who]: {
        ...shiftResidentMemoryEmotion(
          prev[who],
          who,
          {
            ...sleepTransitionEmotionDelta({ actorId: who, action: "tuck_in" }),
            energy: 12,
          },
          nowAt,
        ),
        affinity: Math.min(100, prev[who].affinity + 2),
      },
    }));
    showToast(TUCK_IN_REACTIONS[who]);
  }

  function summonHorrorVisitor() {
    if (!loaded || loadFailed) return;
    const nowAt = eventTime();
    const aftermath = recordHorrorAftermathToFamily(memories, nowAt);
    setMemories(aftermath.nextMemories);
    setTown((prev) => {
      const curV = prev.visitors ?? emptyVisitorState();
      return {
        ...prev,
        visitors: {
          ...curV,
          horrorActive: true,
          lastHorrorDay: day,
          horrorTriggeredAt: nowAt,
          sleepDeprivedDay: day,
          sleepDeprivedSeverity: "mild",
        },
        events: [
          ...prev.events.filter(
            (e) => e.expiresAt > nowAt && e.title !== aftermath.event.title,
          ),
          aftermath.event,
        ].slice(-12),
      };
    });
    onCloseTown();
    playSfx("horror_appear", { ignoreCooldown: true, volume: 0.76 });
    showToast("⚠ 恐怖徐睡阴扛着幽蓝电脑闯进院子打瓦啦！快去点他把人赶走！");
  }

  function applyVisitorGift(who: NormalVisitorId, item: CropKind | Recipe["id"]) {
    const nowAt = eventTime();
    const res = evaluateVisitorGift(
      who,
      item,
      visitorState.records[who],
      nowAt,
      whaleSync,
    );
    const displayProfile = resolveVisitorDisplayProfile(who, whaleSync);
    setTown((prev) => {
      const curV = prev.visitors ?? emptyVisitorState();
      return {
        ...prev,
        visitors: {
          ...curV,
          records: { ...curV.records, [who]: res.nextRecord },
        },
      };
    });
    if (who === "dafeiyu" && whaleSyncEnabled) {
      useWhaleMemory
        .getState()
        .applyMood(farmDeltaToWhaleEmotionDelta(res.emotionDelta), nowAt);
      useWhaleMemory.getState().bumpBond("interaction", nowAt);
      useWhalePet.getState().feed();
    }
    const label = giftLabel(item);
    setVisitorThreads((prev) => ({
      ...prev,
      [who]: [
        ...prev[who],
        {
          id: `vg-${chatId()}`,
          role: "user" as const,
          text: `（送给来串门的${displayProfile.name}一份${label}）`,
          gift: {
            kind: "gift" as const,
            itemLabel: label,
            itemId: item,
            quantity: 1,
            recipientName: displayProfile.name,
            affinityDelta: res.affinityDelta,
            inventoryConsumed: true,
          },
        },
        { id: `${chatId()}-vg`, role: "assistant" as const, text: res.reply },
      ].slice(-36),
    }));
    playSfx(who === "dafeiyu" ? "whale_cute_happy" : "farm_gift", {
      volume: 0.74,
    });
    showToast(
      `招待${displayProfile.name}「${label}」${res.affinityDelta > 0 ? ` · 好感 +${res.affinityDelta}` : " · 今日好感已满"}`,
    );
  }

  function handleVisitorGiveCrop(who: NormalVisitorId, crop: CropKind) {
    const rest = consume(economy.inventory[crop], 1);
    if (!rest) {
      showToast(`仓库里没有足够的${giftLabel(crop)}`);
      return;
    }
    setEconomy((prev) => ({
      ...prev,
      inventory: { ...prev.inventory, [crop]: rest },
    }));
    applyVisitorGift(who, crop);
  }

  function handleVisitorGiveDish(who: NormalVisitorId, recipe: Recipe) {
    const nextInv = craft(economy.inventory, recipe, coins);
    if (!nextInv) {
      showToast(`材料或dark币不足，暂无法现做${recipe.label}`);
      return;
    }
    setCoins((c) => Math.max(0, c - recipe.fee));
    setEconomy((prev) => ({ ...prev, inventory: nextInv }));
    applyVisitorGift(who, recipe.id);
  }

  function handleBanishHorror(method: HorrorBanishMethod): boolean {
    if (!beginAction() || !visitorState.horrorActive) return false;
    const nowAt = eventTime();
    const res = resolveHorrorBanish(method, nowAt);
    const cost = res.rewardCoins < 0 ? Math.abs(res.rewardCoins) : 0;
    if (cost > 0 && coins < cost) {
      showToast(`dark币不足，需要 ${cost} dark币`);
      return false;
    }
    if (res.rewardCoins !== 0) {
      setCoins((c) => Math.max(0, c + res.rewardCoins));
    }
    setMemories((prev) => {
      const next = { ...prev };
      for (const id of RESIDENT_IDS) {
        next[id] = shiftResidentMemoryEmotion(
          next[id],
          id,
          {
            joy: method === "trick_foreign_girl" ? 8 : 3,
            calm: 6,
            reason: "恐怖徐睡阴终于被赶出农场啦",
          },
          nowAt,
        );
      }
      return next;
    });
    setTown((prev) => {
      const curV = prev.visitors ?? emptyVisitorState();
      if (!curV.horrorActive) return prev;
      const deprivation = computeHorrorSleepDeprivation({
        triggeredAt: curV.horrorTriggeredAt || nowAt,
        banishedAt: nowAt,
        day,
      });
      return {
        ...prev,
        visitors: {
          ...curV,
          horrorActive: false,
          horrorBanishedCount: curV.horrorBanishedCount + 1,
          ...deprivation,
        },
        events: [
          ...prev.events.filter(
            (e) => e.expiresAt > nowAt && e.title !== res.rumor.title,
          ),
          res.rumor,
        ].slice(-12),
      };
    });
    setVisitorThreads((prev) => ({
      ...prev,
      dark_xushuiyin: [
        ...prev.dark_xushuiyin,
        { id: `${chatId()}-banish`, role: "assistant" as const, text: res.reply },
      ].slice(-36),
    }));
    playSfx("horror_banish", { ignoreCooldown: true, volume: 0.78 });
    showToast(res.toast);
    return true;
  }

  function handleTriggerRandomEvent(force = true) {
    const nowAt = eventTime();
    const picked = pickFarmRandomEvent({
      state: randomEventState,
      weather,
      rainbow,
      period,
      season,
      sleepingResidents,
      activeVisitor: activeNormalVisitor,
      at: nowAt,
      force,
    });
    if (!picked) {
      if (force) showToast("院子里风平浪静，稍后再来看看新奇遇吧");
      return;
    }
    setTown((prev) => ({
      ...prev,
      randomEvents: {
        ...(prev.randomEvents ?? emptyRandomEventState()),
        activeEventId: picked.id,
        activeTriggeredAt: nowAt,
      },
    }));
    if (force) {
      onCloseTown();
      onOpenRandomEventModal();
    } else {
      showToast(`✨ 农场新奇遇：${picked.title}`);
    }
  }

  function handleResolveRandomEvent(
    choice: FarmRandomEventChoice,
    options?: {
      stars?: RandomEventStars;
      skipped?: boolean;
      replay?: boolean;
      riskRoll?: number;
      targetEvent?: FarmRandomEventDef;
    },
  ) {
    const ev = options?.targetEvent ?? activeRandomEvent;
    if (!ev) return;
    const nowAt = eventTime();
    const stars: RandomEventStars = options?.stars ?? 1;
    const isReplay = options?.replay === true;

    if (isReplay) {
      setTown((prev) => ({
        ...prev,
        randomEvents: recordRandomEventCompletion(
          prev.randomEvents ?? emptyRandomEventState(),
          ev.id,
          choice.id,
          stars,
          nowAt,
          true,
        ),
      }));
      onCloseRandomEventModal();
      showToast(`重温「${ev.title}」完成（${"★".repeat(stars)}），奇遇志已记录`);
      return;
    }

    const reward = computeRandomEventReward(choice, stars, {
      riskRoll: options?.riskRoll,
    });
    if (reward.coins !== 0) setCoins((c) => Math.max(0, c + reward.coins));
    if (reward.compost > 0) setCompost((n) => n + reward.compost);
    if (reward.waterRefill > 0)
      setWater((w) => Math.min(waterCap, w + reward.waterRefill));
    if (reward.growthBoostMinutes > 0)
      setTimeShift((s) => s + reward.growthBoostMinutes * MINUTE);
    if (reward.toolWearDelta > 0) {
      setGear((g) => ({
        ...g,
        rust: Math.min(100, g.rust + reward.toolWearDelta),
        bagWear: Math.min(100, g.bagWear + reward.toolWearDelta),
      }));
    }

    const episodeText = formatRandomEventEpisode(
      ev,
      choice,
      stars,
      reward.perfectTriggered,
    );
    setMemories((prev) => {
      const next = { ...prev };
      for (const id of ev.participants) {
        const shifted = shiftResidentMemoryEmotion(
          next[id],
          id,
          reward.emotionDelta,
          nowAt,
        );
        const withAffinity = {
          ...shifted,
          affinity: Math.min(100, shifted.affinity + reward.affinityDelta),
        };
        next[id] = appendEpisode(withAffinity, {
          id: `re-${ev.id}-${nowAt}-${id}`,
          kind: "npc_talk",
          source: "system",
          text: episodeText,
          actors: ["player", ...ev.participants.filter((pid) => pid !== id)],
          tags: [ev.badge, "奇遇", ...extractMemoryTags(episodeText)].slice(0, 12),
          importance: reward.perfectTriggered ? 8 : 6,
          ...(reward.perfectTriggered ? { emotion: "happy" } : {}),
          privacy: "public",
          at: nowAt,
        });
      }
      return next;
    });

    if (ev.preferredVisitor === "dafeiyu" && whaleSyncEnabled) {
      useWhaleMemory
        .getState()
        .applyMood(farmDeltaToWhaleEmotionDelta(reward.emotionDelta), nowAt);
      useWhaleMemory.getState().bumpBond("interaction", nowAt);
    }

    setTown((prev) => {
      const prevRE = prev.randomEvents ?? emptyRandomEventState();
      const nextRandomEvents = recordRandomEventCompletion(
        prevRE,
        ev.id,
        choice.id,
        stars,
        nowAt,
        false,
      );
      const nextStories = ev.albumMoment
        ? appendEncounterAlbumMoment(prev.stories ?? emptyStoryProgress(), {
            id: `re-${ev.id}`,
            resident: ev.albumMoment.resident,
            title: ev.albumMoment.title,
            quote: ev.albumMoment.quote,
            day,
            at: nowAt,
          })
        : prev.stories;
      const extraEvent = choice.rumorTitle
        ? [
            {
              id: `re-${ev.id}-${nowAt}`,
              title: choice.rumorTitle,
              detail: choice.rumorDetail ?? choice.outcomeText,
              kind: "rumor" as const,
              knownBy: [...ev.participants],
              hotspot: ev.hotspot,
              createdAt: nowAt,
              expiresAt: nowAt + 18 * 3600_000,
            },
          ]
        : [];
      return {
        ...prev,
        events: [
          ...prev.events.filter((e) => e.expiresAt > nowAt),
          ...extraEvent,
        ].slice(-12),
        randomEvents: nextRandomEvents,
        ...(nextStories !== undefined ? { stories: nextStories } : {}),
      };
    });

    onCloseRandomEventModal();
    if (!reward.riskFailed) onHeroHappyPulse();
    showToast(reward.outcomeText);
  }

  function handleClaimRandomEventMilestone(milestoneCount: number) {
    if (!beginAction()) return;
    const res = claimRandomEventMilestone(randomEventState, milestoneCount);
    if (!res) return;
    if (res.milestone.coins > 0) setCoins((c) => c + res.milestone.coins);
    if (res.milestone.compost > 0) setCompost((n) => n + res.milestone.compost);
    setTown((prev) => ({
      ...prev,
      randomEvents: res.nextState,
    }));
    playSfx("farm_level_up", { volume: 0.74 });
    const parts = [
      res.milestone.coins > 0 ? `+${res.milestone.coins} dark币` : "",
      res.milestone.compost > 0 ? `+${res.milestone.compost} 有机肥` : "",
    ].filter(Boolean);
    showToast(`解锁奇遇里程碑「${res.milestone.title}」· ${parts.join(" · ")}`);
  }

  /* ---------------- 大户型农舍交互与状态变更 ---------------- */
  function handlePickUpClutter(itemId: YujieClutterId, byYujie = false) {
    if (!loaded || loadFailed) return;
    const nowAt = eventTime();
    const nextHouse = removeYujieClutterItem(houseState, itemId, nowAt);
    if (nextHouse === houseState) return;
    const clearedAll = nextHouse.yujieClutter.items.length === 0;
    setTown((prev) => ({
      ...prev,
      house: removeYujieClutterItem(prev.house ?? emptyHouseState(day), itemId, nowAt),
    }));
    setMemories((prev) => {
      const shifted = shiftResidentMemoryEmotion(
        prev.yujie,
        "yujie",
        clearedAll
          ? { joy: 10, calm: 8, reason: "房间被收拾得干干净净，玉洁嘴硬又开心" }
          : { joy: 4, calm: 3, reason: "地板上的衣服被收进衣柜了" },
        nowAt,
      );
      return {
        ...prev,
        yujie: {
          ...shifted,
          affinity: Math.min(100, shifted.affinity + (clearedAll ? 2 : 1)),
        },
      };
    });
    if (clearedAll) {
      playSfx("farm_level_up", { volume: 0.68 });
      showToast(
        byYujie
          ? "玉洁把最后一件也叠进衣柜啦，屋里瞬间清爽！（玉洁好感 +2）"
          : "玉洁的房间收拾得干干净净啦！他嘴硬着夸了你两句（好感 +2）",
      );
    } else {
      showToast(
        byYujie
          ? `玉洁嘀咕着把衣物叠好收起来了（还剩 ${nextHouse.yujieClutter.items.length} 件）`
          : `帮玉洁收好了一件衣服（还剩 ${nextHouse.yujieClutter.items.length} 件 · 好感 +1）`,
      );
    }
  }

  function handleToggleTv() {
    if (!loaded || loadFailed) return;
    const nextOn = !houseState.tv.on;
    setTown((prev) => ({
      ...prev,
      house: toggleHouseTv(prev.house ?? emptyHouseState(day)),
    }));
    showToast(
      nextOn
        ? `打开了客厅电视 · 正在播放「${TV_CHANNELS[houseState.tv.channel].label}」`
        : "已关上客厅电视",
    );
  }

  function handleChangeTvChannel(channel: TVChannelId) {
    if (!loaded || loadFailed) return;
    setTown((prev) => ({
      ...prev,
      house: cycleHouseTvChannel(prev.house ?? emptyHouseState(day), channel),
    }));
    showToast(`客厅电视已切台到「${TV_CHANNELS[channel].label}」`);
  }

  function handleEatMeal() {
    if (!beginAction()) return;
    const nowAt = eventTime();
    const d = new Date(now);
    const curMeal = resolveMealWindow(d.getHours(), d.getMinutes(), day);
    const windowKey = curMeal.active ? curMeal.windowKey : `d${day}#meal-${d.getHours()}`;
    const firstMealInWindow = houseState.dining.lastMealWindowKey !== windowKey;
    setTown((prev) => ({
      ...prev,
      house: markMealEaten(prev.house ?? emptyHouseState(day), windowKey),
      visitors: applySleepDeprivationRecovery(
        prev.visitors ?? emptyVisitorState(),
        "meal",
        nowAt,
      ),
    }));
    setMemories((prev) => {
      const next = { ...prev };
      for (const id of RESIDENT_IDS) {
        const shifted = shiftResidentMemoryEmotion(
          next[id],
          id,
          { joy: 12, energy: 22, calm: 8, social: 10, reason: "一家人围在餐桌前吃了顿热乎饭" },
          nowAt,
        );
        next[id] = {
          ...shifted,
          affinity: firstMealInWindow ? Math.min(100, shifted.affinity + 1) : shifted.affinity,
        };
      }
      return next;
    });
    playSfx("farm_cook", { volume: 0.72 });
    showToast("一家人围桌吃得暖融融的，大家精力恢复了不少！");
  }

  function handleDrinkCalmingSoup() {
    if (!beginAction()) return;
    const nowAt = eventTime();
    setTown((prev) => ({
      ...prev,
      house: markSoupCooked(prev.house ?? emptyHouseState(day), day),
      visitors: applySleepDeprivationRecovery(
        prev.visitors ?? emptyVisitorState(),
        "soup",
        nowAt,
      ),
    }));
    setMemories((prev) => {
      const next = { ...prev };
      for (const id of RESIDENT_IDS) {
        const shifted = shiftResidentMemoryEmotion(
          next[id],
          id,
          { joy: 10, energy: 35, calm: 18, social: 6, reason: "喝了顾熬的热乎安神汤，瞬间清醒多了" },
          nowAt,
        );
        next[id] = {
          ...shifted,
          mood: "开心",
        };
      }
      return next;
    });
    playSfx("farm_cook", { volume: 0.76 });
    showToast("喝下顾炖的热乎安神汤，全员困倦瞬间消除！");
  }

  function handleTriggerYardFeast() {
    if (!beginAction()) return;
    const nowAt = eventTime();
    setTown((prev) => ({
      ...prev,
      house: triggerYardFeast(prev.house ?? emptyHouseState(day), nowAt),
      events: [
        ...prev.events.filter((ev) => ev.expiresAt > nowAt && ev.id !== `yard-feast-${day}`),
        {
          id: `yard-feast-${day}`,
          title: "院子广场正在举办家庭聚餐",
          detail: "全家人端着热菜热汤聚在院子广场围坐聊天，热闹极了。",
          kind: "rumor" as const,
          knownBy: [...RESIDENT_IDS],
          hotspot: "plaza" as const,
          createdAt: nowAt,
          expiresAt: nowAt + 4 * 3600_000,
        },
      ].slice(-12),
    }));
    setMemories((prev) => {
      const next = { ...prev };
      for (const id of RESIDENT_IDS) {
        next[id] = shiftResidentMemoryEmotion(
          next[id],
          id,
          { joy: 10, energy: 14, social: 14, reason: "大家一起去院子广场聚餐啦" },
          nowAt,
        );
      }
      return next;
    });
    onCloseHouse();
    playSfx("farm_cook", { volume: 0.76 });
    showToast("已招呼全员出门聚餐！大伙儿正往院子广场集合～");
  }

  function handleViewPhotoFrame(frameId: HousePhotoFrameId) {
    if (!loaded || loadFailed) return;
    const nowAt = eventTime();
    const res = markPhotoFrameViewed(houseState, frameId);
    if (!res.firstTime) return;
    setTown((prev) => ({
      ...prev,
      house: markPhotoFrameViewed(prev.house ?? emptyHouseState(day), frameId).nextState,
    }));
    setMemories((prev) => {
      const shifted = shiftResidentMemoryEmotion(
        prev[frameId],
        frameId,
        { joy: 12, calm: 6, social: 10, reason: "一起翻看了墙上的合照彩蛋" },
        nowAt,
      );
      const withAffinity = {
        ...shifted,
        affinity: Math.min(100, shifted.affinity + 3),
      };
      return {
        ...prev,
        [frameId]: appendEpisode(withAffinity, {
          id: `house-photo-${frameId}-${nowAt}`,
          kind: "reflection",
          source: "system",
          text: `客人在我房间床头发现了那张珍藏的相框合照彩蛋，笑得挺开心。`,
          actors: ["player"],
          tags: ["相框", "合照", "彩蛋"],
          importance: 7,
          emotion: "happy",
          privacy: "public",
          at: nowAt,
        }),
      };
    });
    onHeroHappyPulse();
    showToast(`发现了${RESIDENTS[frameId].name}房间相框里的合照彩蛋！好感 +3`);
  }

  function handleFeedFish() {
    if (!loaded || loadFailed) return;
    const nowAt = eventTime();
    setMemories((prev) => ({
      ...prev,
      weigang: shiftResidentMemoryEmotion(
        prev.weigang,
        "weigang",
        { joy: 6, calm: 6, reason: "客人帮忙喂了房间里的小金鱼" },
        nowAt,
      ),
    }));
    showToast("撒了一小撮鱼食，小金鱼摆着尾巴浮上来冒泡啦～");
  }

  return {
    loaded,
    loadFailed,
    saveError,
    epoch,
    timeShift,
    setTimeShift,
    coins,
    setCoins,
    seeds,
    setSeeds,
    economy,
    setEconomy,
    plots,
    setPlots,
    harvested,
    gear,
    setGear,
    vendorMemories,
    setVendorMemories,
    water,
    setWater,
    canUpgrade,
    compost,
    setCompost,
    journal,
    setJournal,
    recapSeenAt,
    recapReadIds,
    setRecapReadIds,
    memories,
    setMemories,
    groupMembers,
    setGroupMembers,
    groupMessages,
    setGroupMessages,
    town,
    setTown,
    waterCap,
    stacks,
    bagCap,
    level,
    actionBusy,
    beginAction,
    record,
    workResources,
    settledResidentWork,
    vNow,
    night,
    period,
    weather,
    rainbow,
    day,
    season,
    clock,
    sceneVariant,
    seasonName,
    grown,
    growing,
    ripe,
    dryPlots,
    farmNeeds,
    studyContext,
    todayFocusSummary,
    dailyWishes,
    focusStats,
    postcards,
    fishingBook,
    storyProgress,
    decorState,
    whaleSyncEnabled,
    randomEventsEnabled,
    emotionSpritesEnabled,
    whaleSync,
    randomEventState,
    activeRandomEvent,
    tuckedIdsToday,
    visitorState,
    activeVisitorVisit,
    activeNormalVisitor,
    houseState,
    yardFeastActive,
    mealWindow,
    sleepingResidents,
    nightSoloEvent,
    worldPresence,
    worldPresenceSummary,
    sleepStatus,
    sleepDeprived,
    activeFestival,
    storyBadgeCount,
    deliverableOrderList,
    maintenanceSuspended,
    collectHarvest,
    executeResidentWork,
    executeAutonomousDuty,
    ...market,
    actOnPlot,
    plantFromBag,
    equipSeed,
    equipCompost,
    equipSupply,
    clearTool,
    resetFarm,
    fetchWater,
    doSleep,
    finishBugGame,
    pickStack,
    bulkHarvest,
    bulkWater,
    handleGiveCrop,
    handleGiveDish,
    handleGiveCharm,
    handleFulfillWish,
    handleCompleteFocus,
    handleHostFestival,
    handleSpendFishingBait,
    handleFishingMiss,
    handleRepairFishingRod,
    handleFishingCatch,
    handleSellFish,
    handleCookFishSoup,
    handleClaimStoryChapter,
    handleHostFamilyFeast,
    handleBuyDecor,
    handleToggleDecor,
    handleWakeResident,
    handleTuckInResident,
    summonHorrorVisitor,
    handleVisitorGiveCrop,
    handleVisitorGiveDish,
    handleBanishHorror,
    handleTriggerRandomEvent,
    handleResolveRandomEvent,
    handleClaimRandomEventMilestone,
    handlePickUpClutter,
    handleToggleTv,
    handleChangeTvChannel,
    handleEatMeal,
    handleDrinkCalmingSoup,
    handleTriggerYardFeast,
    handleViewPhotoFrame,
    handleFeedFish,
  };
}

export type FarmPersistence = ReturnType<typeof useFarmPersistence>;
