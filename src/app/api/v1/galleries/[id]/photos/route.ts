import { NextResponse } from 'next/server';
import { ApiError } from '@/data/api-csrf';
import {
  jsonError,
  parseJsonObject,
  readString,
  requireAdminRequest,
  withApiHandler,
} from '@/data/api-http';
import {
  parseColorFilter,
  parseFingerprint,
  parsePageLimit,
  parsePageOffset,
  parseRatingFilter,
  parseSearchTerm,
  parseSortOrder,
  parseOptionalRating,
  requireFilename,
  requireId,
} from '@/data/api-params';
import { resolveGalleryAccess, type GalleryAccessRole } from '@/data/gallery-access';
import { createPhoto, listPhotosPaginated } from '@/data/photos';
import { readSignedFingerprintId } from '@/data/gallery-fingerprint';
import { revalidatePhotoMutation } from '@/data/revalidate-gallery';
import { isBlurDataUrl } from '@/shared/lib/blur-data-url';

type RouteContext = {
  params: Promise<{ id: string }>;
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
    const { id: rawId } = await context.params;
    const galleryId = requireId(rawId, 'gallery id');
    const access = await resolveGalleryAccess({ galleryId });
    if (access.deniedShare || !PHOTO_READ_ROLES.has(access.role)) {
      return jsonError(404, 'Gallery not found');
    }
    const url = new URL(request.url);
    const fingerprintToken = parseFingerprint(url.searchParams.get('fingerprint'));
    const clientFingerprint = fingerprintToken
      ? readSignedFingerprintId(fingerprintToken)
      : undefined;
    if (fingerprintToken && !clientFingerprint) {
      throw new ApiError(400, 'Invalid fingerprint');
    }
    const page = await listPhotosPaginated({
      galleryId,
      clientFingerprint: clientFingerprint ?? undefined,
      limit: parsePageLimit(url.searchParams.get('limit')),
      offset: parsePageOffset(url.searchParams.get('offset')),
      sortOrder: parseSortOrder(url.searchParams.get('sort')),
      minRating: parseRatingFilter(url.searchParams.get('rating')),
      color: parseColorFilter(url.searchParams.get('color')),
      searchTerm: parseSearchTerm(url.searchParams.get('fileName')),
    });
    return NextResponse.json(page);
  });
}

export async function POST(request: Request, context: RouteContext) {
  return withApiHandler(request, async () => {
    await requireAdminRequest(request);
    const { id: rawId } = await context.params;
    const galleryId = requireId(rawId, 'gallery id');
    const access = await resolveGalleryAccess({ galleryId });
    if (access.role !== 'photographer') {
      return jsonError(404, 'Gallery not found');
    }
    const body = await parseJsonObject(request);
    const r2Key = readString(body.r2Key);
    const bucketId = readString(body.bucketId);
    const filename = requireFilename(body.filename);
    const caption = typeof body.caption === 'string' ? body.caption.slice(0, 500) : undefined;
    const sourceKind =
      body.sourceKind === 'raw' || body.sourceKind === 'raster' ? body.sourceKind : 'raster';
    const previewR2Key = typeof body.previewR2Key === 'string' ? body.previewR2Key : undefined;
    const blurDataUrl =
      typeof body.blurDataUrl === 'string' && isBlurDataUrl(body.blurDataUrl)
        ? body.blurDataUrl
        : undefined;
    const rating = parseOptionalRating(body.rating);

    try {
      const photo = await createPhoto({
        r2Key,
        bucketId,
        galleryId,
        filename,
        caption,
        sourceKind,
        previewR2Key,
        blurDataUrl,
        rating,
      });
      revalidatePhotoMutation(photo.galleryId, photo.gallerySlug);
      return NextResponse.json({ photo }, { status: 201 });
    } catch (error) {
      if (error instanceof Error && error.message === 'Gallery not found') {
        throw new ApiError(404, 'Gallery not found');
      }
      if (
        error instanceof Error &&
        (error.message === 'Invalid storage key' ||
          error.message === 'R2 bucket not found' ||
          error.message === 'Upload not found' ||
          error.message === 'Preview upload not found' ||
          error.message === 'Upload already registered' ||
          error.message === 'Invalid filename' ||
          error.message === 'Invalid upload size' ||
          error.message === 'Unsupported upload type' ||
          error.message === 'Invalid rating')
      ) {
        throw new ApiError(400, error.message);
      }
      throw error;
    }
  });
}
