import { NextResponse } from 'next/server';
import { ApiError } from '@/data/api-csrf';
import { withApiHandler } from '@/data/api-http';
import { requireId } from '@/data/api-params';
import { assertGalleryDownloadAccess, readPhotoGalleryId } from '@/data/downloads';
import { getPhotoDownloadUrl } from '@/data/photos';
import { assertDownloadAllowed } from '@/data/download-limit';

type RouteContext = {
  params: Promise<{ photoId: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  return withApiHandler(request, async () => {
    const { photoId: rawPhotoId } = await context.params;
    const photoId = requireId(rawPhotoId, 'photo id');
    await assertDownloadAllowed('photo', request);
    const galleryId = await readPhotoGalleryId(photoId);
    if (!galleryId) {
      throw new ApiError(404, 'Photo not found');
    }
    await assertGalleryDownloadAccess(galleryId);
    try {
      const download = await getPhotoDownloadUrl(photoId);
      return NextResponse.json(download, { headers: { 'Cache-Control': 'no-store' } });
    } catch (error) {
      if (error instanceof Error && error.message === 'Photo not found') {
        throw new ApiError(404, 'Photo not found');
      }
      throw error;
    }
  });
}
