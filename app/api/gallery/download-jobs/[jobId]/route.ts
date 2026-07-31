import { after } from 'next/server';
import { NextResponse } from 'next/server';
import { getAuth } from '@/lib/auth';
import {
  galleryDownloadJobPublicView,
  getGalleryDownloadJob,
  processGalleryDownloadJob,
} from '@/lib/gallery-download-job';
import { DOWNLOAD_JOB_STALE_MS } from '@/lib/download-constants';

export const maxDuration = 300;

type RouteContext = {
  params: Promise<{ jobId: string }>;
};

export async function GET(_request: Request, context: RouteContext) {
  await getAuth();

  const { jobId } = await context.params;
  if (!jobId) {
    return NextResponse.json({ error: 'jobId is required' }, { status: 400 });
  }

  const job = await getGalleryDownloadJob(jobId);
  if (!job) {
    return NextResponse.json({ error: 'Job not found' }, { status: 404 });
  }

  const updatedAtMs = job.updatedAt instanceof Date ? job.updatedAt.getTime() : job.updatedAt;
  const stale =
    (job.status === 'pending' || job.status === 'processing') &&
    Date.now() - updatedAtMs > DOWNLOAD_JOB_STALE_MS;

  if (stale) {
    after(async () => {
      await processGalleryDownloadJob(jobId);
    });
  }

  const view = await galleryDownloadJobPublicView(jobId);
  if (!view) {
    return NextResponse.json({ error: 'Job not found' }, { status: 404 });
  }

  return NextResponse.json(view);
}
