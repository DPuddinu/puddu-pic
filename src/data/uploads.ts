import 'server-only';

import { getR2UploadUrl } from '@/data/r2';
import { requireAdmin } from '@/data/session';

export async function createPhotoUpload(filename: string, contentType: string) {
  await requireAdmin();
  return getR2UploadUrl(filename, contentType);
}
