import { NextResponse } from 'next/server';
import { jsonError, requireAdminRequest, withApiHandler } from '@/data/api-http';
import { parseFingerprint, requireId } from '@/data/api-params';
import { resolveGalleryAccess, type GalleryAccessRole } from '@/data/gallery-access';
import { deletePhoto, getPhoto } from '@/data/photos';
import { readSignedFingerprintId } from '@/data/gallery-fingerprint';
import { ApiError } from '@/data/api-csrf';
import { revalidatePhotoMutation } from '@/data/revalidate-gallery';

type RouteContext = {
  params: Promise<{ photoId: string }>;
};

const PHOTO_READ_ROLES = new Set<GalleryAccessRole>([
  'photographer',
  'easy',
  'viewer',
  'delivery',
  'reviewer_unlock',
]);

export async function GET(request: Request, context: RouteContext) {
  return withApiHandler(request, async () => {
    const { photoId: rawPhotoId } = await context.params;
    const photoId = requireId(rawPhotoId, 'photo id');
    const url = new URL(request.url);
    const fingerprintToken = parseFingerprint(url.searchParams.get('fingerprint'));
    const clientFingerprint = fingerprintToken
      ? readSignedFingerprintId(fingerprintToken)
      : undefined;
    if (fingerprintToken && !clientFingerprint) {
      throw new ApiError(400, 'Invalid fingerprint');
    }
    const photo = await getPhoto(photoId, clientFingerprint ?? undefined);
    if (!photo?.galleryId) {
      return jsonError(404, 'Photo not found');
    }
    const access = await resolveGalleryAccess({ galleryId: photo.galleryId });
    if (access.deniedShare || !PHOTO_READ_ROLES.has(access.role)) {
      return jsonError(404, 'Photo not found');
    }
    return NextResponse.json({ photo });
  });
}

export async function DELETE(request: Request, context: RouteContext) {
  return withApiHandler(request, async () => {
    await requireAdminRequest(request);
    const { photoId: rawPhotoId } = await context.params;
    const photoId = requireId(rawPhotoId, 'photo id');
    const photo = await getPhoto(photoId);
    if (!photo?.galleryId) {
      return jsonError(404, 'Photo not found');
    }
    const access = await resolveGalleryAccess({ galleryId: photo.galleryId });
    if (access.role !== 'photographer') {
      return jsonError(404, 'Photo not found');
    }
    const result = await deletePhoto(photoId);
    if (!result) {
      return jsonError(404, 'Photo not found');
    }
    revalidatePhotoMutation(result.galleryId, result.gallerySlug);
    return NextResponse.json({ success: true });
  });
}
