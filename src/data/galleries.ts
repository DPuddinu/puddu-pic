import 'server-only';

import { eq } from 'drizzle-orm';
import {
  getCachedGalleryBySlug,
  listGalleriesWithPreviews,
  type GalleryListItem,
  type GallerySummary,
} from '@/data/gallery-cache';
import { deleteR2Object } from '@/data/r2';
import { DuplicateGalleryNameError, isDuplicateGalleryName } from '@/data/gallery-name';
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
  return listGalleriesWithPreviews();
}

export async function createGallery(name: string): Promise<GalleryMutationResult> {
  await requireAdmin();

  const existingNames = await db.select({ name: galleries.name }).from(galleries);
  if (
    isDuplicateGalleryName(
      name,
      existingNames.map((row) => row.name),
    )
  ) {
    throw new DuplicateGalleryNameError();
  }

  const baseSlug =
    name
      .toLowerCase()
      .replaceAll(/[^\w\s-]/g, '')
      .replaceAll(/[\s_-]+/g, '-')
      .replaceAll(/^-+|-+$/g, '') || 'gallery';

  let slug = baseSlug;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const existing = await db
      .select({ id: galleries.id })
      .from(galleries)
      .where(eq(galleries.slug, slug))
      .then((res) => res[0]);
    if (!existing) break;
    slug = `${baseSlug}-${Math.random().toString(36).substring(2, 6)}`;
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
  if (!existing) {
    return { slug: null };
  }

  const existingNames = await db.select({ id: galleries.id, name: galleries.name }).from(galleries);
  if (
    isDuplicateGalleryName(
      name,
      existingNames.filter((row) => row.id !== id).map((row) => row.name),
    )
  ) {
    throw new DuplicateGalleryNameError();
  }

  await db.update(galleries).set({ name }).where(eq(galleries.id, id));
  return { slug: existing.slug };
}

export async function deleteGallery(id: string): Promise<{ slug: string | null }> {
  await requireAdmin();

  const [existing, galleryPhotos, downloadJobs] = await Promise.all([
    db
      .select()
      .from(galleries)
      .where(eq(galleries.id, id))
      .then((res) => res[0]),
    db.select().from(photos).where(eq(photos.galleryId, id)),
    db.select().from(galleryDownloadJobs).where(eq(galleryDownloadJobs.galleryId, id)),
  ]);

  await db.delete(galleries).where(eq(galleries.id, id));
  await Promise.all([
    ...galleryPhotos.map((photo) =>
      deleteStoredKeys([photo.r2Key, photo.previewR2Key, photo.floatCacheR2Key]),
    ),
    ...downloadJobs.map((job) => deleteStoredKeys([job.r2Key])),
  ]);
  return { slug: existing?.slug ?? null };
}
