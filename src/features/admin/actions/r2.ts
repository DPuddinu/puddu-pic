'use server';

import { createPhotoUpload } from '@/data/uploads';

export async function getR2UploadUrlAction(filename: string, contentType: string) {
  return createPhotoUpload(filename, contentType);
}
