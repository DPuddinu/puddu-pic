'use server';

import { getR2UploadUrl, getR2DownloadUrl, deleteR2Object } from '@/lib/r2';

export async function getR2UploadUrlAction(filename: string, contentType: string) {
  return await getR2UploadUrl(filename, contentType);
}

export async function getR2DownloadUrlAction(key: string) {
  return await getR2DownloadUrl(key);
}

export async function deleteR2ObjectAction(key: string) {
  return await deleteR2Object(key);
}
