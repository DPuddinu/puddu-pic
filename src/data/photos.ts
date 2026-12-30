import 'server-only';

import { and, asc, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { ApiError } from '@/data/api-csrf';
import { photoDownloadFilename } from '@/data/downloads';
import type { GalleryAccessRole } from '@/data/gallery-access';
import { galleryImageUrl } from '@/data/media';
import { getCachedPhotosPaginated, type PhotoPage } from '@/data/photo-cache';
import { galleryPhotoFilterConditions } from '@/data/photo-filters';
import {
  ALLOWED_COLORS,
  PHOTO_READ_ROLES,
  PHOTOGRAPHER_RATING_FINGERPRINT,
  canDownloadOriginals,
  denyShareRead,
  galleryMode,
  isProShareRole,
  loadGalleryAccess,
  requirePhotographer,
  shapeSharePhotoDto,
  withSameOriginUrls,
} from '@/data/photos-access';
import { getR2BucketAccess } from '@/data/r2-buckets';
import { getR2DownloadUrl } from '@/data/r2';
import { db } from '@/db';
import { photos, ratings } from '@/db/schema';
import type { GalleryPhotoDto } from '@/features/gallery/lib/gallery-photos';

export { PHOTOGRAPHER_RATING_FINGERPRINT };
export type { PhotoPage };
export {
  applyDeskPhotoRating,
  createPhoto,
  deletePhoto,
  ratePhoto,
  updatePhotoColor,
  type PhotoColorResult,
  type PhotoRatingResult,
} from '@/data/photos-mutations';

const MAX_PAGE_LIMIT = 100;
const ALLOWED_SORTS = new Set(['newest', 'rating-high', 'rating-low']);

function normalizeListArgs(args: {
  galleryId: string;
  clientFingerprint?: string;
  limit: number;
  offset: number;
  sortOrder?: string;
  minRating?: number;
  color?: string;
  searchTerm?: string;
}) {
  const limit = Number.isFinite(args.limit)
    ? Math.min(Math.max(Math.trunc(args.limit), 1), MAX_PAGE_LIMIT)
    : 12;
  const offset = Number.isFinite(args.offset)
    ? Math.min(Math.max(Math.trunc(args.offset), 0), 100_000)
    : 0;
  const sortOrder = args.sortOrder && ALLOWED_SORTS.has(args.sortOrder) ? args.sortOrder : 'newest';
  const minRating =
    args.minRating && Number.isInteger(args.minRating) && args.minRating >= 1 && args.minRating <= 5
      ? args.minRating
      : undefined;
  const color = args.color && ALLOWED_COLORS.has(args.color) ? args.color : undefined;
  const searchTerm = args.searchTerm?.trim() || undefined;
  return { ...args, limit, offset, sortOrder, minRating, color, searchTerm };
}

async function overlayUserRatings(page: PhotoPage, clientFingerprint?: string): Promise<PhotoPage> {
  if (!clientFingerprint || page.page.length === 0) {
    return page;
  }

  const photoIds = page.page.map((photo) => photo.id);
  const rows = await db
    .select({ photoId: ratings.photoId, rating: ratings.rating })
    .from(ratings)
    .where(
      and(inArray(ratings.photoId, photoIds), eq(ratings.clientFingerprint, clientFingerprint)),
    );
  const ratingsByPhoto = new Map(rows.map((row) => [row.photoId, row.rating]));

  return {
    ...page,
    page: page.page.map((photo) => ({
      ...photo,
      userRating: ratingsByPhoto.get(photo.id) ?? 0,
    })),
  };
}

async function listSharePhotosPaginated(
  args: ReturnType<typeof normalizeListArgs>,
  access: GalleryAccessRole,
  mode: string,
): Promise<PhotoPage> {
  const shareArgs = isProShareRole(access, mode)
    ? { ...args, sortOrder: 'newest', minRating: undefined, color: undefined }
    : { ...args, minRating: undefined };
  const whereClause = [
    ...galleryPhotoFilterConditions({
      galleryId: shareArgs.galleryId,
      minRating: shareArgs.minRating,
      color: shareArgs.color,
      searchTerm: shareArgs.searchTerm,
    }),
    isNotNull(photos.previewR2Key),
  ];
  const orderBy =
    shareArgs.sortOrder === 'rating-high'
      ? [desc(photos.avgRating), desc(photos.createdAt)]
      : shareArgs.sortOrder === 'rating-low'
        ? [asc(photos.avgRating), desc(photos.createdAt)]
        : [desc(photos.createdAt)];

  const [results, countRows] = await Promise.all([
    db
      .select()
      .from(photos)
      .where(and(...whereClause))
      .orderBy(...orderBy)
      .limit(shareArgs.limit)
      .offset(shareArgs.offset),
    db
      .select({ count: sql<number>`count(*)` })
      .from(photos)
      .where(and(...whereClause)),
  ]);

  return {
    page: results.map((photo) =>
      shapeSharePhotoDto(
        {
          id: photo.id,
          url: galleryImageUrl(photo.id, 'display'),
          thumbUrl: galleryImageUrl(photo.id, 'thumb'),
          blurDataUrl: photo.blurDataUrl,
          avgRating: photo.avgRating ?? 0,
          userRating: 0,
          totalRatings: photo.totalRatings ?? 0,
          color: photo.color,
          caption: photo.caption,
          filename: photo.filename,
        },
        access,
        mode,
      ),
    ),
    hasMore: results.length === shareArgs.limit,
    totalCount: Number(countRows[0]?.count ?? 0),
  };
}

export async function listPhotosPaginated(args: {
  galleryId: string;
  clientFingerprint?: string;
  limit: number;
  offset: number;
  sortOrder?: string;
  minRating?: number;
  color?: string;
  searchTerm?: string;
}): Promise<PhotoPage> {
  const { access, gallery } = await loadGalleryAccess(args.galleryId);
  denyShareRead(access);
  const normalized = normalizeListArgs(args);

  if (access.role !== 'photographer') {
    return listSharePhotosPaginated(normalized, access.role, galleryMode(access, gallery));
  }

  const page = await getCachedPhotosPaginated(normalized);
  const withUrls = {
    ...page,
    page: page.page.map((photo) => withSameOriginUrls(photo)),
  };
  return overlayUserRatings(withUrls, PHOTOGRAPHER_RATING_FINGERPRINT);
}

export async function getPhoto(
  photoId: string,
  clientFingerprint?: string,
): Promise<(GalleryPhotoDto & { galleryId: string | null }) | null> {
  const photo = await db
    .select()
    .from(photos)
    .where(eq(photos.id, photoId))
    .then((res) => res[0]);
  if (!photo?.galleryId) return null;
  void clientFingerprint;

  const { access, gallery } = await loadGalleryAccess(photo.galleryId);
  if (!PHOTO_READ_ROLES.has(access.role)) {
    return null;
  }
  if (access.role !== 'photographer' && !photo.previewR2Key) {
    return null;
  }

  let userRating = 0;
  if (access.role === 'photographer') {
    const rating = await db
      .select()
      .from(ratings)
      .where(
        and(
          eq(ratings.photoId, photo.id),
          eq(ratings.clientFingerprint, PHOTOGRAPHER_RATING_FINGERPRINT),
        ),
      )
      .then((res) => res[0]);
    userRating = rating?.rating ?? 0;
  }

  const baseDto = {
    id: photo.id,
    url: galleryImageUrl(photo.id, 'display'),
    thumbUrl: galleryImageUrl(photo.id, 'thumb'),
    blurDataUrl: photo.blurDataUrl,
    avgRating: photo.avgRating ?? 0,
    userRating,
    totalRatings: photo.totalRatings ?? 0,
    color: photo.color,
    caption: photo.caption,
    filename: photo.filename,
  };

  if (access.role === 'photographer') {
    return {
      ...withSameOriginUrls({
        ...baseDto,
        hasPreview: Boolean(photo.previewR2Key),
      }),
      galleryId: photo.galleryId,
    };
  }

  return {
    ...shapeSharePhotoDto(baseDto, access.role, galleryMode(access, gallery)),
    galleryId: photo.galleryId,
  };
}

export async function listPhotoFilenames(args: {
  galleryId: string;
  minRating?: number;
  color?: string;
  searchTerm?: string;
}) {
  const { access } = await loadGalleryAccess(args.galleryId);
  requirePhotographer(access, 'gallery');
  const results = await db
    .select({ filename: photos.filename })
    .from(photos)
    .where(and(...galleryPhotoFilterConditions(args)));
  return results.flatMap((photo) => (photo.filename ? [photo.filename] : []));
}

export async function getPhotoDownloadUrl(photoId: string) {
  const photo = await db
    .select()
    .from(photos)
    .where(eq(photos.id, photoId))
    .then((res) => res[0]);
  if (!photo?.r2Key || !photo.galleryId) {
    throw new Error('Photo not found');
  }

  const { access } = await loadGalleryAccess(photo.galleryId);
  if (!canDownloadOriginals(access)) {
    throw new ApiError(404, 'Photo not found');
  }

  const filename = photoDownloadFilename(photo.filename, photo.r2Key);
  const bucket = await getR2BucketAccess(photo.bucketId);
  const url = await getR2DownloadUrl(bucket, photo.r2Key, filename);
  return { url, filename };
}
