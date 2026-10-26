const BLUR_EDGE = 10;
const BLUR_QUALITY = 0.7;
const MAX_BLUR_DATA_URL_LENGTH = 4096;

export function isBlurDataUrl(value: string): boolean {
  return value.startsWith('data:image/jpeg;base64,') && value.length <= MAX_BLUR_DATA_URL_LENGTH;
}

export async function createBlurDataUrl(file: Blob): Promise<string | undefined> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    try {
      const longEdge = Math.max(bitmap.width, bitmap.height);
      if (longEdge === 0) return undefined;
      const scale = BLUR_EDGE / longEdge;
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) return undefined;
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';
      context.drawImage(bitmap, 0, 0, width, height);
      const url = canvas.toDataURL('image/jpeg', BLUR_QUALITY);
      return isBlurDataUrl(url) ? url : undefined;
    } finally {
      bitmap.close();
    }
  } catch {
    return undefined;
  }
}
