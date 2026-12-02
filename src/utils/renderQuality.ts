import type { LiquidGlassMode } from '@/theme/prismTokens';

export type RenderQuality = 'smooth' | 'standard' | 'beautiful';
export const RENDER_QUALITY = {
  smooth: { label: '流畅', hint: '减少光尘装饰与待机动画，关闭雨效', rain: false, blur: false, idleAnimation: false, particles: 0 },
  standard: { label: '标准', hint: '保留居民动画与天气，适量光尘', rain: true, blur: true, idleAnimation: true, particles: 6 },
  beautiful: { label: '精美', hint: '显示完整光尘、天气与居民动画', rain: true, blur: true, idleAnimation: true, particles: 24 },
} as const;
export function renderQuality(value: unknown) {
  return RENDER_QUALITY[value === 'smooth' || value === 'beautiful' ? value : 'standard'];
}
export function glassModeToRenderQuality(mode: LiquidGlassMode): RenderQuality {
  if (mode === 'ultra') return 'beautiful';
  if (mode === 'none') return 'smooth';
  return 'standard';
}
export function appRenderQuality(mode: LiquidGlassMode) {
  return RENDER_QUALITY[glassModeToRenderQuality(mode)];
}
