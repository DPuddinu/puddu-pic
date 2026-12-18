import { NextResponse } from 'next/server';
import { requireAdminRequest, withApiHandler } from '@/data/api-http';
import { getAdminStorageUsage } from '@/data/storage';

export async function GET(request: Request) {
  return withApiHandler(request, async () => {
    await requireAdminRequest(request);
    const usage = await getAdminStorageUsage();
    return NextResponse.json({ usage });
  });
}
