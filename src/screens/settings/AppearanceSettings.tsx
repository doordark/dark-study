import Ionicons from "@expo/vector-icons/Ionicons";
import React, { useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import Animated from "react-native-reanimated";

import { ColorPickerSheet } from "@/components/ColorPickerSheet";
import { GlassMaterialPreview } from "@/components/GlassMaterialPreview";
import { PrismColorSwatch } from "@/components/prism/PrismColorSwatch";
import {
  prismAlert,
  PrismButton,
  PrismCard,
  PrismListGroup,
  PrismSegmentedControl,
  PrismSwitch,
  SelectionBadge,
  ThemeLivePreview,
  usePrismNestedFill,
} from "@/components/prism";
import {
  BACKGROUND_PRESETS,
  type BackgroundMode,
  type BackgroundEffect,
  type BackgroundTint,
} from "@/constants/backgrounds";
import { pickImageForBackground } from "@/services/fileImport";
import { useSettings, type CardMaterial } from "@/store/useSettings";
import {
  normalizeHexColor,
  rgba,
  type ColorStyle,
} from "@/theme/hct";
import {
  runThemeCrossFade,
  usePrismTheme,
  useScaledFont,
} from "@/theme/PrismThemeProvider";
import {
  AppCorner,
  DEFAULT_PRIMARY_COLORS,
  MAX_TEXT_SCALE,
  MIN_TEXT_SCALE,
  type LiquidGlassMode,
  type TabAnimationMode,
} from "@/theme/prismTokens";
import { selectHaptic } from "@/utils/haptics";

import { useCardEnter } from "./SettingsShared";

const APPEARANCES = [
  { key: "system", label: "跟随系统", icon: "phone-portrait-outline" },
  { key: "light", label: "浅色", icon: "sunny-outline" },
  { key: "dark", label: "深色", icon: "moon-outline" },
] as const;

const COLOR_STYLES: readonly {
  key: ColorStyle;
  label: string;
  hint: string;
}[] = [
  { key: "vivid", label: "鲜艳", hint: "高饱和强调" },
  { key: "tinted", label: "淡彩", hint: "表面微染" },
  { key: "soft", label: "柔和", hint: "低彩护眼" },
  { key: "monochrome", label: "单色", hint: "极简灰阶" },
];

const NAV_BAR_OPTIONS = [
  { key: "floating", label: "悬浮胶囊" },
  { key: "docked", label: "贴底栏" },
] as const;

const TAB_ANIMATIONS: readonly { key: TabAnimationMode; label: string }[] = [
  { key: "slide", label: "滑动" },
  { key: "fade", label: "淡入" },
];

const LIQUID_GLASS_MODES: readonly {
  key: LiquidGlassMode;
  label: string;
  subtitle: string;
}[] = [
  { key: "ultra", label: "极致", subtitle: "满血玻璃" },
  { key: "standard", label: "标准", subtitle: "均衡清晰" },
  { key: "none", label: "扁平", subtitle: "纯色省电" },
];

const TEXT_SCALE_PRESETS = [
  { key: 0.85, label: "0.85x" },
  { key: 1.0, label: "标准 1.0x" },
  { key: 1.15, label: "1.15x" },
  { key: 1.3, label: "1.3x" },
] as const;

const EXTRA_COLOR_SUGGESTIONS = [
  "#5856D6",
  "#00C7BE",
  "#AF52DE",
  "#FF6B6B",
  "#10B981",
  "#3B82F6",
] as const;

const MATERIALS = [
  { key: "prism", label: "玻璃", hint: "随主题切换标准 / 极致玻璃" },
  { key: "glass", label: "气泡", hint: "水滴折射与镜面反光" },
  { key: "frosted", label: "柔雾", hint: "奶润柔光磨砂质感" },
  { key: "flat", label: "扁平", hint: "纯色简洁清晰" },
] as const;

const MATERIAL_LABELS: Record<CardMaterial, string> = {
  prism: "玻璃",
  glass: "气泡",
  frosted: "柔雾",
  flat: "扁平",
};

const BG_TINTS = Object.entries(BACKGROUND_PRESETS) as [
  BackgroundTint,
  (typeof BACKGROUND_PRESETS)[BackgroundTint],
][];

const BG_MODES: { key: BackgroundMode; label: string }[] = [
  { key: "gradient", label: "灵动光效" },
  { key: "solid", label: "纯净纯色" },
  { key: "image", label: "自选背景" },
];

const BG_EFFECTS: { key: BackgroundEffect; label: string; subtitle: string }[] =
  [
    { key: "aurora", label: "极光柔光", subtitle: "柔和径向光场" },
    { key: "plain", label: "纯净渐变", subtitle: "安静极简底色" },
  ];

const BG_DIM_LEVELS = [
  { key: 0, label: "原图" },
  { key: 0.18, label: "轻柔" },
  { key: 0.35, label: "适中" },
  { key: 0.52, label: "深邃" },
] as const;

export function AppearanceSettings() {
  const enter0 = useCardEnter(0);
  const enter1 = useCardEnter(40);
  const enter2 = useCardEnter(80);
  const enter3 = useCardEnter(120);

  const { colorScheme, backgroundMode } = usePrismTheme();
  const blockBg = usePrismNestedFill("block");

  const appearance = useSettings((s) => s.appearance);
  const setAppearance = useSettings((s) => s.setAppearance);
  const primaryColor = useSettings((s) => s.primaryColor);
  const setPrimaryColor = useSettings((s) => s.setPrimaryColor);
  const customColors = useSettings((s) => s.customColors);
  const addCustomColor = useSettings((s) => s.addCustomColor);
  const removeCustomColor = useSettings((s) => s.removeCustomColor);
  const resetThemeColors = useSettings((s) => s.resetThemeColors);
  const colorStyle = useSettings((s) => s.colorStyle);
  const setColorStyle = useSettings((s) => s.setColorStyle);
  const floatingNavBar = useSettings((s) => s.floatingNavBar);
  const setFloatingNavBar = useSettings((s) => s.setFloatingNavBar);
  const tabAnimation = useSettings((s) => s.tabAnimation);
  const setTabAnimation = useSettings((s) => s.setTabAnimation);
  const hapticsEnabled = useSettings((s) => s.hapticsEnabled);
  const setHapticsEnabled = useSettings((s) => s.setHapticsEnabled);
  const liquidGlassMode = useSettings((s) => s.liquidGlassMode);
  const setLiquidGlassMode = useSettings((s) => s.setLiquidGlassMode);
  const minimalMode = useSettings((s) => s.minimalMode);
  const setMinimalMode = useSettings((s) => s.setMinimalMode);
  const textScale = useSettings((s) => s.textScale);
  const setTextScale = useSettings((s) => s.setTextScale);

  const material = useSettings((s) => s.material);
  const setMaterial = useSettings((s) => s.setMaterial);
  const showCourseAccentBar = useSettings((s) => s.showCourseAccentBar);
  const setShowCourseAccentBar = useSettings((s) => s.setShowCourseAccentBar);
  const setBackgroundMode = useSettings((s) => s.setBackgroundMode);
  const backgroundImage = useSettings((s) => s.backgroundImage);
  const setBackgroundImage = useSettings((s) => s.setBackgroundImage);
  const backgroundDim = useSettings((s) => s.backgroundDim);
  const setBackgroundDim = useSettings((s) => s.setBackgroundDim);
  const backgroundTint = useSettings((s) => s.backgroundTint);
  const setBackgroundTint = useSettings((s) => s.setBackgroundTint);
  const backgroundEffect = useSettings((s) => s.backgroundEffect);
  const setBackgroundEffect = useSettings((s) => s.setBackgroundEffect);

  const [editingColors, setEditingColors] = useState(false);
  const [addColorOpen, setAddColorOpen] = useState(false);

  const sectionLabelSize = useScaledFont(13);
  const bodySize = useScaledFont(14);
  const hintSize = useScaledFont(12);
  const chipSize = useScaledFont(12);

  const palette =
    customColors.length > 0 ? customColors : [...DEFAULT_PRIMARY_COLORS];
  const normalizedSelected = normalizeHexColor(primaryColor) ?? primaryColor;
  const scaleProgress =
    (textScale - MIN_TEXT_SCALE) / (MAX_TEXT_SCALE - MIN_TEXT_SCALE);

  const closestScalePreset = TEXT_SCALE_PRESETS.reduce((best, item) =>
    Math.abs(textScale - item.key) < Math.abs(textScale - best.key)
      ? item
      : best,
  ).key;
  const activeScalePreset =
    Math.abs(textScale - closestScalePreset) < 0.025 ? closestScalePreset : -1;

  const closestDimKey = BG_DIM_LEVELS.reduce((best, item) =>
    Math.abs(backgroundDim - item.key) < Math.abs(backgroundDim - best.key)
      ? item
      : best,
  ).key;

  const handleRemoveColor = (hex: string) => {
    if (palette.length <= 1) {
      prismAlert("至少保留一个主题色");
      return;
    }
    runThemeCrossFade(() => removeCustomColor(hex));
  };

  return (
    <View style={styles.root}>
      {/* FlClash 同款顶置可交互迷你手机预览 */}
      <Animated.View entering={enter0}>
        <ThemeLivePreview />
      </Animated.View>

      {/* 明暗外观 */}
      <Animated.View entering={enter0}>
        <PrismListGroup header="明暗外观" atTop>
          <View style={styles.groupBlock}>
            <PrismSegmentedControl
              options={APPEARANCES}
              value={appearance}
              onChange={(next) => runThemeCrossFade(() => setAppearance(next))}
            />
          </View>
        </PrismListGroup>
      </Animated.View>

      {/* 主题色板 */}
      <Animated.View entering={enter1}>
        <PrismListGroup
          header="主题色板"
          headerTrailing={
            <View style={styles.headerActions}>
              <PrismButton
                label={editingColors ? "完成" : "管理"}
                variant="text"
                size="compact"
                onPress={() => setEditingColors((v) => !v)}
              />
              <PrismButton
                label="重置"
                variant="text"
                size="compact"
                onPress={() => {
                  runThemeCrossFade(() => {
                    resetThemeColors();
                    setEditingColors(false);
                  });
                }}
              />
            </View>
          }
        >
          <View style={styles.groupBlock}>
            <Text
              style={{
                marginBottom: 10,
                fontSize: sectionLabelSize,
                fontWeight: "600",
                color: colorScheme.onSurfaceVariant,
              }}
            >
              主题色（长按或点「管理」可移除）
            </Text>

            <View style={styles.swatchGrid}>
              {palette.map((hex) => {
                const isSelected =
                  normalizeHexColor(hex) === normalizedSelected;
                return (
                  <PrismColorSwatch
                    key={hex}
                    hex={hex}
                    selected={isSelected}
                    label={`主题色 ${hex}`}
                    hideCheck={editingColors}
                    removeBadge={editingColors && palette.length > 1
                      ? { background: colorScheme.destructive, foreground: colorScheme.onError }
                      : undefined}
                    onPress={() => {
                      if (editingColors) {
                        handleRemoveColor(hex);
                      } else if (!isSelected) {
                        runThemeCrossFade(() => setPrimaryColor(hex));
                      }
                    }}
                    onLongPress={() => handleRemoveColor(hex)}
                  />
                );
              })}

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="添加自定义主题色"
                onPress={() => setAddColorOpen(true)}
                style={styles.swatchHitArea}
              >
                <View
                  style={[
                    styles.swatchAdd,
                    {
                      backgroundColor: blockBg,
                      borderColor: rgba(colorScheme.onSurface, 0.16),
                    },
                  ]}
                >
                  <Ionicons
                    name="add"
                    size={18}
                    color={colorScheme.onSurfaceVariant}
                  />
                </View>
              </Pressable>
            </View>
          </View>
        </PrismListGroup>
      </Animated.View>

      <Animated.View entering={enter2}>
        <PrismListGroup header="背景风格">
          <View style={styles.groupBlock}>
            <PrismSegmentedControl
              options={BG_MODES}
              value={backgroundMode}
              onChange={(next) =>
                runThemeCrossFade(() => setBackgroundMode(next))
              }
            />
          </View>

          {backgroundMode === "gradient" ? (
            <View style={styles.groupBlock}>
              <Text
                style={{
                  marginBottom: 8,
                  fontSize: sectionLabelSize,
                  fontWeight: "600",
                  color: colorScheme.onSurfaceVariant,
                }}
              >
                色调选择
              </Text>
              <View style={styles.tintGrid}>
                {BG_TINTS.map(([key, preset]) => {
                  const on = backgroundTint === key;
                  return (
                    <PrismCard
                      key={key}
                      radius={AppCorner.sm}
                      padding={9}
                      isSelected={on}
                      fillsSelection
                      fill={on ? undefined : blockBg}
                      haptic
                      onPress={() =>
                        runThemeCrossFade(() => setBackgroundTint(key))
                      }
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
                options={BG_EFFECTS}
                value={backgroundEffect}
                onChange={setBackgroundEffect}
              />
            </View>
          ) : null}

          {backgroundMode === "solid" ? (
            <View style={styles.groupBlock}>
              <Text
                style={{
                  marginBottom: 8,
                  fontSize: sectionLabelSize,
                  fontWeight: "600",
                  color: colorScheme.onSurfaceVariant,
                }}
              >
                配色风格
              </Text>
              <View style={styles.styleGrid}>
                {COLOR_STYLES.map((opt) => {
                  const on = colorStyle === opt.key;
                  return (
                    <PrismCard
                      key={opt.key}
                      radius={AppCorner.md}
                      padding={10}
                      isSelected={on}
                      fillsSelection
                      fill={on ? undefined : blockBg}
                      haptic
                      onPress={() => {
                        if (!on)
                          runThemeCrossFade(() => setColorStyle(opt.key));
                      }}
                      style={styles.halfCard}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: on }}
                    >
                      <View style={styles.styleCardRow}>
                        <View style={styles.styleCardText}>
                          <Text
                            style={{
                              fontSize: bodySize,
                              fontWeight: "700",
                              color: on
                                ? colorScheme.onPrimary
                                : colorScheme.onSurface,
                            }}
                          >
                            {opt.label}
                          </Text>
                          <Text
                            style={{
                              marginTop: 2,
                              fontSize: hintSize,
                              color: on
                                ? rgba(colorScheme.onPrimary, 0.84)
                                : colorScheme.onSurfaceVariant,
                            }}
                          >
                            {opt.hint}
                          </Text>
                        </View>
                        {on ? (
                          <Ionicons
                            name="checkmark-circle"
                            size={18}
                            color={colorScheme.onPrimary}
                          />
                        ) : null}
                      </View>
                    </PrismCard>
                  );
                })}
              </View>
              <Text
                style={{
                  marginTop: 8,
                  fontSize: hintSize,
                  color: colorScheme.onSurfaceVariant,
                }}
              >
                根据主题色与明暗外观生成页面和卡片的底色。
              </Text>
            </View>
          ) : null}

          {backgroundMode === "image" ? (
            <View style={styles.groupBlock}>
              <View style={styles.wallpaperRow}>
                <View
                  style={[styles.wallpaperThumb, { backgroundColor: blockBg }]}
                >
                  {backgroundImage ? (
                    <Image
                      source={{ uri: backgroundImage }}
                      style={StyleSheet.absoluteFill}
                      resizeMode="cover"
                    />
                  ) : (
                    <Ionicons
                      name="image-outline"
                      size={20}
                      color={colorScheme.onSurfaceVariant}
                    />
                  )}
                </View>
                <View style={styles.wallpaperActions}>
                  <PrismButton
                    label={backgroundImage ? "更换背景图" : "选择背景图"}
                    size="section"
                    fullWidth
                    onPress={async () => {
                      try {
                        const img = await pickImageForBackground();
                        if (!img) return;
                        const { persistPickedWallpaper } = await import("@/services/backupMedia");
                        const uri = await persistPickedWallpaper(img.uri);
                        runThemeCrossFade(() => setBackgroundImage(uri));
                      } catch {
                        prismAlert("无法设置背景图", "请检查相册权限、图片格式和剩余存储空间后重试。");
                      }
                    }}
                  />
                  {backgroundImage ? (
                    <PrismButton
                      label="移除背景图"
                      variant="tonal"
                      size="section"
                      fullWidth
                      onPress={() =>
                        runThemeCrossFade(() => setBackgroundImage(null))
                      }
                    />
                  ) : null}
                </View>
              </View>

              {backgroundImage ? (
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
                    onChange={setBackgroundDim}
                  />
                </View>
              ) : null}
            </View>
          ) : null}
        </PrismListGroup>
      </Animated.View>

      {/* 课程卡片材质 */}
      <Animated.View entering={enter2}>
        <PrismListGroup
          header="课程卡片样式"
          footer={`当前课程卡片为「${MATERIAL_LABELS[material] ?? "扁平"}」，作用于课表卡片与课表总览。「玻璃」会随全局玻璃档位切换，「扁平」在总览中显示为课程实色。`}
        >
          <View style={styles.groupBlock}>
            <View className="flex-row flex-wrap justify-between gap-y-3">
              {MATERIALS.map((m) => {
                const selected = material === m.key;
                return (
                  <Pressable
                    key={m.key}
                    onPress={() => setMaterial(m.key)}
                    accessibilityRole="radio"
                    accessibilityLabel={`${m.label}，${m.hint}`}
                    accessibilityState={{ checked: selected }}
                    style={{ width: "48%" }}
                  >
                    <View
                      style={[
                        styles.materialFrame,
                        {
                          borderColor: selected
                            ? colorScheme.primary
                            : "transparent",
                        },
                      ]}
                    >
                      <GlassMaterialPreview material={m.key} />
                      {selected ? (
                        <SelectionBadge
                          size={20}
                          style={styles.materialBadge}
                        />
                      ) : null}
                    </View>
                    <Text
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
                      {m.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={[styles.groupBlock, styles.switchBlock]}>
            <View style={styles.rowBetween}>
              <Text
                style={{
                  fontSize: bodySize,
                  fontWeight: "600",
                  color: colorScheme.onSurface,
                }}
              >
                左侧色条
              </Text>
              <PrismSwitch
                accessibilityLabel="左侧色条"
                value={showCourseAccentBar}
                onValueChange={setShowCourseAccentBar}
              />
            </View>
          </View>
        </PrismListGroup>
      </Animated.View>

      {/* 导航、动效、液态玻璃与字号 */}
      <Animated.View entering={enter3}>
        <PrismListGroup header="导航、动效与字体">
          <View style={styles.groupBlock}>
            <View style={styles.rowBetween}>
              <View style={styles.flexItem}>
                <Text
                  style={{
                    fontSize: bodySize,
                    fontWeight: "600",
                    color: colorScheme.onSurface,
                  }}
                >
                  导航栏样式
                </Text>
              </View>
            </View>
            <View style={{ marginTop: 10 }}>
              <PrismSegmentedControl
                options={NAV_BAR_OPTIONS}
                value={floatingNavBar ? "floating" : "docked"}
                onChange={(next) => setFloatingNavBar(next === "floating")}
              />
            </View>
          </View>

          <View style={styles.groupBlock}>
            <Text
              style={{
                marginBottom: 8,
                fontSize: bodySize,
                fontWeight: "600",
                color: colorScheme.onSurface,
              }}
            >
              页面切换动画
            </Text>
            <PrismSegmentedControl
              options={TAB_ANIMATIONS}
              value={tabAnimation}
              onChange={setTabAnimation}
            />
          </View>

          <View style={[styles.groupBlock, styles.switchBlock]}>
            <View style={styles.rowBetween}>
              <Text
                style={{
                  fontSize: bodySize,
                  fontWeight: "600",
                  color: colorScheme.onSurface,
                }}
              >
                触感反馈
              </Text>
              <PrismSwitch
                accessibilityLabel="触感反馈"
                value={hapticsEnabled}
                haptic={false}
                onValueChange={(next) => {
                  setHapticsEnabled(next);
                  if (next) selectHaptic();
                }}
              />
            </View>
          </View>

          <View style={[styles.groupBlock, styles.switchBlock]}>
            <View style={styles.rowBetween}>
              <View style={styles.flexItem}>
                <Text
                  style={{
                    fontSize: bodySize,
                    fontWeight: "600",
                    color: colorScheme.onSurface,
                  }}
                >
                  极简模式
                </Text>
                <Text
                  style={{
                    marginTop: 2,
                    fontSize: hintSize,
                    lineHeight: Math.round(hintSize * 1.35),
                    color: colorScheme.onSurfaceVariant,
                  }}
                >
                  隐藏卡片、顶栏与底栏胶囊的玻璃框体，呈现无边框通透质感。
                </Text>
              </View>
              <PrismSwitch
                accessibilityLabel="极简模式"
                value={minimalMode}
                onValueChange={(next) =>
                  runThemeCrossFade(() => setMinimalMode(next))
                }
              />
            </View>
          </View>

          <View style={styles.groupBlock}>
            <Text
              style={{
                marginBottom: 8,
                fontSize: bodySize,
                fontWeight: "600",
                color: colorScheme.onSurface,
              }}
            >
              液态玻璃渲染档位
            </Text>
            <PrismSegmentedControl
              options={LIQUID_GLASS_MODES}
              value={liquidGlassMode}
              onChange={(next) =>
                runThemeCrossFade(() => setLiquidGlassMode(next))
              }
            />
            <Text
              style={{
                marginTop: 8,
                fontSize: hintSize,
                lineHeight: Math.round(hintSize * 1.4),
                color: colorScheme.onSurfaceVariant,
              }}
            >
              同步控制玻璃模糊、界面微动效与桌宠粒子；系统的减少动态效果设置继续优先生效。
            </Text>
          </View>

          <View style={styles.groupBlock}>
            <View style={styles.rowBetween}>
              <Text
                style={{
                  fontSize: bodySize,
                  fontWeight: "600",
                  color: colorScheme.onSurface,
                }}
              >
                全局字体缩放
              </Text>
              <Text
                style={{
                  fontSize: bodySize,
                  fontWeight: "700",
                  color: colorScheme.primary,
                }}
              >
                {textScale.toFixed(2)}x ({Math.round(textScale * 100)}%)
              </Text>
            </View>

            <View style={[styles.stepperRow, { marginTop: 10 }]}>
              <PrismButton
                icon="remove"
                variant="tonal"
                size="compact"
                accessibilityLabel="缩小字体"
                disabled={textScale <= MIN_TEXT_SCALE + 0.001}
                onPress={() => setTextScale(textScale - 0.05)}
              />
              <View
                style={[
                  styles.scaleTrack,
                  { backgroundColor: rgba(colorScheme.primary, 0.16) },
                ]}
              >
                <View
                  style={[
                    styles.scaleFill,
                    {
                      backgroundColor: colorScheme.primary,
                      width: `${Math.max(4, Math.min(100, Math.round(scaleProgress * 100)))}%`,
                    },
                  ]}
                />
              </View>
              <PrismButton
                icon="add"
                variant="tonal"
                size="compact"
                accessibilityLabel="放大字体"
                disabled={textScale >= MAX_TEXT_SCALE - 0.001}
                onPress={() => setTextScale(textScale + 0.05)}
              />
            </View>

            <View style={{ marginTop: 10 }}>
              <PrismSegmentedControl
                size="sm"
                options={TEXT_SCALE_PRESETS}
                value={activeScalePreset}
                onChange={(next) => {
                  if (next > 0) setTextScale(next);
                }}
              />
            </View>
            <Text
              style={{
                marginTop: 8,
                fontSize: bodySize,
                color: colorScheme.onSurfaceVariant,
              }}
            >
              字号预览：今天有 3 节课，记得按时打卡。
            </Text>
          </View>
        </PrismListGroup>
      </Animated.View>

      <ColorPickerSheet
        visible={addColorOpen}
        title="添加自定义主题色"
        initialColor={normalizedSelected}
        suggestions={EXTRA_COLOR_SUGGESTIONS}
        applyLabel="添加并应用"
        onClose={() => setAddColorOpen(false)}
        onApply={(hex) => {
          setAddColorOpen(false);
          runThemeCrossFade(() => addCustomColor(hex));
        }}
      />
    </View>
  );
}

export default AppearanceSettings;

const styles = StyleSheet.create({
  root: {
    gap: 14,
  },
  groupBlock: {
    padding: 16,
  },
  switchBlock: {
    paddingVertical: 11,
    minHeight: 52,
    justifyContent: "center",
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  flexItem: {
    flex: 1,
  },
  swatchGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  swatchHitArea: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  swatchAdd: {
    width: 32,
    height: 32,
    borderRadius: AppCorner.full,
    borderWidth: 1,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
  },
  styleGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 8,
  },
  halfCard: {
    width: "48.5%",
  },
  styleCardRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  styleCardText: {
    flex: 1,
  },
  stepperRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  scaleTrack: {
    flex: 1,
    height: 8,
    borderRadius: AppCorner.full,
    overflow: "hidden",
  },
  scaleFill: {
    height: "100%",
    borderRadius: AppCorner.full,
  },
  materialFrame: {
    position: "relative",
    borderRadius: 20,
    borderWidth: 2,
    padding: 2,
  },
  materialBadge: {
    position: "absolute",
    top: 8,
    right: 8,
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
    width: 96,
    height: 64,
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
});
