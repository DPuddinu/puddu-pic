import 'server-only';

import { eq } from 'drizzle-orm';
import { resolveGalleryAccess } from '@/data/gallery-access';
import {
  getCachedGalleryBySlug,
  listGalleriesWithPreviews,
  type GalleryListItem,
  type GallerySummary,
} from '@/data/gallery-cache';
import { getR2BucketAccess } from '@/data/r2-buckets';
import { deleteR2Object } from '@/data/r2';
import { DuplicateGalleryNameError, isDuplicateGalleryName } from '@/data/gallery-name';
import { hashReviewerPassword, isReviewerPasswordLength } from '@/data/reviewer-password';
import { requireAdmin } from '@/data/session';
import { createShareToken } from '@/data/share-tokens';
import { db } from '@/db';
import { galleries, galleryDownloadJobs, photos } from '@/db/schema';

export type { GalleryListItem, GallerySummary };

export type GalleryMode = 'easy' | 'pro';
export type GalleryStatus = 'proof' | 'delivery';
export type ShareTokenKind = 'easy' | 'viewer' | 'reviewer' | 'delivery';

export type GallerySharePaths = {
  slug: string;
  easyToken: string | null;
  viewerToken: string | null;
  reviewerToken: string | null;
  deliveryToken: string | null;
};

export type GalleryShareState = {
  slug: string | null;
  easyToken: string | null;
  viewerToken: string | null;
  reviewerToken: string | null;
  deliveryToken: string | null;
};

export type GalleryMutationResult = {
  id: string;
  name: string;
  slug: string;
  mode: GalleryMode;
  status: GalleryStatus;
  easyToken: string | null;
  viewerToken: string | null;
  reviewerToken: string | null;
  deliveryToken: string | null;
};

export type AdminGalleryListItem = GalleryListItem & {
  mode: GalleryMode;
  status: GalleryStatus;
};

export type PhotographerGallery = GallerySummary & {
  mode: GalleryMode;
  status: GalleryStatus;
  downloadsEnabled: number;
  watermarkEnabled: number;
  watermarkText: string | null;
  pickLimit: number | null;
  easyToken: string | null;
  viewerToken: string | null;
  reviewerToken: string | null;
  deliveryToken: string | null;
  hasReviewerPassword: boolean;
  reviewerUnlockVersion: number;
  sourceProofGalleryId: string | null;
};

export type GalleryShareControlsState = {
  id: string;
  name: string;
  slug: string;
  mode: GalleryMode;
  status: GalleryStatus;
  downloadsEnabled: number;
  watermarkEnabled: number;
  watermarkText: string | null;
  pickLimit: number | null;
  easyToken: string | null;
  viewerToken: string | null;
  reviewerToken: string | null;
  deliveryToken: string | null;
  hasReviewerPassword: boolean;
  reviewerUnlockVersion: number;
};

export type RegeneratedShareToken = {
  previous: GalleryShareState;
  gallery: GalleryShareControlsState;
};

export function isGalleryMode(value: unknown): value is GalleryMode {
  return value === 'easy' || value === 'pro';
}

export function isShareTokenKind(value: unknown): value is ShareTokenKind {
  return value === 'easy' || value === 'viewer' || value === 'reviewer' || value === 'delivery';
}

function readGalleryMode(value: string): GalleryMode {
  return value === 'pro' ? 'pro' : 'easy';
}

function readGalleryStatus(value: string): GalleryStatus {
  return value === 'delivery' ? 'delivery' : 'proof';
}

async function requirePhotographerGallery(galleryId: string) {
  const access = await resolveGalleryAccess({ galleryId });
  return access.role === 'photographer' && !access.deniedShare;
}

function sharePathsFromRow(row: {
  slug: string;
  easyToken: string | null;
  viewerToken: string | null;
  reviewerToken: string | null;
  deliveryToken: string | null;
}): GallerySharePaths {
  return {
    slug: row.slug,
    easyToken: row.easyToken,
    viewerToken: row.viewerToken,
    reviewerToken: row.reviewerToken,
    deliveryToken: row.deliveryToken,
  };
}

function mutationResultFromRow(row: typeof galleries.$inferSelect): GalleryMutationResult {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    mode: readGalleryMode(row.mode),
    status: readGalleryStatus(row.status),
    easyToken: row.easyToken,
    viewerToken: row.viewerToken,
    reviewerToken: row.reviewerToken,
    deliveryToken: row.deliveryToken,
  };
}

function shareControlsFromRow(row: typeof galleries.$inferSelect): GalleryShareControlsState {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    mode: readGalleryMode(row.mode),
    status: readGalleryStatus(row.status),
    downloadsEnabled: row.downloadsEnabled,
    watermarkEnabled: row.watermarkEnabled,
    watermarkText: row.watermarkText,
    pickLimit: row.pickLimit,
    easyToken: row.easyToken,
    viewerToken: row.viewerToken,
    reviewerToken: row.reviewerToken,
    deliveryToken: row.deliveryToken,
    hasReviewerPassword: Boolean(row.reviewerPasswordHash),
    reviewerUnlockVersion: row.reviewerUnlockVersion,
  };
}

async function requireOwnedGallery(id: string) {
  await requireAdmin();
  const existing = await db
    .select()
    .from(galleries)
    .where(eq(galleries.id, id))
    .then((res) => res[0]);
  if (!existing || !(await requirePhotographerGallery(existing.id))) {
    throw new Error('Gallery not found');
  }
  return existing;
}

function mintReplacementToken(current: string | null) {
  let token = createShareToken();
  while (current && token === current) {
    token = createShareToken();
  }
  return token;
}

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

export async function regenerateGalleryShareToken(
  id: string,
  kind: ShareTokenKind,
): Promise<RegeneratedShareToken> {
  if (!isShareTokenKind(kind)) {
    throw new Error('Invalid share token');
  }

  const existing = await requireOwnedGallery(id);
  const mode = readGalleryMode(existing.mode);
  const status = readGalleryStatus(existing.status);

  if (kind === 'easy' && !(mode === 'easy' && status === 'proof' && existing.easyToken)) {
    throw new Error('Gallery not found');
  }
  if ((kind === 'viewer' || kind === 'reviewer') && !(mode === 'pro' && status === 'proof')) {
    throw new Error('Gallery not found');
  }
  if (kind === 'viewer' && !existing.viewerToken) {
    throw new Error('Gallery not found');
  }
  if (kind === 'reviewer' && !existing.reviewerToken) {
    throw new Error('Gallery not found');
  }
  if (kind === 'delivery' && !(status === 'delivery' && existing.deliveryToken)) {
    throw new Error('Gallery not found');
  }

  const previous = sharePathsFromRow(existing);
  const currentToken =
    kind === 'easy'
      ? existing.easyToken
      : kind === 'viewer'
        ? existing.viewerToken
        : kind === 'reviewer'
          ? existing.reviewerToken
          : existing.deliveryToken;
  const token = mintReplacementToken(currentToken);

  const [updated] = await db
    .update(galleries)
    .set(
      kind === 'easy'
        ? { easyToken: token }
        : kind === 'viewer'
          ? { viewerToken: token }
          : kind === 'reviewer'
            ? {
                reviewerToken: token,
                reviewerUnlockVersion: existing.reviewerUnlockVersion + 1,
              }
            : { deliveryToken: token },
    )
    .where(eq(galleries.id, id))
    .returning();
  if (!updated) {
    throw new Error('Failed to update gallery');
  }

  return { previous, gallery: shareControlsFromRow(updated) };
}

export async function setReviewerPassword(
  id: string,
  password: string,
): Promise<GalleryShareControlsState> {
  const existing = await requireOwnedGallery(id);
  if (readGalleryMode(existing.mode) !== 'pro' || readGalleryStatus(existing.status) !== 'proof') {
    throw new Error('Gallery not found');
  }
  if (!isReviewerPasswordLength(password)) {
    throw new Error('Reviewer password must be 6 to 128 characters');
  }

  const reviewerPasswordHash = await hashReviewerPassword(password);
  const [updated] = await db
    .update(galleries)
    .set({
      reviewerPasswordHash,
      reviewerUnlockVersion: existing.reviewerUnlockVersion + 1,
    })
    .where(eq(galleries.id, id))
    .returning();
  if (!updated) {
    throw new Error('Failed to update gallery');
  }

  return shareControlsFromRow(updated);
}

export async function updateGalleryWatermark(
  id: string,
  enabled: boolean,
  text: string,
): Promise<GalleryShareControlsState> {
  const existing = await requireOwnedGallery(id);
  if (readGalleryStatus(existing.status) !== 'proof') {
    throw new Error('Gallery not found');
  }

  const watermarkText = text.trim() === '' ? existing.name : text.trim();
  const [updated] = await db
    .update(galleries)
    .set({
      watermarkEnabled: enabled ? 1 : 0,
      watermarkText,
    })
    .where(eq(galleries.id, id))
    .returning();
  if (!updated) {
    throw new Error('Failed to update gallery');
  }

  return shareControlsFromRow(updated);
}

export async function updateGalleryPickLimit(
  id: string,
  pickLimit: number | null,
): Promise<GalleryShareControlsState> {
  const existing = await requireOwnedGallery(id);
  if (readGalleryMode(existing.mode) !== 'pro' || readGalleryStatus(existing.status) !== 'proof') {
    throw new Error('Gallery not found');
  }
  if (pickLimit !== null && (!Number.isInteger(pickLimit) || pickLimit < 1)) {
    throw new Error('Pick limit must be a positive integer');
  }

  const [updated] = await db
    .update(galleries)
    .set({ pickLimit })
    .where(eq(galleries.id, id))
    .returning();
  if (!updated) {
    throw new Error('Failed to update gallery');
  }

  return shareControlsFromRow(updated);
}
