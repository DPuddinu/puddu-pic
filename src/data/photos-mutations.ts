import 'server-only';

import { eq, or } from 'drizzle-orm';
import { ApiError } from '@/data/api-csrf';
import {
  ALLOWED_COLORS,
  deleteStoredKeys,
  gallerySlugFor,
  isUniqueConstraintError,
  loadGalleryAccess,
  requirePhotographer,
} from '@/data/photos-access';
import { applyDeskPhotoRating } from '@/data/photos-ratings';
import { getR2BucketAccess } from '@/data/r2-buckets';
import { headR2Object } from '@/data/r2';
import {
  assertStorageKey,
  assertUploadContentType,
  filenameFromStorageKey,
  sanitizeUploadFilename,
} from '@/data/upload-validation';
import { MAX_UPLOAD_BYTES } from '@/data/uploads';
import { db } from '@/db';
import { claimedStorageKeys, photos } from '@/db/schema';
import { isBlurDataUrl } from '@/shared/lib/blur-data-url';

export { applyDeskPhotoRating, ratePhoto, type PhotoRatingResult } from '@/data/photos-ratings';

export type PhotoColorResult = {
  color?: string;
  galleryId: string | null;
  gallerySlug: string | null;
};

export async function createPhoto(args: {
  r2Key?: string;
  bucketId?: string;
  galleryId: string;
  caption?: string;
  filename?: string;
  sourceKind?: 'raw' | 'raster';
  previewR2Key?: string;
  blurDataUrl?: string;
  rating?: number;
}) {
  const { access } = await loadGalleryAccess(args.galleryId);
  requirePhotographer(access, 'gallery');

  if (!args.r2Key) {
    throw new Error('Invalid storage key');
  }
  if (!args.bucketId) {
    throw new Error('R2 bucket not found');
  }
  assertStorageKey(args.r2Key);
  if (args.previewR2Key) {
    assertStorageKey(args.previewR2Key);
  }

  const bucket = await getR2BucketAccess(args.bucketId);
  const uploaded = await headR2Object(bucket, args.r2Key);
  if (!uploaded) {
    throw new Error('Upload not found');
  }
  if (uploaded.contentLength < 1 || uploaded.contentLength > MAX_UPLOAD_BYTES) {
    throw new Error('Invalid upload size');
  }
  const filename = args.filename
    ? sanitizeUploadFilename(args.filename)
    : sanitizeUploadFilename(filenameFromStorageKey(args.r2Key));
  try {
    assertUploadContentType(filename, uploaded.contentType || 'application/octet-stream');
  } catch {
    throw new Error('Unsupported upload type');
  }

  if (args.previewR2Key) {
    const preview = await headR2Object(bucket, args.previewR2Key);
    if (!preview) {
      throw new Error('Preview upload not found');
    }
    if (preview.contentLength < 1 || preview.contentLength > MAX_UPLOAD_BYTES) {
      throw new Error('Invalid upload size');
    }
  }

  const claimedKeys = [args.r2Key, args.previewR2Key].filter((key): key is string => Boolean(key));
  const existingKey = await db
    .select({ id: photos.id })
    .from(photos)
    .where(
      or(...claimedKeys.flatMap((key) => [eq(photos.r2Key, key), eq(photos.previewR2Key, key)])),
    )
    .then((res) => res[0]);
  if (existingKey) {
    throw new Error('Upload already registered');
  }

  let created: { id: string; galleryId: string | null } | undefined;
  try {
    created = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(photos)
        .values({
          r2Key: args.r2Key,
          bucketId: bucket.id,
          galleryId: args.galleryId,
          caption: args.caption,
          filename,
          sourceKind: args.sourceKind ?? 'raster',
          previewR2Key: args.previewR2Key,
          blurDataUrl:
            args.blurDataUrl && isBlurDataUrl(args.blurDataUrl) ? args.blurDataUrl : null,
          avgRating: 0,
          totalRatings: 0,
        })
        .returning({ id: photos.id, galleryId: photos.galleryId });
      if (!inserted) {
        throw new Error('Failed to create photo');
      }
      await tx
        .insert(claimedStorageKeys)
        .values(claimedKeys.map((key) => ({ key, photoId: inserted.id })));
      return inserted;
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new Error('Upload already registered');
    }
    throw error;
  }

  if (!created) {
    throw new Error('Failed to create photo');
  }

  const galleryId = created.galleryId ?? args.galleryId;
  if (args.rating !== undefined) {
    await applyDeskPhotoRating(created.id, args.rating);
  }
  return { id: created.id, galleryId, gallerySlug: await gallerySlugFor(galleryId) };
}

export async function updatePhotoColor(
  photoId: string,
  color?: string,
): Promise<PhotoColorResult | null> {
  if (color !== undefined && !ALLOWED_COLORS.has(color)) {
    throw new Error('Invalid color');
  }

  const photo = await db
    .select()
    .from(photos)
    .where(eq(photos.id, photoId))
    .then((res) => res[0]);
  if (!photo?.galleryId) return null;

  const { access } = await loadGalleryAccess(photo.galleryId);
  if (access.role !== 'photographer') {
    return null;
  }

  await db
    .update(photos)
    .set({ color: color ?? null })
    .where(eq(photos.id, photoId));

  return {
    color: color ?? undefined,
    galleryId: photo.galleryId,
    gallerySlug: await gallerySlugFor(photo.galleryId),
  };
}

export async function deletePhoto(
  photoId: string,
): Promise<{ galleryId: string | null; gallerySlug: string | null } | null> {
  const photo = await db
    .select()
    .from(photos)
    .where(eq(photos.id, photoId))
    .then((res) => res[0]);
  if (!photo) return null;
  if (!photo.galleryId) {
    throw new ApiError(404, 'Photo not found');
  }

  const { access } = await loadGalleryAccess(photo.galleryId);
  requirePhotographer(access, 'photo');

  await db.delete(photos).where(eq(photos.id, photoId));
  await db.delete(claimedStorageKeys).where(eq(claimedStorageKeys.photoId, photoId));
  await deleteStoredKeys(photo.bucketId, [photo.r2Key, photo.previewR2Key, photo.floatCacheR2Key]);

  return {
    galleryId: photo.galleryId,
    gallerySlug: await gallerySlugFor(photo.galleryId),
  };
}
