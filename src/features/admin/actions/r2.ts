'use server';

import { createPhotoUpload } from '@/data/uploads';

export async function getR2UploadUrlAction(
  filename: string,
  contentType: string,
  contentLength: number,
) {
  return createPhotoUpload(filename, contentType, contentLength);
}
