'use server';

import { getR2UploadUrl } from '@/lib/r2';
import { requireAuth } from '@/lib/auth';

export async function getR2UploadUrlAction(filename: string, contentType: string) {
  await requireAuth();
  return await getR2UploadUrl(filename, contentType);
}
