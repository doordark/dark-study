import Ionicons from "@expo/vector-icons/Ionicons";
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
import type { WallpaperCardStyle } from "@/utils/scheduleWallpaperExport";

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
  { key: "frosted", label: "柔雾半透", hint: "轻透磨砂与细边框" },
  { key: "solid", label: "扁平实色", hint: "饱满色块对比鲜明" },
  { key: "bar", label: "左侧色条", hint: "极简底色与竖向强调条" },
];

function CardStylePreview({
  cardStyle,
  posterDark,
  posterTint,
}: {
  cardStyle: WallpaperCardStyle;
  posterDark: boolean;
  posterTint: BackgroundTint;
}) {
  const preset = BACKGROUND_PRESETS[posterTint];
  const backdropColor = posterDark ? preset.dark[0] : preset.light[0];
  const colorA = coursePalette.sky.solid;
  const colorB = coursePalette.emerald.solid;

  const renderTile = (accent: string, height: number) => {
    const bg =
      cardStyle === "solid"
        ? accent
        : cardStyle === "bar"
          ? rgba(accent, posterDark ? 0.2 : 0.14)
          : rgba(accent, posterDark ? 0.28 : 0.2);
    const borderColor =
      cardStyle === "solid"
        ? "transparent"
        : rgba(accent, posterDark ? 0.45 : 0.35);
    const linePrimary =
      cardStyle === "solid"
        ? "rgba(255,255,255,0.92)"
        : posterDark
          ? "rgba(241,245,249,0.88)"
          : "rgba(15,23,42,0.82)";
    const lineSecondary =
      cardStyle === "solid"
        ? "rgba(255,255,255,0.68)"
        : posterDark
          ? "rgba(226,232,240,0.52)"
          : "rgba(51,65,85,0.5)";

    return (
      <View
        style={[
          styles.miniCourseTile,
          {
            height,
            backgroundColor: bg,
            borderColor,
            borderWidth: cardStyle === "frosted" ? 1 : 0.75,
          },
        ]}
      >
        {cardStyle === "bar" ? (
          <View style={[styles.miniLeftBar, { backgroundColor: accent }]} />
        ) : null}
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
    <View
      style={[
        styles.miniStage,
        {
          backgroundColor: backdropColor,
          borderColor: rgba(posterDark ? "#FFFFFF" : "#0F172A", 0.08),
        },
      ]}
    >
      <View style={styles.miniCol}>
        {renderTile(colorA, 28)}
        {renderTile(colorB, 20)}
      </View>
    </View>
  );
}

export function WallpaperStyleGroups({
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
      </PrismListGroup>

      {/* 显示信息 */}
      {!hideCourseFields ? (
        <PrismListGroup header="显示信息">
        <PrismRow
          title="显示上课教室"
          subtitle="在课程格内标注教室位置"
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
}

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
    justifyContent: "space-between",
    gap: 8,
  },
  cardStyleItem: {
    width: "31.5%",
  },
  cardStyleFrame: {
    position: "relative",
    borderRadius: 18,
    borderWidth: 2,
    padding: 2,
  },
  cardStyleBadge: {
    position: "absolute",
    top: 6,
    right: 6,
  },
  miniStage: {
    height: 68,
    borderRadius: 14,
    borderCurve: "continuous",
    borderWidth: 1,
    padding: 6,
    justifyContent: "center",
  },
  miniCol: {
    gap: 4,
  },
  miniCourseTile: {
    borderRadius: 6,
    borderCurve: "continuous",
    flexDirection: "row",
    overflow: "hidden",
    alignItems: "center",
    paddingHorizontal: 5,
    gap: 4,
  },
  miniLeftBar: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: 3.5,
  },
  miniTileLines: {
    flex: 1,
    gap: 3,
    paddingLeft: 2,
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
