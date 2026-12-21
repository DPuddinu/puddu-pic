import 'server-only';

import { cacheLife, cacheTag } from 'next/cache';
import { desc, eq, inArray, sql } from 'drizzle-orm';
import { galleryImageUrl, photoThumbKey } from '@/data/media';
import { isBlurDataUrl } from '@/shared/lib/blur-data-url';
import { db } from '@/db';
import { galleries, photos } from '@/db/schema';

export type GalleryListItem = {
  id: string;
  _id: string;
  name: string;
  slug: string;
  createdAt: string;
  photoCount: number;
  previewUrl: string | null;
  previewBlurDataUrl: string | null;
};

export type GallerySummary = {
  id: string;
  _id: string;
  name: string;
  slug: string;
  createdAt: string;
};

export async function listGalleriesWithPreviews(): Promise<GalleryListItem[]> {
  const allGalleries = await db.select().from(galleries).orderBy(desc(galleries.createdAt));
  if (allGalleries.length === 0) {
    return [];
  }

  const galleryIds = allGalleries.map((gallery) => gallery.id);
  const [countRows, previewRows] = await Promise.all([
    db
      .select({
        galleryId: photos.galleryId,
        photoCount: sql<number>`count(*)`,
      })
      .from(photos)
      .where(inArray(photos.galleryId, galleryIds))
      .groupBy(photos.galleryId),
    db
      .select({
        id: photos.id,
        galleryId: photos.galleryId,
        previewR2Key: photos.previewR2Key,
        r2Key: photos.r2Key,
        sourceKind: photos.sourceKind,
        blurDataUrl: photos.blurDataUrl,
      })
      .from(photos)
      .where(
        sql`${photos.id} in (
          select ranked.id from (
            select ${photos.id} as id,
              row_number() over (
                partition by ${photos.galleryId}
                order by ${photos.createdAt} desc
              ) as rn
            from ${photos}
            where ${photos.galleryId} in (${sql.join(
              galleryIds.map((id) => sql`${id}`),
              sql`, `,
            )})
          ) ranked
          where ranked.rn = 1
        )`,
      ),
  ]);

  const counts = new Map(
    countRows
      .filter((row) => row.galleryId)
      .map((row) => [row.galleryId as string, Number(row.photoCount)]),
  );
  const previews = new Map(
    previewRows.filter((row) => row.galleryId).map((row) => [row.galleryId as string, row]),
  );

  return allGalleries.map((gallery) => {
    const firstPhoto = previews.get(gallery.id);
    return {
      id: gallery.id,
      _id: gallery.id,
      name: gallery.name,
      slug: gallery.slug,
      createdAt: gallery.createdAt.toISOString(),
      photoCount: counts.get(gallery.id) ?? 0,
      previewUrl:
        firstPhoto && photoThumbKey(firstPhoto) ? galleryImageUrl(firstPhoto.id, 'thumb') : null,
      previewBlurDataUrl:
        firstPhoto?.blurDataUrl && isBlurDataUrl(firstPhoto.blurDataUrl)
          ? firstPhoto.blurDataUrl
          : null,
    };
  });
}

export async function getCachedGalleryBySlug(slug: string): Promise<GallerySummary | null> {
  'use cache';
  cacheTag(`gallery-${slug}`, 'galleries');

  const gallery = await db
    .select()
    .from(galleries)
    .where(eq(galleries.slug, slug))
    .then((res) => res[0]);

  if (!gallery) {
    cacheLife('seconds');
    return null;
  }

  cacheLife('max');
  return {
    id: gallery.id,
    _id: gallery.id,
    name: gallery.name,
    slug: gallery.slug,
    createdAt: gallery.createdAt.toISOString(),
  };
}
