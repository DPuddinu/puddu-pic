import 'server-only';

import { eq } from 'drizzle-orm';
import { resolveGalleryAccess } from '@/data/gallery-access';
import type { GalleryListItem, GallerySummary } from '@/data/gallery-cache';
import { requireAdmin } from '@/data/session';
import { db } from '@/db';
import { galleries } from '@/db/schema';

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

export function readGalleryMode(value: string): GalleryMode {
  return value === 'pro' ? 'pro' : 'easy';
}

export function readGalleryStatus(value: string): GalleryStatus {
  return value === 'delivery' ? 'delivery' : 'proof';
}

export async function requirePhotographerGallery(galleryId: string) {
  const access = await resolveGalleryAccess({ galleryId });
  return access.role === 'photographer' && !access.deniedShare;
}

export function sharePathsFromRow(row: {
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

export function mutationResultFromRow(row: typeof galleries.$inferSelect): GalleryMutationResult {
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

export function shareControlsFromRow(
  row: typeof galleries.$inferSelect,
): GalleryShareControlsState {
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

export async function requireOwnedGallery(id: string) {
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
