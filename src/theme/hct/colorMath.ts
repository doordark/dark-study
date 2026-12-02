/*
 * Material Color Utilities CAM16/HCT math & color utilities
 * Ported 1:1 from chen08209/prism_ui (lib/hct/color_math.dart).
 */

export class MathUtils {
  static signum(num: number): number {
    if (num < 0) return -1;
    if (num === 0) return 0;
    return 1;
  }

  static lerp(start: number, stop: number, amount: number): number {
    return (1.0 - amount) * start + amount * stop;
  }

  static clampInt(min: number, max: number, input: number): number {
    if (input < min) return min;
    if (input > max) return max;
    return input | 0;
  }

  static clampDouble(min: number, max: number, input: number): number {
    if (input < min) return min;
    if (input > max) return max;
    return input;
  }

  static sanitizeDegreesInt(degrees: number): number {
    let d = (degrees | 0) % 360;
    if (d < 0) d += 360;
    return d;
  }

  static sanitizeDegreesDouble(degrees: number): number {
    let d = degrees % 360.0;
    if (d < 0) d += 360.0;
    return d;
  }

  static matrixMultiply(
    row: readonly number[],
    matrix: readonly (readonly number[])[],
  ): [number, number, number] {
    const a = row[0] * matrix[0][0] + row[1] * matrix[0][1] + row[2] * matrix[0][2];
    const b = row[0] * matrix[1][0] + row[1] * matrix[1][1] + row[2] * matrix[1][2];
    const c = row[0] * matrix[2][0] + row[1] * matrix[2][1] + row[2] * matrix[2][2];
    return [a, b, c];
  }
}

export class ColorUtils {
  private static readonly _srgbToXyz = [
    [0.41233895, 0.35762064, 0.18051042],
    [0.2126, 0.7152, 0.0722],
    [0.01932141, 0.11916382, 0.95034478],
  ];

  private static readonly _whitePointD65 = [95.047, 100.0, 108.883];

  static argbFromRgb(red: number, green: number, blue: number): number {
    return (
      ((255 << 24) |
        ((red & 255) << 16) |
        ((green & 255) << 8) |
        (blue & 255)) >>>
      0
    );
  }

  static argbFromLinrgb(linrgb: readonly number[]): number {
    const r = ColorUtils.delinearized(linrgb[0]);
    const g = ColorUtils.delinearized(linrgb[1]);
    const b = ColorUtils.delinearized(linrgb[2]);
    return ColorUtils.argbFromRgb(r, g, b);
  }

  static redFromArgb(argb: number): number {
    return (argb >>> 16) & 255;
  }

  static greenFromArgb(argb: number): number {
    return (argb >>> 8) & 255;
  }

  static blueFromArgb(argb: number): number {
    return argb & 255;
  }

  static xyzFromArgb(argb: number): [number, number, number] {
    const r = ColorUtils.linearized(ColorUtils.redFromArgb(argb));
    const g = ColorUtils.linearized(ColorUtils.greenFromArgb(argb));
    const b = ColorUtils.linearized(ColorUtils.blueFromArgb(argb));
    return MathUtils.matrixMultiply([r, g, b], ColorUtils._srgbToXyz);
  }

  static labFromArgb(argb: number): [number, number, number] {
    const linearR = ColorUtils.linearized(ColorUtils.redFromArgb(argb));
    const linearG = ColorUtils.linearized(ColorUtils.greenFromArgb(argb));
    const linearB = ColorUtils.linearized(ColorUtils.blueFromArgb(argb));
    const matrix = ColorUtils._srgbToXyz;
    const x =
      matrix[0][0] * linearR +
      matrix[0][1] * linearG +
      matrix[0][2] * linearB;
    const y =
      matrix[1][0] * linearR +
      matrix[1][1] * linearG +
      matrix[1][2] * linearB;
    const z =
      matrix[2][0] * linearR +
      matrix[2][1] * linearG +
      matrix[2][2] * linearB;
    const whitePoint = ColorUtils._whitePointD65;
    const xNormalized = x / whitePoint[0];
    const yNormalized = y / whitePoint[1];
    const zNormalized = z / whitePoint[2];
    const fx = ColorUtils._labF(xNormalized);
    const fy = ColorUtils._labF(yNormalized);
    const fz = ColorUtils._labF(zNormalized);
    const l = 116.0 * fy - 16;
    const a = 500.0 * (fx - fy);
    const b = 200.0 * (fy - fz);
    return [l, a, b];
  }

  static argbFromLstar(lstar: number): number {
    const y = ColorUtils.yFromLstar(lstar);
    const component = ColorUtils.delinearized(y);
    return ColorUtils.argbFromRgb(component, component, component);
  }

  static lstarFromArgb(argb: number): number {
    const y = ColorUtils.xyzFromArgb(argb)[1];
    return 116.0 * ColorUtils._labF(y / 100.0) - 16.0;
  }

  static yFromLstar(lstar: number): number {
    return 100.0 * ColorUtils._labInvf((lstar + 16.0) / 116.0);
  }

  static lstarFromY(y: number): number {
    return ColorUtils._labF(y / 100.0) * 116.0 - 16.0;
  }

  static linearized(rgbComponent: number): number {
    const normalized = rgbComponent / 255.0;
    if (normalized <= 0.040449936) {
      return (normalized / 12.92) * 100.0;
    }
    return Math.pow((normalized + 0.055) / 1.055, 2.4) * 100.0;
  }

  static delinearized(rgbComponent: number): number {
    const normalized = rgbComponent / 100.0;
    let delinearized = 0.0;
    if (normalized <= 0.0031308) {
      delinearized = normalized * 12.92;
    } else {
      delinearized = 1.055 * Math.pow(normalized, 1.0 / 2.4) - 0.055;
    }
    return MathUtils.clampInt(0, 255, Math.round(delinearized * 255.0));
  }

  static whitePointD65(): readonly number[] {
    return ColorUtils._whitePointD65;
  }

  private static _labF(t: number): number {
    const e = 216.0 / 24389.0;
    const kappa = 24389.0 / 27.0;
    if (t > e) {
      return Math.cbrt(t);
    }
    return (kappa * t + 16) / 116;
  }

  private static _labInvf(ft: number): number {
    const e = 216.0 / 24389.0;
    const kappa = 24389.0 / 27.0;
    const ft3 = ft * ft * ft;
    if (ft3 > e) {
      return ft3;
    }
    return (116 * ft - 16) / kappa;
  }
}
