import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo, useState } from 'react';
import { Keyboard, Pressable, ScrollView, View } from 'react-native';
import { Collapse } from '@/components/Collapse';
import {
  CROP_KINDS,
  CROP_LABELS,
  RECIPES,
  stockCount,
  type CropKind,
  type Economy,
  type Recipe,
} from '@/utils/farmEconomy';
import {
  describeFarmEmotion,
  isNpcRefusingChat,
  type FarmEmotionState,
} from '@/utils/farmEmotion';
import {
  resolveVisitorDisplayProfile,
  sanitizeVisitorMessages,
  visitorWeatherBehavior,
  type HorrorBanishMethod,
  type NormalVisitorId,
  type VisitorId,
  type VisitorMemory,
  type WhaleVisitorSyncContext,
} from '@/utils/farmVisitors';
import type { FarmWeather } from '@/utils/farmTown';
import { CropSprite, FarmDishSprite, FarmUiIcon } from './CropSprite';
import { FarmChatConversation, type FarmChatMessage } from './FarmChatConversation';
import { FarmEmotionMeter } from './FarmEmotionMeter';
import { FarmNPCSheet } from './FarmNPCSheet';
import { FarmHeaderAction, FarmNPCHeader, FarmTopicChips } from './FarmNPCHeader';
import { FARM_PALETTE as C, FarmButton, FarmChip, FarmIconBadge, FarmParchmentCard, FarmText } from './FarmSkin';
import { FarmVisitorSprite } from './FarmVisitorSprite';

export function FarmVisitorSheet({
  visible,
  who,
  record,
  messages,
  busy,
  online,
  hint,
  draft,
  onChangeDraft,
  onSend,
  economy,
  coins,
  onGiveCrop,
  onGiveDish,
  onBanishHorror,
  horrorActive = true,
  onDismissVisitor,
  stayHint,
  onClose,
  onExited,
  weather = 'clear',
  rainbow = false,
  emotion,
  whaleSync,
}: {
  visible: boolean;
  who: VisitorId | null;
  record?: VisitorMemory;
  messages: FarmChatMessage[];
  busy: boolean;
  online: boolean;
  hint?: string;
  draft: string;
  onChangeDraft: (text: string) => void;
  onSend: (text?: string) => void;
  economy: Economy;
  coins: number;
  onGiveCrop: (who: NormalVisitorId, crop: CropKind) => void;
  onGiveDish: (who: NormalVisitorId, recipe: Recipe) => void;
  onBanishHorror: (method: HorrorBanishMethod) => boolean | void;
  horrorActive?: boolean;
  onDismissVisitor?: () => void;
  stayHint?: string;
  onClose: () => void;
  onExited?: () => void;
  weather?: FarmWeather;
  rainbow?: boolean;
  emotion?: FarmEmotionState;
  whaleSync?: WhaleVisitorSyncContext;
}) {
  const [giftOpen, setGiftOpen] = useState(false);
  const [selectedGiftKey, setSelectedGiftKey] = useState<string | null>(null);
  const [lastVisitorGift, setLastVisitorGift] = useState<{ who: VisitorId; label: string } | null>(null);
  const [banishedInSession, setBanishedInSession] = useState(false);
  const sessionKey = `${visible ? '1' : '0'}:${who ?? ''}`;
  const [prevSessionKey, setPrevSessionKey] = useState(sessionKey);
  if (sessionKey !== prevSessionKey) {
    setPrevSessionKey(sessionKey);
    setBanishedInSession(false);
  }
  const currentId: VisitorId = who ?? 'huboqi';
  const profile = resolveVisitorDisplayProfile(currentId, whaleSync);
  const isHorror = currentId === 'dark_xushuiyin';
  const canBanishHorror = isHorror && horrorActive && !banishedInSession;
  const isDafeiyu = currentId === 'dafeiyu';
  const weatherBehavior = visitorWeatherBehavior(currentId, weather, rainbow, whaleSync);
  const emotionPose = emotion ? describeFarmEmotion(emotion).pose : 'neutral';
  const cleanedMessages = useMemo(() => sanitizeVisitorMessages(messages), [messages]);

  const availableCrops = !isHorror
    ? CROP_KINDS.filter(k => stockCount(economy.inventory[k]) > 0).sort((a, b) => {
        const la = profile.lovedGifts.includes(a) ? 0 : 1;
        const lb = profile.lovedGifts.includes(b) ? 0 : 1;
        return la - lb;
      })
    : [];
  const craftableDishes = !isHorror && economy.kitchen
    ? RECIPES.filter(r =>
        coins >= r.fee &&
        (Object.entries(r.inputs) as [CropKind, number][]).every(([k, n]) => stockCount(economy.inventory[k]) >= n),
      ).sort((a, b) => {
        const la = profile.lovedGifts.includes(a.id) ? 0 : 1;
        const lb = profile.lovedGifts.includes(b.id) ? 0 : 1;
        return la - lb;
      })
    : [];

  const giftOptions: ({ key: string; kind: 'dish'; recipe: Recipe; loved: boolean } | { key: string; kind: 'crop'; crop: CropKind; loved: boolean })[] = [
    ...craftableDishes.map(recipe => ({
      key: `dish:${recipe.id}`,
      kind: 'dish' as const,
      recipe,
      loved: profile.lovedGifts.includes(recipe.id),
    })),
    ...availableCrops.map(crop => ({
      key: `crop:${crop}`,
      kind: 'crop' as const,
      crop,
      loved: profile.lovedGifts.includes(crop),
    })),
  ];
  const activeGift = giftOptions.find(opt => opt.key === selectedGiftKey) ?? giftOptions[0] ?? null;
  const recentVisitorReceipt = lastVisitorGift && lastVisitorGift.who === currentId ? lastVisitorGift.label : null;

  const handleConfirmVisitorGift = () => {
    if (isHorror || !activeGift) return;
    if (activeGift.kind === 'dish') {
      onGiveDish(currentId as NormalVisitorId, activeGift.recipe);
      setLastVisitorGift({ who: currentId, label: `${activeGift.recipe.label}（现做）` });
    } else {
      onGiveCrop(currentId as NormalVisitorId, activeGift.crop);
      setLastVisitorGift({ who: currentId, label: `${CROP_LABELS[activeGift.crop]} ×1` });
    }
  };

  const handlePressBanish = (method: HorrorBanishMethod) => {
    if (!canBanishHorror) return;
    const result = onBanishHorror(method);
    if (result !== false) {
      setBanishedInSession(true);
    }
  };

  return (
    <FarmNPCSheet
      compact
      visible={visible && who !== null}
      surfaceColor={isHorror ? '#201329' : undefined}
      onExited={onExited}
      onClose={() => {
        setGiftOpen(false);
        setLastVisitorGift(null);
        Keyboard.dismiss();
        onClose();
      }}
    >
      <View
        style={{
          flex: 1,
          minHeight: 0,
          borderTopWidth: isHorror ? 2 : 0,
          borderColor: '#C43D69',
        }}
      >
        <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} keyboardShouldPersistTaps="handled">
        {/* 顶栏：与居民/摊主共用 FarmNPCHeader */}
        <FarmNPCHeader
          dark={isHorror}
          portraitTone={isHorror ? 'horror' : 'warm'}
          portrait={
            <FarmVisitorSprite
              who={currentId}
              activity={isHorror ? 'talk' : 'idle'}
              emotionPose={isHorror ? 'neutral' : emotionPose}
              size={50}
              active
              centered
            />
          }
          name={profile.name}
          meta={!isHorror ? [record ? `好感 ${record.affinity}` : '', stayHint ?? ''].filter(Boolean).join(' · ') : undefined}
          badges={[
            isHorror ? { label: '深夜闹觉', tone: 'alert' as const } : online ? { label: '在线', tone: 'online' as const } : { label: '本地台词', tone: 'muted' as const },
            ...(weatherBehavior.badge && (!isHorror || weather === 'rain') ? [{ label: weatherBehavior.badge, tone: rainbow ? 'rainbow' as const : 'rain' as const }] : []),
            ...(isDafeiyu && whaleSync?.enabled !== false ? [{ label: '已同步课表', tone: 'sync' as const }] : []),
          ]}
          actions={!isHorror ? (
            <>
              <FarmHeaderAction
                icon={<FarmUiIcon name="gift" size={14} />}
                label={giftOpen ? '收起' : '送礼'}
                active={giftOpen}
                accessibilityLabel="送礼"
                onPress={() => {
                  Keyboard.dismiss();
                  setGiftOpen(p => !p);
                }}
              />
              {onDismissVisitor ? (
                <FarmHeaderAction
                  label="送别"
                  accessibilityLabel="礼貌送别访客"
                  onPress={() => {
                    setGiftOpen(false);
                    setLastVisitorGift(null);
                    Keyboard.dismiss();
                    onDismissVisitor();
                  }}
                />
              ) : null}
            </>
          ) : undefined}
          onClose={() => {
            setGiftOpen(false);
            setLastVisitorGift(null);
            Keyboard.dismiss();
            onClose();
          }}
        />
        {/* 四维数值化情绪条 */}
        {!isHorror && emotion ? (
          <View style={{ paddingHorizontal: 14, paddingBottom: 8 }}>
            <FarmEmotionMeter emotion={emotion} compact />
          </View>
        ) : null}

        {/* 恐怖徐睡阴专属：3 个爆笑驱逐选项（含洋妞介绍 / 骗他洋妞约玩 / 拔网线） */}
        {isHorror ? (
          <View style={{ paddingHorizontal: 14, paddingBottom: 8 }}>
            {canBanishHorror ? (
              <View
                style={{
                  padding: 10,
                  borderRadius: 12,
                  backgroundColor: 'rgba(130, 32, 76, 0.25)',
                  borderWidth: 1,
                  borderColor: 'rgba(214, 79, 125, 0.45)',
                  gap: 7,
                }}
              >
                <FarmText style={{ color: '#FFD3E1', fontSize: 11.5, lineHeight: 17, fontWeight: '700' }}>
                  他在院子里打瓦吵醒全农场，怎么赶走？
                </FarmText>
                <View style={{ gap: 6 }}>
                  <FarmButton
                    label="介绍外国洋妞给他（免费 · 稳妥）"
                    tone="rose"
                    onPress={() => handlePressBanish('introduce_foreign_girl')}
                    style={{ minHeight: 38, paddingVertical: 6 }}
                  />
                  <FarmButton
                    label={
                      coins < 12
                        ? '花 12 币骗他集市口有约（dark币不足）'
                        : '花 12 币骗他集市口有约（全员开心）'
                    }
                    tone="paper"
                    onPress={() => handlePressBanish('trick_foreign_girl')}
                    style={{ minHeight: 38, paddingVertical: 6, opacity: coins < 12 ? 0.65 : 1 }}
                  />
                  <FarmButton
                    label={
                      coins < 8
                        ? '拔网线合电脑（换保险丝 -8 币 · 币不足）'
                        : '拔网线合电脑（换保险丝 -8 币）'
                    }
                    tone="blue"
                    onPress={() => handlePressBanish('unplug')}
                    style={{ minHeight: 38, paddingVertical: 6, opacity: coins < 8 ? 0.65 : 1 }}
                  />
                </View>
              </View>
            ) : (
              <View
                style={{
                  padding: 10,
                  borderRadius: 12,
                  backgroundColor: 'rgba(72, 114, 76, 0.24)',
                  borderWidth: 1,
                  borderColor: 'rgba(134, 189, 138, 0.45)',
                }}
              >
                <FarmText style={{ color: '#D7F3D9', fontSize: 11.5, lineHeight: 17, fontWeight: '700' }}>
                  恐怖徐睡阴已被赶走，院子重新安静下来了。
                </FarmText>
              </View>
            )}
          </View>
        ) : (
          <>
            {/* 常规访客快捷话题 */}
            <FarmTopicChips topics={profile.topics} disabled={busy} onPick={topic => onSend(topic)} />

            {/* 访客真实送礼托盘 */}
            <Collapse open={giftOpen}>
              <FarmParchmentCard tone="warm" style={{ marginHorizontal: 14, marginBottom: 8, padding: 10, gap: 8 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <FarmUiIcon name="gift" size={15} />
                    <FarmText style={{ color: C.ink, fontSize: 11, fontWeight: '800' }}>
                      送给{profile.name}
                    </FarmText>
                  </View>
                  <FarmChip small label="扣背包库存" />
                </View>

                {!giftOptions.length ? (
                  <FarmText style={{ color: C.inkSoft, fontSize: 11, lineHeight: 16 }}>
                    背包里还没有可送的作物，先去收获吧
                  </FarmText>
                ) : (
                  <>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7, paddingVertical: 2 }}>
                      {craftableDishes.map(recipe => {
                        const key = `dish:${recipe.id}`;
                        const loved = profile.lovedGifts.includes(recipe.id);
                        const selected = activeGift?.key === key;
                        return (
                          <Pressable
                            key={key}
                            accessibilityRole="button"
                            onPress={() => {
                              setSelectedGiftKey(key);
                              setLastVisitorGift(null);
                            }}
                            style={{
                              width: 68,
                              alignItems: 'center',
                              gap: 2,
                              paddingVertical: 4,
                              paddingHorizontal: 3,
                              borderRadius: 11,
                              backgroundColor: selected ? C.accentBg : 'transparent',
                              borderWidth: 1.2,
                              borderColor: selected ? C.accentLine : 'transparent',
                            }}
                          >
                            <FarmIconBadge size={46} tone={loved ? 'amber' : 'plum'} selected={selected || loved}>
                              <FarmDishSprite kind={recipe.id} size={32} />
                            </FarmIconBadge>
                            <FarmText numberOfLines={1} style={{ color: C.ink, fontSize: 10, fontWeight: selected || loved ? '800' : '700' }}>
                              {loved ? '★' : ''}{recipe.label}
                            </FarmText>
                            <FarmText style={{ color: C.inkSoft, fontSize: 8.5 }}>现做 {recipe.fee}币</FarmText>
                          </Pressable>
                        );
                      })}
                      {availableCrops.map(crop => {
                        const key = `crop:${crop}`;
                        const count = stockCount(economy.inventory[crop]);
                        const loved = profile.lovedGifts.includes(crop);
                        const selected = activeGift?.key === key;
                        return (
                          <Pressable
                            key={key}
                            accessibilityRole="button"
                            onPress={() => {
                              setSelectedGiftKey(key);
                              setLastVisitorGift(null);
                            }}
                            style={{
                              width: 62,
                              alignItems: 'center',
                              gap: 2,
                              paddingVertical: 4,
                              paddingHorizontal: 3,
                              borderRadius: 11,
                              backgroundColor: selected ? C.accentBg : 'transparent',
                              borderWidth: 1.2,
                              borderColor: selected ? C.accentLine : 'transparent',
                            }}
                          >
                            <FarmIconBadge size={46} tone={loved ? 'amber' : 'warm'} selected={selected || loved}>
                              <CropSprite kind={crop} size={30} />
                            </FarmIconBadge>
                            <FarmText numberOfLines={1} style={{ color: C.ink, fontSize: 10, fontWeight: selected || loved ? '800' : '600' }}>
                              {loved ? '★' : ''}{CROP_LABELS[crop]}
                            </FarmText>
                            <FarmText style={{ color: C.inkSoft, fontSize: 8.5 }}>余 ×{count}</FarmText>
                          </Pressable>
                        );
                      })}
                    </ScrollView>

                    {activeGift ? (
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 8,
                          padding: 7.5,
                          borderRadius: 11,
                          backgroundColor: C.chip,
                          borderWidth: 1,
                          borderColor: C.chipLine,
                        }}
                      >
                        <View style={{ flex: 1, gap: 2 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                            <FarmText style={{ color: C.ink, fontSize: 11, fontWeight: '800' }}>
                              {activeGift.kind === 'dish' ? activeGift.recipe.label : CROP_LABELS[activeGift.crop]}
                            </FarmText>
                            <View
                              style={{
                                paddingHorizontal: 5,
                                paddingVertical: 1,
                                borderRadius: 99,
                                backgroundColor: activeGift.loved ? C.accentBg : C.chip,
                              }}
                            >
                              <FarmText style={{ color: activeGift.loved ? C.accentInk : C.inkSoft, fontSize: 8.5, fontWeight: '800' }}>
                                {activeGift.loved ? '★ 最爱 +7' : '好感 +3'}
                              </FarmText>
                            </View>
                          </View>
                          <FarmText style={{ color: C.inkSoft, fontSize: 9.5 }} numberOfLines={1}>
                            {activeGift.kind === 'dish'
                              ? `消耗 ${(Object.entries(activeGift.recipe.inputs) as [CropKind, number][]).map(([k, n]) => `${CROP_LABELS[k]}×${n}`).join(' + ')} + ${activeGift.recipe.fee}币`
                              : (() => {
                                  const cur = stockCount(economy.inventory[activeGift.crop]);
                                  return `扣除背包 ${CROP_LABELS[activeGift.crop]} ×1（余 ${cur} → ${Math.max(0, cur - 1)}）`;
                                })()}
                          </FarmText>
                        </View>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`招待${profile.name}真实礼物`}
                          onPress={handleConfirmVisitorGift}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 4,
                            paddingHorizontal: 10,
                            paddingVertical: 7,
                            borderRadius: 99,
                            backgroundColor: C.accent,
                            borderWidth: 1,
                            borderColor: C.accent,
                          }}
                        >
                          <Ionicons name="gift-outline" size={12.5} color="#FFFDF7" />
                          <FarmText style={{ color: '#FFFDF7', fontSize: 10.5, fontWeight: '800' }}>
                            送出
                          </FarmText>
                        </Pressable>
                      </View>
                    ) : null}
                  </>
                )}

                {recentVisitorReceipt ? (
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 5,
                      paddingHorizontal: 8,
                      paddingVertical: 4.5,
                      borderRadius: 8,
                      backgroundColor: C.accentBg,
                      borderWidth: 1,
                      borderColor: C.accentLine,
                    }}
                  >
                    <Ionicons name="checkmark-circle" size={12.5} color={C.accent} />
                    <FarmText style={{ color: C.accentInk, fontSize: 9.5, fontWeight: '700', flex: 1 }}>
                      已送出「{recentVisitorReceipt}」
                    </FarmText>
                  </View>
                ) : null}
              </FarmParchmentCard>
            </Collapse>
          </>
        )}
        </ScrollView>

        <FarmChatConversation
          key={currentId}
          messages={cleanedMessages}
          busy={busy}
          value={draft}
          onChange={onChangeDraft}
          onSend={() => onSend()}
          placeholder={
            isHorror
              ? '吐槽他，或提提外国洋妞…'
              : isNpcRefusingChat(emotion)
                ? `${profile.name}不想说话，道个歉或送份礼试试…`
                : `和${profile.name}聊聊…`
          }
          hint={hint}
        />
      </View>
    </FarmNPCSheet>
  );
}
