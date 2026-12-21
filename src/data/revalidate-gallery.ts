import { revalidatePath, revalidateTag } from 'next/cache';

export type GalleryShareRevalidateTarget = {
  slug: string;
  easyToken?: string | null;
  viewerToken?: string | null;
  reviewerToken?: string | null;
  deliveryToken?: string | null;
};

function revalidateGalleryTag(tag: string) {
  revalidateTag(tag, { expire: 0 });
}

function revalidateShareRoutePatterns() {
  revalidatePath('/gallery/[slug]', 'page');
  revalidatePath('/e/[easyToken]', 'page');
  revalidatePath('/e/[easyToken]/g', 'page');
  revalidatePath('/v/[viewerToken]', 'page');
  revalidatePath('/v/[viewerToken]/g', 'page');
  revalidatePath('/r/[reviewerToken]', 'page');
  revalidatePath('/r/[reviewerToken]/g', 'page');
  revalidatePath('/d/[deliveryToken]', 'page');
  revalidatePath('/d/[deliveryToken]/g', 'page');
}

function revalidateGallerySharePaths(gallery: GalleryShareRevalidateTarget) {
  revalidatePath(`/gallery/${gallery.slug}`);
  if (gallery.easyToken) {
    revalidatePath(`/e/${gallery.easyToken}`);
    revalidatePath(`/e/${gallery.easyToken}/g`);
  }
  if (gallery.viewerToken) {
    revalidatePath(`/v/${gallery.viewerToken}`);
    revalidatePath(`/v/${gallery.viewerToken}/g`);
  }
  if (gallery.reviewerToken) {
    revalidatePath(`/r/${gallery.reviewerToken}`);
    revalidatePath(`/r/${gallery.reviewerToken}/g`);
  }
  if (gallery.deliveryToken) {
    revalidatePath(`/d/${gallery.deliveryToken}`);
    revalidatePath(`/d/${gallery.deliveryToken}/g`);
  }
  revalidateShareRoutePatterns();
}

export function revalidateGalleryList() {
  revalidateGalleryTag('galleries');
  revalidatePath('/');
}

export function revalidateGalleryCreated(slug: string, gallery?: GalleryShareRevalidateTarget) {
  revalidateGalleryTag('galleries');
  revalidateGalleryTag(`gallery-${slug}`);
  revalidatePath('/');
  revalidatePath(`/gallery/${slug}`);
  if (gallery) {
    revalidateGallerySharePaths(gallery);
  } else {
    revalidateShareRoutePatterns();
  }
}

export function revalidateGalleryRenamed(
  slug: string | null,
  gallery?: GalleryShareRevalidateTarget,
) {
  revalidateGalleryTag('galleries');
  if (slug) {
    revalidateGalleryTag(`gallery-${slug}`);
    revalidatePath(`/gallery/${slug}`);
  }
  if (gallery) {
    revalidateGallerySharePaths(gallery);
  } else {
    revalidateShareRoutePatterns();
  }
  revalidatePath('/');
}

export function revalidateGalleryShareUpdated(
  gallery: GalleryShareRevalidateTarget,
  previous?: GalleryShareRevalidateTarget,
) {
  revalidateGalleryTag('galleries');
  revalidateGalleryTag(`gallery-${gallery.slug}`);
  if (previous) {
    revalidateGallerySharePaths(previous);
  }
  revalidateGallerySharePaths(gallery);
  revalidatePath('/');
}

export function revalidateGalleryDeleted(
  id: string,
  slug: string | null,
  gallery?: GalleryShareRevalidateTarget,
) {
  revalidateGalleryTag('galleries');
  revalidateGalleryTag('photos');
  revalidateGalleryTag(`photos-${id}`);
  if (slug) {
    revalidateGalleryTag(`gallery-${slug}`);
    revalidatePath(`/gallery/${slug}`);
  }
  if (gallery) {
    revalidateGallerySharePaths(gallery);
  } else {
    revalidateShareRoutePatterns();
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
  revalidateShareRoutePatterns();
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
  revalidateShareRoutePatterns();
  revalidatePath('/');
}
