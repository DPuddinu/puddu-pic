import 'server-only';

import { eq } from 'drizzle-orm';
import {
  isShareTokenKind,
  readGalleryMode,
  readGalleryStatus,
  requireOwnedGallery,
  shareControlsFromRow,
  sharePathsFromRow,
  type GalleryShareControlsState,
  type RegeneratedShareToken,
  type ShareTokenKind,
} from '@/data/galleries-types';
import { hashReviewerPassword, isReviewerPasswordLength } from '@/data/reviewer-password';
import { createShareToken } from '@/data/share-tokens';
import { db } from '@/db';
import { galleries } from '@/db/schema';

function mintReplacementToken(current: string | null) {
  let token = createShareToken();
  while (current && token === current) {
    token = createShareToken();
  }
  return token;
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
