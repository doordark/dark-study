/**
 * FlClash (`prism_ui/lib/color.dart` & `prism_ui/lib/hct/*`) 1:1 CAM16 HCT 色彩引擎
 * 零额外原生依赖，精确对齐 FlClash `vivid / tinted / soft / monochrome` 与 `_accent` 规则。
 */

import {
  ColorUtils,
  DynamicScheme,
  Hct,
  MaterialDynamicColors,
  TonalPalette,
  Variant,
  type DynamicColor,
} from "./hct/index";

import type { BackgroundMode } from "@/constants/backgrounds";

export type ColorStyle = "vivid" | "tinted" | "soft" | "monochrome";
export type ThemeBrightness = "light" | "dark";

export function resolveEffectiveColorStyle(mode: BackgroundMode, style: ColorStyle): ColorStyle {
  return mode === "solid" ? style : "vivid";
}

export interface PrismColorScheme {
  brightness: ThemeBrightness;
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  secondary: string;
  onSecondary: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
  tertiary: string;
  onTertiary: string;
  tertiaryContainer: string;
  onTertiaryContainer: string;
  error: string;
  onError: string;
  errorContainer: string;
  onErrorContainer: string;
  surface: string;
  onSurface: string;
  onSurfaceVariant: string;
  surfaceDim: string;
  surfaceBright: string;
  surfaceContainerLowest: string;
  surfaceContainerLow: string;
  surfaceContainer: string;
  surfaceContainerHigh: string;
  surfaceContainerHighest: string;
  outline: string;
  outlineVariant: string;
  shadow: string;
  scrim: string;
  inverseSurface: string;
  onInverseSurface: string;
  inversePrimary: string;
  // FlClash 衍生语义令牌
  divider: string;
  alertScrim: string;
  modalScrim: string;
  destructive: string;
  success: string;
  onSuccess: string;
  successContainer: string;
  onSuccessContainer: string;
  warning: string;
  onWarning: string;
  warningContainer: string;
  onWarningContainer: string;
  chromeSurface: string;
  darkGlassTint: string;
  series1: string;
  series2: string;
}

export interface HctColor {
  hue: number;
  chroma: number;
  tone: number;
}

const SURFACE_CHROMA = 3.0;
const PAPER_CHROMA = 1.5;
const TINT_DIVISOR = 6.0;
const MAX_TINT_CHROMA = 10.0;
const PRIMARY_CONTAINER_CHROMA = 48.0;
const STATUS_CONTAINER_CHROMA = 16.0;

const DARK_ON_SURFACE_TONE = 97;
const DARK_CARD_TONE = 15;
const DARK_BLOCK_TONE = 21;
const DARK_INSET_TONE = 27;

const MIN_ACCENT_TONE = 35;
const MAX_ACCENT_TONE = 60;
const DARK_ACCENT_LIFT = 3;
const MIN_DARK_ACCENT_TONE = 50;
const MAX_DARK_ACCENT_TONE = 75;

const MAX_CACHE_ENTRIES = 64;
const schemeCache = new Map<string, PrismColorScheme>();

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function normalizeHexColor(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  const short = /^#([0-9a-fA-F]{3})$/.exec(trimmed);
  if (short) {
    const [r, g, b] = short[1].split("");
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return null;
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = normalizeHexColor(hex) ?? "#007AFF";
  const num = parseInt(clean.slice(1), 16);
  return [(num >> 16) & 0xff, (num >> 8) & 0xff, num & 0xff];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toByte = (v: number) =>
    clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0");
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`.toUpperCase();
}

function argbToHex(argb: number): string {
  return rgbToHex(
    ColorUtils.redFromArgb(argb),
    ColorUtils.greenFromArgb(argb),
    ColorUtils.blueFromArgb(argb),
  );
}

function hexToArgb(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return ColorUtils.argbFromRgb(r, g, b);
}

export function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  const a = clamp(Math.round(alpha * 1000) / 1000, 0, 1);
  return `rgba(${r},${g},${b},${a})`;
}

export function hexToHct(hex: string): HctColor {
  const hct = Hct.fromInt(hexToArgb(hex));
  return {
    hue: hct.hue,
    chroma: hct.chroma,
    tone: hct.tone,
  };
}

export function hctToHex(hue: number, chroma: number, tone: number): string {
  const targetTone = clamp(tone, 0, 100);
  if (targetTone <= 0.01) return "#000000";
  if (targetTone >= 99.99) return "#FFFFFF";
  return argbToHex(Hct.from(hue, Math.max(0, chroma), targetTone).toInt());
}

export function getColorTone(hex: string): number {
  return ColorUtils.lstarFromArgb(hexToArgb(hex));
}

export function shiftColorTone(hex: string, delta: number): string {
  const hct = Hct.fromInt(hexToArgb(hex));
  return argbToHex(
    Hct.from(hct.hue, hct.chroma, clamp(hct.tone + delta, 0, 100)).toInt(),
  );
}

let lastBaseScheme: DynamicScheme | null = null;

function styleToVariant(style: ColorStyle): Variant {
  switch (style) {
    case "vivid":
    case "tinted":
      return Variant.content;
    case "soft":
      return Variant.tonalSpot;
    case "monochrome":
      return Variant.monochrome;
  }
}

function buildDynamicScheme(
  source: Hct,
  dark: boolean,
  style: ColorStyle,
): DynamicScheme {
  const variant = styleToVariant(style);
  const last = lastBaseScheme;
  const scheme =
    last && last.sourceColorArgb === source.toInt() && last.variant === variant
      ? new DynamicScheme({
          sourceColorHct: source,
          variant: last.variant,
          isDark: dark,
          primaryPalette: last.primaryPalette,
          secondaryPalette: last.secondaryPalette,
          tertiaryPalette: last.tertiaryPalette,
          neutralPalette: last.neutralPalette,
          neutralVariantPalette: last.neutralVariantPalette,
        })
      : style === "soft"
        ? DynamicScheme.tonalSpot(source, dark)
        : style === "monochrome"
          ? DynamicScheme.monochrome(source, dark)
          : DynamicScheme.content(source, dark);
  lastBaseScheme = scheme;
  return scheme;
}

const SUCCESS_PALETTE = TonalPalette.fromHct(Hct.fromInt(0xff4caf50));
const WARNING_PALETTE = TonalPalette.fromHct(Hct.fromInt(0xffff9800));
const SUCCESS_CONTAINER_PALETTE = TonalPalette.of(
  SUCCESS_PALETTE.hue,
  Math.min(SUCCESS_PALETTE.chroma, STATUS_CONTAINER_CHROMA),
);
const WARNING_CONTAINER_PALETTE = TonalPalette.of(
  WARNING_PALETTE.hue,
  Math.min(WARNING_PALETTE.chroma, STATUS_CONTAINER_CHROMA),
);

function computeAccent(
  seedHex: string,
  seed: Hct,
  dark: boolean,
): { primary: string; onPrimary: string } {
  const tone = dark
    ? clamp(seed.tone + DARK_ACCENT_LIFT, MIN_DARK_ACCENT_TONE, MAX_DARK_ACCENT_TONE)
    : clamp(seed.tone, MIN_ACCENT_TONE, MAX_ACCENT_TONE);
  const primary =
    Math.abs(tone - seed.tone) < 1e-4
      ? seedHex
      : argbToHex(Hct.from(seed.hue, seed.chroma, tone).toInt());
  const onPrimary =
    tone <= MAX_ACCENT_TONE
      ? "#FFFFFF"
      : argbToHex(TonalPalette.of(seed.hue, seed.chroma).get(10));
  return { primary, onPrimary };
}

function seededColorScheme(
  seedColor: string,
  brightness: ThemeBrightness,
  style: ColorStyle,
): PrismColorScheme {
  const dark = brightness === "dark";
  const seedHex = normalizeHexColor(seedColor) ?? "#007AFF";
  const source = Hct.fromInt(hexToArgb(seedHex));
  const scheme = buildDynamicScheme(source, dark, style);

  const primaryPalette = scheme.primaryPalette;
  const containerPalette = TonalPalette.of(
    primaryPalette.hue,
    Math.min(primaryPalette.chroma, PRIMARY_CONTAINER_CHROMA),
  );
  const tint =
    style === "tinted"
      ? Math.min(source.chroma / TINT_DIVISOR, MAX_TINT_CHROMA)
      : null;

  const role = (dc: DynamicColor): string => argbToHex(dc.getArgb(scheme));
  const neutral = (
    dc: DynamicColor,
    maxChroma: number,
    darkTone?: number,
  ): string => {
    const palette = dc.palette(scheme);
    const targetTone = (dark ? darkTone : undefined) ?? dc.getTone(scheme);
    return argbToHex(
      Hct.from(
        palette.hue,
        tint ?? Math.min(palette.chroma, maxChroma),
        targetTone,
      ).toInt(),
    );
  };

  const paperChroma = dark ? SURFACE_CHROMA : PAPER_CHROMA;
  const accent =
    style === "vivid" || style === "tinted"
      ? computeAccent(seedHex, source, dark)
      : null;

  const primary = accent?.primary ?? role(MaterialDynamicColors.primary);
  const onPrimary = accent?.onPrimary ?? role(MaterialDynamicColors.onPrimary);
  const primaryContainer = argbToHex(containerPalette.get(dark ? 30 : 90));
  const onPrimaryContainer = argbToHex(containerPalette.get(dark ? 90 : 30));

  const secondary = role(MaterialDynamicColors.secondary);
  const onSecondary = role(MaterialDynamicColors.onSecondary);
  const secondaryContainer = role(MaterialDynamicColors.secondaryContainer);
  const onSecondaryContainer = role(MaterialDynamicColors.onSecondaryContainer);

  const tertiary = role(MaterialDynamicColors.tertiary);
  const onTertiary = role(MaterialDynamicColors.onTertiary);
  const tertiaryContainer = role(MaterialDynamicColors.tertiaryContainer);
  const onTertiaryContainer = role(MaterialDynamicColors.onTertiaryContainer);

  const error = role(MaterialDynamicColors.error);
  const onError = role(MaterialDynamicColors.onError);
  const errorContainer = role(MaterialDynamicColors.errorContainer);
  const onErrorContainer = role(MaterialDynamicColors.onErrorContainer);

  const onSurface = dark
    ? argbToHex(
        MaterialDynamicColors.onSurface
          .palette(scheme)
          .get(DARK_ON_SURFACE_TONE),
      )
    : role(MaterialDynamicColors.onSurface);
  const onSurfaceVariant = role(MaterialDynamicColors.onSurfaceVariant);
  const outline = role(MaterialDynamicColors.outline);
  const outlineVariant = neutral(MaterialDynamicColors.outlineVariant, 4);

  const surface = neutral(MaterialDynamicColors.surface, paperChroma);
  const surfaceBright = neutral(MaterialDynamicColors.surfaceBright, paperChroma);
  const surfaceDim = neutral(MaterialDynamicColors.surfaceDim, SURFACE_CHROMA);
  const surfaceContainerLowest = neutral(
    MaterialDynamicColors.surfaceContainerLowest,
    SURFACE_CHROMA,
  );
  const surfaceContainerLow = neutral(
    MaterialDynamicColors.surfaceContainerLow,
    SURFACE_CHROMA,
  );
  const surfaceContainer = neutral(
    MaterialDynamicColors.surfaceContainer,
    SURFACE_CHROMA,
    DARK_CARD_TONE,
  );
  const surfaceContainerHigh = neutral(
    MaterialDynamicColors.surfaceContainerHigh,
    SURFACE_CHROMA,
    DARK_BLOCK_TONE,
  );
  const surfaceContainerHighest = neutral(
    MaterialDynamicColors.surfaceContainerHighest,
    SURFACE_CHROMA,
    DARK_INSET_TONE,
  );

  const inverseSurface = role(MaterialDynamicColors.inverseSurface);
  const onInverseSurface = role(MaterialDynamicColors.inverseOnSurface);
  const inversePrimary = role(MaterialDynamicColors.inversePrimary);

  const toneOf = (palette: TonalPalette, light: number, darkTone: number) =>
    argbToHex(palette.get(dark ? darkTone : light));

  const success = toneOf(SUCCESS_PALETTE, 40, 80);
  const onSuccess = toneOf(SUCCESS_PALETTE, 100, 20);
  const successContainer = toneOf(SUCCESS_CONTAINER_PALETTE, 90, 30);
  const onSuccessContainer = toneOf(SUCCESS_PALETTE, 30, 90);

  const warning = toneOf(WARNING_PALETTE, 40, 80);
  const onWarning = toneOf(WARNING_PALETTE, 100, 20);
  const warningContainer = toneOf(WARNING_CONTAINER_PALETTE, 90, 30);
  const onWarningContainer = toneOf(WARNING_PALETTE, 30, 90);

  const alertScrim = rgba("#000000", dark ? 0.48 : 0.2);

  return {
    brightness,
    primary,
    onPrimary,
    primaryContainer,
    onPrimaryContainer,
    secondary,
    onSecondary,
    secondaryContainer,
    onSecondaryContainer,
    tertiary,
    onTertiary,
    tertiaryContainer,
    onTertiaryContainer,
    error,
    onError,
    errorContainer,
    onErrorContainer,
    surface,
    onSurface,
    onSurfaceVariant,
    surfaceDim,
    surfaceBright,
    surfaceContainerLowest,
    surfaceContainerLow,
    surfaceContainer,
    surfaceContainerHigh,
    surfaceContainerHighest,
    outline,
    outlineVariant,
    shadow: "#000000",
    scrim: "#000000",
    inverseSurface,
    onInverseSurface,
    inversePrimary,
    divider: rgba(onSurface, 0.14),
    alertScrim,
    modalScrim: alertScrim,
    destructive: dark ? "#FF4245" : "#FF383C",
    success,
    onSuccess,
    successContainer,
    onSuccessContainer,
    warning,
    onWarning,
    warningContainer,
    onWarningContainer,
    chromeSurface: dark ? surfaceContainerLow : surfaceContainerHighest,
    darkGlassTint: shiftColorTone(surfaceContainer, 7),
    series1: primary,
    series2: rgba(primary, 0.45),
  };
}

export function createElevatedColorScheme(
  scheme: PrismColorScheme,
): PrismColorScheme {
  if (scheme.brightness !== "dark") {
    return scheme;
  }
  const lift = getColorTone(scheme.surfaceContainer) - getColorTone(scheme.surface);
  const raise = (color: string) => shiftColorTone(color, lift);
  const nextContainer = scheme.surfaceContainerHigh;
  const nextContainerLow = raise(scheme.surfaceContainerLow);
  const nextHighest = shiftColorTone(
    scheme.surfaceContainerHighest,
    getColorTone(scheme.surfaceContainerHighest) -
      getColorTone(scheme.surfaceContainerHigh),
  );
  return {
    ...scheme,
    surface: scheme.surfaceContainer,
    surfaceDim: raise(scheme.surfaceDim),
    surfaceBright: raise(scheme.surfaceBright),
    surfaceContainerLowest: raise(scheme.surfaceContainerLowest),
    surfaceContainerLow: nextContainerLow,
    surfaceContainer: nextContainer,
    surfaceContainerHigh: scheme.surfaceContainerHighest,
    surfaceContainerHighest: nextHighest,
    chromeSurface: nextContainerLow,
    darkGlassTint: shiftColorTone(nextContainer, 7),
  };
}

export function generatePrismColorScheme(options: {
  seedColor: string;
  brightness: ThemeBrightness;
  style?: ColorStyle;
}): PrismColorScheme {
  const seed = normalizeHexColor(options.seedColor) ?? "#007AFF";
  const style = options.style ?? "vivid";
  const key = `${seed}:${options.brightness}:${style}`;
  const cached = schemeCache.get(key);
  if (cached) {
    schemeCache.delete(key);
    schemeCache.set(key, cached);
    return cached;
  }
  const resolved = seededColorScheme(seed, options.brightness, style);
  schemeCache.set(key, resolved);
  if (schemeCache.size > MAX_CACHE_ENTRIES) {
    const oldest = schemeCache.keys().next().value;
    if (oldest !== undefined) schemeCache.delete(oldest);
  }
  return resolved;
}
