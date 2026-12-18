import { NextResponse } from 'next/server';
import { requireAdminRequest, withApiHandler } from '@/data/api-http';
import { requireId } from '@/data/api-params';
import { runGalleryDownloadJob } from '@/data/download-jobs';

export const maxDuration = 300;

type RouteContext = {
  params: Promise<{ jobId: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  return withApiHandler(request, async () => {
    await requireAdminRequest(request);
    const { jobId: rawJobId } = await context.params;
    const jobId = requireId(rawJobId, 'job id');
    await runGalleryDownloadJob(jobId);
    return NextResponse.json({ ok: true });
  });
}
