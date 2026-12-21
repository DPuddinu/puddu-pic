'use server';

import { headers } from 'next/headers';
import { eq } from 'drizzle-orm';
import { isFailureLimited } from '@/data/failure-limit';
import { resolveGalleryAccess } from '@/data/gallery-access';
import { readClientIp } from '@/data/request-ip';
import { db } from '@/db';
import { galleries } from '@/db/schema';

export type ShareGalleryKind = 'easy' | 'viewer' | 'reviewer' | 'delivery';

export type ShareGalleryDto = {
  id: string;
  _id: string;
  name: string;
  slug: string;
  createdAt: string;
  mode: string;
  status: string;
  downloadsEnabled: number;
  watermarkEnabled: number;
  watermarkText: string | null;
};

export type ReviewerPasswordGate = {
  name: string;
  limited: boolean;
};

function isShareGalleryKind(value: string): value is ShareGalleryKind {
  return value === 'easy' || value === 'viewer' || value === 'reviewer' || value === 'delivery';
}

function tokenColumn(kind: ShareGalleryKind) {
  if (kind === 'easy') return galleries.easyToken;
  if (kind === 'viewer') return galleries.viewerToken;
  if (kind === 'reviewer') return galleries.reviewerToken;
  return galleries.deliveryToken;
}

function galleryMatchesKind(
  gallery: typeof galleries.$inferSelect,
  kind: ShareGalleryKind,
  token: string,
) {
  if (kind === 'easy') {
    return gallery.mode === 'easy' && gallery.status === 'proof' && gallery.easyToken === token;
  }
  if (kind === 'viewer') {
    return gallery.mode === 'pro' && gallery.status === 'proof' && gallery.viewerToken === token;
  }
  if (kind === 'reviewer') {
    return gallery.mode === 'pro' && gallery.status === 'proof' && gallery.reviewerToken === token;
  }
  return gallery.status === 'delivery' && gallery.deliveryToken === token;
}

function shareRoleAllowed(kind: ShareGalleryKind, role: string) {
  if (kind === 'easy') return role === 'easy';
  if (kind === 'viewer') return role === 'viewer';
  if (kind === 'delivery') return role === 'delivery';
  return role === 'reviewer_unlock' || role === 'reviewer';
}

function toShareGalleryDto(gallery: typeof galleries.$inferSelect): ShareGalleryDto {
  return {
    id: gallery.id,
    _id: gallery.id,
    name: gallery.name,
    slug: gallery.slug,
    createdAt: gallery.createdAt.toISOString(),
    mode: gallery.mode,
    status: gallery.status,
    downloadsEnabled: gallery.downloadsEnabled,
    watermarkEnabled: gallery.watermarkEnabled,
    watermarkText: gallery.watermarkText,
  };
}

async function findShareGalleryByToken(token: string, kind: ShareGalleryKind) {
  if (!token || !isShareGalleryKind(kind)) return null;
  const gallery = await db
    .select()
    .from(galleries)
    .where(eq(tokenColumn(kind), token))
    .then((rows) => rows[0]);
  if (!gallery || !galleryMatchesKind(gallery, kind, token)) return null;
  return gallery;
}

export async function getShareGalleryAction(input: {
  token: string;
  kind: ShareGalleryKind;
}): Promise<ShareGalleryDto | null> {
  const gallery = await findShareGalleryByToken(input.token, input.kind);
  if (!gallery) return null;
  const access = await resolveGalleryAccess({ galleryId: gallery.id });
  if (!shareRoleAllowed(input.kind, access.role)) return null;
  return toShareGalleryDto(gallery);
}

export async function getReviewerPasswordGateAction(input: {
  token: string;
}): Promise<ReviewerPasswordGate | null> {
  const gallery = await findShareGalleryByToken(input.token, 'reviewer');
  if (!gallery) return null;
  const ip = readClientIp(await headers());
  const limited = await isFailureLimited(`reviewer-pw-fail:${gallery.id}:${ip}`, 8);
  return { name: gallery.name, limited };
}
