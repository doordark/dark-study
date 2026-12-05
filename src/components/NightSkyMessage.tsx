/* eslint-disable react-hooks/immutability -- Reanimated shared values drive UI-thread transitions. */
import Ionicons from "@expo/vector-icons/Ionicons";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Platform, Pressable, Share, Text, View } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import {
  NIGHT_SKY_QUOTES,
  createQuoteBag,
  formatQuoteAttribution,
  type NightSkyQuote,
} from "@/constants/nightSkyQuotes";
import {
  loadFavoriteQuotes,
  saveFavoriteQuotes,
  toggleFavoriteQuote,
} from "@/utils/nightSkyData";
import { selectHaptic, tapHaptic } from "@/utils/haptics";

const POEM_SERIF_FONT = Platform.select({
  ios: "Songti SC",
  android: "serif",
  default: "serif",
});

/** 跨多次进入星空共享的洗牌袋，避免每次夜航都停在第一句 */
const sharedQuoteBag = createQuoteBag(NIGHT_SKY_QUOTES);

export interface NightSkyMessageProps {
  closing: boolean;
  extraActions?: ReactNode;
}

/** Isolated from the sky: changing quotes never rerenders background particles. */
export function NightSkyMessage({ closing, extraActions }: NightSkyMessageProps) {
  const [quote, setQuote] = useState<NightSkyQuote>(() => sharedQuoteBag.next());
  const [favorites, setFavorites] = useState<NightSkyQuote[]>([]);
  const [viewSaved, setViewSaved] = useState(false);
  const [savedIndex, setSavedIndex] = useState(0);

  const reduceMotion = useReducedMotion();
  const currentRef = useRef<NightSkyQuote>(quote);

  const opacity = useSharedValue(0);
  const lift = useSharedValue(4);
  const style = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: lift.value }],
  }));

  useEffect(() => {
    let alive = true;
    void loadFavoriteQuotes().then((loaded) => {
      if (alive) setFavorites(loaded);
    });
    return () => {
      alive = false;
    };
  }, []);

  const displayedQuote =
    viewSaved && favorites.length > 0
      ? favorites[savedIndex % favorites.length]
      : quote;

  const isSaved = favorites.some((item) => item.id === displayedQuote.id);

  useEffect(() => {
    currentRef.current = displayedQuote;
    if (reduceMotion) {
      opacity.value = 1;
      lift.value = 0;
      return;
    }
    opacity.value = 0;
    lift.value = 5;
    opacity.value = withTiming(1, {
      duration: 380,
      easing: Easing.out(Easing.cubic),
    });
    lift.value = withTiming(0, {
      duration: 380,
      easing: Easing.out(Easing.cubic),
    });
    return () => {
      cancelAnimation(opacity);
      cancelAnimation(lift);
    };
  }, [displayedQuote, lift, opacity, reduceMotion]);

  const handleNextLocal = useCallback(() => {
    if (closing) return;
    tapHaptic();
    if (viewSaved && favorites.length > 0) {
      setSavedIndex((prev) => (prev + 1) % favorites.length);
      return;
    }
    const next = sharedQuoteBag.next(currentRef.current.id);
    setQuote(next);
  }, [closing, viewSaved, favorites.length]);

  const handleToggleFavorite = useCallback(() => {
    if (closing) return;
    selectHaptic();
    const target = currentRef.current;
    const { next } = toggleFavoriteQuote(favorites, target);
    setFavorites(next);
    void saveFavoriteQuotes(next);
    if (viewSaved) {
      if (next.length === 0) {
        setViewSaved(false);
        setSavedIndex(0);
      } else {
        setSavedIndex((idx) => idx % next.length);
      }
    }
  }, [closing, favorites, viewSaved]);

  const handleToggleSavedMode = useCallback(() => {
    if (closing || favorites.length === 0) return;
    tapHaptic();
    const entering = !viewSaved;
    setViewSaved(entering);
    if (entering) setSavedIndex(0);
  }, [closing, favorites.length, viewSaved]);

  const handleShare = useCallback(() => {
    if (closing) return;
    tapHaptic();
    const current = currentRef.current;
    const rawAttr = formatQuoteAttribution(current).replace(/^——\s*/, "");
    const body = rawAttr
      ? `「${current.text}」\n${rawAttr}`
      : `「${current.text}」`;
    void Share.share({ message: body }).catch(() => {});
  }, [closing]);

  const cleanAttribution = formatQuoteAttribution(displayedQuote).replace(
    /^——\s*/,
    "",
  );

  return (
    <View style={{ marginTop: 8 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          viewSaved ? "轻点查看下一句收藏" : "轻点切换下一句诗笺"
        }
        disabled={closing}
        onPress={handleNextLocal}
        style={({ pressed }) => ({
          minHeight: 96,
          justifyContent: "center",
          alignItems: "center",
          paddingHorizontal: 8,
          paddingVertical: 6,
          opacity: pressed ? 0.72 : 1,
        })}
      >
        <Animated.View style={[{ alignItems: "center", width: "100%" }, style]}>
          <Text
            numberOfLines={3}
            accessibilityLiveRegion="polite"
            style={{
              fontFamily: POEM_SERIF_FONT,
              color: "#F5F2EA",
              fontSize: 16,
              lineHeight: 28,
              letterSpacing: 0.7,
              textAlign: "center",
              textShadowColor: "rgba(3, 6, 15, 0.72)",
              textShadowOffset: { width: 0, height: 1 },
              textShadowRadius: 8,
            }}
          >
            {displayedQuote.text}
          </Text>
          {cleanAttribution ? (
            <Text
              numberOfLines={1}
              style={{
                marginTop: 10,
                color: "rgba(226, 232, 240, 0.56)",
                fontSize: 11.5,
                letterSpacing: 1.2,
                textAlign: "center",
              }}
            >
              {cleanAttribution}
            </Text>
          ) : null}
          {viewSaved && favorites.length > 0 ? (
            <Text
              numberOfLines={1}
              style={{
                marginTop: 4,
                color: "rgba(253, 230, 138, 0.65)",
                fontSize: 10,
                letterSpacing: 1.2,
                textAlign: "center",
              }}
            >
              {`已藏 ${(savedIndex % favorites.length) + 1} / ${favorites.length}`}
            </Text>
          ) : null}
        </Animated.View>
      </Pressable>

      <View
        style={{
          marginTop: 10,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          flexWrap: "wrap",
          gap: 16,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isSaved ? "取消收藏这句诗笺" : "收藏这句诗笺"}
          disabled={closing}
          hitSlop={8}
          onPress={handleToggleFavorite}
          style={({ pressed }) => ({
            width: 34,
            height: 34,
            borderRadius: 17,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: pressed
              ? "rgba(255, 255, 255, 0.08)"
              : "transparent",
          })}
        >
          <Ionicons
            name={isSaved ? "heart" : "heart-outline"}
            size={16}
            color={isSaved ? "#FDE68A" : "rgba(226, 232, 240, 0.62)"}
          />
        </Pressable>

        {favorites.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              viewSaved
                ? "返回全部诗笺"
                : `查看已收藏的 ${favorites.length} 句诗笺`
            }
            disabled={closing}
            hitSlop={8}
            onPress={handleToggleSavedMode}
            style={({ pressed }) => ({
              width: 34,
              height: 34,
              borderRadius: 17,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: viewSaved
                ? "rgba(253, 230, 138, 0.14)"
                : pressed
                  ? "rgba(255, 255, 255, 0.08)"
                  : "transparent",
            })}
          >
            <Ionicons
              name={viewSaved ? "bookmarks" : "bookmarks-outline"}
              size={15}
              color={viewSaved ? "#FDE68A" : "rgba(226, 232, 240, 0.62)"}
            />
          </Pressable>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="分享这句诗笺"
          disabled={closing}
          hitSlop={8}
          onPress={handleShare}
          style={({ pressed }) => ({
            width: 34,
            height: 34,
            borderRadius: 17,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: pressed
              ? "rgba(255, 255, 255, 0.08)"
              : "transparent",
          })}
        >
          <Ionicons
            name="share-outline"
            size={16}
            color="rgba(226, 232, 240, 0.62)"
          />
        </Pressable>

        {extraActions}
      </View>
    </View>
  );
}
