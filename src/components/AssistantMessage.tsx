import Ionicons from "@expo/vector-icons/Ionicons";
import { memo } from "react";
import { Image, Linking, Pressable, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import { ChatImage } from "./ChatImage";
import { WhaleAvatar } from "./WhaleAvatar";
import { WHALE_STICKERS } from "@/constants/whaleStickers";
import type { WhaleStickerId } from "@/constants/whaleStickers";
import type { ChatMessage, ScheduleAction } from "@/types";
import { usePrismCardSurface } from "@/components/prism/PrismLiquidGlass";
import { usePrismTheme } from "@/theme/PrismThemeProvider";

function openSafeExternalUrl(rawUrl: string) {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return;
    void Linking.openURL(parsed.toString()).catch(() => {});
  } catch {
    // 忽略畸形或非 http/https 协议链接
  }
}

export const AssistantMessage = memo(function AssistantMessage({ message: m, whale, selectMode, checked, onSelect, onPreview, onApply }: {
  message: ChatMessage; whale: boolean; selectMode: boolean; checked: boolean;
  onSelect: (id: string, long: boolean) => void;
  onPreview: (uri: string) => void;
  onApply: (actions: ScheduleAction[]) => void;
}) {
  const { colorScheme } = usePrismTheme();
  const { fallbackStyle } = usePrismCardSurface();
  const isUser = m.role === "user";
  const secondaryInk = isUser ? colorScheme.onPrimary : colorScheme.onSurfaceVariant;

  const rowGesture = {
    delayLongPress: 280,
    onLongPress: () => onSelect(m.id, true),
    onPress: () => onSelect(m.id, false),
  };
  const checkDot = selectMode ? (
    <View className="mr-1.5 self-center">
      <Ionicons
        name={
          checked ? "checkmark-circle" : "ellipse-outline"
        }
        size={19}
        color={checked ? colorScheme.primary : colorScheme.onSurfaceVariant}
      />
    </View>
  ) : null;
  // 表情包消息：只有图，没有气泡
  if (m.sticker) {
    return (
      <Pressable key={m.id} {...rowGesture}>
        <Animated.View

          className="flex-row justify-start"
        >
          {checkDot}
          {whale ? (
            <View className="mr-2.5 self-end">
              <WhaleAvatar size={44} active={false} />
            </View>
          ) : null}
          <Image
            source={
              WHALE_STICKERS[m.sticker as WhaleStickerId]
            }
            resizeMode="contain"
            style={{ width: 126, height: 126 }}
          />
        </Animated.View>
      </Pressable>
    );
  }
  return (
    <Pressable key={m.id} {...rowGesture}>
      <Animated.View

        className={`flex-row ${isUser ? "justify-end" : "justify-start"}`}
      >
        {!isUser ? checkDot : null}
        {!isUser && whale ? (
          <View className="mr-2.5 self-end">
            <WhaleAvatar size={44} active={false} />
          </View>
        ) : null}
        <View
          className="max-w-[78%] overflow-hidden rounded-[22px] px-4 py-3"
          style={isUser
            ? { backgroundColor: colorScheme.primary, borderBottomRightRadius: 6 }
            : { ...fallbackStyle, borderBottomLeftRadius: 6 }}
        >
          {whale ? (
            <Image
              pointerEvents="none"
              source={require("../../assets/stickers/bubble.png")}
              resizeMode="contain"
              style={{
                position: "absolute",
                width: 38,
                height: 38,
                right: -4,
                top: -6,
                opacity: isUser ? 0.13 : 0.18,
              }}
            />
          ) : null}
          <Text
            className="text-[13px] leading-[21px]"
            style={{ color: isUser ? colorScheme.onPrimary : colorScheme.onSurface }}
          >
            {m.content}
          </Text>

          {m.imageUri ? (
            <Pressable
              onPress={() => onPreview(m.imageUri!)}
              className="mt-2"
            >
              <ChatImage
                uri={m.imageUri}
                aspectRatio={m.imageAspect ?? 1}
              />
            </Pressable>
          ) : null}

          {m.sources?.length ? (
            <View className="mt-2">
              <Text className="text-[9px] font-semibold tracking-wide" style={{ color: secondaryInk }}>
                资料来源
              </Text>
              {m.sources.map((s) => (
                <Pressable
                  key={s.url}
                  onPress={() => openSafeExternalUrl(s.url)}
                >
                  <Text
                    numberOfLines={1}
                    className="mt-0.5 text-[9.5px] underline"
                    style={{ color: secondaryInk }}
                  >
                    {s.title}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          {m.actions?.length ? (
            <Pressable
              onPress={() => onApply(m.actions!)}
              className="mt-2.5 flex-row items-center self-start rounded-full px-3.5 py-1.5"
              style={{ backgroundColor: colorScheme.successContainer }}
            >
              <Ionicons
                name="checkmark-circle"
                size={13}
                color={colorScheme.onSuccessContainer}
              />
              <Text className="ml-1 text-[11px] font-bold" style={{ color: colorScheme.onSuccessContainer }}>
                {m.actions.length > 1
                  ? `预览 ${m.actions.length} 项操作`
                  : m.actions[0].type === "add"
                    ? "预览添加课程"
                    : m.actions[0].type === "remove"
                      ? "预览删除课程"
                      : m.actions[0].type === "update"
                        ? "预览课程修改"
                        : m.actions[0].type === "create_schedule"
                          ? "预览新建课表"
                          : m.actions[0].type === "merge_schedule"
                            ? "预览合并课表"
                            : "预览新增待办"}
              </Text>
            </Pressable>
          ) : null}
        </View>
        {isUser ? checkDot : null}
      </Animated.View>
    </Pressable>
  );
});
