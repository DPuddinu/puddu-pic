import { revalidatePath, revalidateTag } from 'next/cache';

function revalidateGalleryTag(tag: string) {
  revalidateTag(tag, { expire: 0 });
}

export function revalidateGalleryList() {
  revalidateGalleryTag('galleries');
  revalidatePath('/');
}

export function revalidateGalleryCreated(slug: string) {
  revalidateGalleryTag('galleries');
  revalidateGalleryTag(`gallery-${slug}`);
  revalidatePath('/');
  revalidatePath(`/gallery/${slug}`);
}

export function revalidateGalleryRenamed(slug: string | null) {
  revalidateGalleryTag('galleries');
  if (slug) {
    revalidateGalleryTag(`gallery-${slug}`);
    revalidatePath(`/gallery/${slug}`);
  }
  revalidatePath('/');
}

export function revalidateGalleryDeleted(id: string, slug: string | null) {
  revalidateGalleryTag('galleries');
  revalidateGalleryTag('photos');
  revalidateGalleryTag(`photos-${id}`);
  if (slug) {
    revalidateGalleryTag(`gallery-${slug}`);
    revalidatePath(`/gallery/${slug}`);
  }
  revalidatePath('/');
}

export function revalidatePhotoGallery(galleryId: string | null, gallerySlug: string | null) {
  if (galleryId) {
    revalidateGalleryTag(`photos-${galleryId}`);
  }
  if (gallerySlug) {
    revalidatePath(`/gallery/${gallerySlug}`);
  }
  revalidatePath('/');
}

export function revalidatePhotoMutation(galleryId: string | null, gallerySlug: string | null) {
  if (galleryId) {
    revalidateGalleryTag(`photos-${galleryId}`);
    revalidateGalleryTag('galleries');
    revalidateGalleryTag('photos');
  }
  if (gallerySlug) {
    revalidatePath(`/gallery/${gallerySlug}`);
  }
  revalidatePath('/');
}
