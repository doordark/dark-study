import type { PrismGlassPreset } from "@/components/LiquidGlassNative";
import { hexToRgb, rgba, type PrismColorScheme } from "@/theme/hct";
import type { LiquidGlassMode } from "@/theme/prismTokens";

export type { PrismGlassPreset };

export interface ResolvedPrismGlassStyle {
  preset: PrismGlassPreset;
  qualityTier: LiquidGlassMode;
  enabled: boolean;
  tintColor: string;
  tintRgba: [number, number, number, number];
  contrast: number;
  blur: number;
  haze: number;
  hazeBlur: number;
  refractionDepth: number;
  bevel: number;
  saturation: number;
  brightness: number;
  rimStrength: number;
  rimWidth: number;
  rimTail: number;
  rimFocus: number;
  rimAdded: number;
  endShade: number;
  dispersion: number;
  rimBlur: number;
  hairline: number;
  hairlineSide: number;
  alertShine: number;
  lensZoom: number;
}

function toNormalizedRgba(
  hex: string,
  alpha: number,
): [number, number, number, number] {
  const [r, g, b] = hexToRgb(hex);
  return [r / 255, g / 255, b / 255, alpha];
}

interface RawPresetParams {
  tintHex: string;
  tintAlpha: number;
  contrast: number;
  blur: number;
  haze: number;
  hazeBlur: number;
  refractionDepth: number;
  bevel: number;
  saturation: number;
  brightness: number;
  rimStrength: number;
  rimWidth: number;
  rimTail: number;
  rimFocus: number;
  rimAdded: number;
  endShade: number;
  dispersion: number;
  rimBlur: number;
  hairline: number;
  hairlineSide: number;
  alertShine: number;
  lensZoom?: number;
}

function buildPresetParams(
  preset: PrismGlassPreset,
  colorScheme: PrismColorScheme,
  customTintHex?: string,
): RawPresetParams {
  const dark = colorScheme.brightness === "dark";
  switch (preset) {
    case "card":
      return {
        tintHex: dark ? colorScheme.darkGlassTint : colorScheme.surfaceBright,
        tintAlpha: dark ? 0.52 : 0.50,
        contrast: dark ? -0.22 : 0.16,
        blur: dark ? 6 : 4.5,
        haze: 0,
        hazeBlur: 0,
        refractionDepth: 42,
        bevel: 18,
        saturation: dark ? 1.48 : 1.38,
        brightness: dark ? 1.05 : 1.03,
        rimStrength: 0.28,
        rimWidth: 1.2,
        rimTail: 0.16,
        rimFocus: 0.9,
        rimAdded: 0.34,
        endShade: 0,
        dispersion: 0,
        rimBlur: 0,
        hairline: dark ? 0.06 : 0.12,
        hairlineSide: dark ? 0.12 : 0.16,
        alertShine: 0,
      };

    case "sheet":
      return {
        tintHex: dark ? colorScheme.darkGlassTint : colorScheme.surfaceBright,
        tintAlpha: dark ? 0.76 : 0.68,
        contrast: 0,
        blur: 16,
        haze: 0,
        hazeBlur: 0,
        refractionDepth: 0,
        bevel: 12,
        saturation: dark ? 1.28 : 1.24,
        brightness: 1,
        rimStrength: 0.22,
        rimWidth: 1,
        rimTail: 0,
        rimFocus: 0,
        rimAdded: 0,
        endShade: 0,
        dispersion: 0,
        rimBlur: 0,
        hairline: dark ? 0.06 : 0.09,
        hairlineSide: 0.1,
        alertShine: 0,
      };

    case "regular":
      return dark
        ? {
            tintHex: colorScheme.darkGlassTint,
            tintAlpha: 0.62,
            contrast: -0.4,
            blur: 2.5,
            haze: 0,
            hazeBlur: 0,
            refractionDepth: 60,
            bevel: 20,
            saturation: 2.84,
            brightness: 1,
            rimStrength: 0.28,
            rimWidth: 1.2,
            rimTail: 0.17,
            rimFocus: 1,
            rimAdded: 0.38,
            endShade: 0,
            dispersion: 0,
            rimBlur: 0,
            hairline: 0,
            hairlineSide: 0.08,
            alertShine: 0,
          }
        : {
            tintHex: "#FDFDFD",
            tintAlpha: 138 / 255,
            contrast: 0.4,
            blur: 2.5,
            haze: 0,
            hazeBlur: 0,
            refractionDepth: 60,
            bevel: 20,
            saturation: 2.08,
            brightness: 1,
            rimStrength: 0.28,
            rimWidth: 1.2,
            rimTail: 0.17,
            rimFocus: 1,
            rimAdded: 0.38,
            endShade: 0,
            dispersion: 0,
            rimBlur: 0,
            hairline: 0.12,
            hairlineSide: 0.16,
            alertShine: 0,
          };

    case "pill":
      return dark
        ? {
            tintHex: colorScheme.darkGlassTint,
            tintAlpha: 0.48,
            contrast: -0.4,
            blur: 0,
            haze: 0.72,
            hazeBlur: 15.6,
            refractionDepth: 60,
            bevel: 20,
            saturation: 1.925,
            brightness: 1,
            rimStrength: 0.35,
            rimWidth: 1.3,
            rimTail: 0,
            rimFocus: 0,
            rimAdded: 0,
            endShade: 0,
            dispersion: 0,
            rimBlur: 0,
            hairline: 0,
            hairlineSide: 0,
            alertShine: 0,
          }
        : {
            tintHex: "#F4F4F4",
            tintAlpha: 147 / 255,
            contrast: 0.4,
            blur: 0,
            haze: 0.72,
            hazeBlur: 15.6,
            refractionDepth: 60,
            bevel: 20,
            saturation: 2.1,
            brightness: 1,
            rimStrength: 0.6,
            rimWidth: 1.3,
            rimTail: 0,
            rimFocus: 0,
            rimAdded: 0,
            endShade: 0,
            dispersion: 0,
            rimBlur: 0,
            hairline: 0.08,
            hairlineSide: 0.08,
            alertShine: 0,
          };

    case "lens":
      return {
        tintHex: dark ? colorScheme.darkGlassTint : colorScheme.surfaceBright,
        tintAlpha: 0,
        contrast: 0,
        blur: 0,
        haze: 0,
        hazeBlur: 0,
        refractionDepth: -4.3,
        bevel: 5.5,
        saturation: 1,
        brightness: dark ? 1.33 : 1,
        rimStrength: dark ? 0.3 : 0.6,
        rimWidth: 1.1,
        rimTail: 0,
        rimFocus: 0,
        rimAdded: 0,
        endShade: 0.045,
        dispersion: 6.5,
        rimBlur: 1.5,
        hairline: 0.42,
        hairlineSide: 0.42,
        alertShine: 0,
        lensZoom: 1.0,
      };

    case "alert":
      return dark
        ? {
            tintHex: colorScheme.darkGlassTint,
            tintAlpha: 0.63,
            contrast: -0.53,
            blur: 16,
            haze: 0,
            hazeBlur: 0,
            refractionDepth: 60,
            bevel: 20,
            saturation: 1.75,
            brightness: 1.8,
            rimStrength: 0,
            rimWidth: 1.3,
            rimTail: 0,
            rimFocus: 0,
            rimAdded: 0,
            endShade: 0,
            dispersion: 0,
            rimBlur: 0,
            hairline: 0.03,
            hairlineSide: 0.75,
            alertShine: 0.22,
          }
        : {
            tintHex: colorScheme.surfaceBright,
            tintAlpha: 0.55,
            contrast: 0,
            blur: 16,
            haze: 0,
            hazeBlur: 0,
            refractionDepth: 60,
            bevel: 20,
            saturation: 2.0,
            brightness: 1.1,
            rimStrength: 0,
            rimWidth: 1.3,
            rimTail: 0,
            rimFocus: 0,
            rimAdded: 0,
            endShade: 0,
            dispersion: 0,
            rimBlur: 0,
            hairline: 0.12,
            hairlineSide: 0.35,
            alertShine: 0.16,
          };

    case "menu":
      return dark
        ? {
            tintHex: colorScheme.darkGlassTint,
            tintAlpha: 0.63,
            contrast: -0.53,
            blur: 12,
            haze: 0,
            hazeBlur: 0,
            refractionDepth: 60,
            bevel: 20,
            saturation: 1.75,
            brightness: 1.8,
            rimStrength: 0,
            rimWidth: 1.3,
            rimTail: 0,
            rimFocus: 0,
            rimAdded: 0,
            endShade: 0,
            dispersion: 0,
            rimBlur: 0,
            hairline: 0.02,
            hairlineSide: 0.27,
            alertShine: 0.22,
          }
        : {
            tintHex: colorScheme.surfaceBright,
            tintAlpha: 0.55,
            contrast: 0,
            blur: 12,
            haze: 0,
            hazeBlur: 0,
            refractionDepth: 60,
            bevel: 20,
            saturation: 2.0,
            brightness: 1.1,
            rimStrength: 0,
            rimWidth: 1.3,
            rimTail: 0,
            rimFocus: 0,
            rimAdded: 0,
            endShade: 0,
            dispersion: 0,
            rimBlur: 0,
            hairline: 0.09,
            hairlineSide: 0.25,
            alertShine: 0.16,
          };

    case "tinted":
      return {
        tintHex: customTintHex ?? colorScheme.primary,
        tintAlpha: 0.82,
        contrast: 0,
        blur: 2.5,
        haze: 0,
        hazeBlur: 0,
        refractionDepth: 60,
        bevel: 20,
        saturation: 1.2,
        brightness: 1,
        rimStrength: dark ? 0.14 : 0.2,
        rimWidth: 1.2,
        rimTail: 0.17,
        rimFocus: 1,
        rimAdded: 0.38,
        endShade: 0,
        dispersion: 0,
        rimBlur: 0,
        hairline: dark ? 0 : 0.34,
        hairlineSide: dark ? 0.73 : 0.5,
        alertShine: 0,
      };
  }
}

/**
 * 解析 FlClash `prism_ui/lib/liquid_glass.dart` 光学预设，
 * 并按 `none / standard / ultra` 三档位做精度裁剪。
 */
export function resolvePrismGlassStyle(
  preset: PrismGlassPreset,
  colorScheme: PrismColorScheme,
  mode: LiquidGlassMode,
  customTintHex?: string,
  clearLens = false,
): ResolvedPrismGlassStyle {
  const raw = buildPresetParams(preset, colorScheme, customTintHex);
  const tintAlpha = clearLens && preset === "lens" ? 0 : raw.tintAlpha;
  const isStandard = mode === "standard";
  const blur = isStandard && raw.haze > 0 ? raw.hazeBlur : raw.blur;
  const haze = isStandard ? 0 : raw.haze;
  const dispersion = isStandard ? 0 : raw.dispersion;
  const rimBlur = isStandard ? 0 : raw.rimBlur;

  return {
    preset,
    qualityTier: mode,
    enabled: mode !== "none",
    tintColor:
      tintAlpha <= 0
        ? "transparent"
        : rgba(raw.tintHex, tintAlpha),
    tintRgba: toNormalizedRgba(raw.tintHex, tintAlpha),
    contrast: raw.contrast,
    blur,
    haze,
    hazeBlur: raw.hazeBlur,
    refractionDepth: raw.refractionDepth,
    bevel: raw.bevel,
    saturation: raw.saturation,
    brightness: raw.brightness,
    rimStrength: raw.rimStrength,
    rimWidth: raw.rimWidth,
    rimTail: raw.rimTail,
    rimFocus: raw.rimFocus,
    rimAdded: raw.rimAdded,
    endShade: raw.endShade,
    dispersion,
    rimBlur,
    hairline: raw.hairline,
    hairlineSide: raw.hairlineSide,
    alertShine: raw.alertShine,
    lensZoom: isStandard ? Math.min(raw.lensZoom ?? 1, 1.1) : (raw.lensZoom ?? 1),
  };
}

/** FlClash `glassFillOf`：玻璃面板内次级按钮与输入框填充色 */
export function glassFillOf(colorScheme: PrismColorScheme): string {
  return rgba(colorScheme.brightness === "dark" ? "#FFFFFF" : "#000000", 0.13);
}
