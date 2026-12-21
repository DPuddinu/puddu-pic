import 'server-only';

import { Readable } from 'node:stream';
import sharp from 'sharp';
import { getR2Object, getR2UploadUrl, headR2Object, putR2Object } from '@/data/r2';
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
  const upload = await getR2UploadUrl(safeFilename, resolvedType, contentLength);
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

async function readR2ObjectBytes(key: string) {
  const body = await getR2Object(key);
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

export async function createPhotoPreview(originalR2Key: string): Promise<string | null> {
  await requireAdmin();
  try {
    assertStorageKey(originalR2Key);
    const uploaded = await headR2Object(originalR2Key);
    if (!uploaded || uploaded.contentLength < 1 || uploaded.contentLength > MAX_UPLOAD_BYTES) {
      return null;
    }
    const originalBytes = await readR2ObjectBytes(originalR2Key);
    const previewBytes = await encodeJpegPreview(originalBytes);
    if (previewBytes.length < 1 || previewBytes.length > MAX_UPLOAD_BYTES) {
      return null;
    }
    const previewName = previewFilename(filenameFromStorageKey(originalR2Key));
    const preview = await getR2UploadUrl(previewName, 'image/jpeg', previewBytes.length);
    await putR2Object(preview.key, previewBytes, 'image/jpeg');
    return preview.key;
  } catch {
    return null;
  }
}
