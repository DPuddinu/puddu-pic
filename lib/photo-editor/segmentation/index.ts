import type { AiMaskKind } from '../types';
import { segmentPerson } from './person';
import { featherAlpha, invertAlpha, resampleAlpha } from './resample';
import { segmentSky } from './sky';

export type SegmentMaskOptions = {
  readonly kind: AiMaskKind;
  readonly image: TexImageSource;
  readonly imageBlob: Blob;
  readonly width: number;
  readonly height: number;
  readonly feather?: number;
};

export async function segmentMask(options: SegmentMaskOptions): Promise<Uint8Array> {
  const { kind, image, imageBlob, width, height } = options;
  const feather = Math.max(0, options.feather ?? 0);

  let sourceAlpha: Uint8Array;
  let sourceWidth: number;
  let sourceHeight: number;

  if (kind === 'sky') {
    const sky = await segmentSky(imageBlob);
    sourceAlpha = sky.alpha;
    sourceWidth = sky.width;
    sourceHeight = sky.height;
  } else {
    const person = await segmentPerson(image);
    sourceAlpha = kind === 'background' ? invertAlpha(person.alpha) : person.alpha;
    sourceWidth = person.width;
    sourceHeight = person.height;
  }

  const resampled = resampleAlpha(sourceAlpha, sourceWidth, sourceHeight, width, height);
  const radius = Math.round((feather / 100) * 4);
  return featherAlpha(resampled, width, height, radius);
}

export async function blobFromTexImageSource(image: TexImageSource, quality = 0.85): Promise<Blob> {
  const canvas = document.createElement('canvas');
  if (image instanceof ImageBitmap || image instanceof HTMLImageElement || image instanceof HTMLCanvasElement) {
    canvas.width = image.width;
    canvas.height = image.height;
  } else if (image instanceof OffscreenCanvas) {
    canvas.width = image.width;
    canvas.height = image.height;
  } else if ('videoWidth' in image) {
    canvas.width = image.videoWidth;
    canvas.height = image.videoHeight;
  } else {
    throw new Error('Unsupported image source for segmentation');
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not create segmentation canvas');
  ctx.drawImage(image as CanvasImageSource, 0, 0);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error('Failed to encode segmentation JPEG'));
        else resolve(blob);
      },
      'image/jpeg',
      quality
    );
  });
}
