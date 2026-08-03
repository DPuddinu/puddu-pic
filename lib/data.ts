import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/db";
import { galleries, photos, ratings, galleryDownloadJobs } from "@/db/schema";
import { eq, and, desc, asc, or, like, sql } from "drizzle-orm";

function r2PublicUrl(key: string | null | undefined): string | null {
  if (!key) return null;
  const base = process.env.R2_PUBLIC_URL;
  if (!base) return null;
  return `${base}/${key}`;
}

function isWebDisplayableKey(key: string | null | undefined): boolean {
  if (!key) return false;
  return /\.(jpe?g|png|webp|avif|gif)(?:$|\?)/i.test(key);
}

/** Lightweight key for gallery-list thumbs (preview preferred). */
function photoThumbKey(photo: {
  previewR2Key: string | null;
  r2Key: string | null;
  sourceKind: string | null;
}): string | null {
  return photo.previewR2Key ?? (photo.sourceKind === "raw" ? null : photo.r2Key);
}

/**
 * Best displayable key for in-gallery viewing.
 * Raster JPEG/PNG/etc: prefer the full original so cards/modal stay sharp.
 * RAW / HEIC / other non-web sources: only the JPEG preview is safe in next/image.
 */
function photoDisplayKey(photo: {
  previewR2Key: string | null;
  r2Key: string | null;
  sourceKind: string | null;
}): string | null {
  if (photo.sourceKind === "raw") return photo.previewR2Key;
  if (isWebDisplayableKey(photo.r2Key)) return photo.r2Key;
  return photo.previewR2Key ?? photo.r2Key;
}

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
        previewUrl = r2PublicUrl(photoThumbKey(firstPhoto));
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

export async function collectReferencedR2Keys(): Promise<string[]> {
  const [photoRows, jobRows] = await Promise.all([
    db
      .select({
        r2Key: photos.r2Key,
        previewR2Key: photos.previewR2Key,
        floatCacheR2Key: photos.floatCacheR2Key,
      })
      .from(photos),
    db.select({ r2Key: galleryDownloadJobs.r2Key }).from(galleryDownloadJobs),
  ]);

  const keys = new Set<string>();
  for (const photo of photoRows) {
    if (photo.r2Key) keys.add(photo.r2Key);
    if (photo.previewR2Key) keys.add(photo.previewR2Key);
    if (photo.floatCacheR2Key) keys.add(photo.floatCacheR2Key);
  }
  for (const job of jobRows) {
    if (job.r2Key) keys.add(job.r2Key);
  }
  return [...keys];
}

export async function computeStorageUsage() {
  const { getR2TotalSizeForKeys } = await import("@/lib/r2");
  const [countRows, referencedKeys] = await Promise.all([
    db.select({ count: sql<number>`count(*)` }).from(photos),
    collectReferencedR2Keys(),
  ]);
  const usedBytes = await getR2TotalSizeForKeys(referencedKeys);
  const countRow = countRows[0];

  return {
    count: Number(countRow?.count ?? 0),
    usedBytes,
    limit: 10 * 1024 * 1024 * 1024,
  };
}

export async function getCachedStorageUsage() {
  "use cache";
  cacheTag("photos", "galleries");
  cacheLife("max");

  return await computeStorageUsage();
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

  const [results, countRows] = await Promise.all([
    db.select()
      .from(photos)
      .where(whereClause)
      .orderBy(...orderBy)
      .limit(limit)
      .offset(offset),
    db.select({ count: sql<number>`count(*)` })
      .from(photos)
      .where(whereClause),
  ]);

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

      const url = r2PublicUrl(photoDisplayKey(photo));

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

  const totalCount = Number(countRows[0]?.count ?? 0);
  const hasMore = results.length === limit;

  return {
    page,
    hasMore,
    totalCount,
  };
}
