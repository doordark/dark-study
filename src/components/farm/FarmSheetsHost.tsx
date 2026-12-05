import {
  Suspense,
  lazy,
  useState,
  type ComponentRef,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import { TextInput } from "react-native";

import { useSheetPresence } from "@/components/prism/PrismSheet";

import type { FarmBagCategory } from "@/components/farm/FarmBagSheet";
import type { FarmResetSummary } from "@/components/farm/FarmResetModal";
import {
  eventTime,
  type FarmChatMsg,
  type Speaker,
} from "@/components/farm/farmScreenConstants";
import { CROP_ART, type CropKind } from "@/components/farm/sprites";
import type { FarmPersistence } from "@/components/farm/useFarmPersistence";
import { DISCUSSION_PROMPT } from "@/utils/farmActions";
import {
  RESIDENTS,
  RESIDENT_IDS,
  type ResidentConversation,
  type ResidentId,
} from "@/utils/farmLife";
import { isFarmChatContinuation } from "@/utils/farmMemory";
import {
  removeMemoryEpisode,
  removePlayerFact,
} from "@/utils/farmPersonaMemory";
import type { FarmRandomEventDef } from "@/utils/farmRandomEvents";
import type { IndoorSleeperId, NightSoloEvent } from "@/utils/farmSleep";
import { compileFarmGazette } from "@/utils/farmTown";
import {
  dismissActiveVisitor,
  emptyVisitorState,
  formatVisitorStayHint,
  inviteVisitorToFarm,
  resolveVisitorDisplayProfile,
  resolveVisitorEmotion,
  visitorFarewellLine,
  type VisitorId,
} from "@/utils/farmVisitors";

/* -------------------------------------------------------------------------- */
/*  全量农场弹窗 / 抽屉懒加载定义（未打开时绝不挂载，亦不提前求值模块）         */
/* -------------------------------------------------------------------------- */

export const LazyFarmMarket = lazy(() =>
  import("./FarmMarket").then((m) => ({ default: m.FarmMarket })),
);
const LazyFarmBag = lazy(() =>
  import("./FarmBagSheet").then((m) => ({ default: m.FarmBagSheet })),
);
const LazyFarmResetModal = lazy(() =>
  import("./FarmResetModal").then((m) => ({ default: m.FarmResetModal })),
);
const LazyFarmPersonalChatSheet = lazy(() =>
  import("./FarmSceneHelpers").then((m) => ({
    default: m.FarmPersonalChatSheet,
  })),
);
const LazyFarmGroupChatSheet = lazy(() =>
  import("./FarmGroupChatSheet").then((m) => ({
    default: m.FarmGroupChatSheet,
  })),
);
const LazyFarmTownBoard = lazy(() =>
  import("./FarmTownBoard").then((m) => ({ default: m.FarmTownBoard })),
);
const LazyFarmVisitorSheet = lazy(() =>
  import("./FarmVisitorSheet").then((m) => ({ default: m.FarmVisitorSheet })),
);
const LazyFarmFocusModal = lazy(() =>
  import("./FarmFocusModal").then((m) => ({ default: m.FarmFocusModal })),
);
const LazyFarmFestivalSheet = lazy(() =>
  import("./FarmFestivalSheet").then((m) => ({
    default: m.FarmFestivalSheet,
  })),
);
const LazyFarmFishingModal = lazy(() =>
  import("./FarmFishingModal").then((m) => ({ default: m.FarmFishingModal })),
);
const LazyFarmStoryAlbumSheet = lazy(() =>
  import("./FarmStoryAlbumSheet").then((m) => ({
    default: m.FarmStoryAlbumSheet,
  })),
);
const LazyFarmDecorSheet = lazy(() =>
  import("./FarmDecorSheet").then((m) => ({ default: m.FarmDecorSheet })),
);
const LazyHouseInterior = lazy(() =>
  import("./HouseInterior").then((m) => ({ default: m.HouseInterior })),
);
const LazyFarmRandomEventModal = lazy(() =>
  import("./FarmRandomEventModal").then((m) => ({
    default: m.FarmRandomEventModal,
  })),
);
const LazyFarmRandomEventChronicleSheet = lazy(() =>
  import("./FarmRandomEventChronicleSheet").then((m) => ({
    default: m.FarmRandomEventChronicleSheet,
  })),
);
const LazyBugGame = lazy(() =>
  import("./BugGame").then((m) => ({ default: m.BugGame })),
);

export interface FarmSheetsHostProps {
  farm: FarmPersistence;
  now: number;
  selected: CropKind | null;
  apiKey: string;
  residentHistory: ResidentConversation[];
  getResidentPosition: (who: ResidentId) => { x: number; y: number } | undefined;
  getResidentMood: (who: ResidentId) => string | undefined;
  showToast: (text: string, durationMs?: number) => void;
  weigangAtPond: boolean;
  sleepingResidents: IndoorSleeperId[];
  nightSoloEvent: NightSoloEvent | null;

  /* Bag */
  bagOpen: boolean;
  bagInitialCategory: FarmBagCategory;
  promptPlotIndex: number | null;
  fertilizing: boolean;
  supply: "repellent" | "growth" | null;
  onCloseBag: () => void;
  onGoToMarket: () => void;

  /* Reset Modal */
  resetModalOpen: boolean;
  resetSummary: FarmResetSummary;
  onCancelReset: () => void;
  onConfirmReset: () => void | Promise<void>;

  /* Personal Chat */
  speaker: Speaker | null;
  chatOffline: boolean;
  giftBarOpen: boolean;
  memoryBookOpen: boolean;
  chatBusy: boolean;
  followUp: ResidentConversation | null;
  threads: Record<Speaker, FarmChatMsg[]>;
  draft: string;
  chatHint: string;
  chatInputRef: RefObject<ComponentRef<typeof TextInput> | null>;
  onClosePersonalChat: () => void;
  onToggleGiftBar: () => void;
  onToggleMemoryBook: () => void;
  onOpenGroupChat: (
    members?: readonly ResidentId[],
    seedRecord?: ResidentConversation,
  ) => void;
  onChangeDraft: Dispatch<SetStateAction<string>>;
  onSendChat: (raw: string, followUpRecord?: ResidentConversation) => Promise<void>;

  /* Group Chat */
  groupOpen: boolean;
  groupBusy: boolean;
  groupDraft: string;
  onChangeGroupDraft: (text: string) => void;
  groupOnline: boolean;
  groupHint: string;
  groupTypingLabel: string;
  onCloseGroupChat: () => void;
  onExecuteGroupTurn: (banterOnly: boolean) => Promise<void>;
  onClearGroupChat: () => void;

  /* Town Board */
  townOpen: boolean;
  setTownOpen: Dispatch<SetStateAction<boolean>>;
  gazettePolishing: boolean;
  gazetteError: string;
  setGazetteError: Dispatch<SetStateAction<string>>;
  onCloseTownBoard: () => void;
  onPolishGazette: () => void;
  followedId: ResidentId | null;
  setFollowedId: Dispatch<SetStateAction<ResidentId | null>>;
  onMarkManualDismissedSlot: (slotKey: string) => void;
  onTalkResident: (who: Speaker, pos?: { x: number; y: number }) => void;
  onOpenFocus: () => void;
  onOpenFestival: () => void;
  onOpenFishing: () => void;
  onOpenStories: () => void;
  onOpenDecor: () => void;
  onOpenHouse: () => void;
  onOpenRandomEventModal: () => void;
  onTalkVisitor: (who: VisitorId) => void;

  /* Visitor Sheet */
  visitorSpeaker: VisitorId | null;
  visitorThreads: Record<VisitorId, FarmChatMsg[]>;
  visitorBusy: boolean;
  visitorOnline: boolean;
  visitorHint: string;
  visitorDraft: string;
  onChangeVisitorDraft: (text: string) => void;
  onSendVisitorChat: (override?: string) => Promise<void>;
  onCloseVisitorChat: () => void;

  /* Modals */
  focusOpen: boolean;
  onCloseFocus: () => void;
  festivalOpen: boolean;
  onCloseFestival: () => void;
  fishingOpen: boolean;
  onCloseFishing: () => void;
  storiesOpen: boolean;
  onCloseStories: () => void;
  decorOpen: boolean;
  onCloseDecor: () => void;
  houseOpen: boolean;
  onCloseHouse: () => void;
  randomEventModalOpen: boolean;
  randomEventTarget: FarmRandomEventDef | null;
  randomEventMode: "live" | "replay";
  onDismissRandomEvent: () => void;
  onAfterResolveRandomEvent?: () => void;
  eventChronicleOpen: boolean;
  onOpenEventChronicle: () => void;
  onCloseEventChronicle: () => void;
  onReplayRandomEvent: (eventId: string) => void;
  gameOpen: boolean;
  gameToken: number;
  onCloseGame: () => void;
}

export function FarmSheetsHost({
  farm,
  now,
  selected,
  apiKey,
  residentHistory,
  getResidentPosition,
  getResidentMood,
  showToast,
  weigangAtPond,
  sleepingResidents,
  nightSoloEvent,
  bagOpen,
  bagInitialCategory,
  promptPlotIndex,
  fertilizing,
  supply,
  onCloseBag,
  onGoToMarket,
  resetModalOpen,
  resetSummary,
  onCancelReset,
  onConfirmReset,
  speaker,
  chatOffline,
  giftBarOpen,
  memoryBookOpen,
  chatBusy,
  followUp,
  threads,
  draft,
  chatHint,
  chatInputRef,
  onClosePersonalChat,
  onToggleGiftBar,
  onToggleMemoryBook,
  onOpenGroupChat,
  onChangeDraft,
  onSendChat,
  groupOpen,
  groupBusy,
  groupDraft,
  onChangeGroupDraft,
  groupOnline,
  groupHint,
  groupTypingLabel,
  onCloseGroupChat,
  onExecuteGroupTurn,
  onClearGroupChat,
  townOpen,
  setTownOpen,
  gazettePolishing,
  gazetteError,
  setGazetteError,
  onCloseTownBoard,
  onPolishGazette,
  followedId,
  setFollowedId,
  onMarkManualDismissedSlot,
  onTalkResident,
  onOpenFocus,
  onOpenFestival,
  onOpenFishing,
  onOpenStories,
  onOpenDecor,
  onOpenHouse,
  onOpenRandomEventModal,
  onTalkVisitor,
  visitorSpeaker,
  visitorThreads,
  visitorBusy,
  visitorOnline,
  visitorHint,
  visitorDraft,
  onChangeVisitorDraft,
  onSendVisitorChat,
  onCloseVisitorChat,
  focusOpen,
  onCloseFocus,
  festivalOpen,
  onCloseFestival,
  fishingOpen,
  onCloseFishing,
  storiesOpen,
  onCloseStories,
  decorOpen,
  onCloseDecor,
  houseOpen,
  onCloseHouse,
  randomEventModalOpen,
  randomEventTarget,
  randomEventMode,
  onDismissRandomEvent,
  onAfterResolveRandomEvent,
  eventChronicleOpen,
  onOpenEventChronicle,
  onCloseEventChronicle,
  onReplayRandomEvent,
  gameOpen,
  gameToken,
  onCloseGame,
}: FarmSheetsHostProps) {
  const [lastSpeaker, setLastSpeaker] = useState<Speaker | null>(speaker);
  if (speaker !== null && speaker !== lastSpeaker) setLastSpeaker(speaker);
  const personalChatSheet = useSheetPresence(speaker !== null);
  const activeSpeaker = speaker ?? lastSpeaker;

  const bagOpenSheet = useSheetPresence(bagOpen);
  const groupOpenSheet = useSheetPresence(groupOpen);
  const townOpenSheet = useSheetPresence(townOpen);
  const [lastVisitor, setLastVisitor] = useState<VisitorId | null>(visitorSpeaker);
  if (visitorSpeaker !== null && visitorSpeaker !== lastVisitor) setLastVisitor(visitorSpeaker);
  const visitorSheet = useSheetPresence(visitorSpeaker !== null);
  const activeVisitorSpeaker = visitorSpeaker ?? lastVisitor;

  const festivalOpenSheet = useSheetPresence(festivalOpen);
  const storiesOpenSheet = useSheetPresence(storiesOpen);
  const decorOpenSheet = useSheetPresence(decorOpen);
  const eventChronicleOpenSheet = useSheetPresence(eventChronicleOpen);

  return (
    <Suspense fallback={null}>
      {bagOpenSheet.present ? (
        <LazyFarmBag
          visible={bagOpen}
          onClose={onCloseBag}
          onExited={bagOpenSheet.onExited}
          bagTier={farm.gear.bag}
          canTier={farm.canUpgrade}
          capacity={farm.bagCap}
          bagWear={farm.gear.bagWear}
          hoeDurability={farm.gear.hoe}
          water={farm.water}
          waterCap={farm.waterCap}
          canRust={farm.gear.rust}
          level={farm.level}
          season={farm.season}
          now={now}
          stacks={farm.stacks}
          selectedSeed={selected}
          fertilizing={fertilizing}
          supply={supply}
          initialCategory={bagInitialCategory}
          promptPlotIndex={promptPlotIndex}
          ripeCount={farm.ripe}
          dryCount={farm.dryPlots}
          onEquipSeed={(kind) => {
            farm.equipSeed(kind);
            showToast(`已选中 ${CROP_ART[kind].label}种子，点空地即可播种`);
          }}
          onPickSeedForPlot={(kind, plotIndex) => {
            farm.plantFromBag(kind, plotIndex);
          }}
          onEquipCompost={() => {
            farm.equipCompost();
            showToast("请选择要施肥的作物");
          }}
          onEquipSupply={(extra) => {
            farm.equipSupply(extra);
            showToast("请选择要用药的作物");
          }}
          onClearTool={() => {
            farm.clearTool();
            showToast("已收起手持工具");
          }}
          onBulkHarvest={farm.bulkHarvest}
          onBulkWater={farm.bulkWater}
          onFetchWater={farm.fetchWater}
          onGoToMarket={onGoToMarket}
        />
      ) : null}

      {resetModalOpen ? (
        <LazyFarmResetModal
          visible
          summary={resetSummary}
          onCancel={onCancelReset}
          onConfirmReset={onConfirmReset}
        />
      ) : null}

      {personalChatSheet.present && activeSpeaker !== null
        ? (() => {
            const chatMemory = farm.memories[activeSpeaker];
            const speakerMood =
              chatMemory.mood ?? getResidentMood(activeSpeaker) ?? "平静";
            const canContinueChat = chatMemory.turns.some(
              (turn) => !isFarmChatContinuation(turn.player),
            );
            return (
              <LazyFarmPersonalChatSheet
                visible={speaker !== null}
                speaker={activeSpeaker}
                speakerName={RESIDENTS[activeSpeaker].name}
                speakerMood={speakerMood}
                chatMemory={chatMemory}
                weather={farm.weather}
                rainbow={farm.rainbow}
                period={farm.period}
                now={now}
                chatOffline={chatOffline}
                giftBarOpen={giftBarOpen}
                memoryBookOpen={memoryBookOpen}
                dailyWishes={farm.dailyWishes}
                chatBusy={chatBusy}
                canContinueChat={canContinueChat}
                economy={farm.economy}
                coins={farm.coins}
                followUp={followUp}
                messages={threads[activeSpeaker]}
                draft={draft}
                chatHint={chatHint}
                chatInputRef={chatInputRef}
                onClose={onClosePersonalChat}
                onExited={() => {
                  setLastSpeaker(null);
                  personalChatSheet.onExited();
                }}
                onToggleGiftBar={onToggleGiftBar}
                onToggleMemoryBook={onToggleMemoryBook}
                onOpenGroupWithSpeaker={(whoNow) => {
                  const companions = RESIDENT_IDS.filter(
                    (id) => id !== whoNow,
                  ).slice(0, 2);
                  onOpenGroupChat([whoNow, ...companions]);
                }}
                onInsertDiscussionPrompt={() => {
                  onChangeDraft((previous) =>
                    previous.startsWith(DISCUSSION_PROMPT)
                      ? previous
                      : DISCUSSION_PROMPT + previous,
                  );
                }}
                onSendTopic={(topic) => {
                  void onSendChat(topic);
                }}
                onDeleteFact={(targetWho, key) => {
                  farm.setMemories((prev) => ({
                    ...prev,
                    [targetWho]: removePlayerFact(prev[targetWho], key),
                  }));
                }}
                onDeleteEpisode={(targetWho, id) => {
                  farm.setMemories((prev) => ({
                    ...prev,
                    [targetWho]: removeMemoryEpisode(prev[targetWho], id),
                  }));
                }}
                onGiveCrop={farm.handleGiveCrop}
                onGiveDish={farm.handleGiveDish}
                charmCount={farm.gear.extras.charm}
                onGiveCharm={farm.handleGiveCharm}
                onFulfillWish={farm.handleFulfillWish}
                onChangeDraft={onChangeDraft}
                onSendDraft={() => {
                  void onSendChat(draft, followUp ?? undefined);
                }}
              />
            );
          })()
        : null}

      {groupOpenSheet.present ? (
        <LazyFarmGroupChatSheet
          visible={groupOpen}
          onClose={onCloseGroupChat}
          onExited={groupOpenSheet.onExited}
          members={farm.groupMembers}
          onChangeMembers={farm.setGroupMembers}
          messages={farm.groupMessages}
          busy={groupBusy}
          value={groupDraft}
          onChange={onChangeGroupDraft}
          onSend={() => {
            void onExecuteGroupTurn(false);
          }}
          onBanter={() => {
            void onExecuteGroupTurn(true);
          }}
          onClear={onClearGroupChat}
          online={groupOnline}
          hint={groupHint || undefined}
          typingLabel={groupTypingLabel || undefined}
        />
      ) : null}

      {townOpenSheet.present ? (
        <LazyFarmTownBoard
          visible={townOpen}
          onClose={onCloseTownBoard}
          onExited={townOpenSheet.onExited}
          town={farm.town}
          gazette={
            farm.town.gazette?.day === farm.day
              ? farm.town.gazette
              : compileFarmGazette({
                  day: farm.day,
                  seasonIndex: farm.season,
                  weather: farm.weather,
                  rainbow: farm.rainbow,
                  history: residentHistory,
                  town: farm.town,
                  memories: farm.memories,
                  studyNote: farm.studyContext.gazetteNote || undefined,
                  at: now,
                })
          }
          needs={farm.farmNeeds}
          memories={farm.memories}
          economy={farm.economy}
          wishes={farm.dailyWishes}
          studyContext={farm.studyContext}
          followedId={followedId}
          at={now}
          hasApiKey={Boolean(apiKey)}
          polishing={gazettePolishing}
          polishError={gazetteError || undefined}
          onRefreshGazette={() => {
            setGazetteError("");
            const fresh = compileFarmGazette({
              day: farm.day,
              seasonIndex: farm.season,
              weather: farm.weather,
              rainbow: farm.rainbow,
              history: residentHistory,
              town: farm.town,
              memories: farm.memories,
              studyNote: farm.studyContext.gazetteNote || undefined,
              at: eventTime(),
            });
            farm.setTown((prev) => ({ ...prev, gazette: fresh }));
          }}
          onPolishGazette={onPolishGazette}
          onDropEvent={(title, detail, mode, hotspot) => {
            const at = eventTime();
            const starter =
              RESIDENT_IDS[Math.floor(Math.random() * RESIDENT_IDS.length)];
            const knownBy = mode === "broadcast" ? [...RESIDENT_IDS] : [starter];
            const nextEvent = {
              id: `event-${at}`,
              title,
              detail,
              kind: "director" as const,
              knownBy,
              hotspot,
              createdAt: at,
              expiresAt: at + 24 * 3600_000,
            };
            farm.setTown((prev) => ({
              ...prev,
              events: [
                ...prev.events.filter((ev) => ev.expiresAt > at),
                nextEvent,
              ].slice(-12),
            }));
            showToast(
              mode === "broadcast"
                ? `全镇广播：「${title}」已传遍全家！`
                : `已悄悄告诉${RESIDENTS[starter].name}，等他们碰面慢慢传开…`,
            );
          }}
          onDeleteEvent={(id) => {
            farm.setTown((prev) => ({
              ...prev,
              events: prev.events.filter((ev) => ev.id !== id),
            }));
          }}
          onSetDuty={(who, duty) => {
            farm.setTown((prev) => {
              const nextDuties = { ...prev.duties };
              if (duty) nextDuties[who] = duty;
              else delete nextDuties[who];
              return { ...prev, duties: nextDuties };
            });
          }}
          onToggleStudyLink={(enabled) => {
            farm.setTown((prev) => ({ ...prev, studyLinkEnabled: enabled }));
            showToast(
              enabled ? "已开启课表节奏温柔联动" : "已关闭课表节奏联动",
            );
          }}
          onFulfillWish={farm.handleFulfillWish}
          onFollowResident={(who) => {
            setFollowedId((prev) => {
              const next = prev === who ? null : who;
              showToast(
                next
                  ? `开始跟拍 ${RESIDENTS[next].name}，可随时点击下方退出`
                  : "已退出跟拍视角",
              );
              return next;
            });
            setTownOpen(false);
          }}
          onTalkResident={(who) => {
            setTownOpen(false);
            onTalkResident(who, getResidentPosition(who));
          }}
          onOpenFocus={() => {
            setTownOpen(false);
            onOpenFocus();
          }}
          onOpenFestival={() => {
            setTownOpen(false);
            onOpenFestival();
          }}
          onOpenFishing={() => {
            setTownOpen(false);
            onOpenFishing();
          }}
          onOpenStories={() => {
            setTownOpen(false);
            onOpenStories();
          }}
          onOpenDecor={() => {
            setTownOpen(false);
            onOpenDecor();
          }}
          storyBadgeCount={farm.storyBadgeCount}
          visitorState={farm.visitorState}
          activeVisitor={farm.activeNormalVisitor}
          activeVisit={farm.activeVisitorVisit}
          whaleSync={farm.whaleSync}
          activeRandomEvent={farm.activeRandomEvent}
          onTriggerRandomEvent={() => farm.handleTriggerRandomEvent(true)}
          onOpenRandomEvent={() => {
            setTownOpen(false);
            onOpenRandomEventModal();
          }}
          onOpenEventChronicle={() => {
            setTownOpen(false);
            onOpenEventChronicle();
          }}
          sleepingResidents={sleepingResidents}
          nightSoloEvent={nightSoloEvent}
          worldPresence={farm.worldPresence}
          onInviteVisitor={(who) => {
            const at = eventTime();
            if (farm.activeVisitorVisit)
              onMarkManualDismissedSlot(farm.activeVisitorVisit.slotKey);
            const displayProfile = resolveVisitorDisplayProfile(
              who,
              farm.whaleSync,
            );
            farm.setTown((prev) => ({
              ...prev,
              visitors: inviteVisitorToFarm(
                prev.visitors ?? emptyVisitorState(),
                who,
                at,
              ),
            }));
            setTownOpen(false);
            showToast(
              who === "dafeiyu"
                ? `已邀请「${displayProfile.name}」从课表来农场串门 45 分钟啦！`
                : `已邀请 door 的室友「${displayProfile.name}」来农场串门 45 分钟啦！`,
            );
          }}
          onTalkVisitor={(who) => {
            setTownOpen(false);
            onTalkVisitor(who);
          }}
          onDismissVisitor={() => {
            const res = dismissActiveVisitor(farm.visitorState, now);
            if (!res.departed) return;
            if (farm.activeVisitorVisit)
              onMarkManualDismissedSlot(farm.activeVisitorVisit.slotKey);
            farm.setTown((prev) => ({
              ...prev,
              visitors: dismissActiveVisitor(
                prev.visitors ?? emptyVisitorState(),
                now,
              ).nextState,
            }));
            if (visitorSpeaker === res.departed) onCloseVisitorChat();
            setTownOpen(false);
            showToast(visitorFarewellLine(res.departed, farm.whaleSync));
          }}
          onToggleHorror={(enabled) => {
            farm.setTown((prev) => ({
              ...prev,
              visitors: {
                ...(prev.visitors ?? emptyVisitorState()),
                horrorEnabled: enabled,
                ...(enabled ? {} : { horrorActive: false }),
              },
            }));
            showToast(
              enabled
                ? "已开启深夜「恐怖徐睡阴」恐怖彩蛋"
                : "已关闭深夜恐怖徐睡阴彩蛋",
            );
          }}
          onSummonHorror={() => {
            if (farm.visitorState.horrorActive) {
              setTownOpen(false);
              onTalkVisitor("dark_xushuiyin");
            } else {
              farm.summonHorrorVisitor();
            }
          }}
          onOpenHouseWake={() => {
            setTownOpen(false);
            onOpenHouse();
          }}
        />
      ) : null}

      {visitorSheet.present && activeVisitorSpeaker !== null ? (
        <LazyFarmVisitorSheet
          visible={visitorSpeaker !== null}
          who={activeVisitorSpeaker}
          record={
            activeVisitorSpeaker !== "dark_xushuiyin"
              ? farm.visitorState.records[activeVisitorSpeaker]
              : undefined
          }
          messages={visitorThreads[activeVisitorSpeaker]}
          busy={visitorBusy}
          online={visitorOnline}
          hint={visitorHint || undefined}
          draft={visitorDraft}
          onChangeDraft={onChangeVisitorDraft}
          onSend={(override) => {
            void onSendVisitorChat(override);
          }}
          economy={farm.economy}
          coins={farm.coins}
          onGiveCrop={farm.handleVisitorGiveCrop}
          onGiveDish={farm.handleVisitorGiveDish}
          onBanishHorror={farm.handleBanishHorror}
          onDismissVisitor={
            farm.activeVisitorVisit &&
            activeVisitorSpeaker === farm.activeVisitorVisit.who
              ? () => {
                  const res = dismissActiveVisitor(farm.visitorState, now);
                  if (!res.departed) {
                    onCloseVisitorChat();
                    return;
                  }
                  onMarkManualDismissedSlot(farm.activeVisitorVisit!.slotKey);
                  farm.setTown((prev) => ({
                    ...prev,
                    visitors: dismissActiveVisitor(
                      prev.visitors ?? emptyVisitorState(),
                      now,
                    ).nextState,
                  }));
                  onCloseVisitorChat();
                  showToast(visitorFarewellLine(res.departed, farm.whaleSync));
                }
              : undefined
          }
          stayHint={
            farm.activeVisitorVisit &&
            activeVisitorSpeaker === farm.activeVisitorVisit.who
              ? formatVisitorStayHint(farm.activeVisitorVisit)
              : undefined
          }
          onClose={onCloseVisitorChat}
          onExited={() => {
            setLastVisitor(null);
            visitorSheet.onExited();
          }}
          weather={farm.weather}
          rainbow={farm.rainbow}
          whaleSync={farm.whaleSync}
          emotion={resolveVisitorEmotion(
            activeVisitorSpeaker,
            farm.visitorState,
            farm.whaleSync,
            now,
          )}
        />
      ) : null}

      {focusOpen ? (
        <LazyFarmFocusModal
          visible
          onClose={onCloseFocus}
          stats={farm.focusStats}
          onComplete={farm.handleCompleteFocus}
        />
      ) : null}

      {festivalOpenSheet.present ? (
        <LazyFarmFestivalSheet
          visible={festivalOpen}
          onClose={onCloseFestival}
          onExited={festivalOpenSheet.onExited}
          festival={farm.activeFestival}
          economy={farm.economy}
          coins={farm.coins}
          postcards={farm.postcards}
          onHost={farm.handleHostFestival}
        />
      ) : null}

      {fishingOpen ? (
        <LazyFarmFishingModal
          visible
          now={now}
          onClose={onCloseFishing}
          period={farm.period}
          weigangNearby={weigangAtPond}
          book={farm.fishingBook}
          coins={farm.coins}
          baitStock={{
            wheat: farm.economy.inventory.wheat.normal,
            corn: farm.economy.inventory.corn.normal,
          }}
          onSpendBait={farm.handleSpendFishingBait}
          onMissCast={farm.handleFishingMiss}
          onRepairRod={farm.handleRepairFishingRod}
          onCatch={farm.handleFishingCatch}
          onSellFish={farm.handleSellFish}
          onCookFishSoup={farm.handleCookFishSoup}
        />
      ) : null}

      {storiesOpenSheet.present ? (
        <LazyFarmStoryAlbumSheet
          visible={storiesOpen}
          onClose={onCloseStories}
          onExited={storiesOpenSheet.onExited}
          progress={farm.storyProgress}
          memories={farm.memories}
          onClaimChapter={farm.handleClaimStoryChapter}
        />
      ) : null}

      {decorOpenSheet.present ? (
        <LazyFarmDecorSheet
          visible={decorOpen}
          onClose={onCloseDecor}
          onExited={decorOpenSheet.onExited}
          decor={farm.decorState}
          coins={farm.coins}
          onBuy={farm.handleBuyDecor}
          onTogglePlace={farm.handleToggleDecor}
        />
      ) : null}

      {houseOpen ? (
        <LazyHouseInterior
          visible
          night={farm.night}
          day={farm.day}
          clock={farm.clock}
          hour={new Date(now).getHours()}
          now={now}
          weather={farm.weather}
          sleepingResidents={sleepingResidents}
          tuckedInIds={farm.tuckedIdsToday}
          sleepDeprived={farm.sleepDeprived}
          sleepStatus={farm.sleepStatus}
          worldPresence={farm.worldPresence}
          houseState={farm.houseState}
          onClose={onCloseHouse}
          onSleep={farm.doSleep}
          onWakeResident={farm.handleWakeResident}
          onTuckInResident={farm.handleTuckInResident}
          onOpenFocus={() => {
            onCloseHouse();
            onOpenFocus();
          }}
          onOpenFishing={() => {
            onCloseHouse();
            onOpenFishing();
          }}
          onPickUpClutter={farm.handlePickUpClutter}
          onToggleTv={farm.handleToggleTv}
          onChangeTvChannel={farm.handleChangeTvChannel}
          onEatMeal={farm.handleEatMeal}
          onDrinkCalmingSoup={farm.handleDrinkCalmingSoup}
          onTriggerYardFeast={farm.handleTriggerYardFeast}
          onViewPhotoFrame={farm.handleViewPhotoFrame}
          onFeedFish={farm.handleFeedFish}
          onTalkResident={(who) => {
            onCloseHouse();
            onTalkResident(who, getResidentPosition(who));
          }}
          onJoinGroup={(members) => {
            onCloseHouse();
            onOpenGroupChat(members);
          }}
          onShowToast={showToast}
        />
      ) : null}

      {randomEventModalOpen && randomEventTarget !== null ? (
        <LazyFarmRandomEventModal
          visible
          event={randomEventTarget}
          mode={randomEventMode}
          activeVisitor={farm.activeNormalVisitor}
          liveWeather={farm.weather}
          liveRainbow={farm.rainbow}
          liveSeason={farm.season}
          coins={farm.coins}
          onSelect={(choice, options) => {
            farm.handleResolveRandomEvent(choice, {
              ...options,
              targetEvent: randomEventTarget,
            });
            onAfterResolveRandomEvent?.();
          }}
          onDismiss={onDismissRandomEvent}
          onOpenChronicle={onOpenEventChronicle}
        />
      ) : null}

      {eventChronicleOpenSheet.present ? (
        <LazyFarmRandomEventChronicleSheet
          visible={eventChronicleOpen}
          onClose={onCloseEventChronicle}
          onExited={eventChronicleOpenSheet.onExited}
          state={farm.randomEventState}
          onReplayEvent={onReplayRandomEvent}
          onClaimMilestone={farm.handleClaimRandomEventMilestone}
        />
      ) : null}

      {gameOpen ? (
        <LazyBugGame
          key={gameToken}
          visible
          onClose={onCloseGame}
          onFinish={farm.finishBugGame}
        />
      ) : null}
    </Suspense>
  );
}
