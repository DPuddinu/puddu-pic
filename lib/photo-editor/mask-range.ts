import { clamp01 } from '@/lib/math';
import type { MaskColorRange, MaskLuminanceRange } from './types';

export function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) * 0.5;
  const delta = max - min;
  if (delta < 1e-6) return { h: 0, s: 0, l: l * 100 };

  const s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let h = 0;
  if (max === r) h = ((g - b) / delta) % 6;
  else if (max === g) h = (b - r) / delta + 2;
  else h = (r - g) / delta + 4;
  h *= 60;
  if (h < 0) h += 360;
  return { h, s: s * 100, l: l * 100 };
}

export function rgbLuminance(r: number, g: number, b: number): number {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) * 100;
}

export function hueDistanceDegrees(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

export function sampleRgbaAtUv(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  uvX: number,
  uvY: number
): { r: number; g: number; b: number } {
  const x = Math.min(width - 1, Math.max(0, Math.floor(uvX * width)));
  const y = Math.min(height - 1, Math.max(0, Math.floor(uvY * height)));
  const i = (y * width + x) * 4;
  return {
    r: (rgba[i] ?? 0) / 255,
    g: (rgba[i + 1] ?? 0) / 255,
    b: (rgba[i + 2] ?? 0) / 255,
  };
}

export function rgbaFromImageBitmap(
  bitmap: ImageBitmap | HTMLCanvasElement | OffscreenCanvas,
  width: number,
  height: number
): Uint8ClampedArray {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return new Uint8ClampedArray(canvas.width * canvas.height * 4);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
}

function colorDistance(
  h: number,
  s: number,
  l: number,
  target: MaskColorRange
): number {
  const hueWeight = 0.7;
  const satWeight = 0.2;
  const lumWeight = 0.1;
  const dh = hueDistanceDegrees(h, target.hue) / 180;
  const ds = Math.abs(s - target.saturation) / 100;
  const dl = Math.abs(l - target.luminance) / 100;
  return Math.sqrt(dh * dh * hueWeight + ds * ds * satWeight + dl * dl * lumWeight);
}

export function colorRangeCoverage(distance: number, range: number, softness: number): number {
  const threshold = Math.max(0.02, (range / 100) * 0.85);
  const soft = clamp01(softness / 100) * threshold;
  const hard = Math.max(0, threshold - soft);
  if (distance <= hard) return 1;
  if (distance >= threshold || soft <= 1e-6) return 0;
  return clamp01(1 - (distance - hard) / soft);
}

export function luminanceRangeCoverage(luma: number, range: MaskLuminanceRange): number {
  const lo = Math.min(range.min, range.max);
  const hi = Math.max(range.min, range.max);
  const soft = Math.max(0, range.softness) * 0.5;
  if (luma >= lo && luma <= hi) return 1;
  if (soft <= 1e-6) return 0;
  if (luma < lo) return clamp01(1 - (lo - luma) / soft);
  return clamp01(1 - (luma - hi) / soft);
}

export function fillColorRangeMask(
  alpha: Uint8Array,
  width: number,
  height: number,
  rgba: Uint8ClampedArray | Uint8Array,
  colorRange: MaskColorRange
) {
  const pixels = width * height;
  for (let i = 0; i < pixels; i++) {
    const p = i * 4;
    const r = (rgba[p] ?? 0) / 255;
    const g = (rgba[p + 1] ?? 0) / 255;
    const b = (rgba[p + 2] ?? 0) / 255;
    const hsl = rgbToHsl(r, g, b);
    const distance = colorDistance(hsl.h, hsl.s, hsl.l, colorRange);
    alpha[i] = Math.round(255 * colorRangeCoverage(distance, colorRange.range, colorRange.softness));
  }
}

export function fillLuminanceRangeMask(
  alpha: Uint8Array,
  width: number,
  height: number,
  rgba: Uint8ClampedArray | Uint8Array,
  luminanceRange: MaskLuminanceRange
) {
  const pixels = width * height;
  for (let i = 0; i < pixels; i++) {
    const p = i * 4;
    const r = (rgba[p] ?? 0) / 255;
    const g = (rgba[p + 1] ?? 0) / 255;
    const b = (rgba[p + 2] ?? 0) / 255;
    const luma = rgbLuminance(r, g, b);
    alpha[i] = Math.round(255 * luminanceRangeCoverage(luma, luminanceRange));
  }
}

export function bakeColorRangeAlpha(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  colorRange: MaskColorRange
): Uint8Array {
  const alpha = new Uint8Array(width * height);
  fillColorRangeMask(alpha, width, height, rgba, colorRange);
  return alpha;
}

export function bakeLuminanceRangeAlpha(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  luminanceRange: MaskLuminanceRange
): Uint8Array {
  const alpha = new Uint8Array(width * height);
  fillLuminanceRangeMask(alpha, width, height, rgba, luminanceRange);
  return alpha;
}

export function defaultColorRangeFromSample(r: number, g: number, b: number): MaskColorRange {
  const hsl = rgbToHsl(r, g, b);
  return {
    hue: hsl.h,
    saturation: hsl.s,
    luminance: hsl.l,
    range: 40,
    softness: 40,
  };
}

export function defaultLuminanceRangeFromSample(r: number, g: number, b: number): MaskLuminanceRange {
  const luma = rgbLuminance(r, g, b);
  const half = 18;
  return {
    min: Math.max(0, luma - half),
    max: Math.min(100, luma + half),
    softness: 20,
  };
}
