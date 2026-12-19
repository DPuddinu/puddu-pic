import { NextResponse } from 'next/server';
import { ApiError } from '@/data/api-csrf';
import { parseJsonObject, requireAdminRequest, withApiHandler } from '@/data/api-http';
import { parsePhotoIds, requireId } from '@/data/api-params';
import { copyPhotos, gallerySlugsFor } from '@/data/photo-transfer';
import { revalidatePhotoMutation } from '@/data/revalidate-gallery';

export async function POST(request: Request) {
  return withApiHandler(request, async () => {
    await requireAdminRequest(request);
    const body = await parseJsonObject(request);
    const photoIds = parsePhotoIds(body.photoIds);
    if (typeof body.galleryId !== 'string') {
      throw new ApiError(400, 'Invalid gallery id');
    }
    const galleryId = requireId(body.galleryId, 'gallery id');

    try {
      const result = await copyPhotos(photoIds, galleryId);
      const sourceSlugs = await gallerySlugsFor(result.sourceGalleryIds);
      for (const sourceId of result.sourceGalleryIds) {
        revalidatePhotoMutation(sourceId, sourceSlugs.get(sourceId) ?? null);
      }
      revalidatePhotoMutation(result.targetGalleryId, result.targetGallerySlug);
      return NextResponse.json({
        copied: result.ids,
        missing: result.missing,
      });
    } catch (error) {
      if (error instanceof Error && error.message === 'Gallery not found') {
        throw new ApiError(404, 'Gallery not found');
      }
      if (
        error instanceof Error &&
        (error.message === 'Invalid filename' || error.message === 'Upload already registered')
      ) {
        throw new ApiError(400, error.message);
      }
      throw error;
    }
  });
}
