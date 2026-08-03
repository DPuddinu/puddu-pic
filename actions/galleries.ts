'use server';

import { db } from '@/db';
import { galleries, photos, galleryDownloadJobs } from '@/db/schema';
import { eq, desc } from 'drizzle-orm';
import { revalidatePath, updateTag } from 'next/cache';
import { deleteR2Object } from '@/lib/r2';
import { getAuth, requireAuth } from '@/lib/auth';
import { listGalleriesWithPreviews } from '@/lib/data';

export async function createGalleryAction(name: string) {
  await requireAuth();

  let slug = name
    .toLowerCase()
    .replaceAll(/[^\w\s-]/g, '')
    .replaceAll(/[\s_-]+/g, '-')
    .replaceAll(/^-+|-+$/g, '');

  const existing = await db.select()
    .from(galleries)
    .where(eq(galleries.slug, slug))
    .then(res => res[0]);

  if (existing) {
    slug = `${slug}-${Math.random().toString(36).substring(2, 6)}`;
  }

  const [newGallery] = await db.insert(galleries).values({
    name,
    slug,
  }).returning();

  updateTag('galleries');
  updateTag(`gallery-${slug}`);
  revalidatePath('/');
  revalidatePath(`/gallery/${slug}`);
  return newGallery;
}

export async function listGalleriesAction() {
  await requireAuth();
  return await listGalleriesWithPreviews();
}

export async function getGalleryBySlugAction(slug: string) {
  await getAuth();

  const gallery = await db.select()
    .from(galleries)
    .where(eq(galleries.slug, slug))
    .then(res => res[0]);
  
  if (gallery) {
    return {
      id: gallery.id,
      _id: gallery.id,
      name: gallery.name,
      slug: gallery.slug,
      createdAt: gallery.createdAt.toISOString(),
    };
  }
  
  return null;
}

export async function updateGalleryNameAction(id: string, name: string) {
  await requireAuth();

  const existing = await db.select()
    .from(galleries)
    .where(eq(galleries.id, id))
    .then(res => res[0]);

  await db.update(galleries)
    .set({ name })
    .where(eq(galleries.id, id));
  
  updateTag('galleries');
  if (existing) {
    updateTag(`gallery-${existing.slug}`);
    revalidatePath(`/gallery/${existing.slug}`);
  }
  revalidatePath('/');
}

async function deletePhotoR2Keys(photo: {
  r2Key: string | null;
  previewR2Key: string | null;
  floatCacheR2Key: string | null;
}) {
  const r2Keys = [photo.r2Key, photo.previewR2Key, photo.floatCacheR2Key].filter(
    (key): key is string => Boolean(key),
  );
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

export async function deleteGalleryAction(id: string) {
  await requireAuth();

  const existing = await db.select()
    .from(galleries)
    .where(eq(galleries.id, id))
    .then(res => res[0]);

  const [galleryPhotos, downloadJobs] = await Promise.all([
    db.select().from(photos).where(eq(photos.galleryId, id)),
    db.select().from(galleryDownloadJobs).where(eq(galleryDownloadJobs.galleryId, id)),
  ]);

  await Promise.all([
    ...galleryPhotos.map((photo) => deletePhotoR2Keys(photo)),
    ...downloadJobs.map(async (job) => {
      if (!job.r2Key) return;
      try {
        await deleteR2Object(job.r2Key);
      } catch (error) {
        console.error('Failed to delete R2 object:', error);
      }
    }),
  ]);

  await db.delete(galleries).where(eq(galleries.id, id));

  updateTag('galleries');
  updateTag('photos');
  updateTag(`photos-${id}`);
  if (existing) {
    updateTag(`gallery-${existing.slug}`);
    revalidatePath(`/gallery/${existing.slug}`);
  }
  revalidatePath('/');
}
