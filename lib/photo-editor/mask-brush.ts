import type { FloatImage } from './float-image';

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

export function paintBrushStamp(
  alpha: Uint8Array,
  width: number,
  height: number,
  cx: number,
  cy: number,
  params: BrushStrokeParams
) {
  const radius = Math.max(0.5, params.size * 0.5);
  const feather = Math.max(0, Math.min(1, params.feather / 100));
  const flow = Math.max(0, Math.min(1, params.flow / 100));
  const softStart = radius * (1 - feather);
  const minX = Math.max(0, Math.floor(cx - radius - 1));
  const maxX = Math.min(width - 1, Math.ceil(cx + radius + 1));
  const minY = Math.max(0, Math.floor(cy - radius - 1));
  const maxY = Math.min(height - 1, Math.ceil(cy + radius + 1));

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > radius) continue;
      let coverage = 1;
      if (dist > softStart) {
        coverage = 1 - (dist - softStart) / Math.max(1e-6, radius - softStart);
      }
      const delta = Math.round(255 * coverage * flow);
      const idx = y * width + x;
      const current = alpha[idx] ?? 0;
      alpha[idx] = params.erase
        ? Math.max(0, current - delta)
        : Math.min(255, current + delta);
    }
  }
}

export async function floatImageToJpegBlob(image: FloatImage, quality = 0.85): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not create preview canvas');
  const imageData = ctx.createImageData(image.width, image.height);
  for (let i = 0, p = 0; i < image.width * image.height; i++, p += 4) {
    imageData.data[p] = Math.round(Math.min(1, Math.max(0, image.data[p] ?? 0)) * 255);
    imageData.data[p + 1] = Math.round(Math.min(1, Math.max(0, image.data[p + 1] ?? 0)) * 255);
    imageData.data[p + 2] = Math.round(Math.min(1, Math.max(0, image.data[p + 2] ?? 0)) * 255);
    imageData.data[p + 3] = 255;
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
