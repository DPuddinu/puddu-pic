'use server';

import { createPhotoPreview, createPhotoUpload } from '@/data/uploads';

export async function getR2UploadUrlAction(
  filename: string,
  contentType: string,
  contentLength: number,
) {
  return createPhotoUpload(filename, contentType, contentLength);
}

export async function createPhotoPreviewAction(originalR2Key: string, bucketId: string) {
  return createPhotoPreview(originalR2Key, bucketId);
}
