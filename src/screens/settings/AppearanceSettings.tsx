import Ionicons from "@expo/vector-icons/Ionicons";
import { colorScheme as nativewindColorScheme } from "nativewind";
import React, { useState } from "react";
import {
  Alert,
  Image,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import Animated from "react-native-reanimated";

import { GlassMaterialPreview } from "@/components/GlassMaterialPreview";
import {
  PrismButton,
  PrismCard,
  PrismListGroup,
  PrismRow,
  PrismSheet,
  SelectionBadge,
  ThemeLivePreview,
} from "@/components/prism";
import {
  BACKGROUND_PRESETS,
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
import { usePrismTheme, useScaledFont } from "@/theme/PrismThemeProvider";
import {
  AppCorner,
  DEFAULT_PRIMARY_COLORS,
  MAX_TEXT_SCALE,
  MIN_TEXT_SCALE,
  resolveSurfaceColor,
  type LiquidGlassMode,
  type TabAnimationMode,
} from "@/theme/prismTokens";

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

const TAB_ANIMATIONS: readonly { key: TabAnimationMode; label: string }[] = [
  { key: "slide", label: "滑动" },
  { key: "fade", label: "淡入淡出" },
  { key: "none", label: "无动效" },
];

const LIQUID_GLASS_MODES: readonly {
  key: LiquidGlassMode;
  label: string;
  hint: string;
}[] = [
  { key: "ultra", label: "极致折射", hint: "双通道色散" },
  { key: "standard", label: "标准雾化", hint: "均衡清晰" },
  { key: "none", label: "关闭", hint: "纯色省电" },
];

const TEXT_SCALE_PRESETS = [0.85, 1.0, 1.15, 1.3] as const;

const EXTRA_COLOR_SUGGESTIONS = [
  "#5856D6",
  "#00C7BE",
  "#AF52DE",
  "#FF6B6B",
  "#10B981",
  "#3B82F6",
] as const;

const MATERIALS = [
  { key: "glass", label: "液态玻璃", hint: "通透折射与镜面反光" },
  { key: "frosted", label: "柔雾玻璃", hint: "奶润柔光磨砂质感" },
  { key: "clear", label: "清透", hint: "零模糊纯净透色" },
  { key: "flat", label: "扁平", hint: "简洁清晰" },
] as const;

const MATERIAL_LABELS: Record<CardMaterial, string> = {
  glass: "液态玻璃",
  frosted: "柔雾玻璃",
  clear: "清透",
  flat: "扁平",
};

const BG_TINTS = Object.entries(BACKGROUND_PRESETS) as [
  BackgroundTint,
  (typeof BACKGROUND_PRESETS)[BackgroundTint],
][];

const BG_EFFECTS: { key: BackgroundEffect; label: string; hint: string }[] = [
  { key: "aurora", label: "极光柔光", hint: "柔和径向光场" },
  { key: "plain", label: "纯净渐变", hint: "安静极简底色" },
];

const BG_DIM_LEVELS = [
  { value: 0, label: "原图" },
  { value: 0.18, label: "轻柔" },
  { value: 0.35, label: "适中" },
  { value: 0.52, label: "深邃" },
] as const;

export function AppearanceSettings() {
  const enter0 = useCardEnter(0);
  const enter1 = useCardEnter(40);
  const enter2 = useCardEnter(80);
  const enter3 = useCardEnter(120);

  const { colorScheme, isDark } = usePrismTheme();
  const blockBg = resolveSurfaceColor(colorScheme, "block");

  const appearance = useSettings((s) => s.appearance);
  const setAppearance = useSettings((s) => s.setAppearance);
  const pureBlack = useSettings((s) => s.pureBlack);
  const setPureBlack = useSettings((s) => s.setPureBlack);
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
  const liquidGlassMode = useSettings((s) => s.liquidGlassMode);
  const setLiquidGlassMode = useSettings((s) => s.setLiquidGlassMode);
  const textScale = useSettings((s) => s.textScale);
  const setTextScale = useSettings((s) => s.setTextScale);
  const useLegacyBackdrop = useSettings((s) => s.useLegacyBackdrop);
  const setUseLegacyBackdrop = useSettings((s) => s.setUseLegacyBackdrop);

  const material = useSettings((s) => s.material);
  const setMaterial = useSettings((s) => s.setMaterial);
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
  const [hexInput, setHexInput] = useState("#007AFF");
  const [hexError, setHexError] = useState("");

  const sectionLabelSize = useScaledFont(13);
  const bodySize = useScaledFont(14);
  const hintSize = useScaledFont(12);
  const chipSize = useScaledFont(12);

  const palette = customColors.length > 0 ? customColors : [...DEFAULT_PRIMARY_COLORS];
  const normalizedSelected = normalizeHexColor(primaryColor) ?? primaryColor;
  const parsedHexPreview = normalizeHexColor(hexInput);
  const scaleProgress =
    (textScale - MIN_TEXT_SCALE) / (MAX_TEXT_SCALE - MIN_TEXT_SCALE);

  const applyAppearance = (a: typeof appearance) => {
    setAppearance(a);
    nativewindColorScheme.set(a);
  };

  const handleSubmitHex = () => {
    const clean = normalizeHexColor(hexInput);
    if (!clean) {
      setHexError("请输入有效的十六进制颜色，例如 #34C759");
      return;
    }
    addCustomColor(clean);
    setHexError("");
    setAddColorOpen(false);
  };

  const handleRemoveColor = (hex: string) => {
    if (palette.length <= 1) {
      Alert.alert("至少保留一个主题色");
      return;
    }
    removeCustomColor(hex);
  };

  return (
    <View style={styles.root}>
      {/* FlClash 同款顶置可交互迷你手机预览 */}
      <Animated.View entering={enter0}>
        <ThemeLivePreview />
      </Animated.View>

      {/* 明暗外观与 OLED 纯黑 */}
      <Animated.View entering={enter0}>
        <PrismListGroup header="明暗外观" atTop>
          <View style={styles.groupBlock}>
            <View style={styles.rowGap}>
              {APPEARANCES.map((a) => {
                const on = appearance === a.key;
                return (
                  <PrismCard
                    key={a.key}
                    radius={AppCorner.md}
                    padding={12}
                    isSelected={on}
                    fillsSelection
                    fill={on ? undefined : blockBg}
                    haptic
                    onPress={() => applyAppearance(a.key)}
                    style={styles.flexItem}
                    contentStyle={styles.centerItem}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                  >
                    <Ionicons
                      name={a.icon}
                      size={19}
                      color={on ? colorScheme.onPrimary : colorScheme.onSurfaceVariant}
                    />
                    <Text
                      style={{
                        marginTop: 5,
                        fontSize: chipSize,
                        fontWeight: "600",
                        color: on
                          ? colorScheme.onPrimary
                          : colorScheme.onSurface,
                      }}
                    >
                      {a.label}
                    </Text>
                  </PrismCard>
                );
              })}
            </View>
          </View>
          <PrismRow
            title="纯黑模式（OLED）"
            subtitle="深色模式下以纯黑替代深灰表面，提升对比度并更省电"
            trailing={
              <Switch
                accessibilityLabel="纯黑模式（OLED）"
                value={pureBlack}
                onValueChange={setPureBlack}
                trackColor={{
                  true: colorScheme.primary,
                  false: rgba(colorScheme.onSurface, isDark ? 0.24 : 0.18),
                }}
                thumbColor="#FFFFFF"
              />
            }
          />
        </PrismListGroup>
      </Animated.View>

      {/* 主题色板与 HCT 配色风格 */}
      <Animated.View entering={enter1}>
        <PrismListGroup
          header="主题色板与配色风格"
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
                  resetThemeColors();
                  setEditingColors(false);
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
                const isSelected = normalizeHexColor(hex) === normalizedSelected;
                return (
                  <Pressable
                    key={hex}
                    accessibilityRole="radio"
                    accessibilityLabel={`主题色 ${hex}`}
                    accessibilityState={{ checked: isSelected }}
                    onPress={() => {
                      if (editingColors) {
                        handleRemoveColor(hex);
                      } else {
                        setPrimaryColor(hex);
                      }
                    }}
                    onLongPress={() => handleRemoveColor(hex)}
                    style={styles.swatchBtn}
                  >
                    <View
                      style={[
                        styles.swatchCircle,
                        {
                          backgroundColor: hex,
                          borderColor: isSelected
                            ? colorScheme.onSurface
                            : rgba(colorScheme.onSurface, 0.12),
                          borderWidth: isSelected ? 2.5 : 1,
                        },
                      ]}
                    >
                      {isSelected && !editingColors ? (
                        <SelectionBadge size={20} />
                      ) : null}
                    </View>
                    {editingColors && palette.length > 1 ? (
                      <View
                        style={[
                          styles.removeBadge,
                          { backgroundColor: colorScheme.destructive },
                        ]}
                      >
                        <Ionicons name="remove" size={12} color="#FFFFFF" />
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="添加自定义主题色"
                onPress={() => {
                  setHexInput(normalizedSelected);
                  setHexError("");
                  setAddColorOpen(true);
                }}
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
                  size={20}
                  color={colorScheme.onSurfaceVariant}
                />
              </Pressable>
            </View>

            <Text
              style={{
                marginTop: 16,
                marginBottom: 8,
                fontSize: sectionLabelSize,
                fontWeight: "600",
                color: colorScheme.onSurfaceVariant,
              }}
            >
              HCT 配色风格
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
                    onPress={() => setColorStyle(opt.key)}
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
          </View>
        </PrismListGroup>
      </Animated.View>

      {/* 导航、动效、液态玻璃与字号 */}
      <Animated.View entering={enter2}>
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
                <Text
                  style={{
                    marginTop: 2,
                    fontSize: hintSize,
                    color: colorScheme.onSurfaceVariant,
                  }}
                >
                  {floatingNavBar
                    ? "悬浮胶囊 · 液态玻璃浮岛"
                    : "贴底栏 · 传统通栏停靠"}
                </Text>
              </View>
            </View>
            <View style={[styles.rowGap, { marginTop: 10 }]}>
              {(
                [
                  { value: true, label: "悬浮胶囊" },
                  { value: false, label: "贴底栏" },
                ] as const
              ).map((opt) => {
                const on = floatingNavBar === opt.value;
                return (
                  <PrismCard
                    key={opt.label}
                    radius={AppCorner.md}
                    padding={10}
                    isSelected={on}
                    fillsSelection
                    fill={on ? undefined : blockBg}
                    haptic
                    onPress={() => setFloatingNavBar(opt.value)}
                    style={styles.flexItem}
                    contentStyle={styles.centerItem}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                  >
                    <Text
                      style={{
                        fontSize: chipSize,
                        fontWeight: "600",
                        color: on
                          ? colorScheme.onPrimary
                          : colorScheme.onSurface,
                      }}
                    >
                      {opt.label}
                    </Text>
                  </PrismCard>
                );
              })}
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
              Tab 切换动效
            </Text>
            <View style={styles.rowGap}>
              {TAB_ANIMATIONS.map((opt) => {
                const on = tabAnimation === opt.key;
                return (
                  <PrismCard
                    key={opt.key}
                    radius={AppCorner.md}
                    padding={10}
                    isSelected={on}
                    fillsSelection
                    fill={on ? undefined : blockBg}
                    haptic
                    onPress={() => setTabAnimation(opt.key)}
                    style={styles.flexItem}
                    contentStyle={styles.centerItem}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                  >
                    <Text
                      style={{
                        fontSize: chipSize,
                        fontWeight: "600",
                        color: on
                          ? colorScheme.onPrimary
                          : colorScheme.onSurface,
                      }}
                    >
                      {opt.label}
                    </Text>
                  </PrismCard>
                );
              })}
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
            <View style={styles.rowGap}>
              {LIQUID_GLASS_MODES.map((opt) => {
                const on = liquidGlassMode === opt.key;
                return (
                  <PrismCard
                    key={opt.key}
                    radius={AppCorner.md}
                    padding={10}
                    isSelected={on}
                    fillsSelection
                    fill={on ? undefined : blockBg}
                    haptic
                    onPress={() => setLiquidGlassMode(opt.key)}
                    style={styles.flexItem}
                    contentStyle={styles.centerItem}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                  >
                    <Text
                      style={{
                        fontSize: chipSize,
                        fontWeight: "600",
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
                        fontSize: Math.max(10, hintSize - 1),
                        color: on
                          ? rgba(colorScheme.onPrimary, 0.84)
                          : colorScheme.onSurfaceVariant,
                      }}
                    >
                      {opt.hint}
                    </Text>
                  </PrismCard>
                );
              })}
            </View>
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

            <View style={[styles.rowGap, { marginTop: 10 }]}>
              {TEXT_SCALE_PRESETS.map((presetScale) => {
                const on = Math.abs(textScale - presetScale) < 0.025;
                return (
                  <PrismCard
                    key={presetScale}
                    radius={AppCorner.sm}
                    padding={7}
                    isSelected={on}
                    fillsSelection
                    fill={on ? undefined : blockBg}
                    haptic
                    onPress={() => setTextScale(presetScale)}
                    style={styles.flexItem}
                    contentStyle={styles.centerItem}
                  >
                    <Text
                      style={{
                        fontSize: Math.max(11, chipSize - 0.5),
                        fontWeight: "600",
                        color: on
                          ? colorScheme.onPrimary
                          : colorScheme.onSurface,
                      }}
                    >
                      {presetScale === 1 ? "标准 1.0x" : `${presetScale}x`}
                    </Text>
                  </PrismCard>
                );
              })}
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

      {/* 兼容材质与旧版背景 */}
      <Animated.View entering={enter3}>
        <PrismListGroup
          header="卡片材质与背景兼容"
          footer={`当前卡片材质为「${MATERIAL_LABELS[material] ?? "扁平"}」。开启兼容旧版背景或选择非扁平材质时，将启用极光渐变与自定义壁纸渲染管线。`}
        >
          <PrismRow
            title="兼容旧版极光/壁纸背景"
            subtitle="关闭时使用 FlClash Prism 分层纯色表面；开启后显示全屏极光或自定义壁纸"
            trailing={
              <Switch
                accessibilityLabel="兼容旧版极光/壁纸背景"
                value={useLegacyBackdrop}
                onValueChange={setUseLegacyBackdrop}
                trackColor={{
                  true: colorScheme.primary,
                  false: rgba(colorScheme.onSurface, isDark ? 0.24 : 0.18),
                }}
                thumbColor="#FFFFFF"
              />
            }
          />

          <View style={styles.groupBlock}>
            <Text
              style={{
                marginBottom: 4,
                fontSize: bodySize,
                fontWeight: "600",
                color: colorScheme.onSurface,
              }}
            >
              卡片材质
            </Text>
            <Text
              style={{
                marginBottom: 12,
                fontSize: hintSize,
                lineHeight: Math.round(hintSize * 1.4),
                color: colorScheme.onSurfaceVariant,
              }}
            >
              液态玻璃带真实模糊与边缘微折射；柔雾玻璃呈现奶润柔光磨砂；清透无模糊更轻盈通透；扁平简洁清晰。
            </Text>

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

          <View style={styles.groupBlock}>
            <Text
              style={{
                marginBottom: 8,
                fontSize: sectionLabelSize,
                fontWeight: "600",
                color: colorScheme.onSurfaceVariant,
              }}
            >
              背景氛围色调（6 套预设）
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
                    onPress={() => setBackgroundTint(key)}
                    style={styles.tintItem}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                  >
                    <View style={styles.tintInner}>
                      <View
                        style={[
                          styles.tintDot,
                          { backgroundColor: `rgb(${preset.glowRgb[0]})` },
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
            <View style={styles.rowGap}>
              {BG_EFFECTS.map((eff) => {
                const on = backgroundEffect === eff.key;
                return (
                  <PrismCard
                    key={eff.key}
                    radius={AppCorner.md}
                    padding={10}
                    isSelected={on}
                    fillsSelection
                    fill={on ? undefined : blockBg}
                    haptic
                    onPress={() => setBackgroundEffect(eff.key)}
                    style={styles.flexItem}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                  >
                    <Text
                      style={{
                        fontSize: chipSize,
                        fontWeight: "600",
                        color: on
                          ? colorScheme.onPrimary
                          : colorScheme.onSurface,
                      }}
                    >
                      {eff.label}
                    </Text>
                    <Text
                      style={{
                        marginTop: 2,
                        fontSize: Math.max(10, hintSize - 1),
                        color: on
                          ? rgba(colorScheme.onPrimary, 0.84)
                          : colorScheme.onSurfaceVariant,
                      }}
                    >
                      {eff.hint}
                    </Text>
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
              自定义背景图
            </Text>
            <View style={styles.wallpaperRow}>
              <View
                style={[
                  styles.wallpaperThumb,
                  { backgroundColor: blockBg },
                ]}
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
                  label={backgroundImage ? "更换背景图" : "上传背景图"}
                  size="section"
                  fullWidth
                  onPress={async () => {
                    try {
                      const img = await pickImageForBackground();
                      if (img) setBackgroundImage(img.uri);
                    } catch {
                      Alert.alert("无法读取图片", "请检查相册权限后重试。");
                    }
                  }}
                />
                {backgroundImage ? (
                  <PrismButton
                    label="恢复默认渐变"
                    variant="tonal"
                    size="section"
                    fullWidth
                    onPress={() => setBackgroundImage(null)}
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
                <View style={styles.rowGap}>
                  {BG_DIM_LEVELS.map((lvl) => {
                    const on = Math.abs(backgroundDim - lvl.value) < 0.05;
                    return (
                      <PrismCard
                        key={lvl.label}
                        radius={AppCorner.sm}
                        padding={8}
                        isSelected={on}
                        fillsSelection
                        fill={on ? undefined : blockBg}
                        haptic
                        onPress={() => setBackgroundDim(lvl.value)}
                        style={styles.flexItem}
                        contentStyle={styles.centerItem}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: on }}
                      >
                        <Text
                          style={{
                            fontSize: Math.max(11, chipSize - 0.5),
                            fontWeight: "600",
                            color: on
                              ? colorScheme.onPrimary
                              : colorScheme.onSurface,
                          }}
                        >
                          {lvl.label}
                        </Text>
                      </PrismCard>
                    );
                  })}
                </View>
              </View>
            ) : null}
          </View>
        </PrismListGroup>
      </Animated.View>

      {/* 添加自定义主题色面板 */}
      <PrismSheet
        visible={addColorOpen}
        onClose={() => setAddColorOpen(false)}
        title="添加自定义主题色"
      >
        <View style={styles.sheetBody}>
          <View style={styles.hexPreviewRow}>
            <View
              style={[
                styles.hexPreviewDot,
                {
                  backgroundColor:
                    parsedHexPreview ?? colorScheme.surfaceContainerHighest,
                  borderColor: colorScheme.outlineVariant,
                },
              ]}
            />
            <TextInput
              accessibilityLabel="十六进制主题色"
              value={hexInput}
              onChangeText={(text) => {
                setHexInput(text);
                setHexError("");
              }}
              placeholder="#007AFF"
              placeholderTextColor={colorScheme.onSurfaceVariant}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={7}
              style={[
                styles.hexInput,
                {
                  backgroundColor: resolveSurfaceColor(colorScheme, "block"),
                  color: colorScheme.onSurface,
                  fontSize: bodySize,
                },
              ]}
            />
          </View>

          {hexError ? (
            <Text
              style={{
                fontSize: hintSize,
                color: colorScheme.error,
              }}
            >
              {hexError}
            </Text>
          ) : null}

          <Text
            style={{
              fontSize: hintSize,
              fontWeight: "600",
              color: colorScheme.onSurfaceVariant,
            }}
          >
            推荐色值
          </Text>
          <View style={styles.suggestionRow}>
            {EXTRA_COLOR_SUGGESTIONS.map((hex) => (
              <Pressable
                key={hex}
                onPress={() => {
                  setHexInput(hex);
                  setHexError("");
                }}
                accessibilityRole="button"
                accessibilityLabel={`选择推荐色 ${hex}`}
                style={[
                  styles.suggestionDot,
                  {
                    backgroundColor: hex,
                    borderColor:
                      parsedHexPreview === hex
                        ? colorScheme.onSurface
                        : "transparent",
                  },
                ]}
              />
            ))}
          </View>

          <PrismButton label="添加并应用" onPress={handleSubmitHex} fullWidth />
        </View>
      </PrismSheet>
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
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  rowGap: {
    flexDirection: "row",
    gap: 8,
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
  centerItem: {
    alignItems: "center",
    justifyContent: "center",
  },
  swatchGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  swatchBtn: {
    position: "relative",
  },
  swatchCircle: {
    width: 40,
    height: 40,
    borderRadius: AppCorner.full,
    alignItems: "center",
    justifyContent: "center",
  },
  removeBadge: {
    position: "absolute",
    top: -3,
    right: -3,
    width: 18,
    height: 18,
    borderRadius: AppCorner.full,
    alignItems: "center",
    justifyContent: "center",
  },
  swatchAdd: {
    width: 40,
    height: 40,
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
  sheetBody: {
    paddingHorizontal: 20,
    paddingBottom: 20,
    paddingTop: 6,
    gap: 14,
  },
  hexPreviewRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  hexPreviewDot: {
    width: 44,
    height: 44,
    borderRadius: AppCorner.full,
    borderWidth: 1,
  },
  hexInput: {
    flex: 1,
    height: 46,
    borderRadius: AppCorner.md,
    borderCurve: "continuous",
    paddingHorizontal: 14,
    fontWeight: "600",
  },
  suggestionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  suggestionDot: {
    width: 34,
    height: 34,
    borderRadius: AppCorner.full,
    borderWidth: 2,
  },
});
