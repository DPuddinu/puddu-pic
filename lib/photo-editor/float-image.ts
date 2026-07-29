import { pixelsPerYieldChunk, yieldToMain } from '@/lib/photo-editor/yield-to-main';

export interface FloatImage {
  readonly width: number;
  readonly height: number;
  readonly data: Float32Array;
}

const FLOAT_CACHE_MAGIC = 0x32504650; // 'PPF2' little-endian — scene-linear RAW cache

export function encodeFloatImageCache(image: FloatImage): ArrayBuffer {
  const header = new ArrayBuffer(16);
  const view = new DataView(header);
  view.setUint32(0, FLOAT_CACHE_MAGIC, true);
  view.setUint32(4, image.width, true);
  view.setUint32(8, image.height, true);
  view.setUint32(12, 32, true);
  const out = new Uint8Array(16 + image.data.byteLength);
  out.set(new Uint8Array(header), 0);
  out.set(new Uint8Array(image.data.buffer, image.data.byteOffset, image.data.byteLength), 16);
  return out.buffer;
}

export function decodeFloatImageCache(buffer: ArrayBuffer): FloatImage | null {
  if (buffer.byteLength < 16) return null;
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== FLOAT_CACHE_MAGIC) return null;
  const width = view.getUint32(4, true);
  const height = view.getUint32(8, true);
  const bits = view.getUint32(12, true);
  if (bits !== 32 || width <= 0 || height <= 0) return null;
  const expected = width * height * 4 * 4;
  if (buffer.byteLength < 16 + expected) return null;
  const data = new Float32Array(buffer, 16, width * height * 4);
  return { width, height, data: new Float32Array(data) };
}

export async function decodeFloatImageCacheAsync(buffer: ArrayBuffer): Promise<FloatImage | null> {
  if (buffer.byteLength < 16) return null;
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== FLOAT_CACHE_MAGIC) return null;
  const width = view.getUint32(4, true);
  const height = view.getUint32(8, true);
  const bits = view.getUint32(12, true);
  if (bits !== 32 || width <= 0 || height <= 0) return null;
  const expected = width * height * 4 * 4;
  if (buffer.byteLength < 16 + expected) return null;
  const source = new Float32Array(buffer, 16, width * height * 4);
  const data = new Float32Array(source.length);
  const chunk = pixelsPerYieldChunk() * 4;
  for (let i = 0; i < source.length; i += chunk) {
    data.set(source.subarray(i, Math.min(i + chunk, source.length)), i);
    if (i + chunk < source.length) await yieldToMain();
  }
  return { width, height, data };
}

export function uint8RgbaToFloat(data: Uint8ClampedArray | Uint8Array, width: number, height: number): FloatImage {
  const out = new Float32Array(width * height * 4);
  for (let i = 0; i < data.length; i++) {
    out[i] = data[i]! / 255;
  }
  return { width, height, data: out };
}

export function uint16RgbToFloat(data: Uint16Array, width: number, height: number, colors: number): FloatImage {
  const out = new Float32Array(width * height * 4);
  const scale = 1 / 65535;
  for (let i = 0, p = 0; i < width * height; i++, p += 4) {
    const src = i * colors;
    out[p] = (data[src] ?? 0) * scale;
    out[p + 1] = (data[src + Math.min(1, colors - 1)] ?? 0) * scale;
    out[p + 2] = (data[src + Math.min(2, colors - 1)] ?? 0) * scale;
    out[p + 3] = 1;
  }
  return { width, height, data: out };
}

export async function uint16RgbToFloatAsync(
  data: Uint16Array,
  width: number,
  height: number,
  colors: number
): Promise<FloatImage> {
  const out = new Float32Array(width * height * 4);
  const scale = 1 / 65535;
  const chunk = pixelsPerYieldChunk();
  const pixelCount = width * height;
  for (let start = 0; start < pixelCount; start += chunk) {
    const end = Math.min(start + chunk, pixelCount);
    for (let i = start, p = start * 4; i < end; i++, p += 4) {
      const src = i * colors;
      out[p] = (data[src] ?? 0) * scale;
      out[p + 1] = (data[src + Math.min(1, colors - 1)] ?? 0) * scale;
      out[p + 2] = (data[src + Math.min(2, colors - 1)] ?? 0) * scale;
      out[p + 3] = 1;
    }
    if (end < pixelCount) await yieldToMain();
  }
  return { width, height, data: out };
}

export function uint8RgbToFloat(data: Uint8Array, width: number, height: number, colors: number): FloatImage {
  const out = new Float32Array(width * height * 4);
  const scale = 1 / 255;
  for (let i = 0, p = 0; i < width * height; i++, p += 4) {
    const src = i * colors;
    out[p] = (data[src] ?? 0) * scale;
    out[p + 1] = (data[src + Math.min(1, colors - 1)] ?? 0) * scale;
    out[p + 2] = (data[src + Math.min(2, colors - 1)] ?? 0) * scale;
    out[p + 3] = 1;
  }
  return { width, height, data: out };
}

export async function uint8RgbToFloatAsync(
  data: Uint8Array,
  width: number,
  height: number,
  colors: number
): Promise<FloatImage> {
  const out = new Float32Array(width * height * 4);
  const scale = 1 / 255;
  const chunk = pixelsPerYieldChunk();
  const pixelCount = width * height;
  for (let start = 0; start < pixelCount; start += chunk) {
    const end = Math.min(start + chunk, pixelCount);
    for (let i = start, p = start * 4; i < end; i++, p += 4) {
      const src = i * colors;
      out[p] = (data[src] ?? 0) * scale;
      out[p + 1] = (data[src + Math.min(1, colors - 1)] ?? 0) * scale;
      out[p + 2] = (data[src + Math.min(2, colors - 1)] ?? 0) * scale;
      out[p + 3] = 1;
    }
    if (end < pixelCount) await yieldToMain();
  }
  return { width, height, data: out };
}

function forceOpaqueAlpha(image: FloatImage): FloatImage {
  const data = image.data;
  for (let i = 3; i < data.length; i += 4) {
    data[i] = 1;
  }
  return image;
}

async function decodeBitmapViaImageElement(blob: Blob): Promise<ImageBitmap> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to decode image'));
    reader.readAsDataURL(blob);
  });
  const element = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Failed to decode image'));
    image.src = dataUrl;
  });
  return createImageBitmap(element);
}

export async function decodeRasterBitmap(blob: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(blob, {
      imageOrientation: 'from-image',
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'default',
    });
  } catch {
    try {
      return await createImageBitmap(blob, {
        premultiplyAlpha: 'none',
        colorSpaceConversion: 'default',
      });
    } catch {
      try {
        return await createImageBitmap(blob);
      } catch {
        return await decodeBitmapViaImageElement(blob);
      }
    }
  }
}

export async function decodeRasterBlobToFloat(blob: Blob): Promise<FloatImage> {
  const bitmap = await decodeRasterBitmap(blob);
  try {
    if (bitmap.width <= 0 || bitmap.height <= 0) {
      throw new Error('Decoded image has invalid dimensions');
    }

    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d', {
      willReadFrequently: true,
      alpha: true,
      colorSpace: 'srgb',
    });
    if (!ctx) throw new Error('Could not create 2D context for image decode');

    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0);

    const imageData = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
    return forceOpaqueAlpha(uint8RgbaToFloat(imageData.data, bitmap.width, bitmap.height));
  } finally {
    bitmap.close();
  }
}

async function normalizeSceneLinearExposure(image: FloatImage): Promise<FloatImage> {
  const data = image.data;
  const pixelCount = image.width * image.height;
  const sampleStep = Math.max(1, Math.floor(pixelCount / 250_000));
  const lumas: number[] = [];
  const sampleChunk = pixelsPerYieldChunk() * sampleStep;

  for (let start = 0; start < pixelCount; start += sampleChunk) {
    const end = Math.min(start + sampleChunk, pixelCount);
    for (let i = start; i < end; i += sampleStep) {
      const p = i * 4;
      const y = 0.2126 * (data[p] ?? 0) + 0.7152 * (data[p + 1] ?? 0) + 0.0722 * (data[p + 2] ?? 0);
      if (y > 1e-5) lumas.push(y);
    }
    if (end < pixelCount) await yieldToMain();
  }

  if (lumas.length < 16) return image;
  lumas.sort((a, b) => a - b);

  const at = (t: number) => lumas[Math.min(lumas.length - 1, Math.max(0, Math.floor(t * (lumas.length - 1))))]!;
  const p90 = at(0.9);
  const p995 = at(0.995);

  let fullLogSum = 0;
  let bodyLogSum = 0;
  let fullSamples = 0;
  let bodySamples = 0;
  for (const y of lumas) {
    const logY = Math.log(y);
    fullLogSum += logY;
    fullSamples += 1;
    if (y <= p90) {
      bodyLogSum += logY;
      bodySamples += 1;
    }
  }
  if (fullSamples === 0) return image;

  const fullLogAverage = Math.exp(fullLogSum / fullSamples);
  const bodyLogAverage = Math.exp(bodyLogSum / Math.max(1, bodySamples));
  const blendedLogAverage = Math.exp(0.6 * Math.log(fullLogAverage) + 0.4 * Math.log(bodyLogAverage));
  let scale = 0.16 / Math.max(blendedLogAverage, 1e-6);
  scale = Math.min(10, Math.max(0.4, scale));

  if (p995 * scale > 4) {
    scale *= 4 / (p995 * scale);
  }

  if (Math.abs(scale - 1) < 0.02) return image;

  const chunk = pixelsPerYieldChunk() * 4;
  for (let start = 0; start < data.length; start += chunk) {
    const end = Math.min(start + chunk, data.length);
    for (let i = start; i < end; i += 4) {
      data[i] = (data[i] ?? 0) * scale;
      data[i + 1] = (data[i + 1] ?? 0) * scale;
      data[i + 2] = (data[i + 2] ?? 0) * scale;
    }
    if (end < data.length) await yieldToMain();
  }
  return image;
}

/**
 * libraw-wasm posts the input to its worker with a transfer list, which detaches
 * the caller's buffer. Hand it a copy so callers can decode the same bytes twice.
 */
function transferableCopy(bytes: ArrayBuffer): Uint8Array<ArrayBuffer> {
  return new Uint8Array(bytes.slice(0));
}

export interface RawDecodeOptions {
  /**
   * Decode at half the sensor resolution. Much faster and ~4× less memory;
   * used for interactive preview while full-resolution demosaic runs in the background.
   */
  readonly halfSize?: boolean;
}

export async function decodeRawBytesToFloat(
  bytes: ArrayBuffer,
  options: RawDecodeOptions = {}
): Promise<FloatImage> {
  const LibRaw = (await import('libraw-wasm')).default;
  const raw = new LibRaw();
  try {
    await raw.open(transferableCopy(bytes), {
      outputBps: 16,
      outputColor: 1,
      useCameraWb: true,
      useCameraMatrix: 3,
      noAutoBright: true,
      userQual: 3,
      highlight: 2,
      gamm: [1, 1],
      bright: 1,
      halfSize: options.halfSize ?? false,
    });
    const image = await raw.imageData();
    if (!image) throw new Error('Failed to demosaic RAW file');
    await yieldToMain();
    let floatImage: FloatImage;
    if (image.bits === 16 && image.data instanceof Uint16Array) {
      floatImage = await uint16RgbToFloatAsync(image.data, image.width, image.height, image.colors);
    } else if (image.data instanceof Uint8Array) {
      floatImage = await uint8RgbToFloatAsync(image.data, image.width, image.height, image.colors);
    } else {
      throw new Error('Unexpected RAW pixel format');
    }
    await yieldToMain();
    return normalizeSceneLinearExposure(floatImage);
  } finally {
    raw.dispose();
  }
}
