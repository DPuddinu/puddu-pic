import 'server-only';

import { and, eq } from 'drizzle-orm';
import { headers } from 'next/headers';
import { ApiError } from '@/data/api-csrf';
import { DESK_RATING_FINGERPRINT } from '@/data/desk-rating';
import {
  PHOTOGRAPHER_RATING_FINGERPRINT,
  gallerySlugFor,
  loadGalleryAccess,
  requirePhotographer,
} from '@/data/photos-access';
import { readClientIp } from '@/data/request-ip';
import { consumeRequestLimit } from '@/data/request-limit';
import { db } from '@/db';
import { photos, ratings } from '@/db/schema';

export type PhotoRatingResult = {
  avgRating: number;
  totalRatings: number;
  userRating: number;
  galleryId: string | null;
  gallerySlug: string | null;
};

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
