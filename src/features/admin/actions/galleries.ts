'use server';

import { revalidatePath, updateTag } from 'next/cache';
import {
  createGallery,
  deleteGallery,
  getAdminGalleries,
  getGalleryBySlug,
  updateGalleryName,
} from '@/data/galleries';

export async function createGalleryAction(name: string) {
  const gallery = await createGallery(name);
  updateTag('galleries');
  updateTag(`gallery-${gallery.slug}`);
  revalidatePath('/');
  revalidatePath(`/gallery/${gallery.slug}`);
  return gallery;
}

export async function listGalleriesAction() {
  return getAdminGalleries();
}

export async function getGalleryBySlugAction(slug: string) {
  return getGalleryBySlug(slug);
}

export async function updateGalleryNameAction(id: string, name: string) {
  const { slug } = await updateGalleryName(id, name);
  updateTag('galleries');
  if (slug) {
    updateTag(`gallery-${slug}`);
    revalidatePath(`/gallery/${slug}`);
  }
  revalidatePath('/');
}

export async function deleteGalleryAction(id: string) {
  const { slug } = await deleteGallery(id);
  updateTag('galleries');
  updateTag('photos');
  updateTag(`photos-${id}`);
  if (slug) {
    updateTag(`gallery-${slug}`);
    revalidatePath(`/gallery/${slug}`);
  }
  revalidatePath('/');
}
