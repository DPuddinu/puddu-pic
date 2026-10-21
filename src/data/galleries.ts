import 'server-only';

import { eq } from 'drizzle-orm';
import {
  getCachedGalleries,
  getCachedGalleryBySlug,
  type GalleryListItem,
  type GallerySummary,
} from '@/data/gallery-cache';
import { deleteR2Object } from '@/data/r2';
import { requireAdmin, verifySession } from '@/data/session';
import { db } from '@/db';
import { galleries, galleryDownloadJobs, photos } from '@/db/schema';

export type { GalleryListItem, GallerySummary };

export type GalleryMutationResult = {
  id: string;
  name: string;
  slug: string;
};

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

export async function getGalleryBySlug(slug: string): Promise<GallerySummary | null> {
  await verifySession();
  return getCachedGalleryBySlug(slug);
}

export async function getAdminGalleries(): Promise<GalleryListItem[]> {
  await requireAdmin();
  return getCachedGalleries();
}

export async function createGallery(name: string): Promise<GalleryMutationResult> {
  await requireAdmin();

  let slug = name
    .toLowerCase()
    .replaceAll(/[^\w\s-]/g, '')
    .replaceAll(/[\s_-]+/g, '-')
    .replaceAll(/^-+|-+$/g, '');

  const existing = await db
    .select()
    .from(galleries)
    .where(eq(galleries.slug, slug))
    .then((res) => res[0]);

  if (existing) {
    slug = `${slug}-${Math.random().toString(36).substring(2, 6)}`;
  }

  const [newGallery] = await db.insert(galleries).values({ name, slug }).returning();
  if (!newGallery) {
    throw new Error('Failed to create gallery');
  }

  return { id: newGallery.id, name: newGallery.name, slug: newGallery.slug };
}

export async function updateGalleryName(
  id: string,
  name: string,
): Promise<{ slug: string | null }> {
  await requireAdmin();

  const existing = await db
    .select()
    .from(galleries)
    .where(eq(galleries.id, id))
    .then((res) => res[0]);

  await db.update(galleries).set({ name }).where(eq(galleries.id, id));
  return { slug: existing?.slug ?? null };
}

export async function deleteGallery(id: string): Promise<{ slug: string | null }> {
  await requireAdmin();

  const existing = await db
    .select()
    .from(galleries)
    .where(eq(galleries.id, id))
    .then((res) => res[0]);

  const [galleryPhotos, downloadJobs] = await Promise.all([
    db.select().from(photos).where(eq(photos.galleryId, id)),
    db.select().from(galleryDownloadJobs).where(eq(galleryDownloadJobs.galleryId, id)),
  ]);

  await Promise.all([
    ...galleryPhotos.map((photo) =>
      deleteStoredKeys([photo.r2Key, photo.previewR2Key, photo.floatCacheR2Key]),
    ),
    ...downloadJobs.map((job) => deleteStoredKeys([job.r2Key])),
  ]);

  await db.delete(galleries).where(eq(galleries.id, id));
  return { slug: existing?.slug ?? null };
}
