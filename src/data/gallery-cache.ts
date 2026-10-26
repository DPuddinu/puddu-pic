import 'server-only';

import { cacheLife, cacheTag } from 'next/cache';
import { desc, eq } from 'drizzle-orm';
import { photoThumbKey, r2PublicUrl } from '@/data/media';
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

async function listGalleriesWithPreviews(): Promise<GalleryListItem[]> {
  const allGalleries = await db.select().from(galleries).orderBy(desc(galleries.createdAt));

  return Promise.all(
    allGalleries.map(async (gallery) => {
      const galleryPhotos = await db.select().from(photos).where(eq(photos.galleryId, gallery.id));
      const firstPhoto = galleryPhotos[0];
      return {
        id: gallery.id,
        _id: gallery.id,
        name: gallery.name,
        slug: gallery.slug,
        createdAt: gallery.createdAt.toISOString(),
        photoCount: galleryPhotos.length,
        previewUrl: firstPhoto ? r2PublicUrl(photoThumbKey(firstPhoto)) : null,
        previewBlurDataUrl:
          firstPhoto?.blurDataUrl && isBlurDataUrl(firstPhoto.blurDataUrl)
            ? firstPhoto.blurDataUrl
            : null,
      };
    }),
  );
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

export async function getCachedGalleries(): Promise<GalleryListItem[]> {
  'use cache';
  cacheTag('galleries');
  cacheLife('max');
  return listGalleriesWithPreviews();
}
