import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import React from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";

import {
  PrismButton,
  PrismCard,
  PrismListGroup,
  PrismRow,
  PrismSegmentedControl,
  PrismSwitch,
  SelectionBadge,
  usePrismNestedFill,
} from "@/components/prism";
import {
  BACKGROUND_PRESETS,
  type BackgroundTint,
} from "@/constants/backgrounds";
import { coursePalette } from "@/constants/palette";
import type { WallpaperPosterStyleState } from "@/store/useWallpaperExportSettings";
import { rgba } from "@/theme/hct";
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import { AppCorner } from "@/theme/prismTokens";
import { selectHaptic } from "@/utils/haptics";
import {
  resolvePosterSolidCourseFill,
  type WallpaperCardStyle,
} from "@/utils/scheduleWallpaperExport";

export interface WallpaperStyleGroupsProps {
  styleState: WallpaperPosterStyleState;
  onPatchStyle: (patch: Partial<WallpaperPosterStyleState>) => void;
  onSyncAppTheme: () => void;
  onPickImage: () => void;
  hideCourseFields?: boolean;
  cardStyleHeader?: string;
}

type PosterAppearanceKey = "light" | "dark";
type TopBgModeKey = "gradient" | "solid" | "image";
type GradientEffectKey = "aurora" | "gradient";

const POSTER_APPEARANCE_OPTIONS: readonly {
  key: PosterAppearanceKey;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { key: "light", label: "浅色", icon: "sunny-outline" },
  { key: "dark", label: "深色", icon: "moon-outline" },
];

const TOP_BG_MODES: readonly { key: TopBgModeKey; label: string }[] = [
  { key: "gradient", label: "灵动光效" },
  { key: "solid", label: "纯净纯色" },
  { key: "image", label: "自选背景" },
];

const GRADIENT_EFFECTS: readonly {
  key: GradientEffectKey;
  label: string;
  subtitle: string;
}[] = [
  { key: "aurora", label: "极光柔光", subtitle: "柔和径向光场" },
  { key: "gradient", label: "纯净渐变", subtitle: "安静极简底色" },
];

const TINT_ORDER: readonly BackgroundTint[] = [
  "sky",
  "violet",
  "rose",
  "mint",
  "amber",
  "noir",
];

const BG_DIM_LEVELS = [
  { key: 0, label: "原图" },
  { key: 0.18, label: "轻柔" },
  { key: 0.35, label: "适中" },
  { key: 0.52, label: "深邃" },
] as const;

const CARD_STYLE_PRESETS: readonly {
  key: WallpaperCardStyle;
  label: string;
  hint: string;
}[] = [
  { key: "prism", label: "玻璃", hint: "通透液态玻璃与高光边框" },
  { key: "glass", label: "气泡", hint: "立体水滴高光与折返光影" },
  { key: "frosted", label: "柔雾", hint: "磨砂半透与柔和淡彩融合" },
  { key: "flat", label: "扁平", hint: "总览饱满实色对比鲜明" },
];

const GLASS_DOME_DARK = [
  "rgba(255,255,255,0.34)",
  "rgba(255,255,255,0.06)",
  "rgba(255,255,255,0)",
] as const;
const GLASS_DOME_LIGHT = [
  "rgba(255,255,255,0.78)",
  "rgba(255,255,255,0.16)",
  "rgba(255,255,255,0)",
] as const;
const GLASS_BOUNCE_DARK = [
  "rgba(255,255,255,0)",
  "rgba(255,255,255,0.14)",
] as const;
const GLASS_BOUNCE_LIGHT = [
  "rgba(255,255,255,0)",
  "rgba(255,255,255,0.44)",
] as const;
const PRISM_SHEEN_DARK = [
  "rgba(255,255,255,0.16)",
  "rgba(255,255,255,0)",
] as const;
const PRISM_SHEEN_LIGHT = [
  "rgba(255,255,255,0.52)",
  "rgba(255,255,255,0)",
] as const;
const GLASS_LOCATIONS = [0, 0.45, 1] as const;
const START_TL = { x: 0, y: 0 } as const;
const END_BR = { x: 1, y: 1 } as const;
const TOP_CENTER = { x: 0.5, y: 0 } as const;
const BOTTOM_CENTER = { x: 0.5, y: 1 } as const;
const PRISM_END = { x: 0.9, y: 0.9 } as const;
const MINI_ACCENT_COLORS = [
  coursePalette.sky.solid,
  coursePalette.emerald.solid,
  coursePalette.violet.solid,
  coursePalette.amber.solid,
] as const;

const CardStylePreview = React.memo(function CardStylePreview({
  cardStyle,
  posterDark,
  posterTint,
  showAccentBar,
}: {
  cardStyle: WallpaperCardStyle;
  posterDark: boolean;
  posterTint: BackgroundTint;
  showAccentBar: boolean;
}) {
  const preset = BACKGROUND_PRESETS[posterTint];
  const backdropColors = posterDark ? preset.glassDark : preset.glassLight;
  const frostedColorsMap = React.useMemo(() => {
    const map: Record<string, readonly [string, string]> = {};
    for (const accent of MINI_ACCENT_COLORS) {
      map[accent] = [
        rgba(accent, posterDark ? 0.28 : 0.18),
        rgba(accent, posterDark ? 0.14 : 0.09),
      ];
    }
    return map;
  }, [posterDark]);
  const colorA = coursePalette.sky.solid;
  const colorB = coursePalette.emerald.solid;
  const colorC = coursePalette.violet.solid;
  const colorD = coursePalette.amber.solid;

  const renderTile = (accent: string, height: number) => {
    const isFlat = cardStyle === "flat";
    const bg = isFlat
      ? resolvePosterSolidCourseFill(accent)
      : cardStyle === "frosted"
        ? posterDark
          ? "rgba(24,33,49,0.68)"
          : "rgba(255,255,255,0.68)"
        : cardStyle === "glass"
          ? rgba(accent, posterDark ? 0.28 : 0.19)
          : rgba(accent, posterDark ? 0.16 : 0.1);
    const borderColor = isFlat
      ? "transparent"
      : cardStyle === "frosted"
        ? posterDark
          ? "rgba(255,255,255,0.24)"
          : "rgba(255,255,255,0.88)"
        : cardStyle === "glass"
          ? rgba(accent, posterDark ? 0.54 : 0.44)
          : rgba("#FFFFFF", posterDark ? 0.26 : 0.72);
    const linePrimary = isFlat
      ? "rgba(255,255,255,0.94)"
      : posterDark
        ? "rgba(241,245,249,0.9)"
        : "rgba(15,23,42,0.84)";
    const lineSecondary = isFlat
      ? "rgba(255,255,255,0.72)"
      : posterDark
        ? "rgba(226,232,240,0.54)"
        : "rgba(51,65,85,0.5)";

    return (
      <View
        style={[
          styles.miniCourseTile,
          {
            height,
            backgroundColor: bg,
            borderColor,
            borderWidth: isFlat ? 0 : 0.9,
            paddingLeft: showAccentBar ? 7 : 4.5,
          },
        ]}
      >
        {cardStyle === "frosted" ? (
          <LinearGradient
            pointerEvents="none"
            colors={frostedColorsMap[accent] ?? [rgba(accent, 0.2), rgba(accent, 0.1)]}
            start={START_TL}
            end={END_BR}
            style={StyleSheet.absoluteFill}
          />
        ) : cardStyle === "glass" ? (
          <>
            <LinearGradient
              pointerEvents="none"
              colors={posterDark ? GLASS_DOME_DARK : GLASS_DOME_LIGHT}
              locations={GLASS_LOCATIONS}
              start={TOP_CENTER}
              end={BOTTOM_CENTER}
              style={{
                position: "absolute",
                top: 0.5,
                left: 1,
                right: 1,
                height: "48%",
                borderTopLeftRadius: 5,
                borderTopRightRadius: 5,
                borderBottomLeftRadius: 7,
                borderBottomRightRadius: 7,
              }}
            />
            <LinearGradient
              pointerEvents="none"
              colors={posterDark ? GLASS_BOUNCE_DARK : GLASS_BOUNCE_LIGHT}
              start={TOP_CENTER}
              end={BOTTOM_CENTER}
              style={{
                position: "absolute",
                bottom: 0.5,
                left: 2,
                right: 2,
                height: "24%",
                borderBottomLeftRadius: 5,
                borderBottomRightRadius: 5,
              }}
            />
          </>
        ) : cardStyle === "prism" ? (
          <LinearGradient
            pointerEvents="none"
            colors={posterDark ? PRISM_SHEEN_DARK : PRISM_SHEEN_LIGHT}
            start={START_TL}
            end={PRISM_END}
            style={StyleSheet.absoluteFill}
          />
        ) : null}

        <View
          pointerEvents="none"
          style={[
            styles.miniLeftBar,
            {
              backgroundColor: isFlat ? "rgba(255,255,255,0.74)" : accent,
              opacity: showAccentBar ? 1 : 0,
            },
          ]}
        />

        <View style={styles.miniTileLines}>
          <View
            style={[
              styles.miniLineTitle,
              { backgroundColor: linePrimary },
            ]}
          />
          <View
            style={[
              styles.miniLineSub,
              { backgroundColor: lineSecondary },
            ]}
          />
        </View>
      </View>
    );
  };

  return (
    <LinearGradient
      colors={[backdropColors[0], backdropColors[1], backdropColors[2]]}
      start={START_TL}
      end={END_BR}
      style={[
        styles.miniStage,
        {
          borderColor: rgba(posterDark ? "#FFFFFF" : "#0F172A", 0.08),
        },
      ]}
    >
      <View style={styles.miniGrid}>
        <View style={styles.miniCol}>
          {renderTile(colorA, 32)}
          {renderTile(colorD, 22)}
        </View>
        <View style={styles.miniCol}>
          {renderTile(colorC, 22)}
          {renderTile(colorB, 32)}
        </View>
      </View>
    </LinearGradient>
  );
});

export const WallpaperStyleGroups = React.memo(function WallpaperStyleGroups({
  styleState,
  onPatchStyle,
  onSyncAppTheme,
  onPickImage,
  hideCourseFields = false,
  cardStyleHeader = "课程卡片样式",
}: WallpaperStyleGroupsProps) {
  const { colorScheme } = usePrismTheme();
  const blockBg = usePrismNestedFill("block");

  const sectionLabelSize = useScaledFont(13);
  const chipSize = useScaledFont(12);
  const hintSize = useScaledFont(12);

  const topBgMode: TopBgModeKey =
    styleState.bgMode === "solid"
      ? "solid"
      : styleState.bgMode === "image"
        ? "image"
        : "gradient";

  const gradientEffect: GradientEffectKey =
    styleState.bgMode === "gradient" ? "gradient" : "aurora";

  const closestDimKey = BG_DIM_LEVELS.reduce((best, item) =>
    Math.abs(styleState.bgImageDim - item.key) <
    Math.abs(styleState.bgImageDim - best.key)
      ? item
      : best,
  ).key;

  return (
    <View style={styles.root}>
      {/* 明暗外观 */}
      <PrismListGroup
        header="明暗外观"
        headerTrailing={
          <PrismButton
            label="同步当前主题"
            icon="sparkles-outline"
            variant="text"
            size="compact"
            onPress={onSyncAppTheme}
          />
        }
      >
        <View style={styles.groupBlock}>
          <PrismSegmentedControl
            options={POSTER_APPEARANCE_OPTIONS}
            value={styleState.posterDark ? "dark" : "light"}
            onChange={(next) => {
              selectHaptic();
              onPatchStyle({ posterDark: next === "dark" });
            }}
          />
        </View>
      </PrismListGroup>

      {/* 背景风格 */}
      <PrismListGroup header="背景风格">
        <View style={styles.groupBlock}>
          <PrismSegmentedControl
            options={TOP_BG_MODES}
            value={topBgMode}
            onChange={(next) => {
              selectHaptic();
              if (next === "image") {
                if (!styleState.bgImageUri) {
                  onPickImage();
                } else {
                  onPatchStyle({ bgMode: "image" });
                }
              } else if (next === "solid") {
                onPatchStyle({ bgMode: "solid" });
              } else {
                onPatchStyle({
                  bgMode:
                    styleState.bgMode === "gradient" ? "gradient" : "aurora",
                });
              }
            }}
          />
        </View>

        {topBgMode === "gradient" || topBgMode === "solid" ? (
          <View style={styles.groupBlock}>
            <Text
              style={{
                marginBottom: 8,
                fontSize: sectionLabelSize,
                fontWeight: "600",
                color: colorScheme.onSurfaceVariant,
              }}
            >
              {topBgMode === "gradient" ? "色调选择" : "底色色调"}
            </Text>
            <View style={styles.tintGrid}>
              {TINT_ORDER.map((key) => {
                const preset = BACKGROUND_PRESETS[key];
                const on = styleState.posterTint === key;
                return (
                  <PrismCard
                    key={key}
                    radius={AppCorner.sm}
                    padding={9}
                    isSelected={on}
                    fillsSelection
                    fill={on ? undefined : blockBg}
                    haptic
                    onPress={() => onPatchStyle({ posterTint: key })}
                    style={styles.tintItem}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                  >
                    <View style={styles.tintInner}>
                      <View
                        style={[
                          styles.tintDot,
                          {
                            backgroundColor: `rgb(${preset.glowRgb[0]})`,
                            borderWidth: on ? 1.5 : 0,
                            borderColor: on ? "#FFFFFF" : "transparent",
                          },
                        ]}
                      />
                      <Text
                        numberOfLines={1}
                        style={{
                          marginLeft: 6,
                          flex: 1,
                          fontSize: Math.max(11, chipSize - 0.5),
                          fontWeight: "600",
                          color: on
                            ? colorScheme.onPrimary
                            : colorScheme.onSurface,
                        }}
                      >
                        {preset.label}
                      </Text>
                    </View>
                  </PrismCard>
                );
              })}
            </View>

            {topBgMode === "gradient" ? (
              <>
                <Text
                  style={{
                    marginTop: 14,
                    marginBottom: 8,
                    fontSize: sectionLabelSize,
                    fontWeight: "600",
                    color: colorScheme.onSurfaceVariant,
                  }}
                >
                  背景光效
                </Text>
                <PrismSegmentedControl
                  options={GRADIENT_EFFECTS}
                  value={gradientEffect}
                  onChange={(next) => {
                    selectHaptic();
                    onPatchStyle({ bgMode: next });
                  }}
                />
              </>
            ) : null}
          </View>
        ) : null}

        {topBgMode === "image" ? (
          <View style={styles.groupBlock}>
            <View style={styles.wallpaperRow}>
              <View
                style={[styles.wallpaperThumb, { backgroundColor: blockBg }]}
              >
                {styleState.bgImageUri ? (
                  <Image
                    source={{ uri: styleState.bgImageUri }}
                    style={StyleSheet.absoluteFill}
                    resizeMode="cover"
                  />
                ) : (
                  <Ionicons
                    name="image-outline"
                    size={22}
                    color={colorScheme.onSurfaceVariant}
                  />
                )}
              </View>
              <View style={styles.wallpaperActions}>
                <PrismButton
                  label={styleState.bgImageUri ? "更换背景图" : "上传背景图"}
                  icon="image-outline"
                  size="section"
                  fullWidth
                  onPress={onPickImage}
                />
                {styleState.bgImageUri ? (
                  <PrismButton
                    label="移除背景图"
                    variant="tonal"
                    size="section"
                    fullWidth
                    onPress={() => {
                      selectHaptic();
                      onPatchStyle({ bgImageUri: null, bgMode: "aurora" });
                    }}
                  />
                ) : null}
              </View>
            </View>

            {styleState.bgImageUri ? (
              <View style={{ marginTop: 12 }}>
                <Text
                  style={{
                    marginBottom: 8,
                    fontSize: hintSize,
                    fontWeight: "600",
                    color: colorScheme.onSurfaceVariant,
                  }}
                >
                  壁纸遮罩浓度（提升课表文字清晰度）
                </Text>
                <PrismSegmentedControl
                  size="sm"
                  options={BG_DIM_LEVELS}
                  value={closestDimKey}
                  onChange={(dim) => {
                    selectHaptic();
                    onPatchStyle({ bgImageDim: dim });
                  }}
                />
              </View>
            ) : null}
          </View>
        ) : null}
      </PrismListGroup>

      {/* 卡片样式 */}
      <PrismListGroup header={cardStyleHeader}>
        <View style={styles.groupBlock}>
          <View style={styles.cardStyleGrid}>
            {CARD_STYLE_PRESETS.map((item) => {
              const selected = styleState.cardStyle === item.key;
              return (
                <Pressable
                  key={item.key}
                  onPress={() => {
                    selectHaptic();
                    onPatchStyle({ cardStyle: item.key });
                  }}
                  accessibilityRole="radio"
                  accessibilityLabel={`${item.label}，${item.hint}`}
                  accessibilityState={{ checked: selected }}
                  style={styles.cardStyleItem}
                >
                  <View
                    style={[
                      styles.cardStyleFrame,
                      {
                        borderColor: selected
                          ? colorScheme.primary
                          : "transparent",
                      },
                    ]}
                  >
                    <CardStylePreview
                      cardStyle={item.key}
                      posterDark={styleState.posterDark}
                      posterTint={styleState.posterTint}
                      showAccentBar={styleState.showAccentBar}
                    />
                    {selected ? (
                      <SelectionBadge
                        size={18}
                        style={styles.cardStyleBadge}
                      />
                    ) : null}
                  </View>
                  <Text
                    numberOfLines={1}
                    style={{
                      marginTop: 6,
                      textAlign: "center",
                      fontSize: chipSize,
                      fontWeight: "600",
                      color: selected
                        ? colorScheme.primary
                        : colorScheme.onSurface,
                    }}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        <PrismRow
          title="左侧色条"
          haptic={false}
          onPress={() => {
            selectHaptic();
            onPatchStyle({ showAccentBar: !styleState.showAccentBar });
          }}
          trailing={
            <PrismSwitch
              value={styleState.showAccentBar}
              accessibilityLabel="左侧色条"
              onValueChange={(next) => onPatchStyle({ showAccentBar: next })}
            />
          }
        />
      </PrismListGroup>

      {/* 显示信息 */}
      {!hideCourseFields ? (
        <PrismListGroup header="显示信息">
        <PrismRow
          title="显示上课教室"
          subtitle="在课程格内标注教室位置"
          haptic={false}
          onPress={() => {
            selectHaptic();
            onPatchStyle({ showClassroom: !styleState.showClassroom });
          }}
          trailing={
            <PrismSwitch
              value={styleState.showClassroom}
              accessibilityLabel="显示上课教室"
              onValueChange={(next) => onPatchStyle({ showClassroom: next })}
            />
          }
        />
        <PrismRow
          title="显示任课教师"
          subtitle="空间充裕时显示任课教师姓名"
          haptic={false}
          onPress={() => {
            selectHaptic();
            onPatchStyle({ showTeacher: !styleState.showTeacher });
          }}
          trailing={
            <PrismSwitch
              value={styleState.showTeacher}
              accessibilityLabel="显示任课教师"
              onValueChange={(next) => onPatchStyle({ showTeacher: next })}
            />
          }
        />
        <PrismRow
          title="显示节次时间"
          subtitle="左侧节次栏附带每节课起始时间"
          haptic={false}
          onPress={() => {
            selectHaptic();
            onPatchStyle({ showPeriodTime: !styleState.showPeriodTime });
          }}
          trailing={
            <PrismSwitch
              value={styleState.showPeriodTime}
              accessibilityLabel="显示节次时间"
              onValueChange={(next) => onPatchStyle({ showPeriodTime: next })}
            />
          }
        />
      </PrismListGroup>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  root: {
    gap: 14,
  },
  groupBlock: {
    padding: 16,
  },
  tintGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 8,
  },
  tintItem: {
    width: "31.5%",
  },
  tintInner: {
    flexDirection: "row",
    alignItems: "center",
  },
  tintDot: {
    width: 12,
    height: 12,
    borderRadius: AppCorner.full,
  },
  wallpaperRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  wallpaperThumb: {
    width: 68,
    height: 100,
    borderRadius: AppCorner.md,
    borderCurve: "continuous",
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  wallpaperActions: {
    flex: 1,
    gap: 8,
  },
  cardStyleGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 10,
  },
  cardStyleItem: {
    width: "48%",
  },
  cardStyleFrame: {
    position: "relative",
    borderRadius: 18,
    borderWidth: 2,
    padding: 2,
  },
  cardStyleBadge: {
    position: "absolute",
    top: 7,
    right: 7,
  },
  miniStage: {
    height: 76,
    borderRadius: 14,
    borderCurve: "continuous",
    borderWidth: 1,
    padding: 7,
    justifyContent: "center",
  },
  miniGrid: {
    flexDirection: "row",
    gap: 5,
  },
  miniCol: {
    flex: 1,
    gap: 4,
  },
  miniCourseTile: {
    borderRadius: 6,
    borderCurve: "continuous",
    flexDirection: "row",
    overflow: "hidden",
    alignItems: "center",
    paddingRight: 5,
    gap: 3,
  },
  miniLeftBar: {
    position: "absolute",
    left: 2,
    top: 3,
    bottom: 3,
    width: 2.5,
    borderRadius: 1.25,
  },
  miniTileLines: {
    flex: 1,
    gap: 3,
  },
  miniLineTitle: {
    height: 4,
    width: "76%",
    borderRadius: 2,
  },
  miniLineSub: {
    height: 3,
    width: "52%",
    borderRadius: 1.5,
  },
});
