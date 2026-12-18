import { NextResponse } from 'next/server';
import { withApiHandler } from '@/data/api-http';
import { clearAdminSession } from '@/data/session';

export async function POST(request: Request) {
  return withApiHandler(request, async () => {
    await clearAdminSession();
    return NextResponse.json({ success: true });
  });
}
