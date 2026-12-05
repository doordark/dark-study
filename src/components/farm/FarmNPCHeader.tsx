import { type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { selectHaptic, tapHaptic } from '@/utils/haptics';
import { FARM_PALETTE as C, FarmCloseButton, FarmPortraitFrame, FarmPressable, FarmText } from './FarmSkin';

/** 居民 / 商贩 / 访客对话面板共用的底色（与所有二级弹层统一） */
export const FARM_NPC_SURFACE = C.surface;

export type FarmNPCBadgeTone = 'rain' | 'rainbow' | 'online' | 'muted' | 'sync' | 'alert';
export interface FarmNPCBadge {
  label: string;
  tone: FarmNPCBadgeTone;
}

const BADGE_COLORS: Record<FarmNPCBadgeTone, { bg: string; fg: string }> = {
  rain: { bg: '#E3EDF3', fg: '#3F6A86' },
  rainbow: { bg: '#F8ECD2', fg: '#94641F' },
  online: { bg: C.accentBg, fg: C.accentInk },
  muted: { bg: C.chip, fg: C.inkSoft },
  sync: { bg: '#E3EDF3', fg: '#3F6A86' },
  alert: { bg: 'rgba(196,61,105,0.28)', fg: '#FF90B3' },
};

/** 统一的人物面板头部：头像框 + 名字 + 心情/好感 + 状态徽章 + 右侧操作 + 关闭 */
export function FarmNPCHeader({
  portrait,
  name,
  meta,
  badges = [],
  actions,
  onClose,
  dark = false,
  portraitTone,
}: {
  portrait: ReactNode;
  name: string;
  meta?: string;
  badges?: readonly FarmNPCBadge[];
  actions?: ReactNode;
  onClose: () => void;
  dark?: boolean;
  portraitTone?: 'warm' | 'horror';
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10, gap: 12 }}>
      <FarmPortraitFrame size={64} tone={portraitTone}>
        {portrait}
      </FarmPortraitFrame>
      <View style={{ flex: 1, minWidth: 0 }}>
        <FarmText variant="title" numberOfLines={1} style={{ color: dark ? '#FFB7CE' : C.ink, fontSize: 17, fontWeight: '800' }}>
          {name}
        </FarmText>
        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5, marginTop: 3 }}>
          {meta ? <FarmText style={{ fontSize: 11, color: dark ? '#BFA9CF' : C.inkMuted }}>{meta}</FarmText> : null}
          {badges.map(badge => (
            <View
              key={badge.label}
              style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 99, backgroundColor: BADGE_COLORS[badge.tone].bg }}
            >
              <FarmText style={{ color: BADGE_COLORS[badge.tone].fg, fontSize: 9.5, fontWeight: '700' }}>{badge.label}</FarmText>
            </View>
          ))}
        </View>
      </View>
      {actions ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>{actions}</View> : null}
      <FarmCloseButton onPress={onClose} label="关闭人物面板" dark={dark} />
    </View>
  );
}

/** 头部右侧的小胶囊操作（送礼 / 记忆本 …） */
export function FarmHeaderAction({
  icon,
  label,
  active = false,
  accessibilityLabel,
  onPress,
}: {
  icon?: ReactNode;
  label: string;
  active?: boolean;
  /** @deprecated 统一为鼠尾草绿强调色，保留参数仅为兼容 */
  tone?: 'amber' | 'sage';
  accessibilityLabel: string;
  onPress: () => void;
}) {
  return (
    <FarmPressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: active }}
      onPress={() => {
        tapHaptic();
        onPress();
      }}
      style={{
        height: 30,
        paddingHorizontal: 10,
        borderRadius: 15,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: active ? C.accentBg : C.chip,
        borderWidth: 1,
        borderColor: active ? C.accentLine : C.chipLine,
      }}
      pressedStyle={{ opacity: 0.8 }}
    >
      {icon}
      <FarmText style={{ color: active ? C.accentInk : C.inkSoft, fontSize: 11, fontWeight: '700' }}>{label}</FarmText>
    </FarmPressable>
  );
}

/** 胶囊分段标签（商贩：购买 / 委托 / 出售 / 工坊 / 图鉴 / 对话） */
export function FarmSegmentTabs<T extends string>({
  items,
  value,
  onChange,
}: {
  items: readonly (readonly [T, string])[];
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: 'row',
        marginHorizontal: 14,
        marginBottom: 4,
        padding: 3,
        gap: 3,
        borderRadius: 16,
        borderCurve: 'continuous',
        backgroundColor: C.chip,
        borderWidth: 1,
        borderColor: C.line,
      }}
    >
      {items.map(([id, label]) => {
        const selected = id === value;
        return (
          <FarmPressable
            key={id}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => {
              selectHaptic();
              onChange(id);
            }}
            style={{
              flex: 1,
              height: 32,
              borderRadius: 13,
              borderCurve: 'continuous',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: selected ? '#FFFCF5' : 'transparent',
              borderWidth: selected ? 1 : 0,
              borderColor: C.chipLine,
              boxShadow: selected ? [{ offsetX: 0, offsetY: 1, blurRadius: 4, color: 'rgba(79,58,38,0.14)' }] : undefined,
            }}
            pressedStyle={{ opacity: 0.78 }}
          >
            <FarmText numberOfLines={1} style={{ fontSize: 12, fontWeight: selected ? '800' : '600', color: selected ? C.ink : C.inkMuted }}>
              {label}
            </FarmText>
          </FarmPressable>
        );
      })}
    </View>
  );
}

/** 快捷话题胶囊行（与农场居民对话的话题卡同款） */
export function FarmTopicChips({
  topics,
  disabled = false,
  onPick,
}: {
  topics: readonly string[];
  disabled?: boolean;
  onPick: (topic: string) => void;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={{ flexGrow: 0 }}
      contentContainerStyle={{ gap: 7, paddingHorizontal: 14, paddingVertical: 9 }}
    >
      {topics.map(topic => (
        <FarmPressable
          key={topic}
          disabled={disabled}
          onPress={() => {
            selectHaptic();
            onPick(topic);
          }}
          style={{
            paddingHorizontal: 11,
            paddingVertical: 6,
            borderRadius: 99,
            borderWidth: 1,
            borderColor: C.chipLine,
            backgroundColor: C.chip,
            opacity: disabled ? 0.45 : 1,
          }}
          pressedStyle={{ backgroundColor: '#EDE1C9', opacity: 0.85 }}
        >
          <FarmText style={{ color: C.inkSoft, fontSize: 11 }}>{topic}</FarmText>
        </FarmPressable>
      ))}
    </ScrollView>
  );
}
