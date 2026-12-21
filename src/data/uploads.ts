import 'server-only';

import { Readable } from 'node:stream';
import sharp from 'sharp';
import { getR2BucketAccess, pickFillR2Bucket } from '@/data/r2-buckets';
import { getR2Object, getR2UploadUrl, headR2Object, nextR2ObjectKey, putR2Object } from '@/data/r2';
import { requireAdmin } from '@/data/session';
import {
  assertStorageKey,
  assertUploadContentType,
  filenameFromStorageKey,
  resolveUploadContentType,
  sanitizeUploadFilename,
} from '@/data/upload-validation';

export const MAX_UPLOAD_BYTES = 200 * 1024 * 1024;
export const PREVIEW_MAX_EDGE = 2560;
export const PREVIEW_JPEG_QUALITY = 85;

export async function createPhotoUpload(
  filename: string,
  contentType: string,
  contentLength: number,
) {
  await requireAdmin();
  const safeFilename = sanitizeUploadFilename(filename);
  const resolvedType = resolveUploadContentType(safeFilename, contentType);
  assertUploadContentType(safeFilename, resolvedType);
  if (!Number.isInteger(contentLength) || contentLength < 1 || contentLength > MAX_UPLOAD_BYTES) {
    throw new Error('Invalid upload size');
  }
  const bucket = await pickFillR2Bucket(contentLength);
  const upload = await getR2UploadUrl(bucket, safeFilename, resolvedType, contentLength);
  return { ...upload, contentType: resolvedType };
}

export function previewFilename(filename: string) {
  const safeFilename = sanitizeUploadFilename(filename);
  const dot = safeFilename.lastIndexOf('.');
  const stem = dot > 0 ? safeFilename.slice(0, dot) : safeFilename;
  return sanitizeUploadFilename(`${stem || 'preview'}_preview.jpg`);
}

export async function encodeJpegPreview(input: Buffer | Uint8Array) {
  return sharp(input, { failOn: 'none' })
    .rotate()
    .resize({
      width: PREVIEW_MAX_EDGE,
      height: PREVIEW_MAX_EDGE,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .jpeg({ quality: PREVIEW_JPEG_QUALITY })
    .toBuffer();
}

async function readR2ObjectBytes(bucketId: string, key: string) {
  const bucket = await getR2BucketAccess(bucketId);
  const body = await getR2Object(bucket, key);
  if (typeof body.transformToByteArray === 'function') {
    return Buffer.from(await body.transformToByteArray());
  }
  if (body instanceof Readable) {
    const chunks: Buffer[] = [];
    for await (const chunk of body) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  }
  throw new Error(`R2 object body is not readable: ${key}`);
}

export async function createPhotoPreview(
  originalR2Key: string,
  bucketId: string,
): Promise<string | null> {
  await requireAdmin();
  try {
    assertStorageKey(originalR2Key);
    const bucket = await getR2BucketAccess(bucketId);
    const uploaded = await headR2Object(bucket, originalR2Key);
    if (!uploaded || uploaded.contentLength < 1 || uploaded.contentLength > MAX_UPLOAD_BYTES) {
      return null;
    }
    const originalBytes = await readR2ObjectBytes(bucket.id, originalR2Key);
    const previewBytes = await encodeJpegPreview(originalBytes);
    if (previewBytes.length < 1 || previewBytes.length > MAX_UPLOAD_BYTES) {
      return null;
    }
    const previewName = previewFilename(filenameFromStorageKey(originalR2Key));
    const previewKey = nextR2ObjectKey(previewName);
    await putR2Object(bucket, previewKey, previewBytes, 'image/jpeg');
    return previewKey;
  } catch {
    return null;
  }
}
