import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, Text, View, useWindowDimensions } from "react-native";
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";

import { PrismCard } from "@/components/prism/PrismCard";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";

const PRESS_SPRING = { damping: 24, stiffness: 260 };

export interface AssistantSuggestion {
  tag: string;
  text: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
}

export const ASSISTANT_SUGGESTIONS: readonly AssistantSuggestion[] = [
  { tag: "调课", text: "把周三的体育课改到周五下午", icon: "swap-horizontal", color: "#3B82F6" },
  { tag: "新建", text: "新建一份叫「外教课」的课表", icon: "add-circle", color: "#10B981" },
  { tag: "删除", text: "帮我把周六的学术写作工作坊删掉", icon: "trash", color: "#F43F5E" },
  { tag: "查询", text: "这学期哪天的课最多？", icon: "stats-chart", color: "#8B5CF6" },
  { tag: "添加", text: "给周四加一门晚上 7 点的《人工智能导论》", icon: "time", color: "#F59E0B" },
];

interface SuggestionCardProps {
  item: AssistantSuggestion;
  isDark: boolean;
  wide: boolean;
  index: number;
  reducedMotion: boolean;
  onPress: () => void;
}

function SuggestionCard({ item, isDark, wide, index, reducedMotion, onPress }: SuggestionCardProps) {
  const { colorScheme } = usePrismTheme();
  const tagSize = useScaledFont(11);
  const bodySize = useScaledFont(13);
  const lineHeight = useScaledFont(19);
  const scale = useSharedValue(1);
  const pressStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <Animated.View
      entering={reducedMotion ? undefined : FadeInDown.delay(120 + index * 55).springify().damping(20).stiffness(180)}
      style={[{ flexBasis: wide ? "100%" : "47%", flexGrow: 1, minWidth: 0 }, pressStyle]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${item.tag}：${item.text}`}
        onPress={onPress}
        onPressIn={() => {
          if (!reducedMotion) scale.set(withSpring(0.96, PRESS_SPRING));
        }}
        onPressOut={() => {
          if (!reducedMotion) scale.set(withSpring(1, PRESS_SPRING));
        }}
        style={{ flex: 1 }}
      >
        <PrismCard
          radius={AppCorner.xl}
          style={{ flex: 1 }}
          contentStyle={{
            flexDirection: wide ? "row" : "column",
            alignItems: wide ? "center" : "flex-start",
            gap: wide ? 11 : 9,
            minHeight: wide ? 0 : 104,
            paddingHorizontal: 13,
            paddingVertical: 12,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
            <View
              style={{
                width: 30,
                height: 30,
                borderRadius: 10,
                borderCurve: "continuous",
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: `${item.color}${isDark ? "2E" : "1A"}`,
              }}
            >
              <Ionicons name={item.icon} size={15} color={item.color} />
            </View>
            {!wide ? (
              <Text style={{ fontSize: tagSize, fontWeight: "800", letterSpacing: 0.5, color: colorScheme.onSurfaceVariant }}>
                {item.tag}
              </Text>
            ) : null}
          </View>
          <View style={{ flex: wide ? 1 : undefined, minWidth: 0 }}>
            {wide ? (
              <Text style={{ fontSize: tagSize, fontWeight: "800", letterSpacing: 0.5, color: colorScheme.onSurfaceVariant, marginBottom: 2 }}>
                {item.tag}
              </Text>
            ) : null}
            <Text
              numberOfLines={2}
              style={{
                fontSize: bodySize,
                lineHeight,
                fontWeight: "600",
                color: colorScheme.onSurface,
              }}
            >
              {item.text}
            </Text>
          </View>
          {wide ? (
            <Ionicons name="arrow-forward" size={14} color={colorScheme.onSurfaceVariant} />
          ) : null}
        </PrismCard>
      </Pressable>
    </Animated.View>
  );
}

export interface AssistantEmptyStateProps {
  isDark: boolean;
  /** 键盘弹起时整体收拢到顶部，避免建议卡被挤出可视区 */
  compact: boolean;
  reducedMotion: boolean;
  onPick: (text: string) => void;
}

/** 课程表助手（非大肥鱼模式）空状态：顶部欢迎语 + 贴近输入框的分类建议卡片 */
export function AssistantEmptyState({ isDark, compact, reducedMotion, onPick }: AssistantEmptyStateProps) {
  const { colorScheme } = usePrismTheme();
  const { width, fontScale } = useWindowDimensions();
  const headingSize = useScaledFont(25);
  const headingLineHeight = useScaledFont(33);
  const greetingSize = useScaledFont(14);
  const copySize = useScaledFont(13);
  const copyLineHeight = useScaledFont(19);
  const groupHeadingSize = useScaledFont(12.5);
  const hintSize = useScaledFont(11);
  const singleColumn = width < 320 * Math.max(1, copySize * fontScale / 13);
  const last = ASSISTANT_SUGGESTIONS.length - 1;
  const oddTail = ASSISTANT_SUGGESTIONS.length % 2 === 1;

  return (
    <View style={{ flex: 1, justifyContent: compact ? "flex-start" : "space-between", gap: 26, paddingTop: 14 }}>
      <Animated.View
        entering={reducedMotion ? undefined : FadeInDown.springify().damping(20)}
        style={{ paddingHorizontal: 4 }}
      >
        <LinearGradient
          colors={["#38BDF8", "#818CF8"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{
            width: 46,
            height: 46,
            borderRadius: 15,
            alignItems: "center",
            justifyContent: "center",
            boxShadow: [{ offsetX: 0, offsetY: 8, blurRadius: 18, color: "rgba(99,102,241,0.28)" }],
          }}
        >
          <Ionicons name="sparkles" size={22} color="#FFFFFF" />
        </LinearGradient>
        <Text
          style={{
            marginTop: 18,
            fontSize: greetingSize,
            fontWeight: "600",
            color: colorScheme.onSurfaceVariant,
          }}
        >
          你好 👋
        </Text>
        <Text
          style={{
            marginTop: 4,
            fontSize: headingSize,
            lineHeight: headingLineHeight,
            fontWeight: "800",
            letterSpacing: 0.2,
            color: colorScheme.onSurface,
          }}
        >
          今天想怎么安排课表？
        </Text>
        <Text
          style={{
            marginTop: 6,
            fontSize: copySize,
            lineHeight: copyLineHeight,
            color: colorScheme.onSurfaceVariant,
          }}
        >
          一句话就能调课、查课、建课表，改完会先给你确认。
        </Text>
      </Animated.View>

      <View>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 4,
            marginBottom: 10,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <Ionicons name="sparkles" size={12} color={colorScheme.primary} />
            <Text style={{ fontSize: groupHeadingSize, fontWeight: "800", color: colorScheme.onSurface }}>
              试试这样说
            </Text>
          </View>
          <Text style={{ fontSize: hintSize, color: colorScheme.onSurfaceVariant }}>点一下直接发送</Text>
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 9 }}>
          {ASSISTANT_SUGGESTIONS.map((item, index) => (
            <SuggestionCard
              key={item.text}
              item={item}
              index={index}
              isDark={isDark}
              wide={singleColumn || (oddTail && index === last)}
              reducedMotion={reducedMotion}
              onPress={() => onPick(item.text)}
            />
          ))}
        </View>
      </View>
    </View>
  );
}
