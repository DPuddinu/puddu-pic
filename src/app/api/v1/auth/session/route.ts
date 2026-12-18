import { NextResponse } from 'next/server';
import { withApiHandler } from '@/data/api-http';
import { verifySession } from '@/data/session';

export async function GET(request: Request) {
  return withApiHandler(request, async () => {
    const session = await verifySession();
    return NextResponse.json({ isAdmin: session.isAdmin });
  });
}
