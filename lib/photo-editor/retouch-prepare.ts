import type { FloatImage } from './float-image';
import { linearRgbToDisplayBytes } from './tonemap';
import {
  downsampleRgbaNearest,
  retouchDimensionsForSource,
  splitFrequencySeparation,
  type RetouchBuffers,
} from './retouch-fs';

export type RetouchSourceBackup =
  | { readonly kind: 'raster'; readonly bitmap: ImageBitmap }
  | { readonly kind: 'float'; readonly data: Float32Array; readonly width: number; readonly height: number };

function floatToDisplayRgba(data: Float32Array, width: number, height: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4);
  for (let i = 0, p = 0; i < width * height; i++, p += 4) {
    const [r, g, b] = linearRgbToDisplayBytes(data[p] ?? 0, data[p + 1] ?? 0, data[p + 2] ?? 0);
    out[p] = r;
    out[p + 1] = g;
    out[p + 2] = b;
    out[p + 3] = 255;
  }
  return out;
}

async function bitmapToRgba(bitmap: ImageBitmap): Promise<{ data: Uint8ClampedArray; width: number; height: number }> {
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Could not read image for retouch');
  ctx.drawImage(bitmap, 0, 0);
  const imageData = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
  return { data: imageData.data, width: bitmap.width, height: bitmap.height };
}

export async function prepareRetouchBuffers(
  source: RetouchSourceBackup,
  medianRadius: number
): Promise<RetouchBuffers> {
  let rgba: Uint8ClampedArray;
  let width: number;
  let height: number;

  if (source.kind === 'raster') {
    const read = await bitmapToRgba(source.bitmap);
    rgba = read.data;
    width = read.width;
    height = read.height;
  } else {
    width = source.width;
    height = source.height;
    rgba = floatToDisplayRgba(source.data, width, height);
  }

  const dims = retouchDimensionsForSource(width, height);
  const working =
    dims.width === width && dims.height === height
      ? rgba
      : downsampleRgbaNearest(rgba, width, height, dims.width, dims.height);

  return splitFrequencySeparation(working, dims.width, dims.height, medianRadius);
}
