/*
 * Ported 1:1 from chen08209/prism_ui (lib/hct/hct.dart).
 */

import { ColorUtils, MathUtils } from "./colorMath";
import { HctSolver } from "./hctSolver";
import { ViewingConditions } from "./viewingConditions";

function hueAndChroma(argb: number): { hue: number; chroma: number } {
  const viewingConditions = ViewingConditions.sRgb;
  const xyz = ColorUtils.xyzFromArgb(argb);
  const x = xyz[0];
  const y = xyz[1];
  const z = xyz[2];

  const rC = 0.401288 * x + 0.650173 * y - 0.051461 * z;
  const gC = -0.250268 * x + 1.204414 * y + 0.045854 * z;
  const bC = -0.002079 * x + 0.048952 * y + 0.953127 * z;

  const rD = viewingConditions.rgbD[0] * rC;
  const gD = viewingConditions.rgbD[1] * gC;
  const bD = viewingConditions.rgbD[2] * bC;

  const rAF = Math.pow((viewingConditions.fl * Math.abs(rD)) / 100.0, 0.42);
  const gAF = Math.pow((viewingConditions.fl * Math.abs(gD)) / 100.0, 0.42);
  const bAF = Math.pow((viewingConditions.fl * Math.abs(bD)) / 100.0, 0.42);
  const rA = (MathUtils.signum(rD) * 400.0 * rAF) / (rAF + 27.13);
  const gA = (MathUtils.signum(gD) * 400.0 * gAF) / (gAF + 27.13);
  const bA = (MathUtils.signum(bD) * 400.0 * bAF) / (bAF + 27.13);

  const a = (11.0 * rA + -12.0 * gA + bA) / 11.0;
  const b = (rA + gA - 2.0 * bA) / 9.0;
  const u = (20.0 * rA + 20.0 * gA + 21.0 * bA) / 20.0;
  const p2 = (40.0 * rA + 20.0 * gA + bA) / 20.0;

  const atanDegrees = (Math.atan2(b, a) * 180.0) / Math.PI;
  const hue =
    atanDegrees < 0
      ? atanDegrees + 360.0
      : atanDegrees >= 360
        ? atanDegrees - 360
        : atanDegrees;

  const ac = p2 * viewingConditions.nbb;
  const j =
    100.0 *
    Math.pow(
      ac / viewingConditions.aw,
      viewingConditions.c * viewingConditions.z,
    );

  const huePrime = hue < 20.14 ? hue + 360 : hue;
  const eHue = (1.0 / 4.0) * (Math.cos((huePrime * Math.PI) / 180.0 + 2.0) + 3.8);
  const p1 =
    (50000.0 / 13.0) * eHue * viewingConditions.nC * viewingConditions.ncb;
  const t = (p1 * Math.sqrt(a * a + b * b)) / (u + 0.305);
  const alpha =
    Math.pow(t, 0.9) *
    Math.pow(
      1.64 - Math.pow(0.29, viewingConditions.backgroundYTowhitePointY),
      0.73,
    );
  return { hue, chroma: alpha * Math.sqrt(j / 100.0) };
}

export class Hct {
  private readonly _argb: number;
  readonly hue: number;
  readonly chroma: number;
  readonly tone: number;

  private constructor(argb: number, cam: { hue: number; chroma: number }) {
    this._argb = argb >>> 0;
    this.hue = cam.hue;
    this.chroma = cam.chroma;
    this.tone = ColorUtils.lstarFromArgb(this._argb);
  }

  static fromInt(argb: number): Hct {
    const unsigned = argb >>> 0;
    return new Hct(unsigned, hueAndChroma(unsigned));
  }

  static from(hue: number, chroma: number, tone: number): Hct {
    return Hct.fromInt(HctSolver.solveToInt(hue, chroma, tone));
  }

  toInt(): number {
    return this._argb;
  }
}
