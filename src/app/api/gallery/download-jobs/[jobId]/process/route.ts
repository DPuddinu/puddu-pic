import { NextResponse } from 'next/server';
import { verifySession } from '@/data/session';
import { runGalleryDownloadJob } from '@/data/download-jobs';

export const maxDuration = 300;

type RouteContext = {
  params: Promise<{ jobId: string }>;
};

export async function POST(_request: Request, context: RouteContext) {
  await verifySession();

  const { jobId } = await context.params;
  if (!jobId) {
    return NextResponse.json({ error: 'jobId is required' }, { status: 400 });
  }

  await runGalleryDownloadJob(jobId);
  return NextResponse.json({ ok: true });
}
