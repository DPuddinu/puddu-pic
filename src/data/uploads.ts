import 'server-only';

import { getR2UploadUrl } from '@/data/r2';
import { requireAdmin } from '@/data/session';
import {
  assertUploadContentType,
  resolveUploadContentType,
  sanitizeUploadFilename,
} from '@/data/upload-validation';

export const MAX_UPLOAD_BYTES = 200 * 1024 * 1024;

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
