'use server';

import { notFound } from 'next/navigation';
import {
  createDeliveryGallery,
  createGallery,
  deleteGallery,
  getAdminGalleries,
  getGalleryBySlug,
  isGalleryMode,
  isShareTokenKind,
  regenerateGalleryShareToken,
  setReviewerPassword,
  updateGalleryName,
  updateGalleryPickLimit,
  updateGalleryWatermark,
  type GalleryMode,
  type ShareTokenKind,
} from '@/data/galleries';
import {
  revalidateGalleryCreated,
  revalidateGalleryDeleted,
  revalidateGalleryRenamed,
  revalidateGalleryShareUpdated,
} from '@/data/revalidate-gallery';

export async function createGalleryAction(name: string, mode: GalleryMode) {
  if (!isGalleryMode(mode)) {
    throw new Error('Invalid gallery mode');
  }
  const gallery = await createGallery(name, mode);
  revalidateGalleryCreated(gallery.slug, gallery);
  return gallery;
}

export async function createDeliveryGalleryAction(sourceProofGalleryId: string) {
  const gallery = await createDeliveryGallery(sourceProofGalleryId);
  revalidateGalleryCreated(gallery.slug, gallery);
  return gallery;
}

export async function listGalleriesAction() {
  return getAdminGalleries();
}

export async function getGalleryBySlugAction(slug: string) {
  const gallery = await getGalleryBySlug(slug);
  if (!gallery) {
    notFound();
  }
  return gallery;
}

export async function updateGalleryNameAction(id: string, name: string) {
  const gallery = await updateGalleryName(id, name);
  revalidateGalleryRenamed(
    gallery.slug,
    gallery.slug
      ? {
          slug: gallery.slug,
          easyToken: gallery.easyToken,
          viewerToken: gallery.viewerToken,
          reviewerToken: gallery.reviewerToken,
          deliveryToken: gallery.deliveryToken,
        }
      : undefined,
  );
}

export async function deleteGalleryAction(id: string) {
  const gallery = await deleteGallery(id);
  revalidateGalleryDeleted(
    id,
    gallery.slug,
    gallery.slug
      ? {
          slug: gallery.slug,
          easyToken: gallery.easyToken,
          viewerToken: gallery.viewerToken,
          reviewerToken: gallery.reviewerToken,
          deliveryToken: gallery.deliveryToken,
        }
      : undefined,
  );
}

export async function regenerateGalleryShareTokenAction(id: string, kind: ShareTokenKind) {
  if (!isShareTokenKind(kind)) {
    throw new Error('Invalid share token');
  }
  const result = await regenerateGalleryShareToken(id, kind);
  revalidateGalleryShareUpdated(
    {
      slug: result.gallery.slug,
      easyToken: result.gallery.easyToken,
      viewerToken: result.gallery.viewerToken,
      reviewerToken: result.gallery.reviewerToken,
      deliveryToken: result.gallery.deliveryToken,
    },
    result.previous.slug
      ? {
          slug: result.previous.slug,
          easyToken: result.previous.easyToken,
          viewerToken: result.previous.viewerToken,
          reviewerToken: result.previous.reviewerToken,
          deliveryToken: result.previous.deliveryToken,
        }
      : undefined,
  );
  return result.gallery;
}

export async function setReviewerPasswordAction(id: string, password: string) {
  const gallery = await setReviewerPassword(id, password);
  revalidateGalleryShareUpdated({
    slug: gallery.slug,
    easyToken: gallery.easyToken,
    viewerToken: gallery.viewerToken,
    reviewerToken: gallery.reviewerToken,
    deliveryToken: gallery.deliveryToken,
  });
  return gallery;
}

export async function updateGalleryWatermarkAction(id: string, enabled: boolean, text: string) {
  const gallery = await updateGalleryWatermark(id, enabled, text);
  revalidateGalleryShareUpdated({
    slug: gallery.slug,
    easyToken: gallery.easyToken,
    viewerToken: gallery.viewerToken,
    reviewerToken: gallery.reviewerToken,
    deliveryToken: gallery.deliveryToken,
  });
  return gallery;
}

export async function updateGalleryPickLimitAction(id: string, pickLimit: number | null) {
  const gallery = await updateGalleryPickLimit(id, pickLimit);
  revalidateGalleryShareUpdated({
    slug: gallery.slug,
    easyToken: gallery.easyToken,
    viewerToken: gallery.viewerToken,
    reviewerToken: gallery.reviewerToken,
    deliveryToken: gallery.deliveryToken,
  });
  return gallery;
}
