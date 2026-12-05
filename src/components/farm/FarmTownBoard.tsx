import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { PrismSwitch } from '@/components/prism';
import { CROP_LABELS, stockCount, type Economy } from '@/utils/farmEconomy';
import { RESIDENTS, RESIDENT_IDS, type ResidentId } from '@/utils/farmLife';
import { getResidentEmotion, type FarmMemories } from '@/utils/farmMemory';
import { describeFarmEmotion } from '@/utils/farmEmotion';
import {
  FARM_RANDOM_EVENTS,
  emptyRandomEventState,
  getUnlockedRandomEventCount,
  type FarmRandomEventDef,
} from '@/utils/farmRandomEvents';
import { FarmEmotionMeter } from './FarmEmotionMeter';
import type { ResidentWish } from '@/utils/farmSocial';
import type { FarmStudyContext } from '@/utils/farmStudyLink';
import {
  DIRECTOR_EVENT_PRESETS,
  RESIDENT_DUTIES,
  residentCurrentSchedule,
  type FarmGazette,
  type FarmNeedsSnapshot,
  type FarmTownState,
  type ResidentDuty,
} from '@/utils/farmTown';
import { Collapse } from '@/components/Collapse';
import { CropSprite, FarmBoardIcon, FarmPropSprite, FarmToolSprite, FarmUiIcon } from './CropSprite';
import { FarmNPCSheet } from './FarmNPCSheet';
import { FarmPersonSprite } from './FarmPersonSprite';
import { FarmVisitorSprite } from './FarmVisitorSprite';
import { FarmRelationGraph } from './FarmRelationGraph';
import {
  FARM_BODY_FONT,
  FARM_PALETTE,
  FarmButton,
  FarmChip,
  FarmCountBadge,
  FarmIconBadge,
  FarmIconTabs,
  FarmParchmentCard,
  FarmPressable,
  FarmSectionTitle,
  FarmSheetHeader,
  FarmText,
} from './FarmSkin';
import {
  formatVisitorStayHint,
  getTodayVisitorSchedule,
  NORMAL_VISITOR_IDS,
  resolveSleepDeprivationStatus,
  resolveVisitorDisplayProfile,
  resolveVisitorEmotion,
  resolveVisitorVisit,
  type FarmVisitorState,
  type NormalVisitorId,
  type VisitorVisitInfo,
  type WhaleVisitorSyncContext,
} from '@/utils/farmVisitors';
import type { ResidentWorldPresence } from '@/utils/farmWorldPresence';
import type { NightSoloEvent } from '@/utils/farmSleep';

type BoardTab = 'home' | 'wishes' | 'visitors' | 'events' | 'routines';
type Hotspot = 'plaza' | 'pond' | 'marketDoor' | 'houseDoor' | 'pondBench';

const DUTY_KEYS: (ResidentDuty | null)[] = [null, 'water', 'repair', 'harvest', 'fish', 'bugs'];

const C = FARM_PALETTE;
const Chip = FarmChip;
const SectionTitle = FarmSectionTitle;
const CountBadge = FarmCountBadge;

const HOTSPOTS: [Hotspot, string][] = [
  ['plaza', '广场'],
  ['pond', '池塘'],
  ['pondBench', '长椅'],
  ['houseDoor', '小屋'],
  ['marketDoor', '集市口'],
];

const inputStyle = {
  fontFamily: FARM_BODY_FONT,
  backgroundColor: '#FFFDF8',
  borderRadius: 10,
  borderWidth: 1,
  borderColor: C.chipLine,
  paddingHorizontal: 10,
  paddingVertical: 8,
  color: C.ink,
  fontSize: 12.5,
} as const;

export function FarmTownBoard({
  visible,
  onClose,
  onExited,
  town,
  gazette,
  needs,
  memories,
  economy,
  wishes,
  studyContext,
  followedId,
  at,
  hasApiKey,
  polishing,
  polishError,
  onRefreshGazette,
  onPolishGazette,
  onDropEvent,
  onDeleteEvent,
  onSetDuty,
  onToggleStudyLink,
  onFulfillWish,
  onFollowResident,
  onTalkResident,
  onOpenFocus,
  onOpenFestival,
  onOpenFishing,
  onOpenStories,
  onOpenDecor,
  storyBadgeCount = 0,
  visitorState,
  activeVisitor,
  activeVisit,
  whaleSync,
  activeRandomEvent,
  onTriggerRandomEvent,
  onOpenRandomEvent,
  onOpenEventChronicle,
  sleepingResidents = [],
  nightSoloEvent,
  worldPresence,
  onInviteVisitor,
  onTalkVisitor,
  onDismissVisitor,
  onToggleHorror,
  onSummonHorror,
  onOpenHouseWake,
}: {
  visible: boolean;
  onClose: () => void;
  onExited?: () => void;
  town: FarmTownState;
  gazette: FarmGazette;
  needs: FarmNeedsSnapshot;
  memories: FarmMemories;
  economy: Economy;
  wishes: ResidentWish[];
  studyContext: FarmStudyContext;
  followedId: ResidentId | null;
  at: number;
  hasApiKey: boolean;
  polishing: boolean;
  polishError?: string;
  onRefreshGazette: () => void;
  onPolishGazette: () => void;
  onDropEvent: (title: string, detail: string, mode: 'rumor' | 'broadcast', hotspot?: Hotspot) => void;
  onDeleteEvent: (id: string) => void;
  onSetDuty: (who: ResidentId, duty: ResidentDuty | null) => void;
  onToggleStudyLink: (enabled: boolean) => void;
  onFulfillWish: (wish: ResidentWish) => void;
  onFollowResident: (who: ResidentId) => void;
  onTalkResident: (who: ResidentId) => void;
  onOpenFocus?: () => void;
  onOpenFestival?: () => void;
  onOpenFishing?: () => void;
  onOpenStories?: () => void;
  onOpenDecor?: () => void;
  storyBadgeCount?: number;
  visitorState?: FarmVisitorState;
  activeVisitor?: NormalVisitorId | null;
  activeVisit?: VisitorVisitInfo | null;
  whaleSync?: WhaleVisitorSyncContext;
  activeRandomEvent?: FarmRandomEventDef | null;
  onTriggerRandomEvent?: () => void;
  onOpenRandomEvent?: () => void;
  onOpenEventChronicle?: () => void;
  sleepingResidents?: readonly ResidentId[];
  nightSoloEvent?: NightSoloEvent | null;
  worldPresence?: Partial<Record<ResidentId, ResidentWorldPresence>>;
  onInviteVisitor?: (who: NormalVisitorId) => void;
  onTalkVisitor?: (who: NormalVisitorId) => void;
  onDismissVisitor?: () => void;
  onToggleHorror?: (enabled: boolean) => void;
  onSummonHorror?: () => void;
  onOpenHouseWake?: () => void;
}) {
  const [tab, setTab] = useState<BoardTab>('home');
  const [eventTitle, setEventTitle] = useState('');
  const [eventDetail, setEventDetail] = useState('');
  const [selectedHotspot, setSelectedHotspot] = useState<Hotspot>('plaza');
  const [directorOpen, setDirectorOpen] = useState(false);
  const [expandedResident, setExpandedResident] = useState<ResidentId | null>(null);
  const [horrorOpen, setHorrorOpen] = useState(false);

  const activeEvents = town.events.filter(ev => ev.expiresAt > at);
  const unlockedEventCount = getUnlockedRandomEventCount(town.randomEvents ?? emptyRandomEventState());
  const pendingWishes = wishes.filter(w => !w.fulfilled).length;
  const weatherText = needs.rainbow ? '雨后彩虹' : needs.weather === 'rain' ? '细雨绵绵' : '微风晴朗';
  const sleepStatus = visitorState ? resolveSleepDeprivationStatus(visitorState, at, needs.day) : null;

  const tabs: { key: BoardTab; label: string; icon: ReactNode; badge?: string | number; alert?: boolean }[] = [
    { key: 'home', label: '小镇', icon: <FarmBoardIcon name="townBoard" size={22} /> },
    { key: 'wishes', label: '心愿', icon: <FarmBoardIcon name="mood" size={22} />, badge: pendingWishes || undefined },
    {
      key: 'visitors',
      label: '访客',
      icon: <FarmBoardIcon name="visitor" size={22} />,
      badge: visitorState?.horrorActive ? '!' : activeVisitor ? 1 : undefined,
      alert: !!visitorState?.horrorActive,
    },
    { key: 'events', label: '传闻', icon: <FarmBoardIcon name="rumor" size={22} />, badge: activeEvents.length || undefined },
    { key: 'routines', label: '作息', icon: <FarmBoardIcon name="routine" size={22} /> },
  ];
  const submitCustomEvent = (mode: 'rumor' | 'broadcast') => {
    const title = eventTitle.trim();
    if (!title) return;
    const detail = eventDetail.trim() || `农场里刚传出新动静：${title}，家人们可以聊聊或一起准备。`;
    onDropEvent(title.slice(0, 40), detail.slice(0, 120), mode, selectedHotspot);
    setEventTitle('');
    setEventDetail('');
    setDirectorOpen(false);
  };

  /* ---------------- 首页：玩法宫格 ---------------- */
  const games: { key: string; label: string; icon: 'focus' | 'campfire' | 'rod' | 'album' | 'windmill'; onPress?: () => void; badge?: number }[] = [
    { key: 'focus', label: '伴读钟', icon: 'focus', onPress: onOpenFocus },
    { key: 'festival', label: '篝火节庆', icon: 'campfire', onPress: onOpenFestival },
    { key: 'fishing', label: '池塘钓鱼', icon: 'rod', onPress: onOpenFishing },
    { key: 'stories', label: '支线相册', icon: 'album', onPress: onOpenStories, badge: storyBadgeCount },
    { key: 'decor', label: '庭院装扮', icon: 'windmill', onPress: onOpenDecor },
  ];
  const availableGames = games.filter(g => g.onPress);

  /* ---------------- 首页：此刻动态 ---------------- */
  const liveItems: { key: string; icon: ReactNode; text: string; action: string; onPress: () => void; alert?: boolean }[] = [];
  if (activeRandomEvent && onOpenRandomEvent) {
    liveItems.push({ key: 'random', icon: <FarmBoardIcon name="adventure" size={18} />, text: `奇遇：${activeRandomEvent.title}`, action: '参与', onPress: onOpenRandomEvent });
  }
  if (visitorState?.horrorActive) {
    liveItems.push({
      key: 'horror',
      icon: <FarmBoardIcon name="horror" size={18} />,
      text: '恐怖徐睡阴正在院子里闹觉',
      action: '处理',
      onPress: () => setTab('visitors'),
      alert: true,
    });
  }
  if (activeVisitor && visitorState) {
    const profile = resolveVisitorDisplayProfile(activeVisitor, whaleSync);
    liveItems.push({
      key: 'visitor',
      icon: <FarmVisitorSprite who={activeVisitor} size={18} active={false} centered />,
      text: `${profile.name} 正在院子里串门`,
      action: '查看',
      onPress: () => setTab('visitors'),
    });
  }
  if (nightSoloEvent) {
    liveItems.push({
      key: 'nightSolo',
      icon: <FarmPersonSprite who={nightSoloEvent.resident} size={18} active={false} centered />,
      text: `${RESIDENTS[nightSoloEvent.resident].name} 没回屋，在院子「${nightSoloEvent.badge}」`,
      action: '去看',
      onPress: onClose,
    });
  }
  if (needs.period === 'night' && sleepingResidents.length > 0 && onOpenHouseWake) {
    liveItems.push({
      key: 'sleep',
      icon: <FarmBoardIcon name="sleep" size={18} />,
      text: `小屋熟睡：${sleepingResidents.map(id => RESIDENTS[id].name).join('、')}`,
      action: '叫醒',
      onPress: onOpenHouseWake,
    });
  }
  if (sleepStatus?.active && !visitorState?.horrorActive) {
    liveItems.push({
      key: 'sleepDeprived',
      icon: <FarmBoardIcon name="sleep" size={18} />,
      text: `${sleepStatus.label} · ${sleepStatus.recoveryHint}`,
      action: onOpenHouseWake ? '回屋休整' : '查看',
      onPress: onOpenHouseWake ?? (() => setTab('visitors')),
      alert: sleepStatus.severity === 'severe',
    });
  }

  const renderHome = () => (
    <>
      {availableGames.length ? (
        <FarmParchmentCard style={{ flexDirection: 'row', paddingVertical: 11, paddingHorizontal: 6, gap: 4 }}>
          {availableGames.map(g => (
            <FarmPressable
              key={g.key}
              accessibilityRole="button"
              accessibilityLabel={g.label}
              onPress={g.onPress}
              style={{ flex: 1, alignItems: 'center', gap: 6, paddingVertical: 3 }}
              pressedStyle={{ opacity: 0.72 }}
            >
              <View style={{ position: 'relative' }}>
                <FarmIconBadge size={44} tone={g.badge ? 'amber' : 'warm'} selected={!!g.badge}>
                  <FarmPropSprite name={g.icon} size={28} />
                </FarmIconBadge>
                {g.badge ? <CountBadge value={g.badge} /> : null}
              </View>
              <FarmText numberOfLines={1} style={{ color: C.ink, fontSize: 11, fontWeight: '700', textAlign: 'center' }}>{g.label}</FarmText>
            </FarmPressable>
          ))}
        </FarmParchmentCard>
      ) : null}

      {liveItems.length ? (
        <View style={{ gap: 6 }}>
          <SectionTitle>此刻</SectionTitle>
          <FarmParchmentCard tone="sage" style={{ paddingVertical: 4, paddingHorizontal: 10 }}>
            {liveItems.map((item, idx) => (
              <FarmPressable
                key={item.key}
                onPress={item.onPress}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 9,
                  paddingVertical: 9,
                  borderTopWidth: idx ? 1 : 0,
                  borderTopColor: '#D3DEC0',
                }}
                pressedStyle={{ opacity: 0.72 }}
              >
                <FarmIconBadge size={28} tone={item.alert ? 'rose' : 'warm'}>
                  {item.icon}
                </FarmIconBadge>
                <FarmText numberOfLines={2} style={{ flex: 1, color: item.alert ? C.alert : C.accentInk, fontSize: 12, lineHeight: 17, fontWeight: '700' }}>
                  {item.text}
                </FarmText>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 2,
                    paddingHorizontal: 9,
                    paddingVertical: 4,
                    borderRadius: 99,
                    backgroundColor: item.alert ? '#F7DAD4' : '#DCE9C7',
                    borderWidth: 1,
                    borderColor: item.alert ? '#E09D90' : '#AFC58F',
                  }}
                >
                  <FarmText style={{ color: item.alert ? C.alert : C.accentInk, fontSize: 11, fontWeight: '800' }}>{item.action}</FarmText>
                  <Ionicons name="chevron-forward" size={12} color={item.alert ? C.alert : C.accentInk} />
                </View>
              </FarmPressable>
            ))}
          </FarmParchmentCard>
        </View>
      ) : null}

      <FarmParchmentCard style={{ padding: 14, gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: C.line, paddingBottom: 8 }}>
          <FarmText variant="title" style={{ color: C.ink, fontSize: 14, fontWeight: '800' }}>doordoor 农场日报</FarmText>
          <FarmText style={{ color: gazette.aiPolished ? C.accent : C.inkMuted, fontSize: 10, fontWeight: '700' }}>
            {gazette.aiPolished ? 'AI 主编润色' : '实时速报'}
          </FarmText>
        </View>
        <FarmText style={{ color: C.ink, fontSize: 15.5, fontWeight: '800', lineHeight: 22 }}>{gazette.headline}</FarmText>
        <FarmText style={{ color: C.inkMuted, fontSize: 11 }}>{gazette.subhead}</FarmText>
        <View style={{ gap: 8, marginTop: 2 }}>
          {gazette.stories.map((story, idx) => (
            <View key={`story-${idx}`} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
              <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: C.accent, marginTop: 7 }} />
              <FarmText style={{ flex: 1, color: C.ink, fontSize: 12.5, lineHeight: 19 }}>{story}</FarmText>
            </View>
          ))}
        </View>
        <View style={{ marginTop: 4, flexDirection: 'row', alignItems: 'center', gap: 7, paddingTop: 8, borderTopWidth: 1, borderTopColor: C.line }}>
          <FarmUiIcon name="coin" size={16} />
          <FarmText style={{ flex: 1, color: C.inkSoft, fontSize: 11.5, lineHeight: 17 }}>{gazette.marketTip}</FarmText>
        </View>
      </FarmParchmentCard>

      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <FarmButton label="刷新简报" tone="paper" onPress={onRefreshGazette} />
        </View>
        <View style={{ flex: 1 }}>
          <FarmButton
            label={polishing ? '润色中…' : hasApiKey ? 'AI 润色' : '配置 Key 可润色'}
            tone="sage"
            disabled={!hasApiKey || polishing}
            onPress={onPolishGazette}
          />
        </View>
      </View>
      {polishError ? <FarmText style={{ color: C.alert, fontSize: 11 }}>{polishError}</FarmText> : null}
    </>
  );

  /* ---------------- 心愿 ---------------- */
  const renderWishes = () => (
    <>
      <FarmRelationGraph memories={memories} followedId={followedId} onFollow={onFollowResident} onTalk={onTalkResident} />
      <SectionTitle>今日心愿{pendingWishes ? ` · ${pendingWishes} 待完成` : ''}</SectionTitle>
      {wishes.map(wish => {
        const held = stockCount(economy.inventory[wish.crop]);
        const ready = !wish.fulfilled && held >= wish.quantity;
        return (
          <FarmParchmentCard
            key={wish.id}
            tone={ready ? 'sage' : 'cream'}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, opacity: wish.fulfilled ? 0.6 : 1 }}
          >
            <View>
              <FarmIconBadge size={40} tone={ready ? 'sage' : 'warm'} selected={ready}>
                <CropSprite kind={wish.crop} size={26} />
              </FarmIconBadge>
              <View style={{ position: 'absolute', right: -6, bottom: -6 }}>
                <FarmIconBadge size={22} tone="warm">
                  <FarmPersonSprite who={wish.resident} size={15} active={false} centered />
                </FarmIconBadge>
              </View>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <FarmText style={{ color: C.ink, fontSize: 12.5, fontWeight: '800' }}>
                {RESIDENTS[wish.resident].name} 想要 {wish.quantity} 份{CROP_LABELS[wish.crop]}
              </FarmText>
              <FarmText style={{ color: C.inkSoft, fontSize: 10.5, lineHeight: 15 }} numberOfLines={1}>{wish.reason}</FarmText>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <FarmUiIcon name="coin" size={12} />
                <FarmText style={{ color: C.inkSoft, fontSize: 10, fontWeight: '700' }}>{wish.rewardCoins}</FarmText>
                <FarmToolSprite kind="compost" size={12} />
                <FarmText style={{ color: C.inkSoft, fontSize: 10, fontWeight: '700' }}>+1 · 好感+8</FarmText>
                {!wish.fulfilled ? (
                  <FarmText style={{ color: ready ? C.accent : C.inkMuted, fontSize: 10, fontWeight: '700' }}> · 库存 {held}/{wish.quantity}</FarmText>
                ) : null}
              </View>
            </View>
            <Chip
              label={wish.fulfilled ? '已实现' : ready ? '送去' : '待收'}
              tone={wish.fulfilled ? 'muted' : ready ? 'solid' : 'muted'}
              disabled={!ready}
              onPress={() => onFulfillWish(wish)}
            />
          </FarmParchmentCard>
        );
      })}
    </>
  );

  /* ---------------- 传闻 ---------------- */
  const renderEvents = () => (
    <>
      {(activeRandomEvent || onTriggerRandomEvent || onOpenEventChronicle) ? (
        <FarmParchmentCard tone="sage" style={{ gap: 8, padding: 11 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <FarmBoardIcon name="adventure" size={16} />
            <FarmText style={{ flex: 1, color: C.accentInk, fontSize: 13, fontWeight: '800' }} numberOfLines={1}>
              {activeRandomEvent ? activeRandomEvent.title : '天气奇遇'}
            </FarmText>
            {onOpenEventChronicle ? (
              <Chip
                label={`奇遇志 (${unlockedEventCount}/${FARM_RANDOM_EVENTS.length})`}
                tone="active"
                onPress={onOpenEventChronicle}
              />
            ) : null}
          </View>
          {activeRandomEvent ? (
            <FarmText style={{ color: C.inkSoft, fontSize: 11.5, lineHeight: 17 }} numberOfLines={2}>{activeRandomEvent.summary}</FarmText>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {activeRandomEvent && onOpenRandomEvent ? (
              <FarmButton label="前往参与" tone="sage" onPress={onOpenRandomEvent} style={{ flex: 1, minHeight: 38 }} />
            ) : null}
            {onTriggerRandomEvent ? (
              <FarmButton label={activeRandomEvent ? '换一条' : '触发一条奇遇'} tone="paper" onPress={onTriggerRandomEvent} style={{ flex: 1, minHeight: 38 }} />
            ) : null}
          </View>
        </FarmParchmentCard>
      ) : null}

      <SectionTitle>正在流传（{activeEvents.length}）</SectionTitle>
      {!activeEvents.length ? (
        <FarmText style={{ color: C.inkMuted, fontSize: 12, textAlign: 'center', paddingVertical: 10 }}>眼下风平浪静</FarmText>
      ) : (
        activeEvents.slice().reverse().map(ev => {
          const ratio = ev.knownBy.length / RESIDENT_IDS.length;
          return (
            <FarmParchmentCard key={ev.id} style={{ gap: 7, padding: 11 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <FarmText style={{ flex: 1, color: C.ink, fontSize: 13, fontWeight: '800' }} numberOfLines={1}>{ev.title}</FarmText>
                <Pressable accessibilityLabel="移除事件" hitSlop={10} onPress={() => onDeleteEvent(ev.id)}>
                  <Ionicons name="close" size={15} color={C.inkMuted} />
                </Pressable>
              </View>
              <FarmText style={{ color: C.inkSoft, fontSize: 11.5, lineHeight: 17 }} numberOfLines={2}>{ev.detail}</FarmText>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                {RESIDENT_IDS.map(rid => (
                  <View key={rid} style={{ opacity: ev.knownBy.includes(rid) ? 1 : 0.25 }}>
                    <FarmPersonSprite who={rid} size={18} active={false} centered />
                  </View>
                ))}
                <View style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: C.line, overflow: 'hidden', marginLeft: 6 }}>
                  <View style={{ height: 4, width: `${Math.round(ratio * 100)}%`, backgroundColor: C.accent }} />
                </View>
                <FarmText style={{ color: C.inkSoft, fontSize: 10, fontWeight: '700', marginLeft: 4 }}>
                  {ev.knownBy.length}/{RESIDENT_IDS.length}
                </FarmText>
              </View>
            </FarmParchmentCard>
          );
        })
      )}

      <FarmPressable
        accessibilityRole="button"
        accessibilityState={{ expanded: directorOpen }}
        onPress={() => setDirectorOpen(v => !v)}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          paddingVertical: 11,
          borderRadius: 12,
          borderWidth: 1.2,
          borderStyle: 'dashed',
          borderColor: directorOpen ? '#A9BC8C' : C.chipLine,
          backgroundColor: directorOpen ? C.accentBg : 'transparent',
        }}
        pressedStyle={{ opacity: 0.72 }}
      >
        <Ionicons name={directorOpen ? 'remove' : 'add'} size={16} color={directorOpen ? C.accentInk : C.inkSoft} />
        <FarmText style={{ color: directorOpen ? C.accentInk : C.inkSoft, fontSize: 12.5, fontWeight: '800' }}>
          {directorOpen ? '收起' : '投放新鲜事'}
        </FarmText>
      </FarmPressable>

      <Collapse open={directorOpen}>
        <FarmParchmentCard style={{ gap: 9 }}>
          <TextInput
            value={eventTitle}
            onChangeText={setEventTitle}
            placeholder="事件标题，如：今晚广场家庭音乐会"
            placeholderTextColor={C.inkMuted}
            maxLength={40}
            style={inputStyle}
          />
          <TextInput
            value={eventDetail}
            onChangeText={setEventDetail}
            placeholder="补充细节（可选）"
            placeholderTextColor={C.inkMuted}
            maxLength={120}
            style={[inputStyle, { fontSize: 12 }]}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {HOTSPOTS.map(([spot, label]) => (
              <Chip key={spot} label={label} tone={selectedHotspot === spot ? 'active' : 'plain'} onPress={() => setSelectedHotspot(spot)} />
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <FarmButton label="悄悄放风" tone="paper" disabled={!eventTitle.trim()} onPress={() => submitCustomEvent('rumor')} />
            </View>
            <View style={{ flex: 1 }}>
              <FarmButton label="全镇广播" tone="sage" disabled={!eventTitle.trim()} onPress={() => submitCustomEvent('broadcast')} />
            </View>
          </View>
          <View style={{ height: 1, backgroundColor: C.line, marginVertical: 2 }} />
          <FarmText style={{ color: C.inkMuted, fontSize: 10.5, fontWeight: '700' }}>热门一键放风</FarmText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {DIRECTOR_EVENT_PRESETS.map(preset => (
              <Chip
                key={preset.title}
                label={preset.title}
                onPress={() => onDropEvent(preset.title, preset.detail, 'rumor', preset.hotspot as Hotspot)}
              />
            ))}
          </View>
        </FarmParchmentCard>
      </Collapse>
    </>
  );

  /* ---------------- 作息 ---------------- */
  const renderRoutines = () => (
    <>
      {RESIDENT_IDS.map(id => {
        const slot = residentCurrentSchedule(id, needs.period, needs.weather, needs.rainbow, activeEvents);
        const presence = worldPresence?.[id];
        const duty = town.duties[id] ?? null;
        const mem = memories[id];
        const emotion = getResidentEmotion(mem, id, at);
        const emDesc = describeFarmEmotion(emotion);
        const resSleep = visitorState ? resolveSleepDeprivationStatus(visitorState, at, needs.day, emotion.energy) : null;
        const expanded = expandedResident === id;
        const followed = followedId === id;
        const activityText = presence
          ? `${presence.location === 'indoor' ? '屋内 · ' : ''}${presence.activityLabel}`
          : slot.activity;
        return (
          <FarmParchmentCard key={id} tone={followed ? 'sage' : 'cream'} style={{ padding: 0, overflow: 'hidden' }}>
            <FarmPressable
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              onPress={() => setExpandedResident(expanded ? null : id)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 9, padding: 10 }}
              pressedStyle={{ opacity: 0.8 }}
            >
              <FarmIconBadge size={40} tone={followed ? 'sage' : 'warm'} selected={followed}>
                <FarmPersonSprite who={id} emotionPose={emDesc.pose} size={27} active={false} centered />
              </FarmIconBadge>
              <View style={{ flex: 1, gap: 2 }}>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
                  <FarmText style={{ color: C.ink, fontSize: 13, fontWeight: '800' }}>{RESIDENTS[id].name}</FarmText>
                  <FarmText style={{ color: C.inkMuted, fontSize: 10 }}>好感 {mem.affinity}</FarmText>
                  {duty ? <FarmText style={{ color: C.accent, fontSize: 10, fontWeight: '700' }}>· {RESIDENT_DUTIES[duty].short}</FarmText> : null}
                  {resSleep?.active ? (
                    <FarmText style={{ color: resSleep.severity === 'severe' ? '#B33B5E' : '#9E6E28', fontSize: 10, fontWeight: '700' }}>
                      · {resSleep.label}
                    </FarmText>
                  ) : null}
                </View>
                <FarmText style={{ color: C.inkSoft, fontSize: 11 }} numberOfLines={1}>{activityText}</FarmText>
              </View>
              <Pressable
                accessibilityLabel={followed ? '停止跟拍' : '跟拍'}
                hitSlop={6}
                onPress={() => onFollowResident(id)}
                style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: followed ? C.accentBg : C.chip, borderWidth: 1, borderColor: followed ? '#A9BC8C' : C.chipLine }}
              >
                <FarmBoardIcon name="followCam" size={16} />
              </Pressable>
              <Chip label="聊聊" tone="active" onPress={() => onTalkResident(id)} />
              <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={14} color={C.inkMuted} />
            </FarmPressable>
            <Collapse open={expanded}>
              <View style={{ gap: 8, paddingHorizontal: 10, paddingBottom: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: C.line }}>
                <FarmEmotionMeter emotion={emotion} compact />
                {resSleep?.active ? (
                  <FarmText style={{ color: resSleep.severity === 'severe' ? '#9B3455' : '#8A6329', fontSize: 10.5, lineHeight: 15 }}>
                    精力 {Math.round(emotion.energy)}/100（≥78 提前恢复）· {resSleep.recoveryHint}
                  </FarmText>
                ) : null}
                <FarmText style={{ color: C.inkMuted, fontSize: 10.5, fontWeight: '700' }}>长期分工</FarmText>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {DUTY_KEYS.map(key => (
                    <Chip
                      key={String(key)}
                      label={key ? RESIDENT_DUTIES[key].short : '自由活动'}
                      tone={duty === key ? 'active' : 'plain'}
                      onPress={() => onSetDuty(id, key)}
                    />
                  ))}
                </View>
              </View>
            </Collapse>
          </FarmParchmentCard>
        );
      })}

      {town.helperLog.length > 0 ? (
        <>
          <SectionTitle>最近帮忙记录</SectionTitle>
          <FarmParchmentCard style={{ paddingVertical: 6, paddingHorizontal: 11 }}>
            {town.helperLog.slice(-5).reverse().map((entry, idx) => (
              <View key={entry.id} style={{ flexDirection: 'row', gap: 7, paddingVertical: 6, borderTopWidth: idx ? 1 : 0, borderTopColor: C.line }}>
                <FarmText style={{ color: C.accentInk, fontSize: 11.5, fontWeight: '800' }}>{RESIDENTS[entry.actor].name}</FarmText>
                <FarmText style={{ flex: 1, color: C.inkSoft, fontSize: 11.5, lineHeight: 17 }}>{entry.summary}</FarmText>
              </View>
            ))}
          </FarmParchmentCard>
        </>
      ) : null}

      <FarmParchmentCard style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <FarmBoardIcon name="studyLink" size={22} />
          <View style={{ flex: 1 }}>
            <FarmText style={{ color: C.ink, fontSize: 12.5, fontWeight: '800' }}>课表联动</FarmText>
            <FarmText style={{ color: C.inkMuted, fontSize: 10 }}>仅本地感知课数与深夜时段</FarmText>
          </View>
          <PrismSwitch
            accessibilityLabel="课表联动"
            value={town.studyLinkEnabled !== false}
            onValueChange={onToggleStudyLink}
            inactiveTrackColor="#DED3C7"
            activeTrackColor="#7C9664"
            thumbColor="#FFFDF8"
          />
        </View>
        {studyContext.enabled && studyContext.gazetteNote ? (
          <FarmText style={{ color: C.accentInk, fontSize: 11, lineHeight: 16 }}>{studyContext.gazetteNote}</FarmText>
        ) : null}
      </FarmParchmentCard>
    </>
  );

  /* ---------------- 访客 ---------------- */
  const renderVisitors = () => {
    if (!visitorState) return null;
    const liveVisit = activeVisit ?? resolveVisitorVisit(visitorState, at);
    const todaySlots = getTodayVisitorSchedule(visitorState, at);
    return (
      <>
        {needs.period === 'night' ? (
          <FarmParchmentCard tone="warm" style={{ flexDirection: 'row', alignItems: 'center', gap: 9, padding: 10 }}>
            <FarmBoardIcon name="sleep" size={22} />
            <FarmText style={{ flex: 1, color: C.ink, fontSize: 11.5, lineHeight: 17 }} numberOfLines={2}>
              {sleepingResidents.length > 0
                ? `熟睡中：${sleepingResidents.map(id => RESIDENTS[id].name).join('、')}`
                : '今晚大家都醒着'}
            </FarmText>
            {sleepingResidents.length > 0 && onOpenHouseWake ? <Chip label="叫醒" tone="active" onPress={onOpenHouseWake} /> : null}
          </FarmParchmentCard>
        ) : null}

        <SectionTitle>串门访客</SectionTitle>
        {NORMAL_VISITOR_IDS.map(vid => {
          const profile = resolveVisitorDisplayProfile(vid, whaleSync);
          const rec = visitorState.records[vid];
          const isHere = activeVisitor === vid;
          const vEmotion = resolveVisitorEmotion(vid, visitorState, whaleSync, at);
          const vDesc = describeFarmEmotion(vEmotion);
          const activePausedSlot = !isHere ? todaySlots.find(s => s.who === vid && s.status === 'active') : undefined;
          const nextSlot = todaySlots.find(s => s.who === vid && s.status === 'upcoming');
          const pastSlot = todaySlots.find(s => s.who === vid && (s.status === 'past' || s.status === 'dismissed'));
          const scheduleText = isHere && liveVisit
            ? `${liveVisit.slotLabel} · ${formatVisitorStayHint(liveVisit)}`
            : activePausedSlot
              ? `档期中 ${activePausedSlot.timeRangeText}`
              : nextSlot
                ? `今日 ${nextSlot.timeRangeText} 来访`
                : pastSlot
                  ? `今日已来过 ${pastSlot.timeRangeText}`
                  : '可随时邀请';
          return (
            <FarmParchmentCard key={vid} tone={isHere ? 'sage' : 'cream'} style={{ gap: 8, padding: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <FarmIconBadge size={44} tone={isHere || vid === 'dafeiyu' ? 'amber' : 'blue'} selected={isHere}>
                  <FarmVisitorSprite who={vid} emotionPose={vDesc.pose} size={30} active={false} centered />
                </FarmIconBadge>
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
                    <FarmText style={{ color: C.ink, fontSize: 13, fontWeight: '800' }}>{profile.name}</FarmText>
                    <FarmText style={{ color: C.inkMuted, fontSize: 10 }}>好感 {rec?.affinity ?? 18}</FarmText>
                  </View>
                  <FarmText style={{ color: C.inkSoft, fontSize: 10.5 }} numberOfLines={1}>{profile.title}</FarmText>
                  <FarmText style={{ color: isHere ? C.accent : C.inkMuted, fontSize: 10, fontWeight: isHere ? '700' : '500' }} numberOfLines={1}>
                    {scheduleText}
                  </FarmText>
                </View>
                {isHere ? (
                  <View style={{ gap: 5, alignItems: 'flex-end' }}>
                    {onTalkVisitor ? <Chip label="聊聊" tone="solid" onPress={() => onTalkVisitor(vid)} /> : null}
                    {onDismissVisitor ? <Chip label="送别" onPress={onDismissVisitor} /> : null}
                  </View>
                ) : onInviteVisitor ? (
                  <Chip label="邀请" onPress={() => onInviteVisitor(vid)} />
                ) : null}
              </View>
              {isHere ? <FarmEmotionMeter emotion={vEmotion} compact /> : null}
            </FarmParchmentCard>
          );
        })}

        <View style={{ borderRadius: 14, backgroundColor: '#2B1B36', borderWidth: 1.2, borderColor: visitorState.horrorActive ? '#E05A86' : '#5A3F6B', overflow: 'hidden', marginTop: 4 }}>
          <FarmPressable
            accessibilityRole="button"
            accessibilityState={{ expanded: horrorOpen }}
            onPress={() => setHorrorOpen(v => !v)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 9, padding: 10 }}
            pressedStyle={{ opacity: 0.8 }}
          >
            <FarmVisitorSprite who="dark_xushuiyin" activity="idle" size={24} active={false} centered />
            <FarmText style={{ flex: 1, color: '#F2C6D6', fontSize: 12.5, fontWeight: '800' }}>深夜彩蛋 · 恐怖徐睡阴</FarmText>
            {visitorState.horrorActive ? <FarmText style={{ color: '#FF8FB1', fontSize: 10.5, fontWeight: '800' }}>闹觉中</FarmText> : null}
            {sleepStatus?.active && !visitorState.horrorActive ? (
              <FarmText style={{ color: sleepStatus.severity === 'severe' ? '#FF8FB1' : '#FFD6A5', fontSize: 10.5, fontWeight: '700' }}>
                {sleepStatus.label}
              </FarmText>
            ) : null}
            <Ionicons name={horrorOpen ? 'chevron-up' : 'chevron-down'} size={14} color="#C6B0D4" />
          </FarmPressable>
          <Collapse open={horrorOpen}>
            <View style={{ gap: 9, paddingHorizontal: 12, paddingBottom: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <FarmText style={{ flex: 1, color: '#C6B0D4', fontSize: 11, lineHeight: 16 }}>
                  夜里随机来农场打瓦吵醒全员 · 已劝退 {visitorState.horrorBanishedCount} 次
                </FarmText>
                {onToggleHorror ? (
                  <PrismSwitch
                    accessibilityLabel="开启恐怖徐睡阴彩蛋"
                    value={visitorState.horrorEnabled}
                    onValueChange={onToggleHorror}
                    inactiveTrackColor="#524063"
                    activeTrackColor="#C43D69"
                    thumbColor="#FFE4EE"
                  />
                ) : null}
              </View>
              {sleepStatus?.active ? (
                <FarmText style={{ color: '#FFD6A5', fontSize: 11, lineHeight: 16 }}>
                  {sleepStatus.label}：{sleepStatus.recoveryHint}
                </FarmText>
              ) : null}
              {onSummonHorror ? (
                <FarmButton label={visitorState.horrorActive ? '去院子处理' : '立即召唤（试玩）'} tone="rose" onPress={onSummonHorror} />
              ) : null}
            </View>
          </Collapse>
        </View>
      </>
    );
  };

  return (
    <FarmNPCSheet visible={visible} onClose={onClose} onExited={onExited}>
      <View style={{ flex: 1, minHeight: 0 }}>
        <FarmSheetHeader
          icon={<FarmBoardIcon name="townBoard" size={24} />}
          title="小镇公告板"
          subtitle={`第 ${needs.day} 天 · ${weatherText}`}
          onClose={onClose}
        />
        <FarmIconTabs tabs={tabs} value={tab} onChange={setTab} />

        <ScrollView
          key={tab}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 12, paddingBottom: 24, gap: 10 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {tab === 'home' ? renderHome() : null}
          {tab === 'wishes' ? renderWishes() : null}
          {tab === 'events' ? renderEvents() : null}
          {tab === 'routines' ? renderRoutines() : null}
          {tab === 'visitors' ? renderVisitors() : null}
        </ScrollView>
      </View>
    </FarmNPCSheet>
  );
}
