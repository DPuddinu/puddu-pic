import 'server-only';

import { and, asc, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import { ZipArchive } from 'archiver';
import { db } from '@/db';
import { galleryDownloadJobs } from '@/db/schema';
import {
  assertGalleryDownloadAccess,
  getGalleryDownloadMeta,
  readGalleryDownloadPhotos,
  photoDownloadFilename,
  sanitizeZipBasename,
  uniqueDownloadFilename,
} from '@/data/downloads';
import {
  parseGalleryDownloadFilters,
  type GalleryDownloadFilters,
} from '@/features/gallery/lib/gallery-download-params';
import { fillArchive } from '@/features/gallery/lib/gallery-zip-stream';
import { pipeReadableToR2Multipart } from '@/data/r2-multipart-sink';
import { getR2BucketAccess, pickFillR2Bucket } from '@/data/r2-buckets';
import { deleteR2Object, getR2DownloadUrl } from '@/data/r2';
import { requireAdmin } from '@/data/session';
import { DOWNLOAD_JOB_TTL_MS } from '@/features/gallery/lib/download-constants';

export type DownloadJobStatus = 'pending' | 'processing' | 'ready' | 'failed';

function isJobStatus(value: string): value is DownloadJobStatus {
  return value === 'pending' || value === 'processing' || value === 'ready' || value === 'failed';
}

function timestampMs(value: Date | number) {
  return value instanceof Date ? value.getTime() : value;
}

async function sweepExpiredDownloadJobs() {
  const expired = await db
    .select()
    .from(galleryDownloadJobs)
    .where(lt(galleryDownloadJobs.expiresAt, new Date()));

  await Promise.all(
    expired.map(async (job) => {
      if (job.r2Key) {
        try {
          const bucket = await getR2BucketAccess(job.bucketId);
          await deleteR2Object(bucket, job.r2Key);
        } catch {
          // ignore cleanup errors
        }
      }
      await db.delete(galleryDownloadJobs).where(eq(galleryDownloadJobs.id, job.id));
    }),
  );
}

export async function createGalleryDownloadJob(filters: GalleryDownloadFilters) {
  await assertGalleryDownloadAccess(filters.galleryId);
  await sweepExpiredDownloadJobs();
  const gallery = await getGalleryDownloadMeta(filters.galleryId);
  if (!gallery) {
    throw new Error('Gallery not found');
  }

  const photos = await readGalleryDownloadPhotos(filters);
  if (photos.length === 0) {
    throw new Error('No photos to download');
  }

  const windowStart = new Date(Date.now() - 15 * 60 * 1000);
  const recentCount = await db
    .select({ count: sql<number>`count(*)` })
    .from(galleryDownloadJobs)
    .where(
      and(
        eq(galleryDownloadJobs.galleryId, filters.galleryId),
        gte(galleryDownloadJobs.createdAt, windowStart),
      ),
    )
    .then((rows) => Number(rows[0]?.count ?? 0));
  if (recentCount >= 5) {
    throw new Error('Too many download jobs');
  }

  const activeJobs = await db
    .select({ id: galleryDownloadJobs.id })
    .from(galleryDownloadJobs)
    .where(
      and(
        eq(galleryDownloadJobs.galleryId, filters.galleryId),
        inArray(galleryDownloadJobs.status, ['pending', 'processing']),
      ),
    );
  if (activeJobs.length >= 3) {
    throw new Error('Too many download jobs');
  }

  const zipName = `${sanitizeZipBasename(gallery.name)}.zip`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + DOWNLOAD_JOB_TTL_MS);
  const r2Key = `downloads/${filters.galleryId}/${Date.now()}-${zipName}`;
  const bucket = await pickFillR2Bucket(1);

  const [job] = await db
    .insert(galleryDownloadJobs)
    .values({
      galleryId: filters.galleryId,
      filtersJson: JSON.stringify(filters),
      status: 'pending',
      r2Key,
      bucketId: bucket.id,
      zipName,
      photoCount: photos.length,
      processedCount: 0,
      nextIndex: 0,
      createdAt: now,
      updatedAt: now,
      expiresAt,
    })
    .returning();

  if (!job) {
    throw new Error('Failed to create download job');
  }

  const activeAfterInsert = await db
    .select({ id: galleryDownloadJobs.id })
    .from(galleryDownloadJobs)
    .where(
      and(
        eq(galleryDownloadJobs.galleryId, filters.galleryId),
        inArray(galleryDownloadJobs.status, ['pending', 'processing']),
      ),
    )
    .orderBy(asc(galleryDownloadJobs.createdAt), asc(galleryDownloadJobs.id));
  const rank = activeAfterInsert.findIndex((activeJob) => activeJob.id === job.id);
  const recentAfterInsert = await db
    .select({ count: sql<number>`count(*)` })
    .from(galleryDownloadJobs)
    .where(
      and(
        eq(galleryDownloadJobs.galleryId, filters.galleryId),
        gte(galleryDownloadJobs.createdAt, windowStart),
      ),
    )
    .then((rows) => Number(rows[0]?.count ?? 0));
  if (rank >= 3 || recentAfterInsert > 5) {
    await db.delete(galleryDownloadJobs).where(eq(galleryDownloadJobs.id, job.id));
    throw new Error('Too many download jobs');
  }

  return job;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseStoredFilters(filtersJson: string): GalleryDownloadFilters {
  const parsed: unknown = JSON.parse(filtersJson);
  if (!isRecord(parsed)) {
    throw new Error('Invalid filters');
  }
  const result = parseGalleryDownloadFilters({
    galleryId: parsed.galleryId,
    minRating: parsed.minRating,
    color: parsed.color,
    searchTerm: parsed.searchTerm,
  });
  if ('error' in result) {
    throw new Error('Invalid filters');
  }
  return result.filters;
}

function jobLeaseWhere(jobId: string, leaseId: string) {
  return and(eq(galleryDownloadJobs.id, jobId), eq(galleryDownloadJobs.leaseId, leaseId));
}

async function loadJob(jobId: string) {
  const rows = await db
    .select()
    .from(galleryDownloadJobs)
    .where(eq(galleryDownloadJobs.id, jobId))
    .limit(1);
  return rows[0] ?? null;
}

export async function getGalleryDownloadJob(jobId: string) {
  const job = await loadJob(jobId);
  if (!job) return null;
  await assertGalleryDownloadAccess(job.galleryId);
  return job;
}

export async function processGalleryDownloadJob(jobId: string) {
  const job = await loadJob(jobId);
  if (!job) return;

  if (job.status === 'ready' || job.status === 'failed') {
    return;
  }

  const leaseId = crypto.randomUUID();
  if (job.status === 'pending') {
    const claimed = await db
      .update(galleryDownloadJobs)
      .set({ status: 'processing', leaseId, updatedAt: new Date(), error: null })
      .where(and(eq(galleryDownloadJobs.id, jobId), eq(galleryDownloadJobs.status, 'pending')))
      .returning({ id: galleryDownloadJobs.id });
    if (claimed.length === 0) return;
  } else if (job.status === 'processing') {
    const claimed = await db
      .update(galleryDownloadJobs)
      .set({ leaseId, updatedAt: new Date(), error: null })
      .where(
        and(
          eq(galleryDownloadJobs.id, jobId),
          eq(galleryDownloadJobs.status, 'processing'),
          lt(galleryDownloadJobs.updatedAt, new Date(Date.now() - 60_000)),
        ),
      )
      .returning({ id: galleryDownloadJobs.id });
    if (claimed.length === 0) return;
  } else {
    return;
  }

  const now = new Date();
  if (timestampMs(job.expiresAt) <= now.getTime()) {
    if (job.r2Key) {
      try {
        const bucket = await getR2BucketAccess(job.bucketId);
        await deleteR2Object(bucket, job.r2Key);
      } catch {
        // ignore cleanup errors
      }
    }
    await db.delete(galleryDownloadJobs).where(jobLeaseWhere(jobId, leaseId));
    return;
  }

  await db
    .update(galleryDownloadJobs)
    .set({ status: 'processing', updatedAt: now, error: null })
    .where(jobLeaseWhere(jobId, leaseId));

  let filters: GalleryDownloadFilters;
  try {
    filters = parseStoredFilters(job.filtersJson);
  } catch {
    await db
      .update(galleryDownloadJobs)
      .set({
        status: 'failed',
        error: 'Invalid job filters',
        updatedAt: new Date(),
      })
      .where(jobLeaseWhere(jobId, leaseId));
    return;
  }

  const photos = await readGalleryDownloadPhotos(filters);
  if (photos.length === 0) {
    await db
      .update(galleryDownloadJobs)
      .set({
        status: 'failed',
        error: 'No photos to download',
        updatedAt: new Date(),
      })
      .where(jobLeaseWhere(jobId, leaseId));
    return;
  }

  const usedFilenames = new Map<string, number>();
  const entries = photos.map((photo) => ({
    r2Key: photo.r2Key,
    bucketId: photo.bucketId,
    filename: uniqueDownloadFilename(
      photoDownloadFilename(photo.filename, photo.r2Key),
      usedFilenames,
    ),
  }));

  const r2Key = job.r2Key ?? `downloads/${filters.galleryId}/${jobId}.zip`;
  const bucket = await getR2BucketAccess(job.bucketId);
  const archive = new ZipArchive({ store: true });
  const heartbeat = setInterval(() => {
    void db
      .update(galleryDownloadJobs)
      .set({ updatedAt: new Date() })
      .where(jobLeaseWhere(jobId, leaseId));
  }, 15_000);

  try {
    const uploadPromise = pipeReadableToR2Multipart({
      bucket,
      key: r2Key,
      contentType: 'application/zip',
      source: archive,
    });

    const fillPromise = fillArchive(
      archive,
      entries,
      () => false,
      async (processedCount) => {
        await db
          .update(galleryDownloadJobs)
          .set({
            processedCount,
            nextIndex: processedCount,
            updatedAt: new Date(),
          })
          .where(jobLeaseWhere(jobId, leaseId));
      },
    ).catch((error: unknown) => {
      if (!archive.destroyed) {
        archive.destroy(error instanceof Error ? error : new Error(String(error)));
      }
      throw error;
    });

    await Promise.all([fillPromise, uploadPromise]);

    await db
      .update(galleryDownloadJobs)
      .set({
        status: 'ready',
        r2Key,
        processedCount: entries.length,
        nextIndex: entries.length,
        photoCount: entries.length,
        updatedAt: new Date(),
        error: null,
      })
      .where(jobLeaseWhere(jobId, leaseId));
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Zip job failed';
    await db
      .update(galleryDownloadJobs)
      .set({
        status: 'failed',
        error: message,
        updatedAt: new Date(),
      })
      .where(jobLeaseWhere(jobId, leaseId));
  } finally {
    clearInterval(heartbeat);
  }
}

export async function runGalleryDownloadJob(jobId: string) {
  await requireAdmin();
  await processGalleryDownloadJob(jobId);
}

export async function galleryDownloadJobPublicView(jobId: string) {
  const job = await loadJob(jobId);
  if (!job) return null;
  await assertGalleryDownloadAccess(job.galleryId);

  const now = new Date();
  if (timestampMs(job.expiresAt) <= now.getTime()) {
    if (job.r2Key) {
      try {
        const bucket = await getR2BucketAccess(job.bucketId);
        await deleteR2Object(bucket, job.r2Key);
      } catch {
        // ignore
      }
    }
    await db.delete(galleryDownloadJobs).where(eq(galleryDownloadJobs.id, jobId));
    return null;
  }

  const status = isJobStatus(job.status) ? job.status : 'failed';
  let downloadUrl: string | undefined;
  if (status === 'ready' && job.r2Key) {
    const bucket = await getR2BucketAccess(job.bucketId);
    downloadUrl = await getR2DownloadUrl(bucket, job.r2Key, job.zipName);
  }

  return {
    id: job.id,
    status,
    zipName: job.zipName,
    photoCount: job.photoCount,
    processedCount: job.processedCount,
    error: job.error ? 'Download job failed' : null,
    downloadUrl,
  };
}
