import 'server-only';

import { cacheLife, cacheTag } from 'next/cache';
import { and, asc, desc, sql } from 'drizzle-orm';
import { photoDisplayKey, photoThumbKey, r2PublicUrl } from '@/data/media';
import { galleryPhotoFilterConditions } from '@/data/photo-filters';
import { db } from '@/db';
import { photos } from '@/db/schema';
import type { GalleryPhotoDto } from '@/features/gallery/lib/gallery-photos';

export type PhotoPage = {
  page: GalleryPhotoDto[];
  hasMore: boolean;
  totalCount: number;
};

export async function getCachedPhotosPaginated(args: {
  galleryId: string;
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
    `photos-${args.galleryId}-${args.sortOrder}-${args.minRating}-${args.color}-${args.searchTerm}`,
  );
  cacheLife('max');

  const { galleryId, limit, offset, sortOrder, minRating, color, searchTerm } = args;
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

  return {
    page: results.map((photo) => ({
      id: photo.id,
      url: r2PublicUrl(photoDisplayKey(photo)),
      thumbUrl: r2PublicUrl(photoThumbKey(photo)),
      blurDataUrl: photo.blurDataUrl,
      avgRating: photo.avgRating ?? 0,
      userRating: 0,
      totalRatings: photo.totalRatings ?? 0,
      color: photo.color,
      caption: photo.caption,
      filename: photo.filename,
    })),
    hasMore: results.length === limit,
    totalCount: Number(countRows[0]?.count ?? 0),
  };
}
