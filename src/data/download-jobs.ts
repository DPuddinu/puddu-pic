import 'server-only';

import { eq } from 'drizzle-orm';
import { ZipArchive } from 'archiver';
import { db } from '@/db';
import { galleryDownloadJobs } from '@/db/schema';
import {
  getGalleryDownloadMeta,
  readGalleryDownloadPhotos,
  photoDownloadFilename,
  sanitizeZipBasename,
  uniqueDownloadFilename,
} from '@/data/downloads';
import type { GalleryDownloadFilters } from '@/features/gallery/lib/gallery-download-params';
import { fillArchive } from '@/features/gallery/lib/gallery-zip-stream';
import { pipeReadableToR2Multipart } from '@/data/r2-multipart-sink';
import { deleteR2Object, getR2DownloadUrl } from '@/data/r2';
import { verifySession } from '@/data/session';
import { DOWNLOAD_JOB_TTL_MS } from '@/features/gallery/lib/download-constants';

export type DownloadJobStatus = 'pending' | 'processing' | 'ready' | 'failed';

function isJobStatus(value: string): value is DownloadJobStatus {
  return value === 'pending' || value === 'processing' || value === 'ready' || value === 'failed';
}

function timestampMs(value: Date | number) {
  return value instanceof Date ? value.getTime() : value;
}

export async function createGalleryDownloadJob(filters: GalleryDownloadFilters) {
  await verifySession();
  const gallery = await getGalleryDownloadMeta(filters.galleryId);
  if (!gallery) {
    throw new Error('Gallery not found');
  }

  const photos = await readGalleryDownloadPhotos(filters);
  if (photos.length === 0) {
    throw new Error('No photos to download');
  }

  const zipName = `${sanitizeZipBasename(gallery.name)}.zip`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + DOWNLOAD_JOB_TTL_MS);
  const r2Key = `downloads/${filters.galleryId}/${Date.now()}-${zipName}`;

  const [job] = await db
    .insert(galleryDownloadJobs)
    .values({
      galleryId: filters.galleryId,
      filtersJson: JSON.stringify(filters),
      status: 'pending',
      r2Key,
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

  return job;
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
  await verifySession();
  return loadJob(jobId);
}

export async function processGalleryDownloadJob(jobId: string) {
  const job = await loadJob(jobId);
  if (!job) return;

  if (job.status === 'ready' || job.status === 'failed') {
    return;
  }

  const now = new Date();
  if (timestampMs(job.expiresAt) <= now.getTime()) {
    if (job.r2Key) {
      try {
        await deleteR2Object(job.r2Key);
      } catch {
        // ignore cleanup errors
      }
    }
    await db.delete(galleryDownloadJobs).where(eq(galleryDownloadJobs.id, jobId));
    return;
  }

  await db
    .update(galleryDownloadJobs)
    .set({ status: 'processing', updatedAt: now, error: null })
    .where(eq(galleryDownloadJobs.id, jobId));

  let filters: GalleryDownloadFilters;
  try {
    const parsed: unknown = JSON.parse(job.filtersJson);
    if (typeof parsed !== 'object' || parsed === null) {
      throw new Error('Invalid filters');
    }
    filters = parsed as GalleryDownloadFilters;
  } catch {
    await db
      .update(galleryDownloadJobs)
      .set({
        status: 'failed',
        error: 'Invalid job filters',
        updatedAt: new Date(),
      })
      .where(eq(galleryDownloadJobs.id, jobId));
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
      .where(eq(galleryDownloadJobs.id, jobId));
    return;
  }

  const usedFilenames = new Map<string, number>();
  const entries = photos.map((photo) => ({
    r2Key: photo.r2Key,
    filename: uniqueDownloadFilename(
      photoDownloadFilename(photo.filename, photo.r2Key),
      usedFilenames,
    ),
  }));

  const r2Key = job.r2Key ?? `downloads/${filters.galleryId}/${jobId}.zip`;
  const archive = new ZipArchive({ store: true });

  try {
    const uploadPromise = pipeReadableToR2Multipart({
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
          .where(eq(galleryDownloadJobs.id, jobId));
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
      .where(eq(galleryDownloadJobs.id, jobId));
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Zip job failed';
    await db
      .update(galleryDownloadJobs)
      .set({
        status: 'failed',
        error: message,
        updatedAt: new Date(),
      })
      .where(eq(galleryDownloadJobs.id, jobId));
  }
}

export async function runGalleryDownloadJob(jobId: string) {
  await verifySession();
  await processGalleryDownloadJob(jobId);
}

export async function galleryDownloadJobPublicView(jobId: string) {
  await verifySession();
  const job = await loadJob(jobId);
  if (!job) return null;

  const now = new Date();
  if (timestampMs(job.expiresAt) <= now.getTime()) {
    if (job.r2Key) {
      try {
        await deleteR2Object(job.r2Key);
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
    downloadUrl = await getR2DownloadUrl(job.r2Key, job.zipName);
  }

  return {
    id: job.id,
    status,
    zipName: job.zipName,
    photoCount: job.photoCount,
    processedCount: job.processedCount,
    error: job.error,
    downloadUrl,
  };
}
