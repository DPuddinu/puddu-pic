import 'server-only';

import { cache } from 'react';
import { headers } from 'next/headers';
import { eq } from 'drizzle-orm';
import { timingSafeEqualString } from '@/data/auth-crypto';
import { verifySession } from '@/data/session';
import { readReviewerUnlock, readShareSession } from '@/data/share-session';
import { db } from '@/db';
import { galleries } from '@/db/schema';

export type GalleryAccessRole =
  'photographer' | 'easy' | 'viewer' | 'delivery' | 'reviewer_unlock' | 'none';

export type GalleryAccessResult = {
  galleryId: string;
  role: GalleryAccessRole;
  mode: 'easy' | 'pro' | null;
  status: 'proof' | 'delivery' | null;
  downloadsEnabled: boolean;
  missingPhotographer: boolean;
  deniedShare: boolean;
};

type AccessSurface =
  'photographer' | 'share-easy' | 'share-viewer' | 'share-reviewer' | 'share-delivery' | 'unknown';

type GalleryAccessRow = {
  id: string;
  mode: string;
  status: string;
  easyToken: string | null;
  viewerToken: string | null;
  reviewerToken: string | null;
  deliveryToken: string | null;
  reviewerUnlockVersion: number;
  downloadsEnabled: number;
};

function isGalleryMode(value: string): value is 'easy' | 'pro' {
  return value === 'easy' || value === 'pro';
}

function isGalleryStatus(value: string): value is 'proof' | 'delivery' {
  return value === 'proof' || value === 'delivery';
}

function tokensMatch(left: string | null, right: string) {
  return Boolean(left) && timingSafeEqualString(left ?? '', right);
}

function pathnameFromMaybeUrl(value: string | null) {
  if (!value) return null;
  if (value.startsWith('/')) {
    const query = value.indexOf('?');
    return query === -1 ? value : value.slice(0, query);
  }
  try {
    return new URL(value).pathname;
  } catch {
    return null;
  }
}

function pathnameFromReferer(referer: string | null, host: string | null) {
  if (!referer || !host) return null;
  try {
    const url = new URL(referer);
    if (url.host !== host) return null;
    return url.pathname;
  } catch {
    return null;
  }
}

function isApiPath(pathname: string) {
  return pathname === '/api' || pathname.startsWith('/api/');
}

function classifyPath(pathname: string | null): AccessSurface {
  if (!pathname) return 'unknown';
  if (pathname === '/admin' || pathname.startsWith('/admin/')) return 'photographer';
  if (pathname === '/gallery' || pathname.startsWith('/gallery/')) return 'photographer';
  if (pathname === '/e' || pathname.startsWith('/e/')) return 'share-easy';
  if (pathname === '/v' || pathname.startsWith('/v/')) return 'share-viewer';
  if (pathname === '/r' || pathname.startsWith('/r/')) return 'share-reviewer';
  if (pathname === '/d' || pathname.startsWith('/d/')) return 'share-delivery';
  return 'unknown';
}

function isRequestPathStore(
  value: unknown,
): value is { type: 'request'; url: { pathname: string } } {
  if (typeof value !== 'object' || value === null) return false;
  if (!('type' in value) || value.type !== 'request') return false;
  if (!('url' in value) || typeof value.url !== 'object' || value.url === null) return false;
  return 'pathname' in value.url && typeof value.url.pathname === 'string';
}

async function readNextRequestPathname() {
  try {
    const mod = await import('next/dist/server/app-render/work-unit-async-storage.external');
    const store: unknown = mod.workUnitAsyncStorage.getStore();
    if (!isRequestPathStore(store)) return null;
    return store.url.pathname;
  } catch {
    return null;
  }
}

async function readAccessPathname() {
  const requestPath = await readNextRequestPathname();
  const headerStore = await headers();
  if (requestPath && !isApiPath(requestPath)) {
    return requestPath;
  }
  const nextUrlPath = pathnameFromMaybeUrl(headerStore.get('next-url'));
  if (nextUrlPath && !isApiPath(nextUrlPath)) {
    return nextUrlPath;
  }
  const refererPath = pathnameFromReferer(headerStore.get('referer'), headerStore.get('host'));
  if (refererPath && !isApiPath(refererPath)) {
    return refererPath;
  }
  return requestPath;
}

function deniedResult(
  galleryId: string,
  missingPhotographer: boolean,
  gallery: GalleryAccessRow | null,
): GalleryAccessResult {
  return {
    galleryId,
    role: 'none',
    mode: gallery && isGalleryMode(gallery.mode) ? gallery.mode : null,
    status: gallery && isGalleryStatus(gallery.status) ? gallery.status : null,
    downloadsEnabled: gallery ? gallery.downloadsEnabled === 1 : false,
    missingPhotographer,
    deniedShare: true,
  };
}

function grantedResult(
  gallery: GalleryAccessRow,
  role: Exclude<GalleryAccessRole, 'none'>,
  missingPhotographer: boolean,
): GalleryAccessResult {
  return {
    galleryId: gallery.id,
    role,
    mode: isGalleryMode(gallery.mode) ? gallery.mode : null,
    status: isGalleryStatus(gallery.status) ? gallery.status : null,
    downloadsEnabled: gallery.downloadsEnabled === 1,
    missingPhotographer,
    deniedShare: false,
  };
}

async function loadGallery(galleryId: string) {
  return db
    .select({
      id: galleries.id,
      mode: galleries.mode,
      status: galleries.status,
      easyToken: galleries.easyToken,
      viewerToken: galleries.viewerToken,
      reviewerToken: galleries.reviewerToken,
      deliveryToken: galleries.deliveryToken,
      reviewerUnlockVersion: galleries.reviewerUnlockVersion,
      downloadsEnabled: galleries.downloadsEnabled,
    })
    .from(galleries)
    .where(eq(galleries.id, galleryId))
    .then((rows) => rows[0] ?? null);
}

async function resolveShareRole(gallery: GalleryAccessRow, surface: AccessSurface) {
  const share = await readShareSession();
  if (share && share.galleryId === gallery.id) {
    if (
      share.role === 'easy' &&
      (surface === 'unknown' || surface === 'share-easy') &&
      gallery.mode === 'easy' &&
      gallery.status === 'proof' &&
      tokensMatch(gallery.easyToken, share.token)
    ) {
      return 'easy' as const;
    }
    if (
      share.role === 'viewer' &&
      (surface === 'unknown' || surface === 'share-viewer') &&
      gallery.mode === 'pro' &&
      gallery.status === 'proof' &&
      tokensMatch(gallery.viewerToken, share.token)
    ) {
      return 'viewer' as const;
    }
    if (
      share.role === 'delivery' &&
      (surface === 'unknown' || surface === 'share-delivery') &&
      gallery.status === 'delivery' &&
      tokensMatch(gallery.deliveryToken, share.token)
    ) {
      return 'delivery' as const;
    }
  }

  if (surface === 'unknown' || surface === 'share-reviewer') {
    const unlock = await readReviewerUnlock();
    if (
      unlock &&
      unlock.galleryId === gallery.id &&
      gallery.mode === 'pro' &&
      gallery.status === 'proof' &&
      unlock.unlockVersion === gallery.reviewerUnlockVersion &&
      tokensMatch(gallery.reviewerToken, unlock.reviewerToken)
    ) {
      return 'reviewer_unlock' as const;
    }
  }

  return null;
}

export const resolveGalleryAccess = cache(async ({ galleryId }: { galleryId: string }) => {
  const session = await verifySession();
  const missingPhotographer = !session.isAdmin;
  const gallery = await loadGallery(galleryId);
  if (!gallery) {
    return deniedResult(galleryId, missingPhotographer, null);
  }

  const surface = classifyPath(await readAccessPathname());
  if (surface === 'photographer') {
    if (session.isAdmin) {
      return grantedResult(gallery, 'photographer', false);
    }
    return deniedResult(galleryId, true, gallery);
  }

  if (
    surface === 'share-easy' ||
    surface === 'share-viewer' ||
    surface === 'share-reviewer' ||
    surface === 'share-delivery'
  ) {
    const shareRole = await resolveShareRole(gallery, surface);
    if (shareRole) {
      return grantedResult(gallery, shareRole, missingPhotographer);
    }
    return deniedResult(galleryId, missingPhotographer, gallery);
  }

  if (session.isAdmin) {
    return grantedResult(gallery, 'photographer', false);
  }

  const shareRole = await resolveShareRole(gallery, 'unknown');
  if (shareRole) {
    return grantedResult(gallery, shareRole, true);
  }
  return deniedResult(galleryId, true, gallery);
});
