/*
 * Ported 1:1 from chen08209/prism_ui (lib/hct/dynamic_scheme.dart).
 */

import { ColorUtils, MathUtils } from "./colorMath";
import { Hct } from "./hctCore";
import { TonalPalette } from "./tonalPalette";

export enum Variant {
  monochrome = "monochrome",
  tonalSpot = "tonalSpot",
  content = "content",
}

const ANALOGUE_DIVISIONS = 6;

function rawTemperature(color: Hct): number {
  const lab = ColorUtils.labFromArgb(color.toInt());
  const hue = MathUtils.sanitizeDegreesDouble(
    (Math.atan2(lab[2], lab[1]) * 180.0) / Math.PI,
  );
  const chroma = Math.sqrt(lab[1] * lab[1] + lab[2] * lab[2]);
  return (
    -0.5 +
    0.02 *
      Math.pow(chroma, 1.07) *
      Math.cos((MathUtils.sanitizeDegreesDouble(hue - 50.0) * Math.PI) / 180.0)
  );
}

function analogue(input: Hct): Hct {
  const hcts: Hct[] = [];
  for (let hue = 0.0; hue <= 360.0; hue += 1.0) {
    hcts.push(Hct.from(hue, input.chroma, input.tone));
  }
  const temperatures = hcts.map(rawTemperature);
  const inputTemperature = rawTemperature(input);
  const coldest = Math.min(...temperatures, inputTemperature);
  const warmest = Math.max(...temperatures, inputTemperature);
  const range = warmest - coldest;
  const relative = (hue: number) =>
    range === 0.0 ? 0.5 : (temperatures[hue] - coldest) / range;

  const startHue = Math.round(input.hue);
  let lastTemperature = relative(startHue);
  let total = 0.0;
  for (let i = 0; i < 360; i++) {
    const temperature = relative(MathUtils.sanitizeDegreesInt(startHue + i));
    total += Math.abs(temperature - lastTemperature);
    lastTemperature = temperature;
  }
  const step = total / ANALOGUE_DIVISIONS;

  lastTemperature = relative(startHue);
  let travelled = 0.0;
  for (let addend = 1; addend <= 360; addend++) {
    const hue = MathUtils.sanitizeDegreesInt(startHue + addend);
    const temperature = relative(hue);
    travelled += Math.abs(temperature - lastTemperature);
    if (travelled >= step) {
      return hcts[hue];
    }
    lastTemperature = temperature;
  }
  return hcts[MathUtils.sanitizeDegreesInt(startHue)];
}

/** A dark yellow-green that is not neutral reads as spoiled, so it is lightened. */
export function fixIfDisliked(hct: Hct): Hct {
  const disliked =
    Math.round(hct.hue) >= 90.0 &&
    Math.round(hct.hue) <= 111.0 &&
    Math.round(hct.chroma) > 16.0 &&
    Math.round(hct.tone) < 65.0;
  return disliked ? Hct.from(hct.hue, hct.chroma, 70.0) : hct;
}

export class DynamicScheme {
  readonly sourceColorArgb: number;
  readonly sourceColorHct: Hct;
  readonly variant: Variant;
  readonly isDark: boolean;
  readonly primaryPalette: TonalPalette;
  readonly secondaryPalette: TonalPalette;
  readonly tertiaryPalette: TonalPalette;
  readonly neutralPalette: TonalPalette;
  readonly neutralVariantPalette: TonalPalette;
  readonly errorPalette: TonalPalette;

  constructor(params: {
    sourceColorHct: Hct;
    variant: Variant;
    isDark: boolean;
    primaryPalette: TonalPalette;
    secondaryPalette: TonalPalette;
    tertiaryPalette: TonalPalette;
    neutralPalette: TonalPalette;
    neutralVariantPalette: TonalPalette;
  }) {
    this.sourceColorHct = params.sourceColorHct;
    this.sourceColorArgb = params.sourceColorHct.toInt();
    this.variant = params.variant;
    this.isDark = params.isDark;
    this.primaryPalette = params.primaryPalette;
    this.secondaryPalette = params.secondaryPalette;
    this.tertiaryPalette = params.tertiaryPalette;
    this.neutralPalette = params.neutralPalette;
    this.neutralVariantPalette = params.neutralVariantPalette;
    this.errorPalette = TonalPalette.of(25.0, 84.0);
  }

  static content(sourceColorHct: Hct, isDark: boolean): DynamicScheme {
    return new DynamicScheme({
      sourceColorHct,
      variant: Variant.content,
      isDark,
      primaryPalette: TonalPalette.of(sourceColorHct.hue, sourceColorHct.chroma),
      secondaryPalette: TonalPalette.of(
        sourceColorHct.hue,
        Math.max(sourceColorHct.chroma - 32.0, sourceColorHct.chroma * 0.5),
      ),
      tertiaryPalette: TonalPalette.fromHct(fixIfDisliked(analogue(sourceColorHct))),
      neutralPalette: TonalPalette.of(
        sourceColorHct.hue,
        sourceColorHct.chroma / 8.0,
      ),
      neutralVariantPalette: TonalPalette.of(
        sourceColorHct.hue,
        sourceColorHct.chroma / 8.0 + 4.0,
      ),
    });
  }

  static tonalSpot(sourceColorHct: Hct, isDark: boolean): DynamicScheme {
    return new DynamicScheme({
      sourceColorHct,
      variant: Variant.tonalSpot,
      isDark,
      primaryPalette: TonalPalette.of(sourceColorHct.hue, 36.0),
      secondaryPalette: TonalPalette.of(sourceColorHct.hue, 16.0),
      tertiaryPalette: TonalPalette.of(
        MathUtils.sanitizeDegreesDouble(sourceColorHct.hue + 60.0),
        24.0,
      ),
      neutralPalette: TonalPalette.of(sourceColorHct.hue, 6.0),
      neutralVariantPalette: TonalPalette.of(sourceColorHct.hue, 8.0),
    });
  }

  static monochrome(sourceColorHct: Hct, isDark: boolean): DynamicScheme {
    return new DynamicScheme({
      sourceColorHct,
      variant: Variant.monochrome,
      isDark,
      primaryPalette: TonalPalette.of(sourceColorHct.hue, 0.0),
      secondaryPalette: TonalPalette.of(sourceColorHct.hue, 0.0),
      tertiaryPalette: TonalPalette.of(sourceColorHct.hue, 0.0),
      neutralPalette: TonalPalette.of(sourceColorHct.hue, 0.0),
      neutralVariantPalette: TonalPalette.of(sourceColorHct.hue, 0.0),
    });
  }
}
