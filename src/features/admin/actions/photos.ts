'use server';

import { revalidatePath, updateTag } from 'next/cache';
import {
  createPhoto,
  deletePhoto,
  getPhotoDownloadUrl,
  listPhotoFilenames,
  listPhotosPaginated,
  ratePhoto,
  updatePhotoColor,
} from '@/data/photos';
import { getStorageUsage } from '@/data/storage';

export async function sendPhotoAction(args: {
  r2Key?: string;
  galleryId: string;
  caption?: string;
  filename?: string;
  sourceKind?: 'raw' | 'raster';
  previewR2Key?: string;
  blurDataUrl?: string;
}) {
  const photo = await createPhoto(args);
  updateTag('galleries');
  updateTag('photos');
  updateTag(`photos-${photo.galleryId}`);
  revalidatePath('/');
}

export async function ratePhotoAction(args: {
  photoId: string;
  rating: number;
  clientFingerprint: string;
}) {
  const result = await ratePhoto(args);
  if (result.galleryId) {
    updateTag(`photos-${result.galleryId}`);
  }
  if (result.gallerySlug) {
    revalidatePath(`/gallery/${result.gallerySlug}`);
  }
  revalidatePath('/');
  return {
    avgRating: result.avgRating,
    totalRatings: result.totalRatings,
    userRating: result.userRating,
  };
}

export async function updatePhotoColorAction(photoId: string, color?: string) {
  const result = await updatePhotoColor(photoId, color);
  if (!result) return null;
  if (result.galleryId) {
    updateTag(`photos-${result.galleryId}`);
  }
  if (result.gallerySlug) {
    revalidatePath(`/gallery/${result.gallerySlug}`);
  }
  revalidatePath('/');
  return { color: result.color };
}

export async function deletePhotoAction(photoId: string) {
  const result = await deletePhoto(photoId);
  if (!result?.galleryId) return;
  updateTag(`photos-${result.galleryId}`);
  updateTag('galleries');
  updateTag('photos');
  if (result.gallerySlug) {
    revalidatePath(`/gallery/${result.gallerySlug}`);
  }
  revalidatePath('/');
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
  return listPhotosPaginated(args);
}

export async function listFilteredPhotoFilenamesAction(args: {
  galleryId: string;
  minRating?: number;
  color?: string;
  searchTerm?: string;
}) {
  return listPhotoFilenames(args);
}

export async function getPhotoDownloadUrlAction(photoId: string) {
  return getPhotoDownloadUrl(photoId);
}

export async function getStorageUsageAction() {
  return getStorageUsage();
}
