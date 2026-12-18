import { NextResponse } from 'next/server';
import { jsonError, requireAdminRequest, withApiHandler } from '@/data/api-http';
import { parseFingerprint, requireId } from '@/data/api-params';
import { deletePhoto, getPhoto } from '@/data/photos';
import { readSignedFingerprintId } from '@/data/gallery-fingerprint';
import { ApiError } from '@/data/api-csrf';
import { revalidatePhotoMutation } from '@/data/revalidate-gallery';

type RouteContext = {
  params: Promise<{ photoId: string }>;
};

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
    if (!photo) {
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
    const result = await deletePhoto(photoId);
    if (!result) {
      return jsonError(404, 'Photo not found');
    }
    revalidatePhotoMutation(result.galleryId, result.gallerySlug);
    return NextResponse.json({ success: true });
  });
}
