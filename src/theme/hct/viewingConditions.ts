/*
 * Ported 1:1 from chen08209/prism_ui (lib/hct/viewing_conditions.dart).
 */

import { ColorUtils, MathUtils } from "./colorMath";

export class ViewingConditions {
  static readonly sRgb = ViewingConditions.make();

  readonly backgroundYTowhitePointY: number;
  readonly aw: number;
  readonly nbb: number;
  readonly ncb: number;
  readonly c: number;
  readonly nC: number;
  readonly rgbD: readonly number[];
  readonly fl: number;
  readonly fLRoot: number;
  readonly z: number;

  private constructor(params: {
    backgroundYTowhitePointY: number;
    aw: number;
    nbb: number;
    ncb: number;
    c: number;
    nC: number;
    rgbD: readonly number[];
    fl: number;
    fLRoot: number;
    z: number;
  }) {
    this.backgroundYTowhitePointY = params.backgroundYTowhitePointY;
    this.aw = params.aw;
    this.nbb = params.nbb;
    this.ncb = params.ncb;
    this.c = params.c;
    this.nC = params.nC;
    this.rgbD = params.rgbD;
    this.fl = params.fl;
    this.fLRoot = params.fLRoot;
    this.z = params.z;
  }

  private static make(): ViewingConditions {
    const whitePoint = ColorUtils.whitePointD65();
    const adaptingLuminance =
      ((200.0 / Math.PI) * ColorUtils.yFromLstar(50.0)) / 100.0;
    const backgroundLstar = 50.0;
    const surround = 2.0;
    const xyz = whitePoint;
    const rW = xyz[0] * 0.401288 + xyz[1] * 0.650173 + xyz[2] * -0.051461;
    const gW = xyz[0] * -0.250268 + xyz[1] * 1.204414 + xyz[2] * 0.045854;
    const bW = xyz[0] * -0.002079 + xyz[1] * 0.048952 + xyz[2] * 0.953127;

    const f = 0.8 + surround / 10.0;
    const c =
      f >= 0.9
        ? MathUtils.lerp(0.59, 0.69, (f - 0.9) * 10.0)
        : MathUtils.lerp(0.525, 0.59, (f - 0.8) * 10.0);
    let d =
      f * (1.0 - (1.0 / 3.6) * Math.exp((-adaptingLuminance - 42.0) / 92.0));
    d = d > 1.0 ? 1.0 : d < 0.0 ? 0.0 : d;
    const nc = f;

    const rgbD = [
      d * (100.0 / rW) + 1.0 - d,
      d * (100.0 / gW) + 1.0 - d,
      d * (100.0 / bW) + 1.0 - d,
    ];

    const k = 1.0 / (5.0 * adaptingLuminance + 1.0);
    const k4 = k * k * k * k;
    const k4F = 1.0 - k4;

    const fl =
      k4 * adaptingLuminance +
      0.1 * k4F * k4F * Math.cbrt(5.0 * adaptingLuminance);
    const n = ColorUtils.yFromLstar(backgroundLstar) / whitePoint[1];
    const z = 1.48 + Math.sqrt(n);
    const nbb = 0.725 / Math.pow(n, 0.2);
    const ncb = nbb;

    const rgbAFactors = [
      Math.pow((fl * rgbD[0] * rW) / 100.0, 0.42),
      Math.pow((fl * rgbD[1] * gW) / 100.0, 0.42),
      Math.pow((fl * rgbD[2] * bW) / 100.0, 0.42),
    ];

    const rgbA = [
      (400.0 * rgbAFactors[0]) / (rgbAFactors[0] + 27.13),
      (400.0 * rgbAFactors[1]) / (rgbAFactors[1] + 27.13),
      (400.0 * rgbAFactors[2]) / (rgbAFactors[2] + 27.13),
    ];

    const aw = ((40.0 * rgbA[0] + 20.0 * rgbA[1] + rgbA[2]) / 20.0) * nbb;

    return new ViewingConditions({
      backgroundYTowhitePointY: n,
      aw,
      nbb,
      ncb,
      c,
      nC: nc,
      rgbD,
      fl,
      fLRoot: Math.pow(fl, 0.25),
      z,
    });
  }
}
