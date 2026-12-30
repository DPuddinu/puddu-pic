import 'server-only';

import { and, eq, lt } from 'drizzle-orm';
import { ZipArchive } from 'archiver';
import {
  photoDownloadFilename,
  readGalleryDownloadPhotos,
  uniqueDownloadFilename,
} from '@/data/downloads';
import { deleteR2Object } from '@/data/r2';
import { getR2BucketAccess } from '@/data/r2-buckets';
import { pipeReadableToR2Multipart } from '@/data/r2-multipart-sink';
import { requireAdmin } from '@/data/session';
import { db } from '@/db';
import { galleryDownloadJobs } from '@/db/schema';
import {
  parseGalleryDownloadFilters,
  type GalleryDownloadFilters,
} from '@/features/gallery/lib/gallery-download-params';
import { fillArchive } from '@/features/gallery/lib/gallery-zip-stream';

export function timestampMs(value: Date | number) {
  return value instanceof Date ? value.getTime() : value;
}

export async function loadDownloadJob(jobId: string) {
  const rows = await db
    .select()
    .from(galleryDownloadJobs)
    .where(eq(galleryDownloadJobs.id, jobId))
    .limit(1);
  return rows[0] ?? null;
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

export async function processGalleryDownloadJob(jobId: string) {
  const job = await loadDownloadJob(jobId);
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
