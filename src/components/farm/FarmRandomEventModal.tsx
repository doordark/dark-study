import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { playSfx } from '@/services/soundEffects';
import type { FarmEmotionPose } from '@/utils/farmEmotion';
import { RESIDENTS } from '@/utils/farmLife';
import {
  computeRandomEventReward,
  type FarmRandomEventChoice,
  type FarmRandomEventDef,
  type RandomEventBeat,
  type RandomEventStars,
  type ScaledRandomEventReward,
} from '@/utils/farmRandomEvents';
import { VISITORS, type VisitorId } from '@/utils/farmVisitors';
import { FarmButton, FarmCloseButton, FarmModalFrame, FarmPressable, FarmText as Text } from './FarmSkin';
import { EncounterMiniGames } from './events/EncounterMiniGames';
import { EncounterStageBackdrop } from './events/EncounterStageBackdrop';

export type RandomEventModalStage = 'intro' | 'play' | 'choice' | 'epilogue';

export interface FarmRandomEventModalProps {
  event: FarmRandomEventDef | null;
  visible: boolean;
  mode?: 'live' | 'replay';
  activeVisitor?: VisitorId | null;
  liveWeather?: 'clear' | 'rain';
  liveRainbow?: boolean;
  liveSeason?: number;
  coins?: number;
  onSelect: (
    choice: FarmRandomEventChoice,
    options?: { stars?: RandomEventStars; skipped?: boolean; replay?: boolean; riskRoll?: number },
  ) => void;
  onDismiss: () => void;
  onOpenChronicle?: () => void;
}

const STAGE_ORDER: readonly { key: RandomEventModalStage; label: string }[] = [
  { key: 'intro', label: '1 剧情' },
  { key: 'play', label: '2 互动' },
  { key: 'choice', label: '3 抉择' },
  { key: 'epilogue', label: '4 结局' },
];

const EMOTION_LABELS: Record<FarmEmotionPose, string> = {
  happy: '开心',
  neutral: '平静',
  sad: '低落',
  angry: '气鼓鼓',
  sleepy: '困倦',
  shy: '害羞',
};

function resolveSpeakerLabel(speaker: RandomEventBeat['speaker']): string {
  if (speaker === 'narrator') return '院中旁白';
  if (speaker === 'dafeiyu') return VISITORS.dafeiyu.name;
  return RESIDENTS[speaker]?.name ?? '家人';
}

function scaledRewardTags(reward: ScaledRandomEventReward, hasRisk?: boolean): string[] {
  const tags: string[] = [];
  if (reward.coins > 0) tags.push(`+${reward.coins} dark币`);
  if (reward.coins < 0) tags.push(`花费 ${Math.abs(reward.coins)} dark币`);
  if (reward.compost > 0) tags.push(`+${reward.compost} 有机肥`);
  if (reward.waterRefill > 0) tags.push(`补水 +${reward.waterRefill}`);
  if (reward.growthBoostMinutes > 0) tags.push(`作物加速 ${reward.growthBoostMinutes}分`);
  if (reward.affinityDelta > 0) tags.push(`好感 +${reward.affinityDelta}`);
  if (reward.toolWearDelta > 0) tags.push(`工具磨损 +${reward.toolWearDelta}`);
  if (hasRisk && !reward.riskFailed) tags.push('含风险');
  if (reward.riskFailed) tags.push('意外受损');
  if (reward.emotionDelta.joy && reward.emotionDelta.joy > 0) tags.push(`愉悦 +${reward.emotionDelta.joy}`);
  if (reward.emotionDelta.calm && reward.emotionDelta.calm > 0) tags.push(`安心 +${reward.emotionDelta.calm}`);
  if (reward.emotionDelta.social && reward.emotionDelta.social > 0) tags.push(`亲近 +${reward.emotionDelta.social}`);
  if (reward.emotionDelta.energy && reward.emotionDelta.energy > 0) tags.push(`元气 +${reward.emotionDelta.energy}`);
  return tags;
}

function StarStrip({ stars, size = 15 }: { stars: RandomEventStars; size?: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
      {([1, 2, 3] as const).map(n => (
        <Ionicons
          key={n}
          name={n <= stars ? 'star' : 'star-outline'}
          size={size}
          color={n <= stars ? '#E39A22' : '#C8B493'}
        />
      ))}
    </View>
  );
}

export function FarmRandomEventModal({
  event,
  visible,
  mode = 'live',
  activeVisitor = null,
  liveWeather,
  liveRainbow,
  liveSeason,
  coins = 999999,
  onSelect,
  onDismiss,
  onOpenChronicle,
}: FarmRandomEventModalProps) {
  const [stage, setStage] = useState<RandomEventModalStage>('intro');
  const [beatIndex, setBeatIndex] = useState(0);
  const [stars, setStars] = useState<RandomEventStars>(1);
  const [skipped, setSkipped] = useState(false);
  const [miniGameSummary, setMiniGameSummary] = useState('');
  const [selectedChoice, setSelectedChoice] = useState<FarmRandomEventChoice | null>(null);
  const [riskRoll, setRiskRoll] = useState(0.5);

  const settledRef = useRef(false);
  const activeEventId = event?.id ?? null;
  const resetKey = `${visible ? '1' : '0'}:${activeEventId ?? ''}`;
  const [prevResetKey, setPrevResetKey] = useState(resetKey);

  if (resetKey !== prevResetKey) {
    setPrevResetKey(resetKey);
    setStage('intro');
    setBeatIndex(0);
    setStars(1);
    setSkipped(false);
    setMiniGameSummary('');
    setSelectedChoice(null);
    setRiskRoll(0.5);
  }

  useEffect(() => {
    settledRef.current = false;
  }, [visible, activeEventId]);

  const beats = useMemo(() => event?.introBeats ?? [], [event]);
  const currentBeat = beats[Math.min(beatIndex, Math.max(0, beats.length - 1))] ?? null;
  const isLastBeat = beats.length <= 1 || beatIndex >= beats.length - 1;
  const isReplay = mode === 'replay';

  const scaledPreview = useMemo(
    () => (selectedChoice ? computeRandomEventReward(selectedChoice, stars, { riskRoll }) : null),
    [selectedChoice, stars, riskRoll],
  );
  const perfectTriggered = Boolean(scaledPreview?.perfectTriggered);

  if (!event) return null;

  const finishEpilogue = (openChronicleAfter: boolean) => {
    if (!selectedChoice || settledRef.current) return;
    settledRef.current = true;
    const choiceToCommit = selectedChoice;
    onSelect(choiceToCommit, {
      stars,
      skipped,
      replay: isReplay,
      riskRoll,
    });
    if (openChronicleAfter) {
      onOpenChronicle?.();
    }
  };

  const handleRequestClose = () => {
    if (stage === 'epilogue' && selectedChoice) {
      finishEpilogue(false);
    } else {
      onDismiss();
    }
  };

  return (
    <FarmModalFrame
      visible={visible}
      onClose={handleRequestClose}
      dismissible={stage !== 'play'}
      backdropColor="rgba(22, 17, 12, 0.68)"
      dismissLabel={stage === 'epilogue' ? '收好离开' : '稍后处理'}
      cardStyle={{ borderRadius: 24, backgroundColor: '#FFF8EC', borderWidth: 2, borderColor: '#D6BC8D' }}
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        bounces={false}
        contentContainerStyle={{ padding: 15, gap: 11 }}
      >
            {/* 顶部徽章、阶段指示与关闭 */}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 }}>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                    paddingHorizontal: 9,
                    paddingVertical: 3.5,
                    borderRadius: 99,
                    backgroundColor: '#F5E2B8',
                    borderWidth: 1,
                    borderColor: '#DFBF7E',
                  }}
                >
                  <Ionicons name="sparkles" size={12} color="#8E5E16" />
                  <Text style={{ fontSize: 11, fontWeight: '800', color: '#7D5112' }}>{event.badge}</Text>
                </View>

                {isReplay ? (
                  <View
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 3,
                      borderRadius: 99,
                      backgroundColor: '#E9EFE1',
                      borderWidth: 1,
                      borderColor: '#BACCA6',
                    }}
                  >
                    <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#4B6435' }}>重温模式</Text>
                  </View>
                ) : null}
              </View>

              <FarmCloseButton
                onPress={handleRequestClose}
                label={stage === 'epilogue' ? '收好离开' : '稍后处理'}
              />
            </View>

            {/* 四段进度胶囊 */}
            <View style={{ flexDirection: 'row', gap: 5 }}>
              {STAGE_ORDER.map(item => {
                const active = item.key === stage;
                const passed =
                  STAGE_ORDER.findIndex(s => s.key === item.key) <
                  STAGE_ORDER.findIndex(s => s.key === stage);
                return (
                  <View
                    key={item.key}
                    style={{
                      flex: 1,
                      paddingVertical: 4,
                      borderRadius: 99,
                      alignItems: 'center',
                      backgroundColor: active ? '#8E622B' : passed ? '#E5D3B3' : '#F4EBD9',
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 10,
                        fontWeight: active ? '800' : '700',
                        color: active ? '#FFF9ED' : passed ? '#5F492C' : '#9B8669',
                      }}
                    >
                      {item.label}
                    </Text>
                  </View>
                );
              })}
            </View>

            {/* 标题 */}
            <Text variant="title" style={{ fontSize: 17, fontWeight: '800', color: '#4A361E' }}>
              {event.title}
            </Text>

            {/* 阶段 1: intro */}
            {stage === 'intro' ? (
              <View style={{ gap: 11 }}>
                <EncounterStageBackdrop
                  event={event}
                  activeBeat={currentBeat}
                  activeVisitor={activeVisitor}
                  liveWeather={liveWeather}
                  liveRainbow={liveRainbow}
                  liveSeason={liveSeason}
                  active={visible}
                />

                <Text style={{ fontSize: 12.5, lineHeight: 18, color: '#796448' }}>
                  {event.summary}
                </Text>

                {currentBeat ? (
                  <View
                    style={{
                      borderRadius: 16,
                      padding: 12,
                      backgroundColor: '#FFFDF7',
                      borderWidth: 1.5,
                      borderColor: '#E1CEA8',
                      gap: 7,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <View
                          style={{
                            paddingHorizontal: 8,
                            paddingVertical: 2.5,
                            borderRadius: 99,
                            backgroundColor: '#F3E3C2',
                          }}
                        >
                          <Text style={{ fontSize: 11, fontWeight: '800', color: '#694618' }}>
                            {resolveSpeakerLabel(currentBeat.speaker)}
                          </Text>
                        </View>
                        <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#977E5B' }}>
                          · {EMOTION_LABELS[currentBeat.emotion]}
                        </Text>
                      </View>
                      <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#9D886A' }}>
                        {beatIndex + 1} / {beats.length}
                      </Text>
                    </View>
                    <Text style={{ fontSize: 13.5, lineHeight: 20, color: '#473620', fontWeight: '600' }}>
                      「{currentBeat.line}」
                    </Text>
                  </View>
                ) : null}

                <View style={{ flexDirection: 'row', gap: 10 }}>
                  {!isLastBeat ? (
                    <>
                      <FarmButton
                        tone="paper"
                        label="直接进入互动"
                        onPress={() => setStage('play')}
                        style={{ flex: 1 }}
                      />
                      <FarmButton
                        tone="sage"
                        label="继续剧情"
                        onPress={() => setBeatIndex(i => Math.min(beats.length - 1, i + 1))}
                        style={{ flex: 1.15 }}
                      />
                    </>
                  ) : (
                    <FarmButton
                      tone="sage"
                      label="开始奇遇互动"
                      onPress={() => setStage('play')}
                      style={{ flex: 1 }}
                    />
                  )}
                </View>

                <FarmPressable
                  accessibilityRole="button"
                  onPress={onDismiss}
                  style={{ alignSelf: 'center', paddingVertical: 6, paddingHorizontal: 14, borderRadius: 99 }}
                  pressedStyle={{ opacity: 0.72, backgroundColor: '#F3E9D6' }}
                >
                  <Text style={{ fontSize: 12, color: '#8A7456', fontWeight: '700' }}>
                    先逛逛，待会儿再参与
                  </Text>
                </FarmPressable>
              </View>
            ) : null}

            {/* 阶段 2: play */}
            {stage === 'play' ? (
              <View style={{ gap: 10 }}>
                <EncounterMiniGames
                  key={event.id}
                  event={event}
                  onComplete={result => {
                    setStars(result.stars);
                    setSkipped(Boolean(result.skipped));
                    setMiniGameSummary(result.summary);
                    setStage('choice');
                  }}
                />
              </View>
            ) : null}

            {/* 阶段 3: choice */}
            {stage === 'choice' ? (
              <View style={{ gap: 10 }}>
                <EncounterStageBackdrop
                  event={event}
                  activeVisitor={activeVisitor}
                  liveWeather={liveWeather}
                  liveRainbow={liveRainbow}
                  liveSeason={liveSeason}
                  active={visible}
                  height={138}
                />

                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingHorizontal: 11,
                    paddingVertical: 8,
                    borderRadius: 13,
                    backgroundColor: stars === 3 ? '#FFF2CC' : '#F4EAD6',
                    borderWidth: 1,
                    borderColor: stars === 3 ? '#E6B74C' : '#DEC8A2',
                    gap: 8,
                  }}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={{ fontSize: 12, fontWeight: '800', color: '#533B1D' }}>
                      {skipped
                        ? '已跳过互动 · 按基础 1 星收益结算'
                        : stars === 3
                          ? '三星完美达成 · 奖励大幅加成！'
                          : stars === 2
                            ? '二星默契达成 · 奖励获得提升'
                            : '一星顺手完成 · 选择你的心意'}
                    </Text>
                    {miniGameSummary ? (
                      <Text style={{ fontSize: 11, color: '#796245' }}>{miniGameSummary}</Text>
                    ) : null}
                  </View>
                  <StarStrip stars={stars} size={15} />
                </View>

                {isReplay ? (
                  <View
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      borderRadius: 10,
                      backgroundColor: '#ECF2E4',
                      borderWidth: 1,
                      borderColor: '#C5D5B4',
                    }}
                  >
                    <Text style={{ fontSize: 11, color: '#455D31', fontWeight: '700' }}>
                      重温模式：可探索不同结局与刷新最高星级，不重复发放经济与好感奖励。
                    </Text>
                  </View>
                ) : null}

                <View style={{ gap: 8 }}>
                  {event.choices.map(choice => {
                    const scaled = computeRandomEventReward(choice, stars, { preview: true });
                    const tags = scaledRewardTags(scaled, Boolean(choice.risk));
                    const needCoins = scaled.coins < 0 ? Math.abs(scaled.coins) : 0;
                    const cantAfford = !isReplay && needCoins > 0 && coins < needCoins;
                    return (
                      <FarmPressable
                        key={choice.id}
                        accessibilityRole="button"
                        disabled={cantAfford}
                        onPress={() => {
                          playSfx('farm_gift', { volume: 0.68 });
                          setRiskRoll(Math.random());
                          setSelectedChoice(choice);
                          setStage('epilogue');
                        }}
                        style={{
                          paddingHorizontal: 13,
                          paddingVertical: 11,
                          borderRadius: 14,
                          backgroundColor:
                            choice.tone === 'amber'
                              ? '#F8E7C1'
                              : choice.tone === 'sage'
                                ? '#E5EFE0'
                                : '#F3EBD8',
                          borderWidth: 1.5,
                          borderBottomWidth: 2.5,
                          borderColor:
                            choice.tone === 'amber'
                              ? '#DFB874'
                              : choice.tone === 'sage'
                                ? '#B9CFAF'
                                : '#D9C7A7',
                          gap: 6,
                          opacity: cantAfford ? 0.52 : 1,
                        }}
                        pressedStyle={{ opacity: 0.85 }}
                      >
                        <Text style={{ fontSize: 13.5, fontWeight: '800', color: '#4B3923' }}>
                          {choice.label}{cantAfford ? '（dark币不足）' : ''}
                        </Text>
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
                          {tags.map(tag => (
                            <View
                              key={tag}
                              style={{
                                paddingHorizontal: 7,
                                paddingVertical: 2,
                                borderRadius: 99,
                                backgroundColor: tag.startsWith('花费') || tag.startsWith('工具磨损') || tag === '含风险'
                                  ? 'rgba(249, 224, 219, 0.92)'
                                  : 'rgba(255, 252, 245, 0.82)',
                              }}
                            >
                              <Text
                                style={{
                                  fontSize: 10.5,
                                  fontWeight: '700',
                                  color: tag.startsWith('花费') || tag.startsWith('工具磨损') || tag === '含风险'
                                    ? '#92372E'
                                    : '#6E563A',
                                }}
                              >
                                {tag}
                              </Text>
                            </View>
                          ))}
                        </View>
                      </FarmPressable>
                    );
                  })}
                </View>

                <FarmPressable
                  accessibilityRole="button"
                  onPress={onDismiss}
                  style={{ alignSelf: 'center', paddingVertical: 6, paddingHorizontal: 14, borderRadius: 99 }}
                  pressedStyle={{ opacity: 0.72, backgroundColor: '#F3E9D6' }}
                >
                  <Text style={{ fontSize: 12, color: '#8A7456', fontWeight: '700' }}>
                    先逛逛，待会儿再参与
                  </Text>
                </FarmPressable>
              </View>
            ) : null}

            {/* 阶段 4: epilogue */}
            {stage === 'epilogue' && selectedChoice ? (
              <View style={{ gap: 10 }}>
                <EncounterStageBackdrop
                  event={event}
                  activeBeat={
                    perfectTriggered
                      ? {
                          speaker: event.participants[0],
                          emotion: 'happy',
                          line: event.perfectReaction,
                        }
                      : null
                  }
                  activeVisitor={activeVisitor}
                  liveWeather={liveWeather}
                  liveRainbow={liveRainbow}
                  liveSeason={liveSeason}
                  active={visible}
                  height={138}
                />

                <View
                  style={{
                    borderRadius: 15,
                    padding: 12,
                    backgroundColor: '#FFFDF7',
                    borderWidth: 1.5,
                    borderColor: '#E0CDA7',
                    gap: 6,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Text style={{ fontSize: 12, fontWeight: '800', color: '#6F5027' }}>
                      {selectedChoice.label}
                    </Text>
                    <StarStrip stars={stars} size={14} />
                  </View>
                  <Text style={{ fontSize: 13.5, lineHeight: 20, color: '#4B3923' }}>
                    {scaledPreview ? scaledPreview.outcomeText : selectedChoice.outcomeText}
                  </Text>
                </View>

                {perfectTriggered && event.perfectReaction ? (
                  <View
                    style={{
                      borderRadius: 15,
                      padding: 11,
                      backgroundColor: '#FFF1C7',
                      borderWidth: 1.5,
                      borderColor: '#E5B248',
                      gap: 4,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                      <Ionicons name="sparkles" size={14} color="#B87614" />
                      <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#8D580B' }}>
                        三星完美彩蛋 · 家人惊喜回应
                      </Text>
                    </View>
                    <Text style={{ fontSize: 12.5, lineHeight: 19, color: '#5A3D13', fontWeight: '600' }}>
                      {event.perfectReaction}
                    </Text>
                  </View>
                ) : null}

                {/* 实得奖励拆包 */}
                <View
                  style={{
                    borderRadius: 14,
                    padding: 11,
                    backgroundColor: isReplay ? '#EEF3E7' : '#F4EBDA',
                    borderWidth: 1,
                    borderColor: isReplay ? '#C3D3B2' : '#DEC8A2',
                    gap: 6,
                  }}
                >
                  <Text style={{ fontSize: 11.5, fontWeight: '800', color: isReplay ? '#455F30' : '#6A5130' }}>
                    {isReplay ? '重温纪念' : '本次收获拆包'}
                  </Text>
                  {isReplay ? (
                    <Text style={{ fontSize: 12, lineHeight: 17, color: '#4F6939' }}>
                      已记录本次重温的 {stars} 星表现与选择结局（重温不再重复发放金币、物资与好感）。
                    </Text>
                  ) : (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {(scaledPreview ? scaledRewardTags(scaledPreview) : []).map(tag => (
                        <View
                          key={tag}
                          style={{
                            paddingHorizontal: 9,
                            paddingVertical: 4,
                            borderRadius: 99,
                            backgroundColor: '#FFFDF8',
                            borderWidth: 1,
                            borderColor: '#E0CCA8',
                          }}
                        >
                          <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#5B4223' }}>
                            {tag}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}
                </View>

                {!isReplay && event.albumMoment ? (
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 8,
                      paddingHorizontal: 11,
                      paddingVertical: 9,
                      borderRadius: 13,
                      backgroundColor: '#FBF0DC',
                      borderWidth: 1,
                      borderColor: '#E1C089',
                    }}
                  >
                    <Ionicons name="images" size={16} color="#9E6822" />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#6E4718' }}>
                        已收入家庭相册：《{event.albumMoment.title}》
                      </Text>
                      <Text style={{ fontSize: 10.5, color: '#8A6A42' }}>
                        {RESIDENTS[event.albumMoment.resident].name}帮你记下了这一刻，可到「支线相册」查看
                      </Text>
                    </View>
                  </View>
                ) : null}

                <View style={{ flexDirection: 'row', gap: 8, marginTop: 2 }}>
                  {onOpenChronicle ? (
                    <FarmButton
                      tone="paper"
                      label="查看奇遇志"
                      onPress={() => finishEpilogue(true)}
                      style={{ flex: 1 }}
                    />
                  ) : null}
                  <FarmButton
                    tone="sage"
                    label="收好继续逛逛"
                    onPress={() => finishEpilogue(false)}
                    style={{ flex: 1.2 }}
                  />
                </View>
              </View>
            ) : null}
          </ScrollView>
    </FarmModalFrame>
  );
}
