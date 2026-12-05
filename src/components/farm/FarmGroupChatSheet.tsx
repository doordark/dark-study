import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Keyboard, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { ChatMessageList } from '../ChatMessageList';
import { RESIDENTS, RESIDENT_IDS, type ResidentId } from '@/utils/farmLife';
import type { FarmGroupMessage } from '@/utils/farmGroupChat';
import { FarmUiIcon } from './CropSprite';
import { FarmNPCSheet } from './FarmNPCSheet';
import { FarmPersonSprite } from './FarmPersonSprite';
import { FARM_BODY_FONT, FARM_PALETTE as C, FarmChip, FarmIconBadge, FarmSheetHeader, FarmText } from './FarmSkin';

const MEMBER_COLORS: Record<ResidentId, string> = {
  door: '#5E7D45',
  gu: '#A65D78',
  xiaoba: '#527C9F',
  yujie: '#9B7437',
  weigang: '#87639B',
  chicken: '#85763F',
};

const PRESET_GROUPS: { label: string; members: ResidentId[] }[] = [
  { label: '全家一起', members: [...RESIDENT_IDS] },
  { label: '三兄弟', members: ['xiaoba', 'yujie', 'weigang'] },
  { label: '爸妈和坤坤', members: ['door', 'gu', 'chicken'] },
];

const GroupMessageRow = memo(function GroupMessageRow({ message }: { message: FarmGroupMessage }) {
  if (message.speaker === 'player') {
    return (
      <View style={{ alignItems: 'flex-end' }}>
        <View
          style={{
            maxWidth: '82%',
            borderRadius: 14,
            paddingHorizontal: 11,
            paddingVertical: 8,
            backgroundColor: '#E2E8CC',
            borderWidth: 1,
            borderColor: '#C4D3A8',
          }}
        >
          <FarmText style={{ color: C.accentInk, fontSize: 13, lineHeight: 20 }}>{message.text}</FarmText>
        </View>
      </View>
    );
  }
  const accent = MEMBER_COLORS[message.speaker];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 7 }}>
      <FarmIconBadge size={34} tone="warm" style={{ marginTop: 2 }}>
        <FarmPersonSprite who={message.speaker} size={22} active={false} centered />
      </FarmIconBadge>
      <View
        style={{
          flexShrink: 1,
          maxWidth: '84%',
          borderRadius: 14,
          paddingHorizontal: 11,
          paddingVertical: 8,
          backgroundColor: '#F7ECDE',
          borderWidth: 1,
          borderColor: '#E3D1B9',
          borderLeftWidth: 3,
          borderLeftColor: accent,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 3 }}>
          <FarmText variant="label" style={{ color: accent, fontSize: 11, fontWeight: '800' }}>
            {RESIDENTS[message.speaker].name}
          </FarmText>
          {message.mood ? (
            <FarmText style={{ color: C.inkSoft, fontSize: 9.5 }}>· {message.mood}</FarmText>
          ) : null}
        </View>
        <FarmText style={{ color: C.ink, fontSize: 13, lineHeight: 20 }}>{message.text}</FarmText>
      </View>
    </View>
  );
});

export function FarmGroupChatSheet({
  visible,
  onClose,
  onExited,
  members,
  onChangeMembers,
  messages,
  busy,
  value,
  onChange,
  onSend,
  onBanter,
  onClear,
  online,
  hint,
  typingLabel,
}: {
  visible: boolean;
  onClose: () => void;
  onExited?: () => void;
  members: ResidentId[];
  onChangeMembers: (next: ResidentId[]) => void;
  messages: FarmGroupMessage[];
  busy: boolean;
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onBanter: () => void;
  onClear: () => void;
  online: boolean;
  hint?: string;
  typingLabel?: string;
}) {
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setKeyboardOpen(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardOpen(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);


  const listMessages = useMemo(
    () => messages.map(m => ({ ...m, role: (m.speaker === 'player' ? 'user' : 'assistant') as 'user' | 'assistant' })),
    [messages],
  );
  const renderMessage = useCallback(
    (message: FarmGroupMessage & { role: 'user' | 'assistant' }) => <GroupMessageRow message={message} />,
    [],
  );

  const toggleMember = (id: ResidentId) => {
    if (busy) return;
    if (members.includes(id)) {
      if (members.length <= 2) return;
      onChangeMembers(members.filter(m => m !== id));
    } else {
      onChangeMembers([...members, id]);
    }
  };

  const isPresetActive = (presetMembers: readonly ResidentId[]) =>
    members.length === presetMembers.length && presetMembers.every(id => members.includes(id));

  return (
    <FarmNPCSheet compact visible={visible} onClose={onClose} onExited={onExited}>
      <View
        style={{
          flex: 1,
          minHeight: 0,
        }}
      >
        <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} keyboardShouldPersistTaps="handled">
        <FarmSheetHeader
          icon={<FarmUiIcon name="groupChat" size={24} />}
          title="家庭群聊"
          subtitle={`${members.length} 人在场 · 点头像切换，@某人可派活`}
          right={<FarmChip small label={online ? 'AI' : '本地'} tone={online ? 'active' : 'plain'} />}
          onClose={onClose}
          closeLabel="关闭家庭群聊"
        />

        <View style={{ flexShrink: 0, height: 40, justifyContent: 'center' }}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            style={{ flexGrow: 0, flexShrink: 0 }}
            contentContainerStyle={{ gap: 6, paddingHorizontal: 14, alignItems: 'center' }}
          >
            {RESIDENT_IDS.map(id => {
              const active = members.includes(id);
              const accent = MEMBER_COLORS[id];
              return (
                <Pressable
                  key={id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => toggleMember(id)}
                  style={{
                    flexShrink: 0,
                    height: 32,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 5,
                    paddingLeft: 4,
                    paddingRight: 9,
                    borderRadius: 99,
                    backgroundColor: active ? '#F5EAD6' : '#F6F1E7',
                    borderWidth: 1.2,
                    borderColor: active ? accent : '#E3D7C6',
                    opacity: active ? 1 : 0.55,
                  }}
                >
                  <FarmIconBadge size={24} tone={active ? 'amber' : 'warm'} selected={active}>
                    <FarmPersonSprite who={id} size={16} active={false} centered />
                  </FarmIconBadge>
                  <FarmText numberOfLines={1} style={{ color: active ? '#4F3B26' : '#8C7A63', fontSize: 11, lineHeight: 15, fontWeight: active ? '800' : '500' }}>
                    {RESIDENTS[id].name}
                  </FarmText>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        <View style={{ flexShrink: 0, height: 38, justifyContent: 'center', marginBottom: 2 }}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            style={{ flexGrow: 0, flexShrink: 0 }}
            contentContainerStyle={{ gap: 6, paddingHorizontal: 14, alignItems: 'center' }}
          >
            {PRESET_GROUPS.map(preset => {
              const matched = isPresetActive(preset.members);
              return (
                <Pressable
                  key={preset.label}
                  accessibilityRole="button"
                  accessibilityState={{ selected: matched }}
                  disabled={busy}
                  onPress={() => onChangeMembers(preset.members)}
                  style={{
                    flexShrink: 0,
                    height: 29,
                    paddingHorizontal: 11,
                    borderRadius: 99,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: matched ? '#EFE0C4' : '#F3E9D8',
                    borderWidth: 1,
                    borderColor: matched ? '#C7A675' : '#DFCEB5',
                    opacity: busy ? 0.5 : 1,
                  }}
                >
                  <FarmText
                    numberOfLines={1}
                    style={{
                      color: matched ? '#523B22' : '#6E573D',
                      fontSize: 11,
                      lineHeight: 15,
                      fontWeight: matched ? '800' : '600',
                    }}
                  >
                    {preset.label}
                  </FarmText>
                </Pressable>
              );
            })}
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={onBanter}
              style={{
                flexShrink: 0,
                height: 29,
                paddingHorizontal: 11,
                borderRadius: 99,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: C.accentBg,
                borderWidth: 1,
                borderColor: C.accentLine,
                opacity: busy ? 0.5 : 1,
              }}
            >
              <FarmText numberOfLines={1} style={{ color: C.accentInk, fontSize: 11, lineHeight: 15, fontWeight: '700' }}>
                让家人们自己聊两句
              </FarmText>
            </Pressable>
            {messages.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={onClear}
                style={{
                  flexShrink: 0,
                  height: 29,
                  paddingHorizontal: 10,
                  borderRadius: 99,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: '#F5ECE0',
                  borderWidth: 1,
                  borderColor: '#E2D4C0',
                  opacity: busy ? 0.5 : 1,
                }}
              >
                <FarmText numberOfLines={1} style={{ color: C.inkSoft, fontSize: 11, lineHeight: 15 }}>
                  清空记录
                </FarmText>
              </Pressable>
            ) : null}
          </ScrollView>
        </View>

        </ScrollView>
        <ChatMessageList
          messages={listMessages}
          fill
          style={{ minHeight: 54 }}
          renderMessage={renderMessage}
          header={
            typingLabel || busy ? (
              <View style={{ paddingVertical: 4, paddingLeft: 4 }}>
                <FarmText style={{ color: C.inkSoft, fontSize: 11.5 }}>
                  {typingLabel || '家人们正在你一言我一语…'}
                </FarmText>
              </View>
            ) : !messages.length ? (
              <View style={{ padding: 14, borderRadius: 12, backgroundColor: '#F6EDE0', borderWidth: 1, borderColor: '#E4D4BE' }}>
                <FarmText style={{ color: C.inkSoft, fontSize: 12, lineHeight: 19 }}>
                  大家都围坐在院子茶桌旁啦！你可以随口起个话头、点名某位家人（例如「玉洁今晚唱首歌？」），或直接点「让家人们自己聊两句」。
                </FarmText>
              </View>
            ) : null
          }
        />

        {hint ? (
          <View style={{ flexShrink: 0, paddingHorizontal: 14, paddingBottom: 4 }}>
            <FarmText style={{ color: C.inkSoft, fontSize: 10.5 }}>
              {hint}
            </FarmText>
          </View>
        ) : null}

        <View
          style={{
            flexShrink: 0,
            flexDirection: 'row',
            alignItems: 'flex-end',
            gap: 8,
            paddingHorizontal: 14,
            paddingTop: 6,
            paddingBottom: keyboardOpen ? 8 : 12,
            borderTopWidth: 1,
            borderTopColor: '#EADBC5',
            backgroundColor: '#FBF3E5',
          }}
        >
          <TextInput
            ref={inputRef}
            value={value}
            onChangeText={onChange}
            placeholder="在家庭群聊里说一句，或 @某位家人…"
            placeholderTextColor="#A19077"
            editable={!busy}
            multiline
            maxLength={220}
            style={{
              flex: 1,
              minHeight: 38,
              maxHeight: 88,
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderRadius: 16,
              backgroundColor: '#FFFDF8',
              borderWidth: 1,
              borderColor: '#DFCEB5',
              color: C.ink,
              fontFamily: FARM_BODY_FONT,
              fontSize: 13,
            }}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="发送群聊消息"
            disabled={busy || !value.trim()}
            onPress={onSend}
            style={{
              height: 38,
              paddingHorizontal: 14,
              borderRadius: 14,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: busy || !value.trim() ? '#E4DCCD' : '#7B9657',
              borderWidth: 1,
              borderColor: busy || !value.trim() ? '#D4C9B5' : '#647C45',
            }}
          >
            <FarmText style={{ color: busy || !value.trim() ? '#9B8D78' : '#FFFDF7', fontSize: 12.5, fontWeight: '800' }}>
              发送
            </FarmText>
          </Pressable>
        </View>
      </View>
    </FarmNPCSheet>
  );
}
