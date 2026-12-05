import { LinearGradient } from "expo-linear-gradient";
import React, { useMemo, useRef } from "react";
import {
  FlatList,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { AssistantMessage } from "@/components/AssistantMessage";
import { ChatInputBar } from "@/components/ChatInputBar";
import { ChatMessageList } from "@/components/ChatMessageList";
import {
  NoticeBanner,
  WhaleChatBubble,
  WhaleTypingBubble,
} from "@/components/assistant/AssistantChatWidgets";
import {
  assistantStyles,
  messageKey,
} from "@/components/assistant/assistantStyles";
import type { AssistantNotice } from "@/components/assistant/useAssistantChat";
import type { ChatMessage, ScheduleAction } from "@/types";

export interface UnifiedChatViewProps {
  variant: "full" | "compact";
  /** 按时间升序排列的统一消息流（来自 useWhaleMemory.messages） */
  messages: ChatMessage[];
  whale: boolean;
  personaName: string;
  isDark: boolean;
  input: string;
  onChangeText: (text: string) => void;
  onSend: () => void;
  onStop?: () => void;
  busy?: boolean;
  busyStatus?: string | null;
  notice?: AssistantNotice | null;
  placeholder?: string;
  bottomInset?: number;
  kbHeight?: number;
  selectMode?: boolean;
  selectedIds?: string[];
  onSelectMessage?: (id: string, long: boolean) => void;
  onPreview?: (uri: string) => void;
  onApplyActions?: (actions: ScheduleAction[]) => void;
  emptyComponent?: React.ReactElement | null;
  /** 列表与输入栏之间的扩展区域（全屏模式为快捷胶囊条，紧凑模式为互动网格与底栏提示） */
  quickStrip?: React.ReactNode;
  /** full 模式顶部装饰或选择条 */
  topBanner?: React.ReactNode;
  /** full 模式背景装饰 */
  backdropDeco?: React.ReactNode;
  listRef?: React.RefObject<FlatList<ChatMessage> | null>;
  /** compact 模式参数 */
  compactMaxHeight?: number;
  compactHideMessages?: boolean;
  compactListContentStyle?: StyleProp<ViewStyle>;
  compactFrameStyle?: StyleProp<ViewStyle>;
  compactEmptyText?: string;
  compactRenderMessage?: (message: ChatMessage) => React.ReactElement;
}

/**
 * 大肥鱼助手与桌宠浮层共用的统一聊天视图：
 * 消费同一份 `useWhaleMemory.messages` 单消息流与统一输入栏，支持全屏(`full`)与桌宠浮层(`compact`)双形态。
 */
export function UnifiedChatView({
  variant,
  messages,
  whale,
  personaName,
  isDark,
  input,
  onChangeText,
  onSend,
  onStop,
  busy = false,
  busyStatus = null,
  notice = null,
  placeholder,
  bottomInset = 12,
  kbHeight = 0,
  selectMode = false,
  selectedIds = [],
  onSelectMessage,
  onPreview,
  onApplyActions,
  emptyComponent,
  quickStrip,
  topBanner,
  backdropDeco,
  listRef: externalListRef,
  compactMaxHeight = 140,
  compactHideMessages = false,
  compactListContentStyle,
  compactFrameStyle,
  compactEmptyText,
  compactRenderMessage,
}: UnifiedChatViewProps) {
  const internalListRef = useRef<FlatList<ChatMessage> | null>(null);
  const listRef = externalListRef ?? internalListRef;
  const followLatest = useRef(true);

  const displayMessages = useMemo(() => messages.slice().reverse(), [messages]);

  if (variant === "compact") {
    const edgeColor = isDark ? "rgba(6,14,28,0.58)" : "rgba(214,234,248,0.68)";
    const edgeTransparent = isDark ? "rgba(6,14,28,0)" : "rgba(214,234,248,0)";

    return (
      <>
        {!compactHideMessages ? (
          <View
            style={[
              styles.compactFrame,
              {
                backgroundColor: isDark
                  ? "rgba(6,14,28,0.66)"
                  : "rgba(214,234,248,0.72)",
                borderColor: isDark
                  ? "rgba(125,211,252,0.20)"
                  : "rgba(125,211,252,0.52)",
              },
              compactFrameStyle,
            ]}
          >
            <ChatMessageList
              messages={messages}
              renderMessage={
                compactRenderMessage ??
                ((item) => (
                  <WhaleChatBubble
                    message={item}
                    isDark={isDark}
                    selectMode={false}
                    checked={false}
                    onSelect={() => {}}
                    onPreview={onPreview ?? (() => {})}
                    onApply={onApplyActions ?? (() => {})}
                  />
                ))
              }
              maxHeight={compactMaxHeight}
              itemGap={9}
              contentContainerStyle={compactListContentStyle}
              emptyComponent={
                emptyComponent ?? (
                  <View style={styles.compactEmptyBox}>
                    <Text
                      style={[
                        styles.compactEmptyText,
                        {
                          color: isDark ? "rgba(186,230,253,0.68)" : "#64748B",
                        },
                      ]}
                    >
                      {compactEmptyText ?? `点下方互动或发句话逗逗${personaName}吧～`}
                    </Text>
                  </View>
                )
              }
              header={
                busy ? (
                  <View style={styles.compactBusyWrap}>
                    <View
                      style={[
                        styles.compactBusyPill,
                        {
                          backgroundColor: isDark
                            ? "rgba(28,50,82,0.92)"
                            : "#FFFFFF",
                          borderColor: isDark
                            ? "rgba(125,211,252,0.30)"
                            : "rgba(56,189,248,0.42)",
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.compactBusyText,
                          { color: isDark ? "#BAE6FD" : "#0369A1" },
                        ]}
                      >
                        {personaName}正在想回复…
                      </Text>
                    </View>
                  </View>
                ) : null
              }
            />
            <LinearGradient
              pointerEvents="none"
              colors={[edgeColor, edgeTransparent]}
              style={styles.compactEdgeTop}
            />
            <LinearGradient
              pointerEvents="none"
              colors={[edgeTransparent, edgeColor]}
              style={styles.compactEdgeBottom}
            />
          </View>
        ) : null}

        {quickStrip}

        <ChatInputBar
          value={input}
          onChangeText={onChangeText}
          onSend={onSend}
          busy={busy}
          onStop={onStop}
          whaleTheme
          compact
          placeholder={placeholder ?? "跟她说点什么…"}
          bottomInset={bottomInset}
        />
      </>
    );
  }

  return (
    <>
      <View style={styles.fullBody}>
        {backdropDeco}
        {topBanner}

        {displayMessages.length === 0 ? (
          <ScrollView
            style={[styles.fullBody, assistantStyles.listContainer]}
            contentContainerStyle={{
              flexGrow: 1,
              justifyContent: kbHeight > 0 ? "flex-start" : "center",
              paddingTop: 10,
              paddingBottom: 18,
            }}
            overScrollMode="never"
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {emptyComponent}

            {busy ? (
              <View style={{ marginTop: 12 }}>
                <WhaleTypingBubble
                  whale={whale}
                  personaName={personaName}
                  isDark={isDark}
                  statusText={busyStatus}
                />
              </View>
            ) : null}
            {notice ? (
              <NoticeBanner
                notice={notice}
                isDark={isDark}
                style={{ marginTop: 10 }}
              />
            ) : null}
          </ScrollView>
        ) : (
          <FlatList
            ref={listRef}
            data={displayMessages}
            inverted
            keyExtractor={messageKey}
            style={[styles.fullBody, assistantStyles.listContainer]}
            contentContainerStyle={assistantStyles.listContent}
            initialNumToRender={5}
            maxToRenderPerBatch={4}
            windowSize={5}
            removeClippedSubviews={false}
            overScrollMode="never"
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            onScroll={(event) => {
              followLatest.current = event.nativeEvent.contentOffset.y < 100;
            }}
            scrollEventThrottle={100}
            onContentSizeChange={() => {
              if (followLatest.current) {
                listRef.current?.scrollToOffset({ offset: 0, animated: false });
              }
            }}
            renderItem={({ item }) => (
              <View style={assistantStyles.messageGap}>
                {whale ? (
                  <WhaleChatBubble
                    message={item}
                    isDark={isDark}
                    selectMode={selectMode}
                    checked={selectedIds.includes(item.id)}
                    onSelect={onSelectMessage ?? (() => {})}
                    onPreview={onPreview ?? (() => {})}
                    onApply={onApplyActions ?? (() => {})}
                  />
                ) : (
                  <AssistantMessage
                    message={item}
                    whale={false}
                    selectMode={selectMode}
                    checked={selectedIds.includes(item.id)}
                    onSelect={onSelectMessage ?? (() => {})}
                    onPreview={onPreview ?? (() => {})}
                    onApply={onApplyActions ?? (() => {})}
                  />
                )}
              </View>
            )}
            ListHeaderComponent={
              <View>
                {busy ? (
                  <WhaleTypingBubble
                    whale={whale}
                    personaName={personaName}
                    isDark={isDark}
                    statusText={busyStatus}
                  />
                ) : null}
                {notice ? (
                  <NoticeBanner
                    notice={notice}
                    isDark={isDark}
                    style={{ marginTop: 8, marginBottom: 4 }}
                  />
                ) : null}
              </View>
            }
          />
        )}
      </View>

      {quickStrip}

      <ChatInputBar
        value={input}
        onChangeText={onChangeText}
        onSend={onSend}
        busy={busy}
        onStop={onStop}
        whaleTheme={whale}
        placeholder={placeholder}
        bottomInset={bottomInset}
      />
    </>
  );
}

const styles = StyleSheet.create({
  fullBody: {
    flex: 1,
  },
  compactFrame: {
    position: "relative",
    overflow: "hidden",
    borderRadius: 16,
    borderCurve: "continuous",
    borderWidth: 1,
  },
  compactEmptyBox: {
    paddingVertical: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  compactEmptyText: {
    fontSize: 12,
    textAlign: "center",
  },
  compactBusyWrap: {
    alignItems: "flex-start",
    paddingVertical: 4,
  },
  compactBusyPill: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  compactBusyText: {
    fontSize: 11.5,
    fontWeight: "600",
  },
  compactEdgeTop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 12,
  },
  compactEdgeBottom: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: 12,
  },
});
