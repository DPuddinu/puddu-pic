import 'server-only';

import { and, asc, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import { loadDownloadJob, timestampMs } from '@/data/download-jobs-worker';
import {
  assertGalleryDownloadAccess,
  getGalleryDownloadMeta,
  readGalleryDownloadPhotos,
  sanitizeZipBasename,
} from '@/data/downloads';
import { deleteR2Object, getR2DownloadUrl } from '@/data/r2';
import { getR2BucketAccess, pickFillR2Bucket } from '@/data/r2-buckets';
import { db } from '@/db';
import { galleryDownloadJobs } from '@/db/schema';
import { DOWNLOAD_JOB_TTL_MS } from '@/features/gallery/lib/download-constants';
import type { GalleryDownloadFilters } from '@/features/gallery/lib/gallery-download-params';

export { processGalleryDownloadJob, runGalleryDownloadJob } from '@/data/download-jobs-worker';

export type DownloadJobStatus = 'pending' | 'processing' | 'ready' | 'failed';

function isJobStatus(value: string): value is DownloadJobStatus {
  return value === 'pending' || value === 'processing' || value === 'ready' || value === 'failed';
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

export async function getGalleryDownloadJob(jobId: string) {
  const job = await loadDownloadJob(jobId);
  if (!job) return null;
  await assertGalleryDownloadAccess(job.galleryId);
  return job;
}

export async function galleryDownloadJobPublicView(jobId: string) {
  const job = await loadDownloadJob(jobId);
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
