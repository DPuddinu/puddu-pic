import 'server-only';

import { cacheLife, cacheTag } from 'next/cache';
import { sql } from 'drizzle-orm';
import { measureR2BucketUsage } from '@/data/r2-buckets';
import { STORAGE_LIMIT_BYTES } from '@/data/r2-fill';
import { db } from '@/db';
import { photos } from '@/db/schema';

export type StorageUsage = {
  count: number;
  usedBytes: number;
  limit: number;
};

export async function computeStorageUsage(): Promise<StorageUsage> {
  const [countRows, usage] = await Promise.all([
    db.select({ count: sql<number>`count(*)` }).from(photos),
    measureR2BucketUsage(),
  ]);
  let usedBytes = 0;
  for (const bytes of usage.usedBytesById.values()) {
    usedBytes += bytes;
  }
  return {
    count: Number(countRows[0]?.count ?? 0),
    usedBytes,
    limit: STORAGE_LIMIT_BYTES * Math.max(usage.buckets.length, 1),
  };
}

export async function getCachedStorageUsage(): Promise<StorageUsage> {
  'use cache';
  cacheTag('photos', 'galleries');
  cacheLife('max');
  return computeStorageUsage();
}
