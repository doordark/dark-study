/*
 * Ported 1:1 from chen08209/prism_ui (lib/hct/tonal_palette.dart).
 */

import { Hct } from "./hctCore";

export class TonalPalette {
  readonly hue: number;
  readonly chroma: number;
  private readonly _cache = new Map<number, number>();

  private constructor(hue: number, chroma: number) {
    this.hue = hue;
    this.chroma = chroma;
  }

  static of(hue: number, chroma: number): TonalPalette {
    return new TonalPalette(hue, chroma);
  }

  static fromHct(hct: Hct): TonalPalette {
    return new TonalPalette(hct.hue, hct.chroma);
  }

  get(tone: number): number {
    const key = tone | 0;
    let cached = this._cache.get(key);
    if (cached === undefined) {
      cached = Hct.from(this.hue, this.chroma, key).toInt();
      this._cache.set(key, cached);
    }
    return cached;
  }

  getHct(tone: number): Hct {
    return Hct.from(this.hue, this.chroma, tone);
  }
}
