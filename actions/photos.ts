'use server';

import { db } from '@/db';
import { photos, ratings, galleries } from '@/db/schema';
import { eq, and } from 'drizzle-orm';
import { revalidatePath, updateTag } from 'next/cache';
import { deleteR2Object, getR2DownloadUrl } from '@/lib/r2';
import { getCachedPhotosPaginated } from '@/lib/data';
import {
  listGalleryPhotoFilenames,
  listGalleryPhotoFilenamesByIds,
  listGalleryPhotoIds,
} from '@/lib/gallery-download';
import { getAuth, requireAuth } from '@/lib/auth';
import { photoDownloadFilename } from '@/lib/gallery-download';

export async function sendPhotoAction(args: {
  r2Key?: string;
  galleryId: string;
  caption?: string;
  filename?: string;
  sourceKind?: 'raw' | 'raster';
  previewR2Key?: string;
}) {
  await requireAuth();

  await db.insert(photos).values({
    r2Key: args.r2Key,
    galleryId: args.galleryId,
    caption: args.caption,
    filename: args.filename,
    sourceKind: args.sourceKind ?? 'raster',
    previewR2Key: args.previewR2Key,
    avgRating: 0,
    totalRatings: 0,
  });

  updateTag('galleries');
  updateTag('photos');
  updateTag(`photos-${args.galleryId}`);
  revalidatePath('/');
}

export async function ratePhotoAction(args: {
  photoId: string;
  rating: number;
  clientFingerprint: string;
}) {
  await getAuth();

  const photo = await db.select().from(photos).where(eq(photos.id, args.photoId)).then(res => res[0]);
  if (!photo) throw new Error("Photo not found");

  const existing = await db.select()
    .from(ratings)
    .where(and(
      eq(ratings.photoId, args.photoId),
      eq(ratings.clientFingerprint, args.clientFingerprint)
    ))
    .then(res => res[0]);

  let userRating: number;
  if (existing) {
    if (existing.rating === args.rating) {
      await db.delete(ratings).where(eq(ratings.id, existing.id));
      userRating = 0;
    } else {
      await db.update(ratings)
        .set({ rating: args.rating })
        .where(eq(ratings.id, existing.id));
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

  // Update aggregate rating
  const allRatings = await db.select()
    .from(ratings)
    .where(eq(ratings.photoId, args.photoId));

  const totalRatings = allRatings.length;
  const avgRating = totalRatings > 0
    ? allRatings.reduce((acc, r) => acc + r.rating, 0) / totalRatings
    : 0;

  await db.update(photos)
    .set({ avgRating, totalRatings })
    .where(eq(photos.id, args.photoId));

  if (photo.galleryId) {
    updateTag(`photos-${photo.galleryId}`);
    const gallery = await db.select({ slug: galleries.slug })
      .from(galleries)
      .where(eq(galleries.id, photo.galleryId))
      .then((res) => res[0]);
    if (gallery?.slug) {
      revalidatePath(`/gallery/${gallery.slug}`);
    }
  }
  
  revalidatePath('/');

  return { avgRating, totalRatings, userRating };
}

export async function updatePhotoColorAction(photoId: string, color?: string) {
  await getAuth();

  const photo = await db.select().from(photos).where(eq(photos.id, photoId)).then(res => res[0]);
  if (!photo) return null;

  await db.update(photos)
    .set({ color: color ?? null })
    .where(eq(photos.id, photoId));

  if (photo.galleryId) {
    updateTag(`photos-${photo.galleryId}`);
    const gallery = await db.select({ slug: galleries.slug })
      .from(galleries)
      .where(eq(galleries.id, photo.galleryId))
      .then((res) => res[0]);
    if (gallery?.slug) {
      revalidatePath(`/gallery/${gallery.slug}`);
    }
  }

  revalidatePath('/');

  return { color: color ?? undefined };
}

export async function deletePhotoAction(photoId: string) {
  await requireAuth();

  const photo = await db.select()
    .from(photos)
    .where(eq(photos.id, photoId))
    .then(res => res[0]);

  if (photo) {
    const r2Keys = [photo.r2Key, photo.previewR2Key, photo.floatCacheR2Key].filter(
      (key): key is string => Boolean(key),
    );
    await Promise.all(
      r2Keys.map(async (key) => {
        try {
          await deleteR2Object(key);
        } catch (error) {
          console.error('Failed to delete R2 object:', error);
        }
      }),
    );

    await db.delete(photos).where(eq(photos.id, photoId));    
    if (photo.galleryId) {
      updateTag(`photos-${photo.galleryId}`);
      updateTag('galleries');
      updateTag('photos');
      const gallery = await db.select({ slug: galleries.slug })
        .from(galleries)
        .where(eq(galleries.id, photo.galleryId))
        .then((res) => res[0]);
      if (gallery?.slug) {
        revalidatePath(`/gallery/${gallery.slug}`);
      }
    }
  }
}

export async function listPhotosPaginatedAction(args: {
  galleryId: string;
  clientFingerprint?: string;
  limit: number;
  offset: number;
  sortOrder?: string;
  minRating?: number;
  color?: string;
  searchTerm?: string;
}) {
  await getAuth();
  return await getCachedPhotosPaginated(args);
}

export async function listFilteredPhotoFilenamesAction(args: {
  galleryId: string;
  minRating?: number;
  color?: string;
  searchTerm?: string;
}) {
  await getAuth();
  return await listGalleryPhotoFilenames(args);
}

export async function listFilteredPhotoIdsAction(args: {
  galleryId: string;
  minRating?: number;
  color?: string;
  searchTerm?: string;
}) {
  await getAuth();
  return await listGalleryPhotoIds(args);
}

export async function listPhotoFilenamesByIdsAction(photoIds: string[]) {
  await getAuth();
  return await listGalleryPhotoFilenamesByIds(photoIds);
}

export async function getPhotoDownloadUrlAction(photoId: string) {
  await getAuth();

  const photo = await db.select().from(photos).where(eq(photos.id, photoId)).then((res) => res[0]);
  if (!photo?.r2Key) {
    throw new Error('Photo not found');
  }

  const filename = photoDownloadFilename(photo.filename, photo.r2Key);
  const url = await getR2DownloadUrl(photo.r2Key, filename);
  return { url, filename };
}

export async function getStorageUsageAction() {
  await requireAuth();
  const { computeStorageUsage } = await import('@/lib/data');
  return await computeStorageUsage();
}
