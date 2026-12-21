import 'server-only';

import { eq, inArray } from 'drizzle-orm';
import { copyR2Object, deleteR2Object } from '@/data/r2';
import { filenameFromStorageKey, sanitizeUploadFilename } from '@/data/upload-validation';
import { requireAdmin } from '@/data/session';
import { db } from '@/db';
import { claimedStorageKeys, galleries, photos } from '@/db/schema';

export type PhotoTransferResult = {
  ids: string[];
  missing: string[];
  sourceGalleryIds: string[];
  targetGalleryId: string;
  targetGallerySlug: string;
};

function isUniqueConstraintError(error: unknown) {
  if (typeof error !== 'object' || error === null) return false;
  if ('code' in error && error.code === 'SQLITE_CONSTRAINT') return true;
  return error instanceof Error && error.message.includes('UNIQUE');
}

async function requireGallery(galleryId: string) {
  const gallery = await db
    .select({ id: galleries.id, slug: galleries.slug })
    .from(galleries)
    .where(eq(galleries.id, galleryId))
    .then((res) => res[0]);
  if (!gallery) {
    throw new Error('Gallery not found');
  }
  return gallery;
}

function nextStorageKey(filename: string) {
  return `${Date.now()}-${crypto.randomUUID()}-${filename}`;
}

async function copyStoredKey(sourceKey: string | null, filename: string) {
  if (!sourceKey) return null;
  const destKey = nextStorageKey(filename);
  await copyR2Object(sourceKey, destKey);
  return destKey;
}

async function deleteCopiedKeys(keys: readonly (string | null)[]) {
  await Promise.all(
    keys
      .filter((key): key is string => Boolean(key))
      .map(async (key) => {
        try {
          await deleteR2Object(key);
        } catch (error) {
          console.error('Failed to delete copied R2 object:', error);
        }
      }),
  );
}

export async function movePhotos(
  photoIds: readonly string[],
  targetGalleryId: string,
): Promise<PhotoTransferResult> {
  await requireAdmin();
  const gallery = await requireGallery(targetGalleryId);
  const rows = await db
    .select()
    .from(photos)
    .where(inArray(photos.id, [...photoIds]));
  const found = new Map(rows.map((photo) => [photo.id, photo]));
  const missing = photoIds.filter((id) => !found.has(id));
  const moved: string[] = [];
  const sourceGalleryIds = new Set<string>();

  const idsToMove: string[] = [];
  for (const photoId of photoIds) {
    const photo = found.get(photoId);
    if (!photo) continue;
    moved.push(photo.id);
    if (photo.galleryId === targetGalleryId) {
      continue;
    }
    if (photo.galleryId) sourceGalleryIds.add(photo.galleryId);
    idsToMove.push(photo.id);
  }
  if (idsToMove.length > 0) {
    await db
      .update(photos)
      .set({ galleryId: targetGalleryId })
      .where(inArray(photos.id, idsToMove));
  }

  return {
    ids: moved,
    missing,
    sourceGalleryIds: [...sourceGalleryIds],
    targetGalleryId: gallery.id,
    targetGallerySlug: gallery.slug,
  };
}

export async function copyPhotos(
  photoIds: readonly string[],
  targetGalleryId: string,
): Promise<PhotoTransferResult> {
  await requireAdmin();
  const gallery = await requireGallery(targetGalleryId);
  const rows = await db
    .select()
    .from(photos)
    .where(inArray(photos.id, [...photoIds]));
  const found = new Map(rows.map((photo) => [photo.id, photo]));
  const missing = photoIds.filter((id) => !found.has(id));
  const copied: string[] = [];
  const sourceGalleryIds = new Set<string>();

  for (const photoId of photoIds) {
    const photo = found.get(photoId);
    if (!photo) continue;
    if (!photo.r2Key) {
      missing.push(photoId);
      continue;
    }
    if (photo.galleryId) sourceGalleryIds.add(photo.galleryId);

    const filename = photo.filename
      ? sanitizeUploadFilename(photo.filename)
      : sanitizeUploadFilename(filenameFromStorageKey(photo.r2Key));
    const copiedKeys: Array<string | null> = [];
    try {
      const r2Key = await copyStoredKey(photo.r2Key, filename);
      copiedKeys.push(r2Key);
      const previewR2Key = await copyStoredKey(photo.previewR2Key, filename);
      copiedKeys.push(previewR2Key);
      const floatCacheR2Key = await copyStoredKey(photo.floatCacheR2Key, filename);
      copiedKeys.push(floatCacheR2Key);

      const created = await db.transaction(async (tx) => {
        const [inserted] = await tx
          .insert(photos)
          .values({
            r2Key,
            galleryId: targetGalleryId,
            caption: photo.caption,
            filename,
            color: photo.color,
            sourceKind: photo.sourceKind,
            previewR2Key,
            blurDataUrl: photo.blurDataUrl,
            floatCacheR2Key,
            avgRating: 0,
            totalRatings: 0,
          })
          .returning({ id: photos.id });
        if (!inserted) {
          throw new Error('Failed to copy photo');
        }
        const claimed = [r2Key, previewR2Key, floatCacheR2Key].filter((key): key is string =>
          Boolean(key),
        );
        if (claimed.length > 0) {
          await tx
            .insert(claimedStorageKeys)
            .values(claimed.map((key) => ({ key, photoId: inserted.id })));
        }
        return inserted;
      });
      copied.push(created.id);
    } catch (error) {
      await deleteCopiedKeys(copiedKeys);
      if (isUniqueConstraintError(error)) {
        throw new Error('Upload already registered');
      }
      throw error;
    }
  }

  return {
    ids: copied,
    missing,
    sourceGalleryIds: [...sourceGalleryIds],
    targetGalleryId: gallery.id,
    targetGallerySlug: gallery.slug,
  };
}

export async function gallerySlugsFor(galleryIds: readonly string[]) {
  const slugs = new Map<string, string | null>();
  if (galleryIds.length === 0) return slugs;
  const rows = await db
    .select({ id: galleries.id, slug: galleries.slug })
    .from(galleries)
    .where(inArray(galleries.id, [...galleryIds]));
  const found = new Map(rows.map((row) => [row.id, row.slug]));
  for (const galleryId of galleryIds) {
    slugs.set(galleryId, found.get(galleryId) ?? null);
  }
  return slugs;
}
