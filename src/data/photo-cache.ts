import 'server-only';

import { cacheLife, cacheTag } from 'next/cache';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { photoDisplayKey, r2PublicUrl } from '@/data/media';
import { galleryPhotoFilterConditions } from '@/data/photo-filters';
import { db } from '@/db';
import { photos, ratings } from '@/db/schema';
import type { GalleryPhotoDto } from '@/features/gallery/lib/gallery-photos';

export type PhotoPage = {
  page: GalleryPhotoDto[];
  hasMore: boolean;
  totalCount: number;
};

export async function getCachedPhotosPaginated(args: {
  galleryId: string;
  clientFingerprint?: string;
  limit: number;
  offset: number;
  sortOrder?: string;
  minRating?: number;
  color?: string;
  searchTerm?: string;
}): Promise<PhotoPage> {
  'use cache';
  cacheTag(
    `photos-${args.galleryId}`,
    `photos-${args.galleryId}-${args.sortOrder}-${args.minRating}-${args.color}-${args.searchTerm}-${args.clientFingerprint ?? ''}`,
  );
  cacheLife('max');

  const { galleryId, clientFingerprint, limit, offset, sortOrder, minRating, color, searchTerm } =
    args;
  const whereClause = galleryPhotoFilterConditions({ galleryId, minRating, color, searchTerm });
  const orderBy =
    sortOrder === 'rating-high'
      ? [desc(photos.avgRating), desc(photos.createdAt)]
      : sortOrder === 'rating-low'
        ? [asc(photos.avgRating), desc(photos.createdAt)]
        : [desc(photos.createdAt)];

  const [results, countRows] = await Promise.all([
    db
      .select()
      .from(photos)
      .where(and(...whereClause))
      .orderBy(...orderBy)
      .limit(limit)
      .offset(offset),
    db
      .select({ count: sql<number>`count(*)` })
      .from(photos)
      .where(and(...whereClause)),
  ]);

  const page = await Promise.all(
    results.map(async (photo) => {
      let userRating = 0;
      if (clientFingerprint) {
        const rating = await db
          .select()
          .from(ratings)
          .where(
            and(eq(ratings.photoId, photo.id), eq(ratings.clientFingerprint, clientFingerprint)),
          )
          .then((res) => res[0]);
        userRating = rating?.rating ?? 0;
      }

      return {
        id: photo.id,
        url: r2PublicUrl(photoDisplayKey(photo)),
        blurDataUrl: photo.blurDataUrl,
        avgRating: photo.avgRating ?? 0,
        userRating,
        totalRatings: photo.totalRatings ?? 0,
        color: photo.color,
        caption: photo.caption,
        filename: photo.filename,
      };
    }),
  );

  return {
    page,
    hasMore: results.length === limit,
    totalCount: Number(countRows[0]?.count ?? 0),
  };
}
