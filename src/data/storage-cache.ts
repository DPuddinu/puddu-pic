import 'server-only';

import { cacheLife, cacheTag } from 'next/cache';
import { sql } from 'drizzle-orm';
import { getR2TotalSizeForKeys } from '@/data/r2';
import { db } from '@/db';
import { galleryDownloadJobs, photos } from '@/db/schema';

const STORAGE_LIMIT_BYTES = 10 * 1024 * 1024 * 1024;

export type StorageUsage = {
  count: number;
  usedBytes: number;
  limit: number;
};

async function collectReferencedR2Keys(): Promise<string[]> {
  const [photoRows, jobRows] = await Promise.all([
    db
      .select({
        r2Key: photos.r2Key,
        previewR2Key: photos.previewR2Key,
        floatCacheR2Key: photos.floatCacheR2Key,
      })
      .from(photos),
    db.select({ r2Key: galleryDownloadJobs.r2Key }).from(galleryDownloadJobs),
  ]);

  const keys = new Set<string>();
  for (const photo of photoRows) {
    if (photo.r2Key) keys.add(photo.r2Key);
    if (photo.previewR2Key) keys.add(photo.previewR2Key);
    if (photo.floatCacheR2Key) keys.add(photo.floatCacheR2Key);
  }
  for (const job of jobRows) {
    if (job.r2Key) keys.add(job.r2Key);
  }
  return [...keys];
}

export async function computeStorageUsage(): Promise<StorageUsage> {
  const [countRows, referencedKeys] = await Promise.all([
    db.select({ count: sql<number>`count(*)` }).from(photos),
    collectReferencedR2Keys(),
  ]);
  const usedBytes = await getR2TotalSizeForKeys(referencedKeys);
  return {
    count: Number(countRows[0]?.count ?? 0),
    usedBytes,
    limit: STORAGE_LIMIT_BYTES,
  };
}

export async function getCachedStorageUsage(): Promise<StorageUsage> {
  'use cache';
  cacheTag('photos', 'galleries');
  cacheLife('max');
  return computeStorageUsage();
}
