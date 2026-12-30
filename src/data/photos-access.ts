import 'server-only';

import { eq } from 'drizzle-orm';
import { ApiError } from '@/data/api-csrf';
import {
  resolveGalleryAccess,
  type GalleryAccessResult,
  type GalleryAccessRole,
} from '@/data/gallery-access';
import { galleryImageUrl } from '@/data/media';
import { getR2BucketAccess } from '@/data/r2-buckets';
import { deleteR2Object } from '@/data/r2';
import { db } from '@/db';
import { galleries } from '@/db/schema';
import type { GalleryPhotoDto } from '@/features/gallery/lib/gallery-photos';

export const ALLOWED_COLORS = new Set(['red', 'orange', 'yellow', 'green', 'blue']);
export const PHOTOGRAPHER_RATING_FINGERPRINT = 'puddupic-photographer';

export type GalleryAccessContext = {
  access: GalleryAccessResult;
  gallery: {
    id: string;
    slug: string;
    mode: string;
    downloadsEnabled: number;
  };
};

export const PHOTO_READ_ROLES = new Set<GalleryAccessRole>([
  'photographer',
  'easy',
  'viewer',
  'delivery',
  'reviewer_unlock',
]);

export function withSameOriginUrls(photo: GalleryPhotoDto): GalleryPhotoDto {
  return {
    ...photo,
    url: galleryImageUrl(photo.id, 'display'),
    thumbUrl: galleryImageUrl(photo.id, 'thumb'),
  };
}

export function galleryMode(access: GalleryAccessResult, gallery: GalleryAccessContext['gallery']) {
  return access.mode ?? gallery.mode;
}

export function isProShareRole(role: GalleryAccessRole, mode: string) {
  return role === 'viewer' || role === 'reviewer_unlock' || (role === 'delivery' && mode === 'pro');
}

export function shapeSharePhotoDto(
  photo: GalleryPhotoDto,
  role: GalleryAccessRole,
  mode: string,
): GalleryPhotoDto {
  const dto = withSameOriginUrls(photo);
  if (isProShareRole(role, mode)) {
    return {
      ...dto,
      avgRating: 0,
      userRating: 0,
      totalRatings: 0,
      color: null,
    };
  }
  return {
    ...dto,
    userRating: 0,
  };
}

export async function gallerySlugFor(galleryId: string | null) {
  if (!galleryId) return null;
  const gallery = await db
    .select({ slug: galleries.slug })
    .from(galleries)
    .where(eq(galleries.id, galleryId))
    .then((res) => res[0]);
  return gallery?.slug ?? null;
}

export async function loadGalleryAccess(galleryId: string): Promise<GalleryAccessContext> {
  const [access, gallery] = await Promise.all([
    resolveGalleryAccess({ galleryId }),
    db
      .select({
        id: galleries.id,
        slug: galleries.slug,
        mode: galleries.mode,
        downloadsEnabled: galleries.downloadsEnabled,
      })
      .from(galleries)
      .where(eq(galleries.id, galleryId))
      .then((res) => res[0]),
  ]);
  if (!gallery) {
    throw new ApiError(404, 'Gallery not found');
  }
  return { access, gallery };
}

export function denyShareRead(access: GalleryAccessResult) {
  if (access.deniedShare || access.role === 'none' || !PHOTO_READ_ROLES.has(access.role)) {
    throw new ApiError(404, 'Gallery not found');
  }
}

export function requirePhotographer(access: GalleryAccessResult, missing: 'gallery' | 'photo') {
  if (access.role === 'photographer') return;
  if (access.role !== 'none') {
    throw new ApiError(404, missing === 'photo' ? 'Photo not found' : 'Gallery not found');
  }
  if (access.missingPhotographer) {
    throw new ApiError(401, 'Unauthorized');
  }
  throw new ApiError(404, missing === 'photo' ? 'Photo not found' : 'Gallery not found');
}

export function canDownloadOriginals(access: GalleryAccessResult) {
  if (access.role === 'photographer') return true;
  return (
    (access.role === 'easy' || access.role === 'delivery') &&
    access.mode === 'easy' &&
    access.downloadsEnabled
  );
}

export async function deleteStoredKeys(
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

export function isUniqueConstraintError(error: unknown) {
  if (typeof error !== 'object' || error === null) return false;
  if ('code' in error && error.code === 'SQLITE_CONSTRAINT') return true;
  return error instanceof Error && error.message.includes('UNIQUE');
}
