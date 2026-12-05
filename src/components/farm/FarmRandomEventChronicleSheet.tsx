import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { WaypointId } from '@/constants/farmMap';
import { RESIDENTS } from '@/utils/farmLife';
import {
  FARM_RANDOM_EVENTS,
  RANDOM_EVENT_MILESTONES,
  getUnlockedRandomEventCount,
  type FarmRandomEventDef,
  type FarmRandomEventState,
  type RandomEventStars,
} from '@/utils/farmRandomEvents';
import { FarmPropSprite, FarmToolSprite, FarmUiIcon } from './CropSprite';
import { FarmNPCSheet } from './FarmNPCSheet';
import { FarmPersonSprite } from './FarmPersonSprite';
import { FarmButton, FarmCloseButton, FarmIconBadge, FarmParchmentCard, FarmPressable, FarmText } from './FarmSkin';
import { EVENT_SCENE_META } from './events/eventScenes';

export type ChronicleFilter = 'all' | 'clear' | 'rain' | 'rainbow' | 'night';

const FILTER_TABS: readonly { id: ChronicleFilter; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'clear', label: '晴日' },
  { id: 'rain', label: '雨天' },
  { id: 'rainbow', label: '彩虹' },
  { id: 'night', label: '夜晚' },
];

const WEATHER_LABELS: Record<FarmRandomEventDef['weather'], string> = {
  clear: '晴朗天气',
  rain: '细雨天气',
  rainbow: '雨后彩虹',
  any: '任意天气',
};

const TIME_LABELS: Record<FarmRandomEventDef['timeOfDay'], string> = {
  day: '白天时段',
  night: '夜晚时段',
  any: '全天可遇',
};

const HOTSPOT_LABELS: Partial<Record<WaypointId, string>> = {
  houseDoor: '木屋门廊前',
  housePath: '木屋小径',
  farmLeft: '西侧菜田边',
  farmTop: '北侧菜田边',
  farmNorthEast: '东北田埂',
  farmCenter: '菜田中央',
  farmBottom: '南侧菜田边',
  farmSouthEast: '东南田埂',
  farmRight: '东侧菜田边',
  coop: '鸡窝草垛旁',
  market: '旧摊位旁',
  marketDoor: '集市入口旁',
  plazaNorth: '广场北侧',
  plaza: '农场小广场',
  pondBench: '池畔长椅树荫',
  pond: '池塘岸边',
  pondWest: '池塘西侧',
  pondSouth: '池塘南侧',
  gate: '农场南门',
};

function matchesFilter(ev: FarmRandomEventDef, filter: ChronicleFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'night') return ev.timeOfDay === 'night';
  if (filter === 'clear') return (ev.weather === 'clear' || ev.weather === 'any') && ev.timeOfDay !== 'night';
  return ev.weather === filter || (ev.weather === 'any' && ev.timeOfDay !== 'night');
}

function StarRow({ stars }: { stars: RandomEventStars }) {
  return (
    <View style={styles.starRow} accessibilityLabel={`最佳评价 ${stars} 星`}>
      {([1, 2, 3] as const).map(n => (
        <Ionicons
          key={n}
          name={n <= stars ? 'star' : 'star-outline'}
          size={13}
          color={n <= stars ? '#E29E26' : '#C9B79B'}
        />
      ))}
    </View>
  );
}

export function FarmRandomEventChronicleSheet({
  visible,
  onClose,
  onExited,
  state,
  onReplayEvent,
  onClaimMilestone,
}: {
  visible: boolean;
  onClose: () => void;
  onExited?: () => void;
  state: FarmRandomEventState;
  onReplayEvent: (eventId: string) => void;
  onClaimMilestone: (milestoneCount: number) => void;
}) {
  const [filter, setFilter] = useState<ChronicleFilter>('all');

  const records = useMemo(() => state.records ?? {}, [state.records]);
  const claimedSet = useMemo(
    () => new Set(state.claimedMilestones ?? []),
    [state.claimedMilestones],
  );

  const unlockedCount = getUnlockedRandomEventCount(state);
  const totalCount = FARM_RANDOM_EVENTS.length;

  const { totalStars, totalCompletions } = useMemo(() => {
    let stars = 0;
    let completions = 0;
    for (const ev of FARM_RANDOM_EVENTS) {
      const rec = records[ev.id];
      if (!rec) continue;
      stars += rec.bestStars;
      completions += rec.count;
    }
    return {
      totalStars: stars,
      totalCompletions: Math.max(state.resolvedCount, completions),
    };
  }, [records, state.resolvedCount]);

  const filteredEvents = useMemo(
    () => FARM_RANDOM_EVENTS.filter(ev => matchesFilter(ev, filter)),
    [filter],
  );

  const progressRatio = totalCount > 0 ? Math.min(1, unlockedCount / totalCount) : 0;

  return (
    <FarmNPCSheet visible={visible} onClose={onClose} onExited={onExited} dismissLabel="关闭奇遇志手账" surfaceColor="#FFF9EF">
      <View style={styles.root}>
        {/* 顶栏标题 */}
        <View style={styles.header}>
          <FarmIconBadge size={40} tone="amber" selected>
            <FarmPropSprite name="album" size={28} />
          </FarmIconBadge>
          <View style={styles.headerTextWrap}>
            <FarmText variant="title" style={styles.headerTitle}>
              奇遇志 · 农场手账
            </FarmText>
            <FarmText style={styles.headerSubtitle}>
              收录四季晴雨夜色下的点滴奇遇与家人故事
            </FarmText>
          </View>
          <FarmCloseButton onPress={onClose} label="关闭奇遇志手账" />
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* a) 顶部进度总览 */}
          <FarmParchmentCard tone="warm" style={styles.summaryCard}>
            <View style={styles.statsRow}>
              <View style={styles.statBlock}>
                <FarmText style={styles.statValue}>
                  {unlockedCount}/{totalCount}
                </FarmText>
                <FarmText style={styles.statLabel}>已发现奇遇</FarmText>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statBlock}>
                <View style={styles.statInline}>
                  <Ionicons name="star" size={13} color="#DF9A22" />
                  <FarmText style={styles.statValue}>
                    {totalStars}/{totalCount * 3}
                  </FarmText>
                </View>
                <FarmText style={styles.statLabel}>累计获得星数</FarmText>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statBlock}>
                <FarmText style={styles.statValue}>{totalCompletions}</FarmText>
                <FarmText style={styles.statLabel}>累计完成次数</FarmText>
              </View>
            </View>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${Math.round(progressRatio * 100)}%` }]} />
            </View>
          </FarmParchmentCard>

          {/* b) 奇遇里程碑条 */}
          <View style={styles.sectionBlock}>
            <View style={styles.sectionHeader}>
              <Ionicons name="ribbon" size={14} color="#8D6127" />
              <FarmText variant="label" style={styles.sectionTitle}>
                奇遇里程碑奖励
              </FarmText>
            </View>
            <View style={styles.milestoneGrid}>
              {RANDOM_EVENT_MILESTONES.map(m => {
                const claimed = claimedSet.has(m.count);
                const reached = unlockedCount >= m.count;
                const claimable = reached && !claimed;

                return (
                  <View
                    key={m.count}
                    style={[
                      styles.milestoneCard,
                      claimed
                        ? styles.milestoneClaimed
                        : claimable
                          ? styles.milestoneReady
                          : styles.milestoneLocked,
                    ]}
                  >
                    <View style={styles.milestoneTop}>
                      <FarmText style={styles.milestoneCount}>
                        {m.count} 条 · {m.title}
                      </FarmText>
                    </View>
                    <View style={styles.milestoneBottom}>
                      <View style={styles.milestoneRewards}>
                        {m.coins > 0 ? (
                          <View style={styles.rewardTag}>
                            <FarmUiIcon name="coin" size={12} />
                            <FarmText style={styles.rewardCoinText}>+{m.coins}</FarmText>
                          </View>
                        ) : null}
                        {m.compost > 0 ? (
                          <View style={styles.rewardTag}>
                            <FarmToolSprite kind="compost" size={13} />
                            <FarmText style={styles.rewardCompostText}>+{m.compost}</FarmText>
                          </View>
                        ) : null}
                      </View>
                      {claimed ? (
                        <View style={styles.claimedPill}>
                          <Ionicons name="checkmark" size={11} color="#4A6432" />
                          <FarmText style={styles.claimedText}>已领取</FarmText>
                        </View>
                      ) : claimable ? (
                        <FarmPressable
                          accessibilityRole="button"
                          accessibilityLabel={`领取 ${m.count} 条奇遇里程碑奖励`}
                          onPress={() => onClaimMilestone(m.count)}
                          style={styles.claimBtn}
                          pressedStyle={{ opacity: 0.84 }}
                          pressScale={0.96}
                        >
                          <FarmText style={styles.claimBtnText}>领取</FarmText>
                        </FarmPressable>
                      ) : (
                        <FarmText style={styles.lockedHint}>
                          待解锁 ({unlockedCount}/{m.count})
                        </FarmText>
                      )}
                    </View>
                  </View>
                );
              })}
            </View>
          </View>

          {/* c) 分类筛选标签 */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
          >
            {FILTER_TABS.map(tab => {
              const selected = filter === tab.id;
              const tabEvents = FARM_RANDOM_EVENTS.filter(ev => matchesFilter(ev, tab.id));
              const tabUnlocked = tabEvents.filter(ev => Boolean(records[ev.id])).length;
              return (
                <Pressable
                  key={tab.id}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  onPress={() => setFilter(tab.id)}
                  style={[
                    styles.filterPill,
                    selected ? styles.filterPillActive : styles.filterPillIdle,
                  ]}
                >
                  <FarmText
                    style={[
                      styles.filterText,
                      selected ? styles.filterTextActive : styles.filterTextIdle,
                    ]}
                  >
                    {tab.label} ({tabUnlocked}/{tabEvents.length})
                  </FarmText>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* d) 16 条奇遇图鉴卡片列表 */}
          <View style={styles.cardList}>
            {filteredEvents.map(ev => {
              const rec = records[ev.id];
              const sceneMeta = EVENT_SCENE_META[ev.sceneKey];

              if (!rec) {
                return (
                  <FarmParchmentCard key={ev.id} tone="cream" style={styles.lockedCard}>
                    <View style={styles.silhouetteBox}>
                      <Ionicons name="help" size={22} color="#9B8972" />
                      <FarmText style={styles.silhouetteLabel}>未探索</FarmText>
                    </View>
                    <View style={styles.cardBody}>
                      <View style={styles.cardTitleRow}>
                        <FarmText style={styles.lockedTitle} numberOfLines={1}>
                          ？？？ · {ev.badge}
                        </FarmText>
                      </View>
                      <FarmText style={styles.clueLine}>
                        触发线索：{WEATHER_LABELS[ev.weather]} · {TIME_LABELS[ev.timeOfDay]}
                        {ev.seasons ? ` · ${ev.seasons.map(s => ['春', '夏', '秋', '冬'][s]).join('/')}季` : ''}
                      </FarmText>
                      <FarmText style={styles.clueSubLine}>
                        热点位置：{HOTSPOT_LABELS[ev.hotspot] ?? '农场院落'}
                        {ev.preferredVisitor === 'dafeiyu' ? ' · 大肥鱼来访时更易相遇' : ''}
                      </FarmText>
                    </View>
                  </FarmParchmentCard>
                );
              }

              const exploredChoices = Math.min(rec.unlockedChoices.length, ev.choices.length);
              return (
                <FarmParchmentCard key={ev.id} tone="cream" style={styles.unlockedCard}>
                  <View style={styles.cardMainRow}>
                    <View style={styles.thumbFrame}>
                      <Image
                        source={sceneMeta.image}
                        resizeMode="cover"
                        fadeDuration={0}
                        style={styles.thumbImg}
                      />
                      <View style={[styles.sceneTag, { backgroundColor: sceneMeta.badgeBg }]}>
                        <FarmText
                          style={[
                            styles.sceneTagText,
                            sceneMeta.isNight ? styles.sceneTagTextNight : null,
                          ]}
                          numberOfLines={1}
                        >
                          {sceneMeta.label}
                        </FarmText>
                      </View>
                    </View>

                    <View style={styles.cardBody}>
                      <View style={styles.cardTitleRow}>
                        <FarmText style={styles.eventTitle} numberOfLines={1}>
                          {ev.title}
                        </FarmText>
                      </View>

                      <View style={styles.metaRow}>
                        <View
                          style={[
                            styles.badgePill,
                            {
                              backgroundColor: sceneMeta.badgeBg,
                              borderColor: sceneMeta.accent,
                            },
                          ]}
                        >
                          <FarmText style={[styles.badgeText, { color: sceneMeta.accent }]}>
                            {ev.badge}
                          </FarmText>
                        </View>
                        <StarRow stars={rec.bestStars} />
                      </View>

                      <FarmText style={styles.eventSummary} numberOfLines={2}>
                        {ev.summary}
                      </FarmText>
                    </View>
                  </View>

                  <View style={styles.cardFooter}>
                    <View style={styles.footerLeft}>
                      <View style={styles.avatarStrip}>
                        {ev.participants.slice(0, 3).map(pid => (
                          <View key={pid} style={styles.miniAvatar} accessibilityLabel={RESIDENTS[pid].name}>
                            <FarmPersonSprite who={pid} size={18} active={false} centered />
                          </View>
                        ))}
                      </View>
                      <FarmText style={styles.endingText}>
                        已探索结局 {exploredChoices}/{ev.choices.length} · 完成 {rec.count} 次
                      </FarmText>
                    </View>
                    <FarmButton
                      label="重温互动"
                      tone="sage"
                      onPress={() => onReplayEvent(ev.id)}
                      style={styles.replayBtn}
                    />
                  </View>
                </FarmParchmentCard>
              );
            })}
          </View>
        </ScrollView>
      </View>
    </FarmNPCSheet>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, minHeight: 0 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 8,
    gap: 10,
  },
  headerTextWrap: { flex: 1, minWidth: 0 },
  headerTitle: { color: '#553B24', fontSize: 16, fontWeight: '800' },
  headerSubtitle: { color: '#857056', fontSize: 10.5, marginTop: 2 },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 14, paddingBottom: 24, gap: 12 },
  summaryCard: { gap: 10, padding: 12 },
  statsRow: { flexDirection: 'row', alignItems: 'center' },
  statBlock: { flex: 1, alignItems: 'center', gap: 2 },
  statInline: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  statValue: {
    color: '#4F3720',
    fontSize: 16,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  statLabel: { color: '#836C51', fontSize: 10.5 },
  statDivider: { width: 1, height: 24, backgroundColor: '#DFCAA8' },
  progressTrack: {
    height: 7,
    borderRadius: 99,
    backgroundColor: '#E7D7BE',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 99,
    backgroundColor: '#769754',
  },
  sectionBlock: { gap: 7 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  sectionTitle: { color: '#6E563B', fontSize: 12 },
  milestoneGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  milestoneCard: {
    width: '48.5%',
    flexGrow: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1.2,
    gap: 6,
  },
  milestoneClaimed: {
    backgroundColor: '#EAF0DF',
    borderColor: '#B8CA9E',
  },
  milestoneReady: {
    backgroundColor: '#FCEFC8',
    borderColor: '#DFA94D',
  },
  milestoneLocked: {
    backgroundColor: '#F5ECE0',
    borderColor: '#E0CEB1',
  },
  milestoneTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  milestoneCount: { color: '#523C24', fontSize: 11.5, fontWeight: '800' },
  milestoneBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  milestoneRewards: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rewardTag: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  rewardCoinText: { color: '#8A6121', fontSize: 10.5, fontWeight: '800' },
  rewardCompostText: { color: '#4B6935', fontSize: 10.5, fontWeight: '800' },
  claimedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 99,
    backgroundColor: '#D6E4C2',
  },
  claimedText: { color: '#445E2C', fontSize: 10, fontWeight: '800' },
  claimBtn: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 99,
    backgroundColor: '#DF9B35',
    borderWidth: 1,
    borderColor: '#B87619',
  },
  claimBtnText: { color: '#FFFDF7', fontSize: 10.5, fontWeight: '800' },
  lockedHint: { color: '#8F7B61', fontSize: 9.5, fontWeight: '700' },
  filterRow: { gap: 6, paddingVertical: 2 },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1.2,
  },
  filterPillActive: {
    backgroundColor: '#DCE7C7',
    borderColor: '#8FA86F',
  },
  filterPillIdle: {
    backgroundColor: '#F3E9D6',
    borderColor: '#DDD0B7',
  },
  filterText: { fontSize: 11.5, fontWeight: '800' },
  filterTextActive: { color: '#384D26' },
  filterTextIdle: { color: '#79644A' },
  cardList: { gap: 10 },
  unlockedCard: { gap: 9, padding: 11 },
  cardMainRow: { flexDirection: 'row', gap: 10 },
  thumbFrame: {
    width: 96,
    height: 68,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1.2,
    borderColor: '#D4BC96',
    backgroundColor: '#E8D9BF',
  },
  thumbImg: { width: '100%', height: '100%' },
  sceneTag: {
    position: 'absolute',
    left: 4,
    bottom: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 6,
  },
  sceneTagText: { fontSize: 8.5, fontWeight: '800', color: '#4B361F' },
  sceneTagTextNight: { color: '#FFF7DF' },
  cardBody: { flex: 1, minWidth: 0, gap: 4 },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  eventTitle: { color: '#4D3620', fontSize: 13.5, fontWeight: '800', flex: 1 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 7, flexWrap: 'wrap' },
  badgePill: {
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    borderRadius: 99,
    borderWidth: 1,
  },
  badgeText: { fontSize: 9.5, fontWeight: '800' },
  starRow: { flexDirection: 'row', alignItems: 'center', gap: 1.5 },
  eventSummary: { color: '#6E5A3E', fontSize: 11.5, lineHeight: 16.5 },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#EAE0CE',
  },
  footerLeft: { flex: 1, minWidth: 0, gap: 3 },
  avatarStrip: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  miniAvatar: {
    width: 22,
    height: 22,
    borderRadius: 6,
    backgroundColor: '#EFE3CE',
    borderWidth: 1,
    borderColor: '#DAC5A5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  endingText: { color: '#7D684E', fontSize: 10.5, fontWeight: '600' },
  replayBtn: { minHeight: 34, paddingHorizontal: 11, paddingVertical: 5 },
  lockedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 11,
    backgroundColor: '#F3ECE0',
    borderColor: '#DCCBB2',
  },
  silhouetteBox: {
    width: 78,
    height: 62,
    borderRadius: 10,
    backgroundColor: '#DFD2BE',
    borderWidth: 1,
    borderColor: '#CBB99E',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  silhouetteLabel: { color: '#7E6D56', fontSize: 9.5, fontWeight: '700' },
  lockedTitle: { color: '#68553E', fontSize: 13, fontWeight: '800' },
  clueLine: { color: '#7C684F', fontSize: 11, fontWeight: '700' },
  clueSubLine: { color: '#917C61', fontSize: 10.5 },
});
