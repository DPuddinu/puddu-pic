import 'server-only';

import { asc, eq, isNull } from 'drizzle-orm';
import { db } from '@/db';
import { galleryDownloadJobs, photos, r2Buckets } from '@/db/schema';
import { decryptR2Secret, encryptR2Secret } from '@/data/r2-secret';
import { pickFillBucket, readEnvR2Bucket, STORAGE_LIMIT_BYTES } from '@/data/r2-fill';
import { getR2TotalSizeForKeys, verifyR2BucketAccess, type R2BucketAccess } from '@/data/r2';
import { requireAdmin } from '@/data/session';

export type R2BucketPublic = {
  id: string;
  label: string;
  bucketName: string;
  usedBytes: number;
  limit: number;
  filling: boolean;
};

type BucketRow = typeof r2Buckets.$inferSelect;

let bootstrapPromise: Promise<void> | null = null;

function toAccess(row: BucketRow): R2BucketAccess {
  return {
    id: row.id,
    bucketName: row.bucketName,
    accountId: row.accountId,
    accessKeyId: row.accessKeyId,
    secretAccessKey: decryptR2Secret(row.secretCiphertext),
  };
}

async function listBucketRows() {
  return db.select().from(r2Buckets).orderBy(asc(r2Buckets.createdAt), asc(r2Buckets.id));
}

async function bootstrapR2Buckets() {
  const existing = await listBucketRows();
  let defaultBucketId = existing[0]?.id;
  if (!defaultBucketId) {
    const envBucket = readEnvR2Bucket();
    const [inserted] = await db
      .insert(r2Buckets)
      .values({
        label: envBucket.label,
        bucketName: envBucket.bucketName,
        accountId: envBucket.accountId,
        accessKeyId: envBucket.accessKeyId,
        secretCiphertext: encryptR2Secret(envBucket.secretAccessKey),
      })
      .returning({ id: r2Buckets.id });
    if (!inserted) {
      throw new Error('Failed to register the default R2 bucket');
    }
    defaultBucketId = inserted.id;
  }

  await db.update(photos).set({ bucketId: defaultBucketId }).where(isNull(photos.bucketId));
  await db
    .update(galleryDownloadJobs)
    .set({ bucketId: defaultBucketId })
    .where(isNull(galleryDownloadJobs.bucketId));
}

export async function ensureR2Buckets() {
  if (!bootstrapPromise) {
    bootstrapPromise = bootstrapR2Buckets().catch((error: unknown) => {
      bootstrapPromise = null;
      throw error;
    });
  }
  await bootstrapPromise;
}

export async function listR2BucketAccess(): Promise<R2BucketAccess[]> {
  await ensureR2Buckets();
  const rows = await listBucketRows();
  return rows.map(toAccess);
}

export async function getR2BucketAccess(
  bucketId: string | null | undefined,
): Promise<R2BucketAccess> {
  await ensureR2Buckets();
  if (bucketId) {
    const row = await db
      .select()
      .from(r2Buckets)
      .where(eq(r2Buckets.id, bucketId))
      .then((rows) => rows[0]);
    if (!row) {
      throw new Error('R2 bucket not found');
    }
    return toAccess(row);
  }
  const rows = await listBucketRows();
  const first = rows[0];
  if (!first) {
    throw new Error('R2 bucket not found');
  }
  return toAccess(first);
}

async function collectReferencedKeysByBucket() {
  await ensureR2Buckets();
  const buckets = await listR2BucketAccess();
  const defaultBucketId = buckets[0]?.id;
  const keysByBucket = new Map<string, Set<string>>();
  for (const bucket of buckets) {
    keysByBucket.set(bucket.id, new Set());
  }

  const [photoRows, jobRows] = await Promise.all([
    db
      .select({
        bucketId: photos.bucketId,
        r2Key: photos.r2Key,
        previewR2Key: photos.previewR2Key,
        floatCacheR2Key: photos.floatCacheR2Key,
      })
      .from(photos),
    db
      .select({
        bucketId: galleryDownloadJobs.bucketId,
        r2Key: galleryDownloadJobs.r2Key,
      })
      .from(galleryDownloadJobs),
  ]);

  const addKey = (bucketId: string | null, key: string | null) => {
    if (!key) return;
    const resolvedId = bucketId ?? defaultBucketId;
    if (!resolvedId) return;
    const keys = keysByBucket.get(resolvedId) ?? new Set<string>();
    keys.add(key);
    keysByBucket.set(resolvedId, keys);
  };

  for (const photo of photoRows) {
    addKey(photo.bucketId, photo.r2Key);
    addKey(photo.bucketId, photo.previewR2Key);
    addKey(photo.bucketId, photo.floatCacheR2Key);
  }
  for (const job of jobRows) {
    addKey(job.bucketId, job.r2Key);
  }

  return { buckets, keysByBucket };
}

export async function measureR2BucketUsage() {
  const { buckets, keysByBucket } = await collectReferencedKeysByBucket();
  const usedBytesById = new Map<string, number>();
  await Promise.all(
    buckets.map(async (bucket) => {
      const keys = [...(keysByBucket.get(bucket.id) ?? [])];
      usedBytesById.set(bucket.id, await getR2TotalSizeForKeys(bucket, keys));
    }),
  );
  return { buckets, usedBytesById };
}

export async function pickFillR2Bucket(incomingBytes: number) {
  const { buckets, usedBytesById } = await measureR2BucketUsage();
  const bucket = pickFillBucket(buckets, usedBytesById, incomingBytes, STORAGE_LIMIT_BYTES);
  if (!bucket) {
    throw new Error('All storage buckets are full');
  }
  return bucket;
}

export async function listAdminR2Buckets(): Promise<R2BucketPublic[]> {
  await requireAdmin();
  const [{ usedBytesById }, rows] = await Promise.all([measureR2BucketUsage(), listBucketRows()]);
  const filling = pickFillBucket(rows, usedBytesById, 1, STORAGE_LIMIT_BYTES);
  return rows.map((bucket) => ({
    id: bucket.id,
    label: bucket.label,
    bucketName: bucket.bucketName,
    usedBytes: usedBytesById.get(bucket.id) ?? 0,
    limit: STORAGE_LIMIT_BYTES,
    filling: filling?.id === bucket.id,
  }));
}

function requireBucketField(value: string, name: string) {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error(`${name} is required`);
  }
  return trimmed;
}

export async function addR2Bucket(input: {
  label: string;
  bucketName: string;
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
}) {
  await requireAdmin();
  await ensureR2Buckets();
  const label = requireBucketField(input.label, 'Label');
  const bucketName = requireBucketField(input.bucketName, 'Bucket name');
  const accountId = requireBucketField(input.accountId, 'Account ID');
  const accessKeyId = requireBucketField(input.accessKeyId, 'Access key ID');
  const secretAccessKey = requireBucketField(input.secretAccessKey, 'Secret access key');

  const access: R2BucketAccess = {
    id: 'pending',
    bucketName,
    accountId,
    accessKeyId,
    secretAccessKey,
  };
  try {
    await verifyR2BucketAccess(access);
  } catch {
    throw new Error('Could not access that R2 bucket');
  }

  const [inserted] = await db
    .insert(r2Buckets)
    .values({
      label,
      bucketName,
      accountId,
      accessKeyId,
      secretCiphertext: encryptR2Secret(secretAccessKey),
    })
    .returning();
  if (!inserted) {
    throw new Error('Failed to add R2 bucket');
  }
  return {
    id: inserted.id,
    label: inserted.label,
    bucketName: inserted.bucketName,
  };
}
