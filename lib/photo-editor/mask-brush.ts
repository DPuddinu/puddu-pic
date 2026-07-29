import type { FloatImage } from './float-image';
import { linearRgbToDisplayBytes } from './tonemap';
import { pixelsPerYieldChunk, yieldToMain } from './yield-to-main';

export const MASK_MAX_LONG_EDGE = 1024;

export function maskDimensionsForSource(sourceWidth: number, sourceHeight: number): { width: number; height: number } {
  const longEdge = Math.max(sourceWidth, sourceHeight, 1);
  if (longEdge <= MASK_MAX_LONG_EDGE) {
    return { width: Math.max(1, sourceWidth), height: Math.max(1, sourceHeight) };
  }
  const scale = MASK_MAX_LONG_EDGE / longEdge;
  return {
    width: Math.max(1, Math.round(sourceWidth * scale)),
    height: Math.max(1, Math.round(sourceHeight * scale)),
  };
}

export interface BrushStrokeParams {
  readonly size: number;
  readonly feather: number;
  readonly flow: number;
  readonly erase: boolean;
}

export type BrushStampBounds = {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
};

export function paintBrushStamp(
  alpha: Uint8Array,
  width: number,
  height: number,
  cx: number,
  cy: number,
  params: BrushStrokeParams
): BrushStampBounds | null {
  const radius = Math.max(0.5, params.size * 0.5);
  const feather = Math.max(0, Math.min(1, params.feather / 100));
  const flow = Math.max(0, Math.min(1, params.flow / 100));
  const hardness = 1 - feather;
  const softStart = Math.max(0, radius * hardness);
  const outer2 = radius * radius;
  const inner2 = softStart * softStart;
  const border2 = Math.max(1e-6, outer2 - inner2);
  const minX = Math.max(0, Math.floor(cx - radius - 1));
  const maxX = Math.min(width - 1, Math.ceil(cx + radius + 1));
  const minY = Math.max(0, Math.floor(cy - radius - 1));
  const maxY = Math.min(height - 1, Math.ceil(cy + radius + 1));
  if (minX > maxX || minY > maxY) return null;

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const dist2 = dx * dx + dy * dy;
      if (dist2 > outer2) continue;
      let coverage = 1;
      if (dist2 > inner2) {
        const ratio = Math.min(1, Math.max(0, (outer2 - dist2) / border2));
        coverage = ratio * ratio;
      }
      const delta = Math.round(255 * coverage * flow);
      if (delta <= 0) continue;
      const idx = y * width + x;
      const current = alpha[idx] ?? 0;
      alpha[idx] = params.erase
        ? Math.max(0, current - delta)
        : Math.max(current, delta);
    }
  }

  return { minX, maxX, minY, maxY };
}

export async function floatImageToJpegBlob(image: FloatImage, quality = 0.85): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not create preview canvas');
  const imageData = ctx.createImageData(image.width, image.height);
  const pixelCount = image.width * image.height;
  const chunk = pixelsPerYieldChunk();
  for (let start = 0; start < pixelCount; start += chunk) {
    const end = Math.min(start + chunk, pixelCount);
    for (let i = start, p = start * 4; i < end; i++, p += 4) {
      const [r, g, b] = linearRgbToDisplayBytes(image.data[p] ?? 0, image.data[p + 1] ?? 0, image.data[p + 2] ?? 0);
      imageData.data[p] = r;
      imageData.data[p + 1] = g;
      imageData.data[p + 2] = b;
      imageData.data[p + 3] = 255;
    }
    if (end < pixelCount) await yieldToMain();
  }
  ctx.putImageData(imageData, 0, 0);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error('Failed to encode preview JPEG'));
        else resolve(blob);
      },
      'image/jpeg',
      quality
    );
  });
}
