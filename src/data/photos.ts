import 'server-only';

import { and, eq } from 'drizzle-orm';
import { getCachedPhotosPaginated, type PhotoPage } from '@/data/photo-cache';
import { getR2DownloadUrl, deleteR2Object } from '@/data/r2';
import { requireAdmin, verifySession } from '@/data/session';
import { db } from '@/db';
import { galleries, photos, ratings } from '@/db/schema';
import { listGalleryPhotoFilenames } from '@/data/downloads';
import { photoDownloadFilename } from '@/data/downloads';
import { isBlurDataUrl } from '@/shared/lib/blur-data-url';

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
  return getCachedPhotosPaginated(args);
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
}) {
  await requireAdmin();

  await db.insert(photos).values({
    r2Key: args.r2Key,
    galleryId: args.galleryId,
    caption: args.caption,
    filename: args.filename,
    sourceKind: args.sourceKind ?? 'raster',
    previewR2Key: args.previewR2Key,
    blurDataUrl: args.blurDataUrl && isBlurDataUrl(args.blurDataUrl) ? args.blurDataUrl : null,
    avgRating: 0,
    totalRatings: 0,
  });

  return { galleryId: args.galleryId };
}

export async function ratePhoto(args: {
  photoId: string;
  rating: number;
  clientFingerprint: string;
}): Promise<PhotoRatingResult> {
  await verifySession();

  const photo = await db
    .select()
    .from(photos)
    .where(eq(photos.id, args.photoId))
    .then((res) => res[0]);
  if (!photo) throw new Error('Photo not found');

  const existing = await db
    .select()
    .from(ratings)
    .where(
      and(eq(ratings.photoId, args.photoId), eq(ratings.clientFingerprint, args.clientFingerprint)),
    )
    .then((res) => res[0]);

  let userRating: number;
  if (existing) {
    if (existing.rating === args.rating) {
      await db.delete(ratings).where(eq(ratings.id, existing.id));
      userRating = 0;
    } else {
      await db.update(ratings).set({ rating: args.rating }).where(eq(ratings.id, existing.id));
      userRating = args.rating;
    }
  } else {
    await db.insert(ratings).values({
      photoId: args.photoId,
      rating: args.rating,
      clientFingerprint: args.clientFingerprint,
    });
    userRating = args.rating;
  }

  const allRatings = await db.select().from(ratings).where(eq(ratings.photoId, args.photoId));
  const totalRatings = allRatings.length;
  const avgRating =
    totalRatings > 0
      ? allRatings.reduce((acc, rating) => acc + rating.rating, 0) / totalRatings
      : 0;

  await db.update(photos).set({ avgRating, totalRatings }).where(eq(photos.id, args.photoId));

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

  await deleteStoredKeys([photo.r2Key, photo.previewR2Key, photo.floatCacheR2Key]);
  await db.delete(photos).where(eq(photos.id, photoId));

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
