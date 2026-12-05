import { useCallback, useEffect, useMemo, useRef, type ReactElement } from 'react';
import { FlatList, View, type StyleProp, type ViewStyle } from 'react-native';

const messageKey = (message: { id: string }) => message.id;

/** Shared history behavior for the compact farm and pet chat surfaces. */
export function ChatMessageList<T extends { id: string; role: 'user' | 'assistant' }>({
  messages,
  renderMessage,
  maxHeight,
  fill = false,
  style,
  contentContainerStyle,
  header,
  emptyComponent,
  itemGap = 8,
}: {
  messages: T[];
  renderMessage: (message: T) => ReactElement;
  maxHeight?: number;
  fill?: boolean;
  style?: StyleProp<ViewStyle>;
  contentContainerStyle?: StyleProp<ViewStyle>;
  header?: ReactElement | null;
  emptyComponent?: ReactElement | null;
  itemGap?: number;
}) {
  const data = useMemo(() => messages.slice().reverse(), [messages]);
  const list = useRef<FlatList<T>>(null);
  const follow = useRef(true);
  const latestUserId = data.find(message => message.role === 'user')?.id;
  const previousUserId = useRef(latestUserId);

  useEffect(() => {
    if (latestUserId !== undefined && previousUserId.current !== latestUserId) {
      follow.current = true;
      list.current?.scrollToOffset({ offset: 0, animated: false });
    }
    previousUserId.current = latestUserId;
  }, [latestUserId]);

  const renderItem = useCallback(
    ({ item }: { item: T }) => <View style={{ marginBottom: itemGap }}>{renderMessage(item)}</View>,
    [renderMessage, itemGap],
  );

  // Avoid inverted FlatList flipping ListEmptyComponent 180° on RN 0.88 / Fabric.
  const hasMessages = data.length > 0;

  return (
    <FlatList
      key={hasMessages ? 'inverted' : 'empty'}
      ref={list}
      data={data}
      inverted={hasMessages}
      keyExtractor={messageKey}
      renderItem={renderItem}
      style={[{ maxHeight, flexGrow: fill ? 1 : 0, flexShrink: 1, flexBasis: fill ? 0 : undefined, minHeight: fill ? 0 : undefined }, style]}
      contentContainerStyle={[{ paddingHorizontal: 14, paddingVertical: 8 }, contentContainerStyle]}
      initialNumToRender={8}
      maxToRenderPerBatch={6}
      windowSize={5}
      removeClippedSubviews={false}
      overScrollMode="never"
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      ListHeaderComponent={header ?? undefined}
      ListEmptyComponent={emptyComponent ?? undefined}
      onScroll={event => {
        follow.current = event.nativeEvent.contentOffset.y < 80;
      }}
      scrollEventThrottle={100}
      onContentSizeChange={() => {
        if (follow.current && hasMessages) list.current?.scrollToOffset({ offset: 0, animated: false });
      }}
    />
  );
}
