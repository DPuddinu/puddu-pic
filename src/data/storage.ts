import 'server-only';

import {
  computeStorageUsage,
  getCachedStorageUsage,
  type StorageUsage,
} from '@/data/storage-cache';
import { requireAdmin } from '@/data/session';

export type { StorageUsage };

export async function getAdminStorageUsage(): Promise<StorageUsage> {
  await requireAdmin();
  return getCachedStorageUsage();
}

export async function getStorageUsage(): Promise<StorageUsage> {
  await requireAdmin();
  return computeStorageUsage();
}
