import { NextResponse } from 'next/server';
import { jsonError, parseJsonObject, withApiHandler } from '@/data/api-http';
import { parseColorValue, requireId } from '@/data/api-params';
import { updatePhotoColor } from '@/data/photos';
import { revalidatePhotoGallery } from '@/data/revalidate-gallery';

type RouteContext = {
  params: Promise<{ photoId: string }>;
};

export async function PUT(request: Request, context: RouteContext) {
  return withApiHandler(request, async () => {
    const { photoId: rawPhotoId } = await context.params;
    const photoId = requireId(rawPhotoId, 'photo id');
    const body = await parseJsonObject(request);
    if (!('color' in body)) {
      return jsonError(400, 'Invalid color');
    }
    const color = parseColorValue(body.color);
    const result = await updatePhotoColor(photoId, color);
    if (!result) {
      return jsonError(404, 'Photo not found');
    }
    revalidatePhotoGallery(result.galleryId, result.gallerySlug);
    return NextResponse.json({ color: result.color ?? null });
  });
}
