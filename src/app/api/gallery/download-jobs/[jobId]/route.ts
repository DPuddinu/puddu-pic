import { after } from 'next/server';
import { NextResponse } from 'next/server';
import { verifySession } from '@/data/session';
import {
  galleryDownloadJobPublicView,
  getGalleryDownloadJob,
  processGalleryDownloadJob,
} from '@/data/download-jobs';
import { DOWNLOAD_JOB_STALE_MS } from '@/features/gallery/lib/download-constants';

export const maxDuration = 300;

type RouteContext = {
  params: Promise<{ jobId: string }>;
};

export async function GET(_request: Request, context: RouteContext) {
  await verifySession();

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
