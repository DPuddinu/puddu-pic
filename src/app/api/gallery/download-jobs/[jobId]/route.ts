import { after } from 'next/server';
import { NextResponse } from 'next/server';
import { jsonError, withApiHandler } from '@/data/api-http';
import { requireId } from '@/data/api-params';
import { assertGalleryDownloadAccess } from '@/data/downloads';
import {
  galleryDownloadJobPublicView,
  getGalleryDownloadJob,
  processGalleryDownloadJob,
} from '@/data/download-jobs';
import { DOWNLOAD_JOB_STALE_MS } from '@/features/gallery/lib/download-constants';
import { assertDownloadAllowed } from '@/data/download-limit';

export const maxDuration = 300;

type RouteContext = {
  params: Promise<{ jobId: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  return withApiHandler(request, async () => {
    await assertDownloadAllowed('job-status', request);
    const { jobId: rawJobId } = await context.params;
    const jobId = requireId(rawJobId, 'job id');

    const job = await getGalleryDownloadJob(jobId);
    if (!job) {
      return jsonError(404, 'Job not found');
    }
    await assertGalleryDownloadAccess(job.galleryId);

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
      return jsonError(404, 'Job not found');
    }

    return NextResponse.json(view, { headers: { 'Cache-Control': 'no-store' } });
  });
}
