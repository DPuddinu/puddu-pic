import { NextResponse } from 'next/server';
import { ApiError } from '@/data/api-csrf';
import { parseJsonObject, withApiHandler } from '@/data/api-http';
import { requireFingerprint, requireId, requireRating } from '@/data/api-params';
import { assertPhotographerGalleryAccess, readPhotoGalleryId } from '@/data/downloads';
import { readSignedFingerprintId } from '@/data/gallery-fingerprint';
import { ratePhoto } from '@/data/photos';
import { revalidatePhotoGallery } from '@/data/revalidate-gallery';

type RouteContext = {
  params: Promise<{ photoId: string }>;
};

export async function PUT(request: Request, context: RouteContext) {
  return withApiHandler(request, async () => {
    const { photoId: rawPhotoId } = await context.params;
    const photoId = requireId(rawPhotoId, 'photo id');
    const galleryId = await readPhotoGalleryId(photoId);
    if (!galleryId) {
      throw new ApiError(404, 'Photo not found');
    }
    await assertPhotographerGalleryAccess(galleryId);
    const body = await parseJsonObject(request);
    const rating = requireRating(body.rating);
    const clientFingerprint = requireFingerprint(body.clientFingerprint);
    const fingerprintId = readSignedFingerprintId(clientFingerprint);
    if (!fingerprintId) {
      throw new ApiError(400, 'Invalid fingerprint');
    }

    try {
      const result = await ratePhoto({ photoId, rating, clientFingerprint: fingerprintId });
      revalidatePhotoGallery(result.galleryId, result.gallerySlug);
      return NextResponse.json({
        avgRating: result.avgRating,
        totalRatings: result.totalRatings,
        userRating: result.userRating,
      });
    } catch (error) {
      if (error instanceof Error && error.message === 'Photo not found') {
        throw new ApiError(404, 'Photo not found');
      }
      if (error instanceof Error && error.message === 'Too many rating attempts') {
        throw new ApiError(429, 'Too many rating attempts');
      }
      if (error instanceof Error && error.message === 'Invalid fingerprint') {
        throw new ApiError(400, 'Invalid fingerprint');
      }
      throw error;
    }
  });
}
