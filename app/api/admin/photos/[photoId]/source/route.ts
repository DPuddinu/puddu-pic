import { NextResponse } from 'next/server';
import { db } from '@/db';
import { photos } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { requireAuth } from '@/lib/auth';
import { getR2Object } from '@/lib/r2';
import { extensionForPhoto, mimeTypeForExtension } from '@/lib/photo-editor/filename';

export async function GET(_request: Request, { params }: { params: Promise<{ photoId: string }> }) {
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

  const extension = extensionForPhoto(photo.filename, photo.r2Key);
  const contentType = mimeTypeForExtension(extension) ?? 'application/octet-stream';

  try {
    const body = await getR2Object(photo.r2Key);
    const bytes = await body.transformToByteArray();

    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'no-store',
        'X-Source-Kind': photo.sourceKind ?? 'raster',
        'X-Filename': photo.filename ?? '',
      },
    });
  } catch {
    return NextResponse.json({ error: 'Failed to load photo source' }, { status: 502 });
  }
}
