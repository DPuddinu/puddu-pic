import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/db";
import { galleries, photos, ratings } from "@/db/schema";
import { eq, and, gte, desc, asc, or, like, sql } from "drizzle-orm";

export async function listGalleriesWithPreviews() {
  const allGalleries = await db.select()
    .from(galleries)
    .orderBy(desc(galleries.createdAt));

  return await Promise.all(
    allGalleries.map(async (g) => {
      const galleryPhotos = await db.select()
        .from(photos)
        .where(eq(photos.galleryId, g.id));

      let previewUrl = null;
      const firstPhoto = galleryPhotos[0];
      if (firstPhoto) {
        const displayKey = firstPhoto.previewR2Key ?? (firstPhoto.sourceKind === 'raw' ? null : firstPhoto.r2Key);
        previewUrl = displayKey ? `${process.env.R2_PUBLIC_URL}/${displayKey}` : null;
      }

      return {
        ...g,
        _id: g.id, // For compatibility with Convex frontend
        photoCount: galleryPhotos.length,
        previewUrl,
      };
    })
  );
}

export async function getCachedGalleryBySlug(slug: string) {
  "use cache";
  cacheTag(`gallery-${slug}`, "galleries");

  const gallery = await db
    .select()
    .from(galleries)
    .where(eq(galleries.slug, slug))
    .then((res) => res[0]);

  if (!gallery) {
    cacheLife("seconds");
    return null;
  }

  cacheLife("max");
  return {
    id: gallery.id,
    _id: gallery.id,
    name: gallery.name,
    slug: gallery.slug,
    createdAt: gallery.createdAt.toISOString(),
  };
}

export async function getCachedGalleries() {
  "use cache";
  cacheTag("galleries");
  cacheLife("max");

  return await listGalleriesWithPreviews();
}

export async function getCachedStorageUsage() {
  "use cache";
  cacheTag("photos", "galleries");
  cacheLife("max");

  const { getR2BucketSizeBytes } = await import("@/lib/r2");
  const [countRows, usedBytes] = await Promise.all([
    db.select({ count: sql<number>`count(*)` }).from(photos),
    getR2BucketSizeBytes(),
  ]);
  const countRow = countRows[0];

  return {
    count: Number(countRow?.count ?? 0),
    usedBytes,
    limit: 10 * 1024 * 1024 * 1024,
  };
}

export async function getCachedPhotosPaginated(args: {
  galleryId: string;
  clientFingerprint?: string;
  limit: number;
  offset: number;
  sortOrder?: string;
  minRating?: number;
  color?: string;
  searchTerm?: string;
}) {
  "use cache";
  cacheTag(`photos-${args.galleryId}`, `photos-${args.galleryId}-${args.sortOrder}-${args.minRating}-${args.color}-${args.searchTerm}`);
  cacheLife("max");

  const { galleryId, clientFingerprint, limit, offset, sortOrder, minRating, color, searchTerm } = args;

  let whereClause = eq(photos.galleryId, galleryId);
  
  if (minRating) {
    whereClause = and(whereClause, sql`round(${photos.avgRating}) = ${minRating}`) as any;
  }
  
  if (color) {
    whereClause = and(whereClause, eq(photos.color, color)) as any;
  }
  
  if (searchTerm) {
    const searchPattern = `%${searchTerm}%`;
    whereClause = and(
      whereClause,
      or(
        like(photos.filename, searchPattern),
        like(photos.caption, searchPattern)
      )
    ) as any;
  }

  let orderBy: any[];
  switch (sortOrder) {
    case 'rating-high':
      orderBy = [desc(photos.avgRating), desc(photos.createdAt)];
      break;
    case 'rating-low':
      orderBy = [asc(photos.avgRating), desc(photos.createdAt)];
      break;
    default:
      orderBy = [desc(photos.createdAt)];
  }

  const results = await db.select()
    .from(photos)
    .where(whereClause)
    .orderBy(...orderBy)
    .limit(limit)
    .offset(offset);

  const page = await Promise.all(
    results.map(async (photo) => {
      let userRating = 0;
      if (clientFingerprint) {
        const rating = await db.select()
          .from(ratings)
          .where(and(
            eq(ratings.photoId, photo.id),
            eq(ratings.clientFingerprint, clientFingerprint)
          ))
          .then(res => res[0]);
        userRating = rating?.rating ?? 0;
      }

      const displayKey = photo.previewR2Key ?? (photo.sourceKind === 'raw' ? null : photo.r2Key);
      const url = displayKey ? `${process.env.R2_PUBLIC_URL}/${displayKey}` : null;

      return {
        ...photo,
        _id: photo.id, // Compatibility
        url,
        avgRating: photo.avgRating ?? 0,
        userRating,
        totalRatings: photo.totalRatings ?? 0,
      };
    })
  );

  const hasMore = results.length === limit;

  return {
    page,
    hasMore,
  };
}
