import { NextResponse } from 'next/server';
import { db } from '@/db';
import { photos } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { requireAuth } from '@/lib/auth';
import { getR2Object } from '@/lib/r2';

export async function GET(_request: Request, { params }: { params: Promise<{ photoId: string }> }) {
  try {
    await requireAuth();
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { photoId } = await params;
  const photo = await db.select().from(photos).where(eq(photos.id, photoId)).then((res) => res[0]);
  if (!photo?.floatCacheR2Key) {
    return NextResponse.json({ error: 'Float cache not found' }, { status: 404 });
  }

  try {
    const body = await getR2Object(photo.floatCacheR2Key);
    const bytes = await body.transformToByteArray();
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        'Content-Type': 'application/octet-stream',
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return NextResponse.json({ error: 'Failed to load float cache' }, { status: 502 });
  }
}
