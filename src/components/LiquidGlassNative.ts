import type { ComponentRef, ComponentType, RefAttributes } from "react";
import { Platform, type View, type ViewProps } from "react-native";
import { requireNativeView, requireOptionalNativeModule } from "expo";

export type PrismGlassPreset =
  | "regular"
  | "pill"
  | "lens"
  | "alert"
  | "menu"
  | "tinted"
  | "card"
  | "sheet";

export type NativeGlassPreset = "legacy" | PrismGlassPreset;

export interface NativeLiquidGlassViewProps extends ViewProps {
  blurTargetId?: number;
  allowTargetLookup?: boolean;
  blurRadius: number;
  cornerRadius: number;
  isDark: boolean;
  tintRgba: [number, number, number, number];
  accentRgb: [number, number, number];
  reflectionRgb: [number, number, number];
  refractionStrength: number;
  dispersion: number;
  saturation: number;
  rimStrength: number;
  reflectionStrength: number;
  luminanceLift: number;
  // FlClash prism_ui optical props
  preset?: NativeGlassPreset;
  refreshToken?: number;
  qualityTier?: "none" | "standard" | "ultra";
  haze?: number;
  hazeBlur?: number;
  bevel?: number;
  refractionDepth?: number;
  brightness?: number;
  contrast?: number;
  rimWidth?: number;
  rimTail?: number;
  rimFocus?: number;
  rimAdded?: number;
  endShade?: number;
  rimBlur?: number;
  hairline?: number;
  hairlineSide?: number;
  alertShine?: number;
  glowX?: number;
  glowY?: number;
  glowStrength?: number;
  glowReach?: number;
  glowWash?: number;
  lensZoom?: number;
  lensLift?: number;
  paused?: boolean;
}

const MODULE_NAME = "DarkStudyLiquidGlass";
const isAndroid = Platform.OS === "android";
const androidSdk = isAndroid ? Number(Platform.Version) : 0;

const nativeModule =
  isAndroid && androidSdk >= 31
    ? requireOptionalNativeModule<{
        supportsDockContentLens?: () => boolean;
        supportsThemeCrossFade?: () => boolean;
        supportsSamplingPause?: () => boolean;
        captureThemeCrossFade?: (maxHoldMs: number) => Promise<boolean>;
        revealThemeCrossFade?: (durationMs: number) => Promise<boolean>;
      }>(MODULE_NAME)
    : null;
const hasNativeModule = !!nativeModule;

export const hasNativeLiquidGlass = hasNativeModule;
export const hasAgslLiquidGlass = hasNativeModule && androidSdk >= 33;
export const supportsNativeLiquidGlassPause = (() => {
  try {
    return Boolean(nativeModule?.supportsSamplingPause?.());
  } catch {
    return false;
  }
})();

export function supportsNativeThemeCrossFade(): boolean {
  try {
    return Boolean(nativeModule?.revealThemeCrossFade && nativeModule.supportsThemeCrossFade?.());
  } catch {
    return false;
  }
}

export async function captureNativeThemeCrossFade(maxHoldMs = 260): Promise<boolean> {
  if (!nativeModule?.captureThemeCrossFade) return false;
  try {
    return await nativeModule.captureThemeCrossFade(maxHoldMs);
  } catch {
    return false;
  }
}

export const NativeLiquidGlassView: ComponentType<NativeLiquidGlassViewProps> | null =
  hasNativeModule
    ? requireNativeView<NativeLiquidGlassViewProps>(MODULE_NAME, "LiquidGlassView")
    : null;

export const NativeLiquidGlassTargetView: ComponentType<
  ViewProps & RefAttributes<ComponentRef<typeof View>>
> | null = hasNativeModule
  ? requireNativeView<ViewProps & RefAttributes<ComponentRef<typeof View>>>(
      MODULE_NAME,
      "LiquidGlassTargetView",
    )
  : null;

export interface NativeDockContentLensProps extends ViewProps {
  lensFrame?: [left: number, top: number, width: number, height: number, lift: number];
  slotGeometry?: [
    firstCenter: number,
    pitch: number,
    slotCount: number,
    trackHeight: number,
    bleed: number,
  ];
  isDark?: boolean;
  inkColor: number;
  dispersionEnabled: boolean;
}

export const NativeDockContentLensView = nativeModule?.supportsDockContentLens?.()
  ? requireNativeView<NativeDockContentLensProps>(MODULE_NAME, "DockContentLensView")
  : null;

export async function revealNativeThemeCrossFade(durationMs: number): Promise<boolean> {
  try {
    return (await nativeModule?.revealThemeCrossFade?.(durationMs)) ?? false;
  } catch {
    return false;
  }
}
