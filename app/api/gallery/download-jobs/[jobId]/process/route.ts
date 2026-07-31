import { NextResponse } from 'next/server';
import { getAuth } from '@/lib/auth';
import { processGalleryDownloadJob } from '@/lib/gallery-download-job';

export const maxDuration = 300;

type RouteContext = {
  params: Promise<{ jobId: string }>;
};

export async function POST(_request: Request, context: RouteContext) {
  await getAuth();

  const { jobId } = await context.params;
  if (!jobId) {
    return NextResponse.json({ error: 'jobId is required' }, { status: 400 });
  }

  await processGalleryDownloadJob(jobId);
  return NextResponse.json({ ok: true });
}
