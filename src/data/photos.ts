import 'server-only';

import { and, eq, inArray, or } from 'drizzle-orm';
import { headers } from 'next/headers';
import { getCachedPhotosPaginated, type PhotoPage } from '@/data/photo-cache';
import { photoDisplayKey, photoThumbKey, r2PublicUrl } from '@/data/media';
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
import { requireAdmin, verifySession } from '@/data/session';
import { db } from '@/db';
import { claimedStorageKeys, galleries, photos, ratings } from '@/db/schema';
import { listGalleryPhotoFilenames } from '@/data/downloads';
import { photoDownloadFilename } from '@/data/downloads';
import { isBlurDataUrl } from '@/shared/lib/blur-data-url';
import { DESK_RATING_FINGERPRINT } from '@/data/desk-rating';
import type { GalleryPhotoDto } from '@/features/gallery/lib/gallery-photos';

const MAX_PAGE_LIMIT = 100;
const ALLOWED_SORTS = new Set(['newest', 'rating-high', 'rating-low']);
const ALLOWED_COLORS = new Set(['red', 'orange', 'yellow', 'green', 'blue']);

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

async function gallerySlugFor(galleryId: string | null) {
  if (!galleryId) return null;
  const gallery = await db
    .select({ slug: galleries.slug })
    .from(galleries)
    .where(eq(galleries.id, galleryId))
    .then((res) => res[0]);
  return gallery?.slug ?? null;
}

async function deleteStoredKeys(keys: readonly (string | null | undefined)[]) {
  const r2Keys = keys.filter((key): key is string => Boolean(key));
  await Promise.all(
    r2Keys.map(async (key) => {
      try {
        await deleteR2Object(key);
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
  await verifySession();
  const page = await getCachedPhotosPaginated(normalizeListArgs(args));
  return overlayUserRatings(page, args.clientFingerprint);
}

export async function getPhoto(
  photoId: string,
  clientFingerprint?: string,
): Promise<(GalleryPhotoDto & { galleryId: string | null }) | null> {
  await verifySession();

  const photo = await db
    .select()
    .from(photos)
    .where(eq(photos.id, photoId))
    .then((res) => res[0]);
  if (!photo) return null;

  let userRating = 0;
  if (clientFingerprint) {
    const rating = await db
      .select()
      .from(ratings)
      .where(and(eq(ratings.photoId, photo.id), eq(ratings.clientFingerprint, clientFingerprint)))
      .then((res) => res[0]);
    userRating = rating?.rating ?? 0;
  }

  return {
    id: photo.id,
    galleryId: photo.galleryId,
    url: r2PublicUrl(photoDisplayKey(photo)),
    thumbUrl: r2PublicUrl(photoThumbKey(photo)),
    blurDataUrl: photo.blurDataUrl,
    avgRating: photo.avgRating ?? 0,
    userRating,
    totalRatings: photo.totalRatings ?? 0,
    color: photo.color,
    caption: photo.caption,
    filename: photo.filename,
  };
}

export async function listPhotoFilenames(args: {
  galleryId: string;
  minRating?: number;
  color?: string;
  searchTerm?: string;
}) {
  await verifySession();
  return listGalleryPhotoFilenames(args);
}

export async function createPhoto(args: {
  r2Key?: string;
  galleryId: string;
  caption?: string;
  filename?: string;
  sourceKind?: 'raw' | 'raster';
  previewR2Key?: string;
  blurDataUrl?: string;
  rating?: number;
}) {
  await requireAdmin();

  if (!args.r2Key) {
    throw new Error('Invalid storage key');
  }
  assertStorageKey(args.r2Key);
  if (args.previewR2Key) {
    assertStorageKey(args.previewR2Key);
  }

  const gallery = await db
    .select({ id: galleries.id })
    .from(galleries)
    .where(eq(galleries.id, args.galleryId))
    .then((res) => res[0]);
  if (!gallery) {
    throw new Error('Gallery not found');
  }

  const uploaded = await headR2Object(args.r2Key);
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
    const preview = await headR2Object(args.previewR2Key);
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

  await db.transaction(async (tx) => {
    const existing = await tx
      .select()
      .from(ratings)
      .where(and(eq(ratings.photoId, photoId), eq(ratings.clientFingerprint, DESK_RATING_FINGERPRINT)))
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
      totalRatings === 0
        ? 0
        : allRatings.reduce((sum, row) => sum + row.rating, 0) / totalRatings;

    await tx.update(photos).set({ avgRating, totalRatings }).where(eq(photos.id, photoId));
  });
}

export async function ratePhoto(args: {
  photoId: string;
  rating: number;
  clientFingerprint: string;
}): Promise<PhotoRatingResult> {
  await verifySession();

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

  const ip = readClientIp(await headers());
  const windowMs = 15 * 60 * 1000;
  const ipAllowed = await consumeRequestLimit(`rating:ip:${ip}`, 30, windowMs);
  const fingerprintAllowed = await consumeRequestLimit(
    `rating:fp:${args.clientFingerprint}`,
    20,
    windowMs,
  );
  if (!ipAllowed || !fingerprintAllowed) {
    throw new Error('Too many rating attempts');
  }

  const photo = await db
    .select()
    .from(photos)
    .where(eq(photos.id, args.photoId))
    .then((res) => res[0]);
  if (!photo) throw new Error('Photo not found');

  const { avgRating, totalRatings, userRating } = await db.transaction(async (tx) => {
    const existing = await tx
      .select()
      .from(ratings)
      .where(
        and(
          eq(ratings.photoId, args.photoId),
          eq(ratings.clientFingerprint, args.clientFingerprint),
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
          clientFingerprint: args.clientFingerprint,
        });
        nextUserRating = args.rating;
      } catch {
        const raced = await tx
          .select()
          .from(ratings)
          .where(
            and(
              eq(ratings.photoId, args.photoId),
              eq(ratings.clientFingerprint, args.clientFingerprint),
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
  await verifySession();

  if (color !== undefined && !ALLOWED_COLORS.has(color)) {
    throw new Error('Invalid color');
  }

  const photo = await db
    .select()
    .from(photos)
    .where(eq(photos.id, photoId))
    .then((res) => res[0]);
  if (!photo) return null;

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
  await requireAdmin();

  const photo = await db
    .select()
    .from(photos)
    .where(eq(photos.id, photoId))
    .then((res) => res[0]);
  if (!photo) return null;

  await db.delete(photos).where(eq(photos.id, photoId));
  await db.delete(claimedStorageKeys).where(eq(claimedStorageKeys.photoId, photoId));
  await deleteStoredKeys([photo.r2Key, photo.previewR2Key, photo.floatCacheR2Key]);

  return {
    galleryId: photo.galleryId,
    gallerySlug: await gallerySlugFor(photo.galleryId),
  };
}

export async function getPhotoDownloadUrl(photoId: string) {
  await verifySession();

  const photo = await db
    .select()
    .from(photos)
    .where(eq(photos.id, photoId))
    .then((res) => res[0]);
  if (!photo?.r2Key) {
    throw new Error('Photo not found');
  }

  const filename = photoDownloadFilename(photo.filename, photo.r2Key);
  const url = await getR2DownloadUrl(photo.r2Key, filename);
  return { url, filename };
}
