import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { playSfx } from '@/services/soundEffects';
import { RECIPES, stockCount, type CropKind, type Economy, type Recipe } from '@/utils/farmEconomy';
import { RESIDENTS, RESIDENT_IDS } from '@/utils/farmLife';
import type { ActiveFestival, FarmPostcard } from '@/utils/farmFestivals';
import { FarmBoardIcon, FarmDishSprite } from './CropSprite';
import { FarmNPCSheet } from './FarmNPCSheet';
import { FarmPersonSprite } from './FarmPersonSprite';
import { FARM_PALETTE as C, FarmButton, FarmIconBadge, FarmParchmentCard, FarmSectionTitle, FarmSheetHeader, FarmText } from './FarmSkin';

export function FarmFestivalSheet({
  visible,
  onClose,
  onExited,
  festival,
  economy,
  coins,
  postcards,
  onHost,
}: {
  visible: boolean;
  onClose: () => void;
  onExited?: () => void;
  festival: ActiveFestival;
  economy: Economy;
  coins: number;
  postcards: FarmPostcard[];
  onHost: (recipe?: Recipe) => FarmPostcard | null;
}) {
  const [selectedRecipe, setSelectedRecipe] = useState<Recipe | null>(null);
  const [latestCard, setLatestCard] = useState<FarmPostcard | null>(null);

  const craftableDishes = economy.kitchen
    ? RECIPES.filter(recipe => {
        if (coins < recipe.fee) return false;
        return (Object.entries(recipe.inputs) as [CropKind, number][]).every(
          ([crop, need]) => stockCount(economy.inventory[crop]) >= need,
        );
      })
    : [];

  const handleHost = () => {
    const card = onHost(selectedRecipe ?? undefined);
    if (card) {
      playSfx('farm_festival', { volume: 0.76 });
      setLatestCard(card);
      setSelectedRecipe(null);
    }
  };

  return (
    <FarmNPCSheet visible={visible} onClose={onClose} onExited={onExited}>
      <View style={{ flex: 1, minHeight: 0 }}>
        <FarmSheetHeader
          icon={<FarmBoardIcon name="festival" size={24} />}
          title={festival.title}
          subtitle={festival.subtitle}
          onClose={onClose}
          closeLabel="关闭篝火节庆"
        />
        <View style={{ height: 1, backgroundColor: C.line, marginHorizontal: 12 }} />

        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 12, paddingBottom: 24, gap: 10 }} showsVerticalScrollIndicator={false}>
          <FarmParchmentCard style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center' }}>
              {RESIDENT_IDS.map(id => (
                <View key={id} style={{ alignItems: 'center', gap: 3 }}>
                  <FarmIconBadge size={40} tone="amber">
                    <FarmPersonSprite who={id} size={26} active={false} centered />
                  </FarmIconBadge>
                  <FarmText style={{ color: C.inkSoft, fontSize: 10, fontWeight: '700' }}>{RESIDENTS[id].name}</FarmText>
                </View>
              ))}
            </View>

            <View style={{ height: 1, backgroundColor: C.line }} />
            <FarmText style={{ color: C.inkMuted, fontSize: 10.5, fontWeight: '700' }}>
              端一道料理（全员好感 +5，不选 +3）
            </FarmText>

            {craftableDishes.length > 0 ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {craftableDishes.map(recipe => {
                  const active = selectedRecipe?.id === recipe.id;
                  return (
                    <Pressable
                      key={recipe.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      onPress={() => setSelectedRecipe(prev => (prev?.id === recipe.id ? null : recipe))}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 6,
                        padding: 5,
                        paddingRight: 10,
                        borderRadius: 12,
                        backgroundColor: active ? C.accentBg : C.chip,
                        borderWidth: 1,
                        borderColor: active ? C.accentLine : C.chipLine,
                      }}
                    >
                      <FarmIconBadge size={32} tone={active ? 'sage' : 'warm'} selected={active}>
                        <FarmDishSprite kind={recipe.id} size={22} />
                      </FarmIconBadge>
                      <View>
                        <FarmText style={{ color: active ? C.accentInk : C.ink, fontSize: 11.5, fontWeight: '800' }}>{recipe.label}</FarmText>
                        <FarmText style={{ color: C.inkMuted, fontSize: 9.5 }}>{recipe.fee} 币</FarmText>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <FarmText style={{ color: C.inkMuted, fontSize: 11 }}>
                {economy.kitchen ? '材料不够，先泡壶花茶吧' : '解锁厨房后可端上料理'}
              </FarmText>
            )}

            <FarmButton
              label={selectedRecipe ? `端上${selectedRecipe.label} · 点亮篝火` : '点亮篝火'}
              tone="sage"
              onPress={handleHost}
            />
          </FarmParchmentCard>

          {latestCard ? (
            <FarmParchmentCard tone="sage" style={{ gap: 8 }}>
              <FarmText style={{ color: C.accentInk, fontSize: 13, fontWeight: '800' }}>
                新明信片 · 第 {latestCard.day} 天
              </FarmText>
              {latestCard.highlights.map(line => (
                <View key={line.speaker} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 7 }}>
                  <FarmPersonSprite who={line.speaker} size={20} active={false} centered />
                  <FarmText style={{ flex: 1, color: C.ink, fontSize: 12, lineHeight: 18 }}>
                    <FarmText style={{ fontWeight: '800', color: C.ink }}>{RESIDENTS[line.speaker].name}：</FarmText>
                    {line.text}
                  </FarmText>
                </View>
              ))}
            </FarmParchmentCard>
          ) : null}

          {postcards.length > 0 ? (
            <>
              <FarmSectionTitle>明信片收藏（{postcards.length}）</FarmSectionTitle>
              {postcards.slice(-4).reverse().map(card => (
                <FarmParchmentCard key={card.id} style={{ gap: 5, padding: 11 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <FarmText style={{ flex: 1, color: C.ink, fontSize: 12.5, fontWeight: '800' }} numberOfLines={1}>{card.title}</FarmText>
                    <FarmText style={{ color: C.inkMuted, fontSize: 10 }}>
                      第 {card.day} 天 · {card.season}季{card.dishServed ? ` · ${card.dishServed}` : ''}
                    </FarmText>
                  </View>
                  {card.highlights.slice(0, 3).map(line => (
                    <FarmText key={`${card.id}-${line.speaker}`} style={{ color: C.inkSoft, fontSize: 11.5, lineHeight: 17 }} numberOfLines={2}>
                      {RESIDENTS[line.speaker].name}：{line.text}
                    </FarmText>
                  ))}
                </FarmParchmentCard>
              ))}
            </>
          ) : null}
        </ScrollView>
      </View>
    </FarmNPCSheet>
  );
}
