import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import { MINUTE, PLOT_COUNT, SAVE_KEY, emptyPlot, eventTime, midnightOf, parseFarmSaveRaw, type SaveData } from "./farmScreenConstants";
import { createFarmSaveWriter } from "@/services/farmSaveStorage";
import { playSfx } from "@/services/soundEffects";
import { useDataSession } from "@/store/useDataSession";
import { useStore } from "@/store/useStore";
import { useStudyProgress } from "@/store/useStudyProgress";
import { getStoredText } from "@/utils/coordinatedStorage";
import { applyDailyStudyCoinCap, cropRecord, restoreEconomy, type CropKind } from "@/utils/farmEconomy";
import type { FarmGroupMessage } from "@/utils/farmGroupChat";
import type { ResidentId } from "@/utils/farmLife";
import { restoreGear } from "@/utils/farmMarket";
import { restoreFarmMemories } from "@/utils/farmMemory";
import type { PlotState } from "@/utils/farmPlot";
import { emptyJournal } from "@/utils/farmProgress";
import { normalizeAppliedStudyRewardIds, planStudyRewardSettlement } from "@/utils/farmStudyLink";
import { emptyTownState, type FarmTownState } from "@/utils/farmTown";

const INITIAL_GROUP_MEMBERS: ResidentId[] = ["door", "gu", "xiaoba", "yujie"];

function createInitialFarmState(at: number) {
  return {
    timeShift: 0,
    epoch: midnightOf(at),
    coins: 120,
    seeds: {
      ...cropRecord(),
      radish: 3,
      wheat: 2,
    } as Record<CropKind, number>,
    economy: restoreEconomy(undefined, at),
    plots: Array.from({ length: PLOT_COUNT }, () => emptyPlot(at)),
    harvested: 0,
    gear: restoreGear(),
    vendorMemories: restoreFarmMemories(),
    water: 0,
    canUpgrade: 0,
    compost: 2,
    journal: emptyJournal(at),
    recapSeenAt: 0,
    recapReadIds: [] as string[],
    memories: restoreFarmMemories(),
    groupMembers: [...INITIAL_GROUP_MEMBERS],
    groupMessages: [] as FarmGroupMessage[],
    town: emptyTownState(),
  };
}

export function useFarmSave(focused: boolean, showToast: (message: string, durationMs?: number) => void) {
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saveError, setSaveError] = useState(false);

  const [initialBoot] = useState(() => createInitialFarmState(eventTime()));
  const [timeShift, setTimeShift] = useState(initialBoot.timeShift);
  const [epoch, setEpoch] = useState(initialBoot.epoch);
  const [coins, setCoins] = useState(initialBoot.coins);
  const [seeds, setSeeds] = useState<Record<CropKind, number>>(initialBoot.seeds);
  const [economy, setEconomy] = useState(initialBoot.economy);
  const [plots, setPlots] = useState<PlotState[]>(initialBoot.plots);
  const [harvested, setHarvested] = useState(initialBoot.harvested);
  const [gear, setGear] = useState(initialBoot.gear);
  const [vendorMemories, setVendorMemories] = useState(initialBoot.vendorMemories);
  const [water, setWater] = useState(initialBoot.water);
  const [canUpgrade, setCanUpgrade] = useState(initialBoot.canUpgrade);
  const [compost, setCompost] = useState(initialBoot.compost);
  const [journal, setJournal] = useState(initialBoot.journal);
  const [recapSeenAt, setRecapSeenAt] = useState(initialBoot.recapSeenAt);
  const [recapReadIds, setRecapReadIds] = useState<string[]>(initialBoot.recapReadIds);
  const [memories, setMemories] = useState(initialBoot.memories);
  const [groupMembers, setGroupMembers] = useState<ResidentId[]>(initialBoot.groupMembers);
  const [groupMessages, setGroupMessages] = useState<FarmGroupMessage[]>(initialBoot.groupMessages);
  const [town, setTown] = useState<FarmTownState>(initialBoot.town);

  const [saveWriter] = useState(() => createFarmSaveWriter(SAVE_KEY));
  const [appliedStudyRewardIds, setAppliedStudyRewardIds] = useState<readonly string[]>([]);
  const restoring = useDataSession(s => s.restoring);
  useEffect(() => {
    const unsubscribe = saveWriter.subscribe((error) =>
      setSaveError(Boolean(error)),
    );
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") void saveWriter.flush().catch(() => {});
    });
    return () => {
      unsubscribe();
      sub.remove();
      void saveWriter.flush().catch(() => {});
    };
  }, [saveWriter]);

  const pendingStudyRewards = useStudyProgress(s => s.pendingFarmRewards);
  const pendingTaskRewards = useStore(s => s.taskFarmRewards);

  /* ---------------- 存档读取 / 合并写入 ---------------- */
  useEffect(() => {
    let alive = true;
    getStoredText(SAVE_KEY)
      .then((raw) => {
        if (!alive || !raw) return;
        const parsed = parseFarmSaveRaw(raw, eventTime());
        if (!parsed) {
          setLoadFailed(true);
          return;
        }
        if (parsed.recapSeenAt !== undefined)
          setRecapSeenAt(parsed.recapSeenAt);
        if (parsed.recapReadIds) setRecapReadIds(parsed.recapReadIds);
        setEpoch(parsed.epoch);
        setTimeShift(parsed.timeShift);
        setCanUpgrade(parsed.canUpgrade);
        setGear(parsed.gear);
        setVendorMemories(parsed.vendorMemories);
        setCompost(parsed.compost);
        setJournal(parsed.journal);
        setMemories(parsed.memories);
        if (parsed.groupChat) {
          setGroupMembers(parsed.groupChat.members);
          setGroupMessages(parsed.groupChat.messages);
        }
        if (parsed.town) setTown(parsed.town);
        setCoins(parsed.coins);
        setAppliedStudyRewardIds(parsed.appliedStudyRewardIds ?? []);
        setEconomy(parsed.economy);
        if (parsed.water !== undefined) setWater(parsed.water);
        if (parsed.harvested !== undefined) setHarvested(parsed.harvested);
        if (parsed.seeds) setSeeds(parsed.seeds);
        if (parsed.plots) setPlots(parsed.plots);
      })
      .catch(() => setLoadFailed(true))
      .finally(() => {
        if (alive) setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!loaded || loadFailed || restoring) return;
    const payload: SaveData = {
      v: 4,
      gear,
      vendorMemories,
      economy,
      canUpgrade,
      compost,
      journal,
      memories,
      epoch,
      timeShift,
      coins,
      appliedStudyRewardIds,
      seeds,
      plots,
      harvested,
      water,
      recapSeenAt,
      recapReadIds,
      groupChat: {
        members: groupMembers,
        messages: groupMessages.slice(-30),
      },
      town,
    };
    saveWriter.save(payload, [...pendingStudyRewards, ...pendingTaskRewards]);
  }, [
    loaded,
    loadFailed,
    restoring,
    appliedStudyRewardIds,
    pendingStudyRewards,
    pendingTaskRewards,
    economy,
    epoch,
    timeShift,
    coins,
    seeds,
    plots,
    harvested,
    water,
    recapSeenAt,
    recapReadIds,
    canUpgrade,
    compost,
    journal,
    memories,
    gear,
    vendorMemories,
    groupMembers,
    groupMessages,
    town,
    saveWriter,
  ]);

  const economyRef = useRef(economy);
  useEffect(() => {
    economyRef.current = economy;
  }, [economy]);

  /* ---------------- 学习闭环奖励自动承接 ---------------- */
  useEffect(() => {
    if (!loaded || loadFailed || restoring || !focused ||
        (!pendingStudyRewards.length && !pendingTaskRewards.length)) return;
    const timer = setTimeout(() => {
      if (useDataSession.getState().restoring) return;
      const settlement = planStudyRewardSettlement(appliedStudyRewardIds, [
        ...useStudyProgress.getState().pendingFarmRewards,
        ...useStore.getState().taskFarmRewards,
      ]);
      if (settlement.appliedIds === appliedStudyRewardIds) return;
      setAppliedStudyRewardIds(settlement.appliedIds);
      const at = eventTime();
      const capPreview = applyDailyStudyCoinCap(economyRef.current, settlement.totalCoins, at);
      if (settlement.totalCoins > 0) {
        setEconomy((prev) => applyDailyStudyCoinCap(prev, settlement.totalCoins, at).nextEconomy);
      }
      if (capPreview.grantedCoins > 0) {
        setCoins(coins => coins + capPreview.grantedCoins);
      }
      if (settlement.totalGrowthMin > 0) setTimeShift(shift => shift + settlement.totalGrowthMin * MINUTE);
      if (settlement.summary) {
        playSfx("farm_level_up", { volume: 0.74 });
        const toastMsg = capPreview.cappedOut
          ? `${capPreview.grantedCoins > 0 ? `+${capPreview.grantedCoins} dark币，` : ""}今日学习领币已达 60 上限 · 作物加速 ${settlement.totalGrowthMin} 分钟照常全额发放`
          : settlement.summary;
        showToast(toastMsg, 3400);
      }
    }, 120);
    return () => clearTimeout(timer);
  }, [focused, loadFailed, loaded, restoring, pendingStudyRewards, pendingTaskRewards, appliedStudyRewardIds, showToast]);

  const resetFarmSave = useCallback(async () => {
    const at = eventTime();
    const fresh = createInitialFarmState(at);
    const nextTown: FarmTownState = {
      ...fresh.town,
      ...(town.studyLinkEnabled !== undefined ? { studyLinkEnabled: town.studyLinkEnabled } : {}),
      ...(town.whaleSyncEnabled !== undefined ? { whaleSyncEnabled: town.whaleSyncEnabled } : {}),
      ...(town.randomEventsEnabled !== undefined ? { randomEventsEnabled: town.randomEventsEnabled } : {}),
      ...(town.emotionSpritesEnabled !== undefined ? { emotionSpritesEnabled: town.emotionSpritesEnabled } : {}),
    };
    const pendingStudy = useStudyProgress.getState().pendingFarmRewards;
    const pendingTask = useStore.getState().taskFarmRewards;
    const nextAppliedIds = normalizeAppliedStudyRewardIds([
      ...appliedStudyRewardIds,
      ...pendingStudy.map((r) => r.id),
      ...pendingTask.map((r) => r.id),
    ]);

    setLoadFailed(false);
    setSaveError(false);
    setLoaded(true);
    setTimeShift(fresh.timeShift);
    setEpoch(fresh.epoch);
    setCoins(fresh.coins);
    setSeeds(fresh.seeds);
    setEconomy(fresh.economy);
    setPlots(fresh.plots);
    setHarvested(fresh.harvested);
    setGear(fresh.gear);
    setVendorMemories(fresh.vendorMemories);
    setWater(fresh.water);
    setCanUpgrade(fresh.canUpgrade);
    setCompost(fresh.compost);
    setJournal(fresh.journal);
    setRecapSeenAt(fresh.recapSeenAt);
    setRecapReadIds(fresh.recapReadIds);
    setMemories(fresh.memories);
    setGroupMembers(fresh.groupMembers);
    setGroupMessages(fresh.groupMessages);
    setTown(nextTown);
    setAppliedStudyRewardIds(nextAppliedIds);

    const payload: SaveData = {
      v: 4,
      gear: fresh.gear,
      vendorMemories: fresh.vendorMemories,
      economy: fresh.economy,
      canUpgrade: fresh.canUpgrade,
      compost: fresh.compost,
      journal: fresh.journal,
      memories: fresh.memories,
      epoch: fresh.epoch,
      timeShift: fresh.timeShift,
      coins: fresh.coins,
      appliedStudyRewardIds: nextAppliedIds,
      seeds: fresh.seeds,
      plots: fresh.plots,
      harvested: fresh.harvested,
      water: fresh.water,
      recapSeenAt: fresh.recapSeenAt,
      recapReadIds: fresh.recapReadIds,
      groupChat: {
        members: fresh.groupMembers,
        messages: [],
      },
      town: nextTown,
    };
    saveWriter.save(payload, [...pendingStudy, ...pendingTask]);
    await saveWriter.flush().catch(() => {});
  }, [appliedStudyRewardIds, saveWriter, town.emotionSpritesEnabled, town.randomEventsEnabled, town.studyLinkEnabled, town.whaleSyncEnabled]);

  const pendingRewardCount = pendingStudyRewards.length + pendingTaskRewards.length;
  return {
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
  };
}
