'use server';

import { eq } from 'drizzle-orm';
import { revalidatePath, updateTag } from 'next/cache';
import {
  createPhoto,
  deletePhoto,
  getPhotoDownloadUrl,
  listPhotoFilenames,
  listPhotosPaginated,
  PHOTOGRAPHER_RATING_FINGERPRINT,
  ratePhoto,
  updatePhotoColor,
} from '@/data/photos';
import { getStorageUsage } from '@/data/storage';
import { assertDownloadAllowed } from '@/data/download-limit';
import { resolveGalleryAccess } from '@/data/gallery-access';
import { db } from '@/db';
import { galleries, photos } from '@/db/schema';

async function resolvePhotoGalleryAccess(photoId: string) {
  const photo = await db
    .select({ galleryId: photos.galleryId })
    .from(photos)
    .where(eq(photos.id, photoId))
    .then((res) => res[0]);
  if (photo?.galleryId) {
    await resolveGalleryAccess({ galleryId: photo.galleryId });
  }
}

async function revalidatePhotoGalleryPaths(galleryId: string | null, gallerySlug: string | null) {
  if (galleryId) {
    updateTag(`photos-${galleryId}`);
  }
  if (gallerySlug) {
    revalidatePath(`/gallery/${gallerySlug}`);
  }
  revalidatePath('/');
  if (!galleryId) return;

  const gallery = await db
    .select({
      easyToken: galleries.easyToken,
      viewerToken: galleries.viewerToken,
      reviewerToken: galleries.reviewerToken,
      deliveryToken: galleries.deliveryToken,
    })
    .from(galleries)
    .where(eq(galleries.id, galleryId))
    .then((res) => res[0]);
  if (!gallery) return;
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
}

export async function sendPhotoAction(args: {
  r2Key?: string;
  bucketId?: string;
  galleryId: string;
  caption?: string;
  filename?: string;
  sourceKind?: 'raw' | 'raster';
  previewR2Key?: string;
  blurDataUrl?: string;
}) {
  await resolveGalleryAccess({ galleryId: args.galleryId });
  const photo = await createPhoto(args);
  updateTag('galleries');
  updateTag('photos');
  await revalidatePhotoGalleryPaths(photo.galleryId, photo.gallerySlug);
}

export async function ratePhotoAction(args: {
  photoId: string;
  rating: number;
  clientFingerprint: string;
}) {
  await resolvePhotoGalleryAccess(args.photoId);
  const result = await ratePhoto({
    ...args,
    clientFingerprint: args.clientFingerprint.trim() || PHOTOGRAPHER_RATING_FINGERPRINT,
  });
  await revalidatePhotoGalleryPaths(result.galleryId, result.gallerySlug);
  return {
    avgRating: result.avgRating,
    totalRatings: result.totalRatings,
    userRating: result.userRating,
  };
}

export async function updatePhotoColorAction(photoId: string, color?: string) {
  await resolvePhotoGalleryAccess(photoId);
  const result = await updatePhotoColor(photoId, color);
  if (!result) return null;
  await revalidatePhotoGalleryPaths(result.galleryId, result.gallerySlug);
  return { color: result.color };
}

export async function deletePhotoAction(photoId: string) {
  await resolvePhotoGalleryAccess(photoId);
  const result = await deletePhoto(photoId);
  if (!result?.galleryId) return;
  updateTag('galleries');
  updateTag('photos');
  await revalidatePhotoGalleryPaths(result.galleryId, result.gallerySlug);
}

export async function listPhotosPaginatedAction(args: {
  galleryId: string;
  clientFingerprint?: string;
  limit: number;
  offset: number;
  sortOrder?: string;
  minRating?: number;
  color?: string;
  searchTerm?: string;
}) {
  await resolveGalleryAccess({ galleryId: args.galleryId });
  return listPhotosPaginated(args);
}

export async function listFilteredPhotoFilenamesAction(args: {
  galleryId: string;
  minRating?: number;
  color?: string;
  searchTerm?: string;
}) {
  await resolveGalleryAccess({ galleryId: args.galleryId });
  return listPhotoFilenames(args);
}

export async function getPhotoDownloadUrlAction(photoId: string) {
  await assertDownloadAllowed('photo');
  await resolvePhotoGalleryAccess(photoId);
  return getPhotoDownloadUrl(photoId);
}

export async function getStorageUsageAction() {
  return getStorageUsage();
}
