/*
 * Ported 1:1 from chen08209/prism_ui (lib/hct/material_dynamic_colors.dart).
 */

import { DynamicColor, TonePolarity, ToneDeltaPair } from "./dynamicColor";
import { fixIfDisliked, Variant, type DynamicScheme } from "./dynamicScheme";
import { Hct } from "./hctCore";

function isContent(scheme: DynamicScheme): boolean {
  return scheme.variant === Variant.content;
}

function isMonochrome(scheme: DynamicScheme): boolean {
  return scheme.variant === Variant.monochrome;
}

function findDesiredChromaByTone(
  hue: number,
  chroma: number,
  tone: number,
  byDecreasingTone: boolean,
): number {
  let answer = tone;
  let closestToChroma = Hct.from(hue, chroma, tone);
  if (closestToChroma.chroma < chroma) {
    let chromaPeak = closestToChroma.chroma;
    while (closestToChroma.chroma < chroma) {
      answer += byDecreasingTone ? -1.0 : 1.0;
      const potentialSolution = Hct.from(hue, chroma, answer);
      if (chromaPeak > potentialSolution.chroma) break;
      if (Math.abs(potentialSolution.chroma - chroma) < 0.4) break;
      const potentialDelta = Math.abs(potentialSolution.chroma - chroma);
      const currentDelta = Math.abs(closestToChroma.chroma - chroma);
      if (potentialDelta < currentDelta) {
        closestToChroma = potentialSolution;
      }
      chromaPeak = Math.max(chromaPeak, potentialSolution.chroma);
    }
  }
  return answer;
}

export class MaterialDynamicColors {
  static highestSurface(s: DynamicScheme): DynamicColor {
    return s.isDark
      ? MaterialDynamicColors.surfaceBright
      : MaterialDynamicColors.surfaceDim;
  }

  static readonly surface = new DynamicColor({
    palette: (s) => s.neutralPalette,
    tone: (s) => (s.isDark ? 6 : 98),
    isBackground: true,
  });

  static readonly surfaceDim = new DynamicColor({
    palette: (s) => s.neutralPalette,
    tone: (s) => (s.isDark ? 6 : 87),
    isBackground: true,
  });

  static readonly surfaceBright = new DynamicColor({
    palette: (s) => s.neutralPalette,
    tone: (s) => (s.isDark ? 24 : 98),
    isBackground: true,
  });

  static readonly surfaceContainerLowest = new DynamicColor({
    palette: (s) => s.neutralPalette,
    tone: (s) => (s.isDark ? 4 : 100),
    isBackground: true,
  });

  static readonly surfaceContainerLow = new DynamicColor({
    palette: (s) => s.neutralPalette,
    tone: (s) => (s.isDark ? 10 : 96),
    isBackground: true,
  });

  static readonly surfaceContainer = new DynamicColor({
    palette: (s) => s.neutralPalette,
    tone: (s) => (s.isDark ? 12 : 94),
    isBackground: true,
  });

  static readonly surfaceContainerHigh = new DynamicColor({
    palette: (s) => s.neutralPalette,
    tone: (s) => (s.isDark ? 17 : 92),
    isBackground: true,
  });

  static readonly surfaceContainerHighest = new DynamicColor({
    palette: (s) => s.neutralPalette,
    tone: (s) => (s.isDark ? 22 : 90),
    isBackground: true,
  });

  static readonly onSurface = new DynamicColor({
    palette: (s) => s.neutralPalette,
    tone: (s) => (s.isDark ? 90 : 10),
    background: MaterialDynamicColors.highestSurface,
    contrast: 7,
  });

  static readonly onSurfaceVariant = new DynamicColor({
    palette: (s) => s.neutralVariantPalette,
    tone: (s) => (s.isDark ? 80 : 30),
    background: MaterialDynamicColors.highestSurface,
    contrast: 4.5,
  });

  static readonly inverseSurface = new DynamicColor({
    palette: (s) => s.neutralPalette,
    tone: (s) => (s.isDark ? 90 : 20),
  });

  static readonly inverseOnSurface = new DynamicColor({
    palette: (s) => s.neutralPalette,
    tone: (s) => (s.isDark ? 20 : 95),
    background: () => MaterialDynamicColors.inverseSurface,
    contrast: 7,
  });

  static readonly outline = new DynamicColor({
    palette: (s) => s.neutralVariantPalette,
    tone: (s) => (s.isDark ? 60 : 50),
    background: MaterialDynamicColors.highestSurface,
    contrast: 3,
  });

  static readonly outlineVariant = new DynamicColor({
    palette: (s) => s.neutralVariantPalette,
    tone: (s) => (s.isDark ? 30 : 80),
    background: MaterialDynamicColors.highestSurface,
    contrast: 1,
  });

  static readonly shadow = new DynamicColor({
    palette: (s) => s.neutralPalette,
    tone: () => 0,
  });

  static readonly scrim = new DynamicColor({
    palette: (s) => s.neutralPalette,
    tone: () => 0,
  });

  static readonly primary: DynamicColor = new DynamicColor({
    palette: (s) => s.primaryPalette,
    tone: (s) => {
      if (isMonochrome(s)) return s.isDark ? 100 : 0;
      return s.isDark ? 80 : 40;
    },
    isBackground: true,
    background: MaterialDynamicColors.highestSurface,
    contrast: 4.5,
    toneDeltaPair: () =>
      new ToneDeltaPair(
        MaterialDynamicColors.primaryContainer,
        MaterialDynamicColors.primary,
        10,
        TonePolarity.nearer,
        false,
      ),
  });

  static readonly onPrimary = new DynamicColor({
    palette: (s) => s.primaryPalette,
    tone: (s) => {
      if (isMonochrome(s)) return s.isDark ? 10 : 90;
      return s.isDark ? 20 : 100;
    },
    background: () => MaterialDynamicColors.primary,
    contrast: 7,
  });

  static readonly primaryContainer: DynamicColor = new DynamicColor({
    palette: (s) => s.primaryPalette,
    tone: (s) => {
      if (isContent(s)) return s.sourceColorHct.tone;
      if (isMonochrome(s)) return s.isDark ? 85 : 25;
      return s.isDark ? 30 : 90;
    },
    isBackground: true,
    background: MaterialDynamicColors.highestSurface,
    contrast: 1,
    toneDeltaPair: () =>
      new ToneDeltaPair(
        MaterialDynamicColors.primaryContainer,
        MaterialDynamicColors.primary,
        10,
        TonePolarity.nearer,
        false,
      ),
  });

  static readonly onPrimaryContainer = new DynamicColor({
    palette: (s) => s.primaryPalette,
    tone: (s) => {
      if (isContent(s)) {
        return DynamicColor.foregroundTone(
          MaterialDynamicColors.primaryContainer.tone(s),
          4.5,
        );
      }
      if (isMonochrome(s)) return s.isDark ? 0 : 100;
      return s.isDark ? 90 : 30;
    },
    background: () => MaterialDynamicColors.primaryContainer,
    contrast: 4.5,
  });

  static readonly inversePrimary = new DynamicColor({
    palette: (s) => s.primaryPalette,
    tone: (s) => (s.isDark ? 40 : 80),
    background: () => MaterialDynamicColors.inverseSurface,
    contrast: 4.5,
  });

  static readonly secondary: DynamicColor = new DynamicColor({
    palette: (s) => s.secondaryPalette,
    tone: (s) => (s.isDark ? 80 : 40),
    isBackground: true,
    background: MaterialDynamicColors.highestSurface,
    contrast: 4.5,
    toneDeltaPair: () =>
      new ToneDeltaPair(
        MaterialDynamicColors.secondaryContainer,
        MaterialDynamicColors.secondary,
        10,
        TonePolarity.nearer,
        false,
      ),
  });

  static readonly onSecondary = new DynamicColor({
    palette: (s) => s.secondaryPalette,
    tone: (s) => {
      if (isMonochrome(s)) return s.isDark ? 10 : 100;
      return s.isDark ? 20 : 100;
    },
    background: () => MaterialDynamicColors.secondary,
    contrast: 7,
  });

  static readonly secondaryContainer: DynamicColor = new DynamicColor({
    palette: (s) => s.secondaryPalette,
    tone: (s) => {
      const initialTone = s.isDark ? 30.0 : 90.0;
      if (isMonochrome(s)) return s.isDark ? 30 : 85;
      if (!isContent(s)) return initialTone;
      return findDesiredChromaByTone(
        s.secondaryPalette.hue,
        s.secondaryPalette.chroma,
        initialTone,
        !s.isDark,
      );
    },
    isBackground: true,
    background: MaterialDynamicColors.highestSurface,
    contrast: 1,
    toneDeltaPair: () =>
      new ToneDeltaPair(
        MaterialDynamicColors.secondaryContainer,
        MaterialDynamicColors.secondary,
        10,
        TonePolarity.nearer,
        false,
      ),
  });

  static readonly onSecondaryContainer = new DynamicColor({
    palette: (s) => s.secondaryPalette,
    tone: (s) => {
      if (isMonochrome(s)) return s.isDark ? 90 : 10;
      if (!isContent(s)) return s.isDark ? 90 : 30;
      return DynamicColor.foregroundTone(
        MaterialDynamicColors.secondaryContainer.tone(s),
        4.5,
      );
    },
    background: () => MaterialDynamicColors.secondaryContainer,
    contrast: 4.5,
  });

  static readonly tertiary: DynamicColor = new DynamicColor({
    palette: (s) => s.tertiaryPalette,
    tone: (s) => {
      if (isMonochrome(s)) return s.isDark ? 90 : 25;
      return s.isDark ? 80 : 40;
    },
    isBackground: true,
    background: MaterialDynamicColors.highestSurface,
    contrast: 4.5,
    toneDeltaPair: () =>
      new ToneDeltaPair(
        MaterialDynamicColors.tertiaryContainer,
        MaterialDynamicColors.tertiary,
        10,
        TonePolarity.nearer,
        false,
      ),
  });

  static readonly onTertiary = new DynamicColor({
    palette: (s) => s.tertiaryPalette,
    tone: (s) => {
      if (isMonochrome(s)) return s.isDark ? 10 : 90;
      return s.isDark ? 20 : 100;
    },
    background: () => MaterialDynamicColors.tertiary,
    contrast: 7,
  });

  static readonly tertiaryContainer: DynamicColor = new DynamicColor({
    palette: (s) => s.tertiaryPalette,
    tone: (s) => {
      if (isMonochrome(s)) return s.isDark ? 60 : 49;
      if (!isContent(s)) return s.isDark ? 30 : 90;
      const proposedHct = s.tertiaryPalette.getHct(s.sourceColorHct.tone);
      return fixIfDisliked(proposedHct).tone;
    },
    isBackground: true,
    background: MaterialDynamicColors.highestSurface,
    contrast: 1,
    toneDeltaPair: () =>
      new ToneDeltaPair(
        MaterialDynamicColors.tertiaryContainer,
        MaterialDynamicColors.tertiary,
        10,
        TonePolarity.nearer,
        false,
      ),
  });

  static readonly onTertiaryContainer = new DynamicColor({
    palette: (s) => s.tertiaryPalette,
    tone: (s) => {
      if (isMonochrome(s)) return s.isDark ? 0 : 100;
      if (!isContent(s)) return s.isDark ? 90 : 30;
      return DynamicColor.foregroundTone(
        MaterialDynamicColors.tertiaryContainer.tone(s),
        4.5,
      );
    },
    background: () => MaterialDynamicColors.tertiaryContainer,
    contrast: 4.5,
  });

  static readonly error: DynamicColor = new DynamicColor({
    palette: (s) => s.errorPalette,
    tone: (s) => (s.isDark ? 80 : 40),
    isBackground: true,
    background: MaterialDynamicColors.highestSurface,
    contrast: 4.5,
    toneDeltaPair: () =>
      new ToneDeltaPair(
        MaterialDynamicColors.errorContainer,
        MaterialDynamicColors.error,
        10,
        TonePolarity.nearer,
        false,
      ),
  });

  static readonly onError = new DynamicColor({
    palette: (s) => s.errorPalette,
    tone: (s) => (s.isDark ? 20 : 100),
    background: () => MaterialDynamicColors.error,
    contrast: 7,
  });

  static readonly errorContainer: DynamicColor = new DynamicColor({
    palette: (s) => s.errorPalette,
    tone: (s) => (s.isDark ? 30 : 90),
    isBackground: true,
    background: MaterialDynamicColors.highestSurface,
    contrast: 1,
    toneDeltaPair: () =>
      new ToneDeltaPair(
        MaterialDynamicColors.errorContainer,
        MaterialDynamicColors.error,
        10,
        TonePolarity.nearer,
        false,
      ),
  });

  static readonly onErrorContainer = new DynamicColor({
    palette: (s) => s.errorPalette,
    tone: (s) => {
      if (isMonochrome(s)) return s.isDark ? 90 : 10;
      return s.isDark ? 90 : 30;
    },
    background: () => MaterialDynamicColors.errorContainer,
    contrast: 4.5,
  });
}
