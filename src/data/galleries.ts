import 'server-only';

import { eq } from 'drizzle-orm';
import { getCachedGalleryBySlug, listGalleriesWithPreviews } from '@/data/gallery-cache';
import { DuplicateGalleryNameError, isDuplicateGalleryName } from '@/data/gallery-name';
import {
  isGalleryMode,
  mutationResultFromRow,
  readGalleryMode,
  readGalleryStatus,
  requirePhotographerGallery,
  sharePathsFromRow,
  type AdminGalleryListItem,
  type GalleryMode,
  type GalleryMutationResult,
  type GalleryShareState,
  type PhotographerGallery,
} from '@/data/galleries-types';
import { getR2BucketAccess } from '@/data/r2-buckets';
import { deleteR2Object } from '@/data/r2';
import { requireAdmin } from '@/data/session';
import { createShareToken } from '@/data/share-tokens';
import { db } from '@/db';
import { galleries, galleryDownloadJobs, photos } from '@/db/schema';

export {
  isGalleryMode,
  isShareTokenKind,
  type AdminGalleryListItem,
  type GalleryListItem,
  type GalleryMode,
  type GalleryMutationResult,
  type GalleryShareControlsState,
  type GallerySharePaths,
  type GalleryShareState,
  type GalleryStatus,
  type GallerySummary,
  type PhotographerGallery,
  type RegeneratedShareToken,
  type ShareTokenKind,
} from '@/data/galleries-types';
export {
  regenerateGalleryShareToken,
  setReviewerPassword,
  updateGalleryPickLimit,
  updateGalleryWatermark,
} from '@/data/galleries-share';

async function deleteStoredKeys(
  bucketId: string | null,
  keys: readonly (string | null | undefined)[],
) {
  const r2Keys = keys.filter((key): key is string => Boolean(key));
  if (r2Keys.length === 0) return;
  const bucket = await getR2BucketAccess(bucketId);
  await Promise.all(
    r2Keys.map(async (key) => {
      try {
        await deleteR2Object(bucket, key);
      } catch (error) {
        console.error('Failed to delete R2 object:', error);
      }
    }),
  );
}

async function allocateSlug(name: string) {
  const baseSlug =
    name
      .toLowerCase()
      .replaceAll(/[^\w\s-]/g, '')
      .replaceAll(/[\s_-]+/g, '-')
      .replaceAll(/^-+|-+$/g, '') || 'gallery';

  let slug = baseSlug;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const existing = await db
      .select({ id: galleries.id })
      .from(galleries)
      .where(eq(galleries.slug, slug))
      .then((res) => res[0]);
    if (!existing) break;
    slug = `${baseSlug}-${Math.random().toString(36).substring(2, 6)}`;
  }
  return slug;
}

function nextDeliveryName(proofName: string, existingNames: readonly string[]) {
  const base = `${proofName} delivery`;
  if (!isDuplicateGalleryName(base, existingNames)) return base;
  for (let n = 2; n < 1000; n += 1) {
    const candidate = `${base} ${n}`;
    if (!isDuplicateGalleryName(candidate, existingNames)) return candidate;
  }
  throw new Error('Failed to create gallery');
}

export async function getGalleryBySlug(slug: string): Promise<PhotographerGallery | null> {
  const cached = await getCachedGalleryBySlug(slug);
  if (!cached) {
    return null;
  }
  if (!(await requirePhotographerGallery(cached.id))) {
    return null;
  }

  const gallery = await db
    .select()
    .from(galleries)
    .where(eq(galleries.id, cached.id))
    .then((res) => res[0]);
  if (!gallery) {
    return null;
  }

  return {
    id: gallery.id,
    _id: gallery.id,
    name: gallery.name,
    slug: gallery.slug,
    createdAt: gallery.createdAt.toISOString(),
    mode: readGalleryMode(gallery.mode),
    status: readGalleryStatus(gallery.status),
    downloadsEnabled: gallery.downloadsEnabled,
    watermarkEnabled: gallery.watermarkEnabled,
    watermarkText: gallery.watermarkText,
    pickLimit: gallery.pickLimit,
    easyToken: gallery.easyToken,
    viewerToken: gallery.viewerToken,
    reviewerToken: gallery.reviewerToken,
    deliveryToken: gallery.deliveryToken,
    hasReviewerPassword: Boolean(gallery.reviewerPasswordHash),
    reviewerUnlockVersion: gallery.reviewerUnlockVersion,
    sourceProofGalleryId: gallery.sourceProofGalleryId,
  };
}

export async function getAdminGalleries(): Promise<AdminGalleryListItem[]> {
  await requireAdmin();
  const items = await listGalleriesWithPreviews();
  if (items.length === 0) {
    return [];
  }

  const rows = await db
    .select({
      id: galleries.id,
      mode: galleries.mode,
      status: galleries.status,
    })
    .from(galleries);
  const byId = new Map(rows.map((row) => [row.id, row]));

  return items.map((item) => {
    const row = byId.get(item.id);
    return {
      ...item,
      mode: readGalleryMode(row?.mode ?? 'easy'),
      status: readGalleryStatus(row?.status ?? 'proof'),
    };
  });
}

export async function createGallery(
  name: string,
  mode: GalleryMode,
): Promise<GalleryMutationResult> {
  await requireAdmin();

  if (!isGalleryMode(mode)) {
    throw new Error('Invalid gallery mode');
  }

  const existingNames = await db.select({ name: galleries.name }).from(galleries);
  if (
    isDuplicateGalleryName(
      name,
      existingNames.map((row) => row.name),
    )
  ) {
    throw new DuplicateGalleryNameError();
  }

  const slug = await allocateSlug(name);
  const downloadsEnabled = mode === 'easy' ? 1 : 0;
  const [newGallery] = await db
    .insert(galleries)
    .values({
      name,
      slug,
      status: 'proof',
      mode,
      easyToken: mode === 'easy' ? createShareToken() : null,
      viewerToken: mode === 'pro' ? createShareToken() : null,
      reviewerToken: mode === 'pro' ? createShareToken() : null,
      downloadsEnabled,
      watermarkEnabled: 0,
      watermarkText: name,
    })
    .returning();
  if (!newGallery) {
    throw new Error('Failed to create gallery');
  }

  return mutationResultFromRow(newGallery);
}

export async function createDeliveryGallery(
  sourceProofGalleryId: string,
): Promise<GalleryMutationResult> {
  await requireAdmin();

  const source = await db
    .select()
    .from(galleries)
    .where(eq(galleries.id, sourceProofGalleryId))
    .then((res) => res[0]);
  if (!source || readGalleryStatus(source.status) !== 'proof') {
    throw new Error('Gallery not found');
  }
  if (!(await requirePhotographerGallery(source.id))) {
    throw new Error('Gallery not found');
  }

  const mode = readGalleryMode(source.mode);
  const existingNames = await db.select({ name: galleries.name }).from(galleries);
  const name = nextDeliveryName(
    source.name,
    existingNames.map((row) => row.name),
  );
  const slug = await allocateSlug(name);
  const [newGallery] = await db
    .insert(galleries)
    .values({
      name,
      slug,
      status: 'delivery',
      mode,
      deliveryToken: createShareToken(),
      downloadsEnabled: mode === 'easy' ? 1 : 0,
      watermarkEnabled: 0,
      watermarkText: name,
      sourceProofGalleryId: source.id,
    })
    .returning();
  if (!newGallery) {
    throw new Error('Failed to create gallery');
  }

  return mutationResultFromRow(newGallery);
}

export async function updateGalleryName(id: string, name: string): Promise<GalleryShareState> {
  await requireAdmin();

  const existing = await db
    .select()
    .from(galleries)
    .where(eq(galleries.id, id))
    .then((res) => res[0]);
  if (!existing) {
    return {
      slug: null,
      easyToken: null,
      viewerToken: null,
      reviewerToken: null,
      deliveryToken: null,
    };
  }
  if (!(await requirePhotographerGallery(existing.id))) {
    return {
      slug: null,
      easyToken: null,
      viewerToken: null,
      reviewerToken: null,
      deliveryToken: null,
    };
  }

  const existingNames = await db.select({ id: galleries.id, name: galleries.name }).from(galleries);
  if (
    isDuplicateGalleryName(
      name,
      existingNames.filter((row) => row.id !== id).map((row) => row.name),
    )
  ) {
    throw new DuplicateGalleryNameError();
  }

  const watermarkText = existing.watermarkText === existing.name ? name : existing.watermarkText;
  await db.update(galleries).set({ name, watermarkText }).where(eq(galleries.id, id));
  return sharePathsFromRow(existing);
}

export async function deleteGallery(id: string): Promise<GalleryShareState> {
  await requireAdmin();

  const [existing, galleryPhotos, downloadJobs] = await Promise.all([
    db
      .select()
      .from(galleries)
      .where(eq(galleries.id, id))
      .then((res) => res[0]),
    db.select().from(photos).where(eq(photos.galleryId, id)),
    db.select().from(galleryDownloadJobs).where(eq(galleryDownloadJobs.galleryId, id)),
  ]);

  if (!existing) {
    return {
      slug: null,
      easyToken: null,
      viewerToken: null,
      reviewerToken: null,
      deliveryToken: null,
    };
  }
  if (!(await requirePhotographerGallery(existing.id))) {
    return {
      slug: null,
      easyToken: null,
      viewerToken: null,
      reviewerToken: null,
      deliveryToken: null,
    };
  }

  await db.delete(galleries).where(eq(galleries.id, id));
  await Promise.all([
    ...galleryPhotos.map((photo) =>
      deleteStoredKeys(photo.bucketId, [photo.r2Key, photo.previewR2Key, photo.floatCacheR2Key]),
    ),
    ...downloadJobs.map((job) => deleteStoredKeys(job.bucketId, [job.r2Key])),
  ]);
  return sharePathsFromRow(existing);
}
