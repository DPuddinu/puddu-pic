export interface FloatImage {
  readonly width: number;
  readonly height: number;
  readonly data: Float32Array;
}

const FLOAT_CACHE_MAGIC = 0x31504650; // 'PPF1' little-endian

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

function forceOpaqueAlpha(image: FloatImage): FloatImage {
  const data = image.data;
  for (let i = 3; i < data.length; i += 4) {
    data[i] = 1;
  }
  return image;
}

async function decodeBitmapViaImageElement(blob: Blob): Promise<ImageBitmap> {
  const url = URL.createObjectURL(blob);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('Failed to decode image'));
      element.src = url;
    });
    return await createImageBitmap(image);
  } finally {
    URL.revokeObjectURL(url);
  }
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

export async function decodeRawBytesToFloat(bytes: ArrayBuffer): Promise<FloatImage> {
  const LibRaw = (await import('libraw-wasm')).default;
  const raw = new LibRaw();
  try {
    await raw.open(new Uint8Array(bytes), {
      outputBps: 16,
      outputColor: 1,
      useCameraWb: true,
      noAutoBright: true,
      userQual: 3,
      highlight: 1,
      gamm: [1, 1],
    });
    const image = await raw.imageData();
    if (!image) throw new Error('Failed to demosaic RAW file');
    if (image.bits === 16 && image.data instanceof Uint16Array) {
      return uint16RgbToFloat(image.data, image.width, image.height, image.colors);
    }
    if (image.data instanceof Uint8Array) {
      return uint8RgbToFloat(image.data, image.width, image.height, image.colors);
    }
    throw new Error('Unexpected RAW pixel format');
  } finally {
    raw.dispose();
  }
}
