import { after } from 'next/server';
import { NextResponse } from 'next/server';
import { verifySession } from '@/data/session';
import { parseGalleryDownloadFilters } from '@/features/gallery/lib/gallery-download-params';
import { createGalleryDownloadJob, processGalleryDownloadJob } from '@/data/download-jobs';
import { NATIVE_STREAM_MAX_PHOTOS } from '@/features/gallery/lib/download-constants';

export const maxDuration = 300;

export async function POST(request: Request) {
  await verifySession();

  let body: Record<string, unknown>;
  try {
    const raw: unknown = await request.json();
    if (typeof raw !== 'object' || raw === null) {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }
    body = raw as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsed = parseGalleryDownloadFilters(body);
  if ('error' in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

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
    const message = error instanceof Error ? error.message : 'Failed to create download job';
    const status =
      message === 'Gallery not found' || message === 'No photos to download' ? 404 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function GET() {
  return NextResponse.json(
    {
      error: `Background jobs are for galleries larger than ${NATIVE_STREAM_MAX_PHOTOS} photos via POST`,
    },
    { status: 405 },
  );
}
