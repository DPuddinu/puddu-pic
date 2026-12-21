import { NextResponse } from 'next/server';
import { ApiError } from '@/data/api-csrf';
import { parseJsonObject, requireAdminRequest, withApiHandler } from '@/data/api-http';
import { requireId } from '@/data/api-params';
import { deletePhoto } from '@/data/photos';
import { revalidatePhotoMutation } from '@/data/revalidate-gallery';

const MAX_BULK_DELETE = 100;

export async function POST(request: Request) {
  return withApiHandler(request, async () => {
    await requireAdminRequest(request);
    const body = await parseJsonObject(request);
    if (!Array.isArray(body.photoIds)) {
      throw new ApiError(400, 'photoIds must be an array');
    }
    if (body.photoIds.length === 0 || body.photoIds.length > MAX_BULK_DELETE) {
      throw new ApiError(400, 'Invalid photoIds length');
    }

    const photoIds = body.photoIds.map((value) => {
      if (typeof value !== 'string') {
        throw new ApiError(400, 'Invalid photo id');
      }
      return requireId(value, 'photo id');
    });

    const deleted: string[] = [];
    const missing: string[] = [];
    const galleries = new Map<string, string | null>();

    const results = await Promise.all(
      photoIds.map(async (photoId) => ({ photoId, result: await deletePhoto(photoId) })),
    );
    for (const { photoId, result } of results) {
      if (!result) {
        missing.push(photoId);
        continue;
      }
      deleted.push(photoId);
      if (result.galleryId) {
        galleries.set(result.galleryId, result.gallerySlug);
      }
    }

    for (const [galleryId, gallerySlug] of galleries) {
      revalidatePhotoMutation(galleryId, gallerySlug);
    }

    return NextResponse.json({ deleted, missing });
  });
}
