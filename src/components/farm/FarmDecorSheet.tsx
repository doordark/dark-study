import { ScrollView, View } from 'react-native';
import { FARM_DECORS, type DecorId, type FarmDecorState } from '@/utils/farmDecor';
import { FarmBoardIcon, FarmPropSprite, FarmUiIcon } from './CropSprite';
import { FarmNPCSheet } from './FarmNPCSheet';
import { FARM_PALETTE as C, FarmButton, FarmChip, FarmIconBadge, FarmParchmentCard, FarmSheetHeader, FarmText } from './FarmSkin';

export function FarmDecorSheet({
  visible,
  onClose,
  onExited,
  decor,
  coins,
  onBuy,
  onTogglePlace,
}: {
  visible: boolean;
  onClose: () => void;
  onExited?: () => void;
  decor: FarmDecorState;
  coins: number;
  onBuy: (id: DecorId) => void;
  onTogglePlace: (id: DecorId) => void;
}) {
  return (
    <FarmNPCSheet visible={visible} onClose={onClose} onExited={onExited}>
      <View style={{ flex: 1, minHeight: 0 }}>
        <FarmSheetHeader
          icon={<FarmBoardIcon name="workshop" size={24} />}
          title="庭院装扮"
          subtitle={`已摆放 ${decor.placed.length}/${FARM_DECORS.length} 件`}
          right={<FarmChip label={`${coins}`} icon={<FarmUiIcon name="coin" size={13} />} />}
          onClose={onClose}
          closeLabel="关闭庭院装扮"
        />
        <View style={{ height: 1, backgroundColor: C.line, marginHorizontal: 12 }} />

        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 12, paddingBottom: 24, gap: 10 }} showsVerticalScrollIndicator={false}>
          {FARM_DECORS.map(item => {
            const owned = decor.owned.includes(item.id);
            const placed = decor.placed.includes(item.id);
            const canAfford = coins >= item.price;
            return (
              <FarmParchmentCard key={item.id} tone={placed ? 'sage' : 'cream'} style={{ flexDirection: 'row', alignItems: 'center', gap: 11, padding: 10 }}>
                <FarmIconBadge size={52} tone={placed ? 'amber' : owned ? 'blue' : 'warm'} selected={placed}>
                  <FarmPropSprite name={item.prop} size={38} />
                </FarmIconBadge>
                <View style={{ flex: 1, gap: 3 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <FarmText style={{ color: C.ink, fontSize: 13, fontWeight: '800' }}>{item.label}</FarmText>
                    {item.glowsAtNight ? <FarmChip small label="夜光" /> : null}
                  </View>
                  <FarmText style={{ color: C.inkSoft, fontSize: 11, lineHeight: 16 }} numberOfLines={2}>{item.desc}</FarmText>
                  {owned ? (
                    <FarmText style={{ color: placed ? C.accent : C.inkMuted, fontSize: 10.5, fontWeight: '700' }}>
                      {placed ? '已摆在院子里' : '收纳中'}
                    </FarmText>
                  ) : (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <FarmUiIcon name="coin" size={12} />
                      <FarmText style={{ color: canAfford ? C.inkSoft : C.alert, fontSize: 11, fontWeight: '800' }}>{item.price}</FarmText>
                    </View>
                  )}
                </View>
                {owned ? (
                  <FarmButton
                    label={placed ? '收起' : '摆放'}
                    tone={placed ? 'paper' : 'sage'}
                    onPress={() => onTogglePlace(item.id)}
                    style={{ minHeight: 36, paddingVertical: 6 }}
                  />
                ) : (
                  <FarmButton
                    label={canAfford ? '购买' : '币不足'}
                    tone="sage"
                    disabled={!canAfford}
                    onPress={() => onBuy(item.id)}
                    style={{ minHeight: 36, paddingVertical: 6 }}
                  />
                )}
              </FarmParchmentCard>
            );
          })}
        </ScrollView>
      </View>
    </FarmNPCSheet>
  );
}
