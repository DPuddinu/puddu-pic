'use server';

import { db } from '@/db';
import { galleries, photos } from '@/db/schema';
import { eq, desc } from 'drizzle-orm';
import { revalidatePath, revalidateTag } from 'next/cache';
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

  revalidateTag('galleries', 'max');
  revalidateTag(`gallery-${slug}`, 'max');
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
  
  revalidateTag('galleries', 'max');
  if (existing) {
    revalidateTag(`gallery-${existing.slug}`, 'max');
    revalidatePath(`/gallery/${existing.slug}`);
  }
  revalidatePath('/');
}

export async function deleteGalleryAction(id: string) {
  await requireAuth();

  const existing = await db.select()
    .from(galleries)
    .where(eq(galleries.id, id))
    .then(res => res[0]);

  await db.delete(galleries).where(eq(galleries.id, id));
  
  revalidateTag('galleries', 'max');
  if (existing) {
    revalidateTag(`gallery-${existing.slug}`, 'max');
    revalidatePath(`/gallery/${existing.slug}`);
  }
  revalidatePath('/');
}
