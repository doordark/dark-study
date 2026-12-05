import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { RESIDENTS, RESIDENT_IDS, type ResidentId } from '@/utils/farmLife';
import type { FarmMemories } from '@/utils/farmMemory';
import {
  nextUnlockableChapter,
  RESIDENT_STORIES,
  type FarmStoryProgress,
} from '@/utils/farmStories';
import { FarmPropSprite, FarmToolSprite, FarmUiIcon } from './CropSprite';
import { FarmNPCSheet } from './FarmNPCSheet';
import { FarmPersonSprite } from './FarmPersonSprite';
import { FARM_PALETTE as C, FarmButton, FarmIconBadge, FarmIconTabs, FarmParchmentCard, FarmSheetHeader, FarmText } from './FarmSkin';

export function FarmStoryAlbumSheet({
  visible,
  onClose,
  onExited,
  progress,
  memories,
  onClaimChapter,
}: {
  visible: boolean;
  onClose: () => void;
  onExited?: () => void;
  progress: FarmStoryProgress;
  memories: FarmMemories;
  onClaimChapter: (who: ResidentId) => void;
}) {
  const [tab, setTab] = useState<'stories' | 'album'>('stories');
  const unlockableCount = RESIDENT_IDS.filter(id => nextUnlockableChapter(id, progress, memories)).length;

  return (
    <FarmNPCSheet visible={visible} onClose={onClose} onExited={onExited}>
      <View style={{ flex: 1, minHeight: 0 }}>
        <FarmSheetHeader
          icon={<FarmPropSprite name="album" size={26} />}
          iconRarity={3}
          title="支线相册"
          subtitle={`已珍藏 ${progress.album.length} 张瞬间`}
          onClose={onClose}
          closeLabel="关闭支线相册"
        />
        <FarmIconTabs
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'stories', label: '个人支线', icon: <FarmUiIcon name="memory" size={22} />, badge: unlockableCount || undefined },
            { key: 'album', label: '家庭相册', icon: <FarmPropSprite name="album" size={22} />, badge: progress.album.length || undefined },
          ]}
        />

        <ScrollView key={tab} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 12, paddingBottom: 24, gap: 10 }} showsVerticalScrollIndicator={false}>
          {tab === 'stories' ? (
            RESIDENT_IDS.map(id => {
              const doneAct = progress.acts[id] ?? 0;
              const unlockable = nextUnlockableChapter(id, progress, memories);
              const nextCh = doneAct < 5 ? RESIDENT_STORIES[id][doneAct] : null;
              const mem = memories[id];
              const epCount = (mem.episodes?.length ?? 0) + Math.floor(mem.turns.length / 2);
              return (
                <FarmParchmentCard key={id} tone={unlockable ? 'sage' : 'cream'} style={{ gap: 8, padding: 11 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <FarmIconBadge size={42} tone={doneAct >= 5 ? 'sage' : unlockable ? 'amber' : 'warm'} selected={Boolean(unlockable)}>
                      <FarmPersonSprite who={id} size={28} active={false} centered />
                    </FarmIconBadge>
                    <View style={{ flex: 1, gap: 4 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
                        <FarmText style={{ color: C.ink, fontSize: 13, fontWeight: '800' }}>{RESIDENTS[id].name}</FarmText>
                        <FarmText style={{ color: C.inkMuted, fontSize: 10 }}>{doneAct}/5 幕</FarmText>
                      </View>
                      <View style={{ flexDirection: 'row', gap: 3 }}>
                        {[1, 2, 3, 4, 5].map(step => (
                          <View key={step} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: step <= doneAct ? C.accent : C.line }} />
                        ))}
                      </View>
                    </View>
                  </View>

                  {nextCh ? (
                    <View style={{ gap: 6, paddingTop: 8, borderTopWidth: 1, borderTopColor: C.line }}>
                      <FarmText style={{ color: C.ink, fontSize: 12.5, fontWeight: '800' }}>
                        第 {nextCh.act} 幕 · {nextCh.title}
                      </FarmText>
                      <FarmText style={{ color: C.inkSoft, fontSize: 11.5, lineHeight: 17 }} numberOfLines={3}>
                        {unlockable ? nextCh.summary : `好感 ${mem.affinity}/${nextCh.reqAffinity} · 回忆 ${epCount}/${nextCh.reqEpisodes}`}
                      </FarmText>
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          {nextCh.rewardCompost > 0 ? (
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                              <FarmToolSprite kind="compost" size={14} />
                              <FarmText style={{ color: C.inkSoft, fontSize: 11, fontWeight: '700' }}>+{nextCh.rewardCompost} 肥</FarmText>
                            </View>
                          ) : null}
                          {nextCh.rewardGrowthMin ? (
                            <FarmText style={{ color: '#4B6935', fontSize: 11, fontWeight: '700' }}>
                              加速 {nextCh.rewardGrowthMin}分
                            </FarmText>
                          ) : null}
                        </View>
                        {unlockable ? (
                          <FarmButton label="解锁" tone="sage" onPress={() => onClaimChapter(id)} style={{ minHeight: 34, paddingVertical: 5 }} />
                        ) : (
                          <FarmText style={{ color: C.inkMuted, fontSize: 10.5 }}>多聊天送礼推进</FarmText>
                        )}
                      </View>
                    </View>
                  ) : (
                    <FarmText style={{ color: C.accent, fontSize: 11.5, fontWeight: '700' }}>5 幕已全部珍藏</FarmText>
                  )}
                </FarmParchmentCard>
              );
            })
          ) : progress.album.length === 0 ? (
            <FarmText style={{ color: C.inkMuted, fontSize: 12, textAlign: 'center', paddingVertical: 24 }}>
              解锁任意支线第 1 幕后，这里会出现第一张照片
            </FarmText>
          ) : (
            progress.album.slice().reverse().map(snap => (
              <FarmParchmentCard key={snap.id} style={{ gap: 8, padding: 11 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <FarmIconBadge size={44} tone="amber" selected>
                    <FarmPersonSprite who={snap.resident} size={29} active={false} centered />
                  </FarmIconBadge>
                  <View style={{ flex: 1 }}>
                    <FarmText style={{ color: C.ink, fontSize: 13, fontWeight: '800' }} numberOfLines={1}>{snap.title}</FarmText>
                    <FarmText style={{ color: C.inkMuted, fontSize: 10.5, marginTop: 2 }}>
                      {RESIDENTS[snap.resident].name} · 第 {snap.act} 幕 · 第 {snap.day} 天
                    </FarmText>
                  </View>
                </View>
                <View style={{ paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10, backgroundColor: C.chip, borderLeftWidth: 3, borderLeftColor: C.accentLine }}>
                  <FarmText style={{ color: C.ink, fontSize: 12, lineHeight: 18 }}>“{snap.quote}”</FarmText>
                </View>
              </FarmParchmentCard>
            ))
          )}
        </ScrollView>
      </View>
    </FarmNPCSheet>
  );
}
