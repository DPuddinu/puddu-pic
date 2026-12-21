import 'server-only';

import { and, asc, desc, eq, inArray, isNotNull, or, sql } from 'drizzle-orm';
import { headers } from 'next/headers';
import { ApiError } from '@/data/api-csrf';
import {
  resolveGalleryAccess,
  type GalleryAccessResult,
  type GalleryAccessRole,
} from '@/data/gallery-access';
import { getCachedPhotosPaginated, type PhotoPage } from '@/data/photo-cache';
import { galleryPhotoFilterConditions } from '@/data/photo-filters';
import { galleryImageUrl } from '@/data/media';
import { getR2BucketAccess } from '@/data/r2-buckets';
import { getR2DownloadUrl, deleteR2Object, headR2Object } from '@/data/r2';
import {
  assertStorageKey,
  assertUploadContentType,
  filenameFromStorageKey,
  sanitizeUploadFilename,
} from '@/data/upload-validation';
import { consumeRequestLimit } from '@/data/request-limit';
import { readClientIp } from '@/data/request-ip';
import { MAX_UPLOAD_BYTES } from '@/data/uploads';
import { db } from '@/db';
import { claimedStorageKeys, galleries, photos, ratings } from '@/db/schema';
import { photoDownloadFilename } from '@/data/downloads';
import { isBlurDataUrl } from '@/shared/lib/blur-data-url';
import { DESK_RATING_FINGERPRINT } from '@/data/desk-rating';
import type { GalleryPhotoDto } from '@/features/gallery/lib/gallery-photos';

const MAX_PAGE_LIMIT = 100;
const ALLOWED_SORTS = new Set(['newest', 'rating-high', 'rating-low']);
const ALLOWED_COLORS = new Set(['red', 'orange', 'yellow', 'green', 'blue']);

export const PHOTOGRAPHER_RATING_FINGERPRINT = 'puddupic-photographer';

export type { PhotoPage };

export type PhotoRatingResult = {
  avgRating: number;
  totalRatings: number;
  userRating: number;
  galleryId: string | null;
  gallerySlug: string | null;
};

export type PhotoColorResult = {
  color?: string;
  galleryId: string | null;
  gallerySlug: string | null;
};

type GalleryAccessContext = {
  access: GalleryAccessResult;
  gallery: {
    id: string;
    slug: string;
    mode: string;
    downloadsEnabled: number;
  };
};

const PHOTO_READ_ROLES = new Set<GalleryAccessRole>([
  'photographer',
  'easy',
  'viewer',
  'delivery',
  'reviewer_unlock',
]);

function withSameOriginUrls(photo: GalleryPhotoDto): GalleryPhotoDto {
  return {
    ...photo,
    url: galleryImageUrl(photo.id, 'display'),
    thumbUrl: galleryImageUrl(photo.id, 'thumb'),
  };
}

function galleryMode(access: GalleryAccessResult, gallery: GalleryAccessContext['gallery']) {
  return access.mode ?? gallery.mode;
}

function isProShareRole(role: GalleryAccessRole, mode: string) {
  return role === 'viewer' || role === 'reviewer_unlock' || (role === 'delivery' && mode === 'pro');
}

function shapeSharePhotoDto(
  photo: GalleryPhotoDto,
  role: GalleryAccessRole,
  mode: string,
): GalleryPhotoDto {
  const dto = withSameOriginUrls(photo);
  if (isProShareRole(role, mode)) {
    return {
      ...dto,
      avgRating: 0,
      userRating: 0,
      totalRatings: 0,
      color: null,
    };
  }
  return {
    ...dto,
    userRating: 0,
  };
}

async function gallerySlugFor(galleryId: string | null) {
  if (!galleryId) return null;
  const gallery = await db
    .select({ slug: galleries.slug })
    .from(galleries)
    .where(eq(galleries.id, galleryId))
    .then((res) => res[0]);
  return gallery?.slug ?? null;
}

async function loadGalleryAccess(galleryId: string): Promise<GalleryAccessContext> {
  const [access, gallery] = await Promise.all([
    resolveGalleryAccess({ galleryId }),
    db
      .select({
        id: galleries.id,
        slug: galleries.slug,
        mode: galleries.mode,
        downloadsEnabled: galleries.downloadsEnabled,
      })
      .from(galleries)
      .where(eq(galleries.id, galleryId))
      .then((res) => res[0]),
  ]);
  if (!gallery) {
    throw new ApiError(404, 'Gallery not found');
  }
  return { access, gallery };
}

function denyShareRead(access: GalleryAccessResult) {
  if (access.deniedShare || access.role === 'none' || !PHOTO_READ_ROLES.has(access.role)) {
    throw new ApiError(404, 'Gallery not found');
  }
}

function requirePhotographer(access: GalleryAccessResult, missing: 'gallery' | 'photo') {
  if (access.role === 'photographer') return;
  if (access.role !== 'none') {
    throw new ApiError(404, missing === 'photo' ? 'Photo not found' : 'Gallery not found');
  }
  if (access.missingPhotographer) {
    throw new ApiError(401, 'Unauthorized');
  }
  throw new ApiError(404, missing === 'photo' ? 'Photo not found' : 'Gallery not found');
}

function canDownloadOriginals(access: GalleryAccessResult) {
  if (access.role === 'photographer') return true;
  return (
    (access.role === 'easy' || access.role === 'delivery') &&
    access.mode === 'easy' &&
    access.downloadsEnabled
  );
}

async function deleteStoredKeys(
  bucketId: string | null,
  keys: readonly (string | null | undefined)[],
) {
  const r2Keys = keys.filter((key): key is string => Boolean(key));
  if (r2Keys.length === 0) return;
  const bucket = await getR2BucketAccess(bucketId);
  await Promise.all(
    r2Keys.map(async (key) => {
      try {
        await deleteR2Object(bucket, key);
      } catch (error) {
        console.error('Failed to delete R2 object:', error);
      }
    }),
  );
}

function isUniqueConstraintError(error: unknown) {
  if (typeof error !== 'object' || error === null) return false;
  if ('code' in error && error.code === 'SQLITE_CONSTRAINT') return true;
  return error instanceof Error && error.message.includes('UNIQUE');
}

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

export async function createPhoto(args: {
  r2Key?: string;
  bucketId?: string;
  galleryId: string;
  caption?: string;
  filename?: string;
  sourceKind?: 'raw' | 'raster';
  previewR2Key?: string;
  blurDataUrl?: string;
  rating?: number;
}) {
  const { access } = await loadGalleryAccess(args.galleryId);
  requirePhotographer(access, 'gallery');

  if (!args.r2Key) {
    throw new Error('Invalid storage key');
  }
  if (!args.bucketId) {
    throw new Error('R2 bucket not found');
  }
  assertStorageKey(args.r2Key);
  if (args.previewR2Key) {
    assertStorageKey(args.previewR2Key);
  }

  const bucket = await getR2BucketAccess(args.bucketId);
  const uploaded = await headR2Object(bucket, args.r2Key);
  if (!uploaded) {
    throw new Error('Upload not found');
  }
  if (uploaded.contentLength < 1 || uploaded.contentLength > MAX_UPLOAD_BYTES) {
    throw new Error('Invalid upload size');
  }
  const filename = args.filename
    ? sanitizeUploadFilename(args.filename)
    : sanitizeUploadFilename(filenameFromStorageKey(args.r2Key));
  try {
    assertUploadContentType(filename, uploaded.contentType || 'application/octet-stream');
  } catch {
    throw new Error('Unsupported upload type');
  }

  if (args.previewR2Key) {
    const preview = await headR2Object(bucket, args.previewR2Key);
    if (!preview) {
      throw new Error('Preview upload not found');
    }
    if (preview.contentLength < 1 || preview.contentLength > MAX_UPLOAD_BYTES) {
      throw new Error('Invalid upload size');
    }
  }

  const claimedKeys = [args.r2Key, args.previewR2Key].filter((key): key is string => Boolean(key));
  const existingKey = await db
    .select({ id: photos.id })
    .from(photos)
    .where(
      or(...claimedKeys.flatMap((key) => [eq(photos.r2Key, key), eq(photos.previewR2Key, key)])),
    )
    .then((res) => res[0]);
  if (existingKey) {
    throw new Error('Upload already registered');
  }

  let created: { id: string; galleryId: string | null } | undefined;
  try {
    created = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(photos)
        .values({
          r2Key: args.r2Key,
          bucketId: bucket.id,
          galleryId: args.galleryId,
          caption: args.caption,
          filename,
          sourceKind: args.sourceKind ?? 'raster',
          previewR2Key: args.previewR2Key,
          blurDataUrl:
            args.blurDataUrl && isBlurDataUrl(args.blurDataUrl) ? args.blurDataUrl : null,
          avgRating: 0,
          totalRatings: 0,
        })
        .returning({ id: photos.id, galleryId: photos.galleryId });
      if (!inserted) {
        throw new Error('Failed to create photo');
      }
      await tx
        .insert(claimedStorageKeys)
        .values(claimedKeys.map((key) => ({ key, photoId: inserted.id })));
      return inserted;
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new Error('Upload already registered');
    }
    throw error;
  }

  if (!created) {
    throw new Error('Failed to create photo');
  }

  const galleryId = created.galleryId ?? args.galleryId;
  if (args.rating !== undefined) {
    await applyDeskPhotoRating(created.id, args.rating);
  }
  return { id: created.id, galleryId, gallerySlug: await gallerySlugFor(galleryId) };
}

export async function applyDeskPhotoRating(photoId: string, rating: number) {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new Error('Invalid rating');
  }

  const photo = await db
    .select({ galleryId: photos.galleryId })
    .from(photos)
    .where(eq(photos.id, photoId))
    .then((res) => res[0]);
  if (!photo?.galleryId) {
    throw new Error('Photo not found');
  }
  const { access } = await loadGalleryAccess(photo.galleryId);
  requirePhotographer(access, 'photo');

  await db.transaction(async (tx) => {
    const existing = await tx
      .select()
      .from(ratings)
      .where(
        and(eq(ratings.photoId, photoId), eq(ratings.clientFingerprint, DESK_RATING_FINGERPRINT)),
      )
      .then((res) => res[0]);

    if (existing) {
      await tx.update(ratings).set({ rating }).where(eq(ratings.id, existing.id));
    } else {
      await tx.insert(ratings).values({
        photoId,
        rating,
        clientFingerprint: DESK_RATING_FINGERPRINT,
      });
    }

    const allRatings = await tx
      .select({ rating: ratings.rating })
      .from(ratings)
      .where(eq(ratings.photoId, photoId));
    const totalRatings = allRatings.length;
    const avgRating =
      totalRatings === 0 ? 0 : allRatings.reduce((sum, row) => sum + row.rating, 0) / totalRatings;

    await tx.update(photos).set({ avgRating, totalRatings }).where(eq(photos.id, photoId));
  });
}

export async function ratePhoto(args: {
  photoId: string;
  rating: number;
  clientFingerprint: string;
}): Promise<PhotoRatingResult> {
  if (!Number.isInteger(args.rating) || args.rating < 1 || args.rating > 5) {
    throw new Error('Invalid rating');
  }
  if (
    !args.clientFingerprint.trim() ||
    args.clientFingerprint.length > 200 ||
    !/^[A-Za-z0-9._:-]+$/.test(args.clientFingerprint)
  ) {
    throw new Error('Invalid fingerprint');
  }

  const photo = await db
    .select()
    .from(photos)
    .where(eq(photos.id, args.photoId))
    .then((res) => res[0]);
  if (!photo?.galleryId) throw new ApiError(404, 'Photo not found');

  const { access } = await loadGalleryAccess(photo.galleryId);
  if (access.role !== 'photographer') {
    throw new ApiError(404, 'Photo not found');
  }

  const ip = readClientIp(await headers());
  const windowMs = 15 * 60 * 1000;
  const [ipAllowed, fingerprintAllowed] = await Promise.all([
    consumeRequestLimit(`rating:ip:${ip}`, 30, windowMs),
    consumeRequestLimit(`rating:fp:${PHOTOGRAPHER_RATING_FINGERPRINT}`, 20, windowMs),
  ]);
  if (!ipAllowed || !fingerprintAllowed) {
    throw new Error('Too many rating attempts');
  }

  const { avgRating, totalRatings, userRating } = await db.transaction(async (tx) => {
    const existing = await tx
      .select()
      .from(ratings)
      .where(
        and(
          eq(ratings.photoId, args.photoId),
          eq(ratings.clientFingerprint, PHOTOGRAPHER_RATING_FINGERPRINT),
        ),
      )
      .then((res) => res[0]);

    let nextUserRating: number;
    if (existing) {
      if (existing.rating === args.rating) {
        await tx.delete(ratings).where(eq(ratings.id, existing.id));
        nextUserRating = 0;
      } else {
        await tx.update(ratings).set({ rating: args.rating }).where(eq(ratings.id, existing.id));
        nextUserRating = args.rating;
      }
    } else {
      try {
        await tx.insert(ratings).values({
          photoId: args.photoId,
          rating: args.rating,
          clientFingerprint: PHOTOGRAPHER_RATING_FINGERPRINT,
        });
        nextUserRating = args.rating;
      } catch {
        const raced = await tx
          .select()
          .from(ratings)
          .where(
            and(
              eq(ratings.photoId, args.photoId),
              eq(ratings.clientFingerprint, PHOTOGRAPHER_RATING_FINGERPRINT),
            ),
          )
          .then((res) => res[0]);
        if (!raced) throw new Error('Failed to save rating');
        if (raced.rating === args.rating) {
          await tx.delete(ratings).where(eq(ratings.id, raced.id));
          nextUserRating = 0;
        } else {
          await tx.update(ratings).set({ rating: args.rating }).where(eq(ratings.id, raced.id));
          nextUserRating = args.rating;
        }
      }
    }

    const allRatings = await tx.select().from(ratings).where(eq(ratings.photoId, args.photoId));
    const nextTotal = allRatings.length;
    const nextAvg =
      nextTotal > 0 ? allRatings.reduce((acc, rating) => acc + rating.rating, 0) / nextTotal : 0;

    await tx
      .update(photos)
      .set({ avgRating: nextAvg, totalRatings: nextTotal })
      .where(eq(photos.id, args.photoId));

    return { avgRating: nextAvg, totalRatings: nextTotal, userRating: nextUserRating };
  });

  return {
    avgRating,
    totalRatings,
    userRating,
    galleryId: photo.galleryId,
    gallerySlug: await gallerySlugFor(photo.galleryId),
  };
}

export async function updatePhotoColor(
  photoId: string,
  color?: string,
): Promise<PhotoColorResult | null> {
  if (color !== undefined && !ALLOWED_COLORS.has(color)) {
    throw new Error('Invalid color');
  }

  const photo = await db
    .select()
    .from(photos)
    .where(eq(photos.id, photoId))
    .then((res) => res[0]);
  if (!photo?.galleryId) return null;

  const { access } = await loadGalleryAccess(photo.galleryId);
  if (access.role !== 'photographer') {
    return null;
  }

  await db
    .update(photos)
    .set({ color: color ?? null })
    .where(eq(photos.id, photoId));

  return {
    color: color ?? undefined,
    galleryId: photo.galleryId,
    gallerySlug: await gallerySlugFor(photo.galleryId),
  };
}

export async function deletePhoto(
  photoId: string,
): Promise<{ galleryId: string | null; gallerySlug: string | null } | null> {
  const photo = await db
    .select()
    .from(photos)
    .where(eq(photos.id, photoId))
    .then((res) => res[0]);
  if (!photo) return null;
  if (!photo.galleryId) {
    throw new ApiError(404, 'Photo not found');
  }

  const { access } = await loadGalleryAccess(photo.galleryId);
  requirePhotographer(access, 'photo');

  await db.delete(photos).where(eq(photos.id, photoId));
  await db.delete(claimedStorageKeys).where(eq(claimedStorageKeys.photoId, photoId));
  await deleteStoredKeys(photo.bucketId, [photo.r2Key, photo.previewR2Key, photo.floatCacheR2Key]);

  return {
    galleryId: photo.galleryId,
    gallerySlug: await gallerySlugFor(photo.galleryId),
  };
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
