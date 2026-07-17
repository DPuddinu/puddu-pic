'use server';

import { db } from '@/db';
import { photos, ratings, galleries } from '@/db/schema';
import { eq, and, like, or, sql } from 'drizzle-orm';
import { revalidatePath, updateTag } from 'next/cache';
import { deleteR2Object, getR2DownloadUrl } from '@/lib/r2';
import { getCachedPhotosPaginated } from '@/lib/data';
import { getAuth, requireAuth } from '@/lib/auth';

export async function sendPhotoAction(args: {
  r2Key?: string;
  galleryId: string;
  caption?: string;
  filename?: string;
}) {
  await requireAuth();

  await db.insert(photos).values({
    r2Key: args.r2Key,
    galleryId: args.galleryId,
    caption: args.caption,
    filename: args.filename,
    avgRating: 0,
    totalRatings: 0,
  });

  updateTag('galleries');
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
  await requireAuth();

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
    if (photo.r2Key) {
      try {
        await deleteR2Object(photo.r2Key);
      } catch (error) {
        console.error('Failed to delete R2 object:', error);
      }
    }
    
    await db.delete(photos).where(eq(photos.id, photoId));
    
    if (photo.galleryId) {
      updateTag(`photos-${photo.galleryId}`);
      updateTag('galleries');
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

function photoDownloadFilename(filename: string | null, r2Key: string) {
  return filename || r2Key.split('/').pop() || 'photo.jpg';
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

export async function listGalleryDownloadUrlsAction(args: {
  galleryId: string;
  minRating?: number;
  color?: string;
  searchTerm?: string;
}) {
  await getAuth();

  const conditions = [eq(photos.galleryId, args.galleryId)];

  if (args.minRating) {
    conditions.push(sql`round(${photos.avgRating}) = ${args.minRating}`);
  }

  if (args.color) {
    conditions.push(eq(photos.color, args.color));
  }

  if (args.searchTerm) {
    const searchPattern = `%${args.searchTerm}%`;
    const searchCondition = or(
      like(photos.filename, searchPattern),
      like(photos.caption, searchPattern)
    );
    if (searchCondition) {
      conditions.push(searchCondition);
    }
  }

  const results = await db
    .select({
      r2Key: photos.r2Key,
      filename: photos.filename,
    })
    .from(photos)
    .where(and(...conditions));

  const downloads = await Promise.all(
    results
      .filter((photo): photo is { r2Key: string; filename: string | null } => Boolean(photo.r2Key))
      .map(async (photo) => {
        const filename = photoDownloadFilename(photo.filename, photo.r2Key);
        const url = await getR2DownloadUrl(photo.r2Key, filename);
        return { url, filename };
      })
  );

  return downloads;
}

export async function getStorageUsageAction() {
  await requireAuth();
  const { getCachedStorageUsage } = await import('@/lib/data');
  return await getCachedStorageUsage();
}
