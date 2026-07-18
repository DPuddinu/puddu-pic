import { NextResponse } from 'next/server';
import { db } from '@/db';
import { photos } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { requireAuth } from '@/lib/auth';
import { getR2Object, putR2Object } from '@/lib/r2';

export async function GET(_request: Request, { params }: { params: Promise<{ photoId: string }> }) {
  try {
    await requireAuth();
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { photoId } = await params;
  const photo = await db.select().from(photos).where(eq(photos.id, photoId)).then((res) => res[0]);
  if (!photo) {
    return NextResponse.json({ error: 'Photo not found' }, { status: 404 });
  }

  return NextResponse.json({
    sourceKind: photo.sourceKind ?? 'raster',
    hasFloatCache: Boolean(photo.floatCacheR2Key),
    hasPreview: Boolean(photo.previewR2Key),
    filename: photo.filename,
  });
}

export async function PUT(request: Request, { params }: { params: Promise<{ photoId: string }> }) {
  try {
    await requireAuth();
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { photoId } = await params;
  const photo = await db.select().from(photos).where(eq(photos.id, photoId)).then((res) => res[0]);
  if (!photo?.r2Key) {
    return NextResponse.json({ error: 'Photo not found' }, { status: 404 });
  }

  const contentType = request.headers.get('content-type') ?? '';
  if (contentType.includes('application/octet-stream') || contentType.includes('application/ppf1')) {
    const buffer = await request.arrayBuffer();
    const key = photo.floatCacheR2Key ?? `float-cache/${photoId}.ppf1`;
    await putR2Object(key, buffer, 'application/octet-stream');
    if (!photo.floatCacheR2Key) {
      await db.update(photos).set({ floatCacheR2Key: key }).where(eq(photos.id, photoId));
    }
    return NextResponse.json({ ok: true, floatCacheR2Key: key });
  }

  if (contentType.includes('image/jpeg')) {
    const buffer = await request.arrayBuffer();
    const key = photo.previewR2Key ?? `previews/${photoId}.jpg`;
    await putR2Object(key, buffer, 'image/jpeg');
    if (!photo.previewR2Key) {
      await db.update(photos).set({ previewR2Key: key }).where(eq(photos.id, photoId));
    }
    return NextResponse.json({ ok: true, previewR2Key: key });
  }

  return NextResponse.json({ error: 'Unsupported content type' }, { status: 415 });
}
