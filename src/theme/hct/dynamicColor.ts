/*
 * Ported 1:1 from chen08209/prism_ui (lib/hct/dynamic_color.dart).
 */

import { ColorUtils, MathUtils } from "./colorMath";
import type { DynamicScheme } from "./dynamicScheme";
import type { Hct } from "./hctCore";
import type { TonalPalette } from "./tonalPalette";

export enum TonePolarity {
  lighter = "lighter",
  nearer = "nearer",
}

export class ToneDeltaPair {
  constructor(
    readonly roleA: DynamicColor,
    readonly roleB: DynamicColor,
    readonly delta: number,
    readonly polarity: TonePolarity,
    readonly stayTogether: boolean,
  ) {}
}

export class Contrast {
  static ratioOfTones(toneA: number, toneB: number): number {
    const a = MathUtils.clampDouble(0.0, 100.0, toneA);
    const b = MathUtils.clampDouble(0.0, 100.0, toneB);
    return Contrast._ratioOfYs(ColorUtils.yFromLstar(a), ColorUtils.yFromLstar(b));
  }

  private static _ratioOfYs(y1: number, y2: number): number {
    const lighter = y1 > y2 ? y1 : y2;
    const darker = lighter === y2 ? y1 : y2;
    return (lighter + 5.0) / (darker + 5.0);
  }

  static lighter(tone: number, ratio: number): number {
    if (tone < 0.0 || tone > 100.0) return -1.0;
    const darkY = ColorUtils.yFromLstar(tone);
    const lightY = ratio * (darkY + 5.0) - 5.0;
    const realContrast = Contrast._ratioOfYs(lightY, darkY);
    const delta = Math.abs(realContrast - ratio);
    if (realContrast < ratio && delta > 0.04) return -1.0;
    const returnValue = ColorUtils.lstarFromY(lightY) + 0.4;
    if (returnValue < 0 || returnValue > 100) return -1.0;
    return returnValue;
  }

  static darker(tone: number, ratio: number): number {
    if (tone < 0.0 || tone > 100.0) return -1.0;
    const lightY = ColorUtils.yFromLstar(tone);
    const darkY = (lightY + 5.0) / ratio - 5.0;
    const realContrast = Contrast._ratioOfYs(lightY, darkY);
    const delta = Math.abs(realContrast - ratio);
    if (realContrast < ratio && delta > 0.04) return -1.0;
    const returnValue = ColorUtils.lstarFromY(darkY) - 0.4;
    if (returnValue < 0 || returnValue > 100) return -1.0;
    return returnValue;
  }

  static lighterUnsafe(tone: number, ratio: number): number {
    const lighterSafe = Contrast.lighter(tone, ratio);
    return lighterSafe < 0.0 ? 100.0 : lighterSafe;
  }

  static darkerUnsafe(tone: number, ratio: number): number {
    const darkerSafe = Contrast.darker(tone, ratio);
    return darkerSafe < 0.0 ? 0.0 : darkerSafe;
  }
}

export class DynamicColor {
  readonly palette: (scheme: DynamicScheme) => TonalPalette;
  readonly tone: (scheme: DynamicScheme) => number;
  readonly isBackground: boolean;
  readonly background?: (scheme: DynamicScheme) => DynamicColor;
  readonly secondBackground?: (scheme: DynamicScheme) => DynamicColor;
  readonly contrast?: number;
  readonly toneDeltaPair?: (scheme: DynamicScheme) => ToneDeltaPair;

  private readonly _hctCache = new WeakMap<DynamicScheme, Hct>();

  constructor(params: {
    palette: (scheme: DynamicScheme) => TonalPalette;
    tone: (scheme: DynamicScheme) => number;
    isBackground?: boolean;
    background?: (scheme: DynamicScheme) => DynamicColor;
    secondBackground?: (scheme: DynamicScheme) => DynamicColor;
    contrast?: number;
    toneDeltaPair?: (scheme: DynamicScheme) => ToneDeltaPair;
  }) {
    this.palette = params.palette;
    this.tone = params.tone;
    this.isBackground = params.isBackground ?? false;
    this.background = params.background;
    this.secondBackground = params.secondBackground;
    this.contrast = params.contrast;
    this.toneDeltaPair = params.toneDeltaPair;
  }

  getArgb(scheme: DynamicScheme): number {
    return this.getHct(scheme).toInt();
  }

  getHct(scheme: DynamicScheme): Hct {
    const cached = this._hctCache.get(scheme);
    if (cached) return cached;
    const tone = this.getTone(scheme);
    const answer = this.palette(scheme).getHct(tone);
    this._hctCache.set(scheme, answer);
    return answer;
  }

  getTone(scheme: DynamicScheme): number {
    if (this.toneDeltaPair) {
      const pair = this.toneDeltaPair(scheme);
      const roleA = pair.roleA;
      const roleB = pair.roleB;
      const delta = pair.delta;
      const polarity = pair.polarity;
      const stayTogether = pair.stayTogether;

      const bg = this.background!(scheme);
      const bgTone = bg.getTone(scheme);

      const aIsNearer =
        polarity === TonePolarity.nearer ||
        (polarity === TonePolarity.lighter && !scheme.isDark);
      const nearer = aIsNearer ? roleA : roleB;
      const farther = aIsNearer ? roleB : roleA;
      const amNearer = this === nearer;
      const expansionDir = scheme.isDark ? 1 : -1;

      const nContrast = nearer.contrast!;
      const fContrast = farther.contrast!;

      const nInitialTone = nearer.tone(scheme);
      let nTone =
        Contrast.ratioOfTones(bgTone, nInitialTone) >= nContrast
          ? nInitialTone
          : DynamicColor.foregroundTone(bgTone, nContrast);
      const fInitialTone = farther.tone(scheme);
      let fTone =
        Contrast.ratioOfTones(bgTone, fInitialTone) >= fContrast
          ? fInitialTone
          : DynamicColor.foregroundTone(bgTone, fContrast);

      if ((fTone - nTone) * expansionDir < delta) {
        fTone = MathUtils.clampDouble(0, 100, nTone + delta * expansionDir);
        if ((fTone - nTone) * expansionDir < delta) {
          nTone = MathUtils.clampDouble(0, 100, fTone - delta * expansionDir);
        }
      }

      if (50 <= nTone && nTone < 60) {
        if (expansionDir > 0) {
          nTone = 60;
          fTone = Math.max(fTone, nTone + delta * expansionDir);
        } else {
          nTone = 49;
          fTone = Math.min(fTone, nTone + delta * expansionDir);
        }
      } else if (50 <= fTone && fTone < 60) {
        if (stayTogether) {
          if (expansionDir > 0) {
            nTone = 60;
            fTone = Math.max(fTone, nTone + delta * expansionDir);
          } else {
            nTone = 49;
            fTone = Math.min(fTone, nTone + delta * expansionDir);
          }
        } else {
          fTone = expansionDir > 0 ? 60 : 49;
        }
      }

      return amNearer ? nTone : fTone;
    }

    let answer = this.tone(scheme);
    if (!this.background) {
      return answer;
    }

    const bgTone = this.background(scheme).getTone(scheme);
    const desiredRatio = this.contrast!;

    if (Contrast.ratioOfTones(bgTone, answer) < desiredRatio) {
      answer = DynamicColor.foregroundTone(bgTone, desiredRatio);
    }

    if (this.isBackground && 50 <= answer && answer < 60) {
      if (Contrast.ratioOfTones(49, bgTone) >= desiredRatio) {
        answer = 49;
      } else {
        answer = 60;
      }
    }

    if (this.secondBackground) {
      const bgTone1 = this.background(scheme).getTone(scheme);
      const bgTone2 = this.secondBackground(scheme).getTone(scheme);
      const upper = Math.max(bgTone1, bgTone2);
      const lower = Math.min(bgTone1, bgTone2);

      if (
        Contrast.ratioOfTones(upper, answer) >= desiredRatio &&
        Contrast.ratioOfTones(lower, answer) >= desiredRatio
      ) {
        return answer;
      }

      const lightOption = Contrast.lighter(upper, desiredRatio);
      const darkOption = Contrast.darker(lower, desiredRatio);

      const availables: number[] = [];
      if (lightOption !== -1) availables.push(lightOption);
      if (darkOption !== -1) availables.push(darkOption);

      const prefersLight =
        DynamicColor.tonePrefersLightForeground(bgTone1) ||
        DynamicColor.tonePrefersLightForeground(bgTone2);
      if (prefersLight) {
        return lightOption < 0 ? 100 : lightOption;
      }
      if (availables.length === 1) {
        return availables[0];
      }
      return darkOption < 0 ? 0 : darkOption;
    }

    return answer;
  }

  static foregroundTone(bgTone: number, ratio: number): number {
    const lighterTone = Contrast.lighterUnsafe(bgTone, ratio);
    const darkerTone = Contrast.darkerUnsafe(bgTone, ratio);
    const lighterRatio = Contrast.ratioOfTones(lighterTone, bgTone);
    const darkerRatio = Contrast.ratioOfTones(darkerTone, bgTone);
    const preferLighter = DynamicColor.tonePrefersLightForeground(bgTone);

    if (preferLighter) {
      const negligibleDifference =
        Math.abs(lighterRatio - darkerRatio) < 0.1 &&
        lighterRatio < ratio &&
        darkerRatio < ratio;
      return lighterRatio >= ratio ||
        lighterRatio >= darkerRatio ||
        negligibleDifference
        ? lighterTone
        : darkerTone;
    }
    return darkerRatio >= ratio || darkerRatio >= lighterRatio
      ? darkerTone
      : lighterTone;
  }

  static enableLightForeground(tone: number): number {
    if (
      DynamicColor.tonePrefersLightForeground(tone) &&
      !DynamicColor.toneAllowsLightForeground(tone)
    ) {
      return 49.0;
    }
    return tone;
  }

  static tonePrefersLightForeground(tone: number): boolean {
    return Math.round(tone) < 60;
  }

  static toneAllowsLightForeground(tone: number): boolean {
    return Math.round(tone) <= 49;
  }
}
