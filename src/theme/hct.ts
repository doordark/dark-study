/**
 * FlClash (`prism_ui/lib/color.dart` & `prism_ui/lib/surface.dart`) 动态 HCT 色彩引擎
 * 纯 TypeScript 实现（CIE L* 明度 + Oklab/Oklch 色相/彩度），零额外原生依赖。
 */

export type ColorStyle = "vivid" | "tinted" | "soft" | "monochrome";
export type ThemeBrightness = "light" | "dark";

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

function normalizeHue(deg: number): number {
  const m = deg % 360;
  return m < 0 ? m + 360 : m;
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

export function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  const a = clamp(Math.round(alpha * 1000) / 1000, 0, 1);
  return `rgba(${r},${g},${b},${a})`;
}

// sRGB <-> Linear sRGB
function srgbToLinear(c: number): number {
  const v = clamp(c / 255, 0, 1);
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

function linearToSrgb(c: number): number {
  const v = clamp(c, 0, 1);
  const out =
    v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
  return clamp(Math.round(out * 255), 0, 255);
}

// CIE Y <-> CIE L* (Material HCT tone 0..100)
function yToLstar(y: number): number {
  const yn = clamp(y, 0, 1);
  const ft = yn > 216 / 24389 ? Math.cbrt(yn) : (24389 / 27 * yn + 16) / 116;
  return clamp(116 * ft - 16, 0, 100);
}

function lstarToY(tone: number): number {
  const fy = (clamp(tone, 0, 100) + 16) / 116;
  const fx3 = fy * fy * fy;
  return fx3 > 216 / 24389 ? fx3 : (116 * fy - 16) / (24389 / 27);
}

function linearRgbToY(r: number, g: number, b: number): number {
  return 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
}

// Linear sRGB <-> Oklab for smooth perceptual hue/chroma blending
function linearRgbToOklab(
  r: number,
  g: number,
  b: number,
): [number, number, number] {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToLinearRgb(
  L: number,
  a: number,
  b: number,
): [number, number, number] {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

export interface HctColor {
  hue: number;
  chroma: number;
  tone: number;
}

// Oklch chroma sits around ~0..0.33 while HCT chroma sits around ~0..120.
const OK_TO_HCT_CHROMA = 320;

export function hexToHct(hex: string): HctColor {
  const [r8, g8, b8] = hexToRgb(hex);
  const r = srgbToLinear(r8);
  const g = srgbToLinear(g8);
  const b = srgbToLinear(b8);
  const tone = yToLstar(linearRgbToY(r, g, b));
  const [, okA, okB] = linearRgbToOklab(r, g, b);
  const okC = Math.hypot(okA, okB);
  const hue = okC < 1e-5 ? 0 : normalizeHue((Math.atan2(okB, okA) * 180) / Math.PI);
  return {
    hue,
    chroma: okC * OK_TO_HCT_CHROMA,
    tone,
  };
}

/**
 * 在给定色相与目标 CIE L* 明度 (tone) 下寻找不超出 sRGB 色域的最大/精确彩度点。
 */
export function hctToHex(hue: number, chroma: number, tone: number): string {
  const targetTone = clamp(tone, 0, 100);
  if (targetTone <= 0.01) return "#000000";
  if (targetTone >= 99.99) return "#FFFFFF";

  const targetY = lstarToY(targetTone);
  if (chroma <= 0.05) {
    const v = linearToSrgb(targetY);
    return rgbToHex(v, v, v);
  }

  const rad = (normalizeHue(hue) * Math.PI) / 180;
  const cosH = Math.cos(rad);
  const sinH = Math.sin(rad);

  const solveLForTargetY = (okC: number): [number, number, number] | null => {
    const a = okC * cosH;
    const b = okC * sinH;
    let lo = 0;
    let hi = 1.05;
    for (let i = 0; i < 18; i += 1) {
      const mid = (lo + hi) * 0.5;
      const [lr, lg, lb] = oklabToLinearRgb(mid, a, b);
      const y = linearRgbToY(lr, lg, lb);
      if (y < targetY) lo = mid;
      else hi = mid;
    }
    const [lr, lg, lb] = oklabToLinearRgb((lo + hi) * 0.5, a, b);
    if (
      lr < -0.001 ||
      lr > 1.001 ||
      lg < -0.001 ||
      lg > 1.001 ||
      lb < -0.001 ||
      lb > 1.001
    ) {
      return null;
    }
    return [lr, lg, lb];
  };

  const desiredOkC = clamp(chroma / OK_TO_HCT_CHROMA, 0, 0.36);
  const direct = solveLForTargetY(desiredOkC);
  if (direct) {
    return rgbToHex(
      linearToSrgb(direct[0]),
      linearToSrgb(direct[1]),
      linearToSrgb(direct[2]),
    );
  }

  // Clamp chroma smoothly into sRGB gamut while keeping target tone exact.
  let loC = 0;
  let hiC = desiredOkC;
  let bestRgb: [number, number, number] = [targetY, targetY, targetY];
  for (let i = 0; i < 18; i += 1) {
    const midC = (loC + hiC) * 0.5;
    const candidate = solveLForTargetY(midC);
    if (candidate) {
      bestRgb = candidate;
      loC = midC;
    } else {
      hiC = midC;
    }
  }
  return rgbToHex(
    linearToSrgb(bestRgb[0]),
    linearToSrgb(bestRgb[1]),
    linearToSrgb(bestRgb[2]),
  );
}

export function getColorTone(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return yToLstar(linearRgbToY(srgbToLinear(r), srgbToLinear(g), srgbToLinear(b)));
}

export function shiftColorTone(hex: string, delta: number): string {
  const hct = hexToHct(hex);
  return hctToHex(hct.hue, hct.chroma, clamp(hct.tone + delta, 0, 100));
}

function buildNeutral(
  hue: number,
  maxChroma: number,
  tintChroma: number | null,
  tone: number,
): string {
  return hctToHex(hue, tintChroma ?? maxChroma, tone);
}

const SUCCESS_HUE = hexToHct("#4CAF50").hue;
const SUCCESS_CHROMA = hexToHct("#4CAF50").chroma;
const WARNING_HUE = hexToHct("#FF9800").hue;
const WARNING_CHROMA = hexToHct("#FF9800").chroma;
const ERROR_HUE = 27.4; // Material Red ~#BA1A1A
const ERROR_CHROMA = 84;

function computeAccent(
  seedHex: string,
  seedHct: HctColor,
  dark: boolean,
): { primary: string; onPrimary: string } {
  const tone = dark
    ? clamp(seedHct.tone + DARK_ACCENT_LIFT, MIN_DARK_ACCENT_TONE, MAX_DARK_ACCENT_TONE)
    : clamp(seedHct.tone, MIN_ACCENT_TONE, MAX_ACCENT_TONE);
  const primary =
    Math.abs(tone - seedHct.tone) < 0.05
      ? seedHex
      : hctToHex(seedHct.hue, seedHct.chroma, tone);
  const onPrimary =
    tone <= MAX_ACCENT_TONE
      ? "#FFFFFF"
      : hctToHex(seedHct.hue, seedHct.chroma, 10);
  return { primary, onPrimary };
}

function seededColorScheme(
  seedColor: string,
  brightness: ThemeBrightness,
  style: ColorStyle,
): PrismColorScheme {
  const dark = brightness === "dark";
  const seedHex = normalizeHexColor(seedColor) ?? "#007AFF";
  const source = hexToHct(seedHex);

  const isMonochrome = style === "monochrome";
  const isSoft = style === "soft";
  const tint =
    style === "tinted"
      ? Math.min(source.chroma / TINT_DIVISOR, MAX_TINT_CHROMA)
      : isMonochrome
        ? 0
        : null;

  const paperChroma = isMonochrome ? 0 : dark ? SURFACE_CHROMA : PAPER_CHROMA;
  const surfaceChroma = isMonochrome ? 0 : SURFACE_CHROMA;
  const outlineVariantChroma = isMonochrome ? 0 : 4.0;
  const neutralHue = source.hue;

  const primaryHue = isMonochrome ? 0 : source.hue;
  const primaryChroma = isMonochrome
    ? 0
    : isSoft
      ? Math.min(source.chroma, 36)
      : source.chroma;

  let primary: string;
  let onPrimary: string;
  if (isMonochrome) {
    primary = hctToHex(0, 0, dark ? 95 : 10);
    onPrimary = hctToHex(0, 0, dark ? 10 : 100);
  } else if (isSoft) {
    primary = hctToHex(primaryHue, primaryChroma, dark ? 80 : 40);
    onPrimary = hctToHex(primaryHue, primaryChroma, dark ? 20 : 100);
  } else {
    const accent = computeAccent(seedHex, source, dark);
    primary = accent.primary;
    onPrimary = accent.onPrimary;
  }

  const containerChroma = Math.min(primaryChroma, PRIMARY_CONTAINER_CHROMA);
  const primaryContainer = hctToHex(primaryHue, containerChroma, dark ? 30 : 90);
  const onPrimaryContainer = hctToHex(primaryHue, containerChroma, dark ? 90 : 30);

  const secondaryHue = isMonochrome ? 0 : source.hue;
  const secondaryChroma = isMonochrome ? 0 : Math.min(primaryChroma * 0.35, 16);
  const secondary = hctToHex(secondaryHue, secondaryChroma, dark ? 80 : 40);
  const onSecondary = hctToHex(secondaryHue, secondaryChroma, dark ? 20 : 100);
  const secondaryContainer = hctToHex(secondaryHue, secondaryChroma, dark ? 30 : 90);
  const onSecondaryContainer = hctToHex(secondaryHue, secondaryChroma, dark ? 90 : 30);

  const tertiaryHue = isMonochrome ? 0 : normalizeHue(source.hue + 60);
  const tertiaryChroma = isMonochrome ? 0 : Math.min(primaryChroma * 0.45, 24);
  const tertiary = hctToHex(tertiaryHue, tertiaryChroma, dark ? 80 : 40);
  const onTertiary = hctToHex(tertiaryHue, tertiaryChroma, dark ? 20 : 100);
  const tertiaryContainer = hctToHex(tertiaryHue, tertiaryChroma, dark ? 30 : 90);
  const onTertiaryContainer = hctToHex(tertiaryHue, tertiaryChroma, dark ? 90 : 30);

  const error = hctToHex(ERROR_HUE, ERROR_CHROMA, dark ? 80 : 40);
  const onError = hctToHex(ERROR_HUE, ERROR_CHROMA, dark ? 20 : 100);
  const errorContainer = hctToHex(ERROR_HUE, STATUS_CONTAINER_CHROMA, dark ? 30 : 90);
  const onErrorContainer = hctToHex(ERROR_HUE, ERROR_CHROMA, dark ? 90 : 30);

  const onSurface = hctToHex(
    neutralHue,
    isMonochrome ? 0 : Math.min(surfaceChroma, 2),
    dark ? DARK_ON_SURFACE_TONE : 10,
  );
  const onSurfaceVariant = buildNeutral(neutralHue, isMonochrome ? 0 : 8, tint, dark ? 80 : 30);
  const outline = buildNeutral(neutralHue, isMonochrome ? 0 : 8, tint, dark ? 60 : 50);
  const outlineVariant = buildNeutral(neutralHue, outlineVariantChroma, tint, dark ? 30 : 80);

  const surface = buildNeutral(neutralHue, paperChroma, tint, dark ? 6 : 98);
  const surfaceBright = buildNeutral(neutralHue, paperChroma, tint, dark ? 24 : 98);
  const surfaceDim = buildNeutral(neutralHue, surfaceChroma, tint, dark ? 6 : 87);
  const surfaceContainerLowest = buildNeutral(
    neutralHue,
    surfaceChroma,
    tint,
    dark ? 4 : 100,
  );
  const surfaceContainerLow = buildNeutral(
    neutralHue,
    surfaceChroma,
    tint,
    dark ? 10 : 96,
  );
  const surfaceContainer = buildNeutral(
    neutralHue,
    surfaceChroma,
    tint,
    dark ? DARK_CARD_TONE : 94,
  );
  const surfaceContainerHigh = buildNeutral(
    neutralHue,
    surfaceChroma,
    tint,
    dark ? DARK_BLOCK_TONE : 92,
  );
  const surfaceContainerHighest = buildNeutral(
    neutralHue,
    surfaceChroma,
    tint,
    dark ? DARK_INSET_TONE : 90,
  );

  const inverseSurface = buildNeutral(neutralHue, surfaceChroma, tint, dark ? 90 : 20);
  const onInverseSurface = buildNeutral(neutralHue, surfaceChroma, tint, dark ? 20 : 95);
  const inversePrimary = hctToHex(primaryHue, primaryChroma, dark ? 40 : 80);

  const success = hctToHex(SUCCESS_HUE, SUCCESS_CHROMA, dark ? 80 : 40);
  const onSuccess = hctToHex(SUCCESS_HUE, SUCCESS_CHROMA, dark ? 20 : 100);
  const successContainer = hctToHex(
    SUCCESS_HUE,
    Math.min(SUCCESS_CHROMA, STATUS_CONTAINER_CHROMA),
    dark ? 30 : 90,
  );
  const onSuccessContainer = hctToHex(SUCCESS_HUE, SUCCESS_CHROMA, dark ? 90 : 30);

  const warning = hctToHex(WARNING_HUE, WARNING_CHROMA, dark ? 80 : 40);
  const onWarning = hctToHex(WARNING_HUE, WARNING_CHROMA, dark ? 20 : 100);
  const warningContainer = hctToHex(
    WARNING_HUE,
    Math.min(WARNING_CHROMA, STATUS_CONTAINER_CHROMA),
    dark ? 30 : 90,
  );
  const onWarningContainer = hctToHex(WARNING_HUE, WARNING_CHROMA, dark ? 90 : 30);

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

export function toPureBlack(
  scheme: PrismColorScheme,
  isPureBlack: boolean,
): PrismColorScheme {
  if (!isPureBlack || scheme.brightness !== "dark") {
    return scheme;
  }
  const shift = getColorTone(scheme.surface);
  const lower = (color: string) => shiftColorTone(color, -shift);
  const surfaceContainerLow = lower(scheme.surfaceContainerLow);
  const surfaceContainer = lower(scheme.surfaceContainer);
  return {
    ...scheme,
    surface: "#000000",
    surfaceDim: "#000000",
    surfaceContainerLowest: "#000000",
    surfaceContainerLow,
    surfaceContainer,
    surfaceContainerHigh: lower(scheme.surfaceContainerHigh),
    surfaceContainerHighest: lower(scheme.surfaceContainerHighest),
    surfaceBright: lower(scheme.surfaceBright),
    chromeSurface: surfaceContainerLow,
    darkGlassTint: shiftColorTone(surfaceContainer, 7),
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
  pureBlack?: boolean;
}): PrismColorScheme {
  const seed = normalizeHexColor(options.seedColor) ?? "#007AFF";
  const style = options.style ?? "vivid";
  const pureBlack = Boolean(options.pureBlack);
  const key = `${seed}:${options.brightness}:${style}:${pureBlack ? 1 : 0}`;
  const cached = schemeCache.get(key);
  if (cached) {
    schemeCache.delete(key);
    schemeCache.set(key, cached);
    return cached;
  }
  const base = seededColorScheme(seed, options.brightness, style);
  const resolved = toPureBlack(base, pureBlack);
  schemeCache.set(key, resolved);
  if (schemeCache.size > MAX_CACHE_ENTRIES) {
    const oldest = schemeCache.keys().next().value;
    if (oldest !== undefined) schemeCache.delete(oldest);
  }
  return resolved;
}
