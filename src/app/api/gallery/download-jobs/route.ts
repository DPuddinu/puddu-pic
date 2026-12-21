import { after } from 'next/server';
import { NextResponse } from 'next/server';
import { ApiError } from '@/data/api-csrf';
import { parseJsonObject, withApiHandler } from '@/data/api-http';
import { parseGalleryDownloadFilters } from '@/features/gallery/lib/gallery-download-params';
import { assertGalleryDownloadAccess } from '@/data/downloads';
import { createGalleryDownloadJob, processGalleryDownloadJob } from '@/data/download-jobs';
import { NATIVE_STREAM_MAX_PHOTOS } from '@/features/gallery/lib/download-constants';
import { assertDownloadAllowed } from '@/data/download-limit';

export const maxDuration = 300;

export async function POST(request: Request) {
  return withApiHandler(request, async () => {
    await assertDownloadAllowed('job', request);
    const body = await parseJsonObject(request);
    const parsed = parseGalleryDownloadFilters(body);
    if ('error' in parsed) {
      return NextResponse.json({ error: parsed.error }, { status: parsed.status });
    }

    await assertGalleryDownloadAccess(parsed.filters.galleryId);

    try {
      const job = await createGalleryDownloadJob(parsed.filters);
      const jobId = job.id;

      after(async () => {
        await processGalleryDownloadJob(jobId);
      });

      return NextResponse.json({
        jobId: job.id,
        photoCount: job.photoCount,
        zipName: job.zipName,
      });
    } catch (error) {
      if (error instanceof ApiError) {
        throw error;
      }
      const message = error instanceof Error ? error.message : 'Failed to create download job';
      const status =
        message === 'Gallery not found' || message === 'No photos to download'
          ? 404
          : message === 'Too many download jobs'
            ? 429
            : 500;
      const clientError = status === 500 ? 'Failed to create download job' : message;
      return NextResponse.json({ error: clientError }, { status });
    }
  });
}

export async function GET() {
  return NextResponse.json(
    {
      error: `Background jobs are for galleries larger than ${NATIVE_STREAM_MAX_PHOTOS} photos via POST`,
    },
    { status: 405 },
  );
}
