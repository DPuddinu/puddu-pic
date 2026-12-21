import { eq } from 'drizzle-orm';
import { jsonError, withApiHandler } from '@/data/api-http';
import { requireId } from '@/data/api-params';
import { resolveGalleryAccess, type GalleryAccessRole } from '@/data/gallery-access';
import { getR2BucketAccess } from '@/data/r2-buckets';
import { getR2ObjectPayload } from '@/data/r2';
import { db } from '@/db';
import { photos } from '@/db/schema';

type RouteContext = {
  params: Promise<{ photoId: string }>;
};

const IMAGE_ROLES = new Set<GalleryAccessRole>([
  'photographer',
  'easy',
  'viewer',
  'delivery',
  'reviewer_unlock',
]);

function imageSize(value: string | null): 'thumb' | 'display' | null {
  if (value === 'thumb' || value === 'display') return value;
  return null;
}

function imageObjectKey(
  photo: {
    previewR2Key: string | null;
    r2Key: string | null;
  },
  role: GalleryAccessRole,
): string | null {
  if (photo.previewR2Key) return photo.previewR2Key;
  if (role === 'photographer' && photo.r2Key) return photo.r2Key;
  return null;
}

function imageContentType(contentType: string, key: string) {
  if (contentType) return contentType;
  if (/\.jpe?g$/i.test(key)) return 'image/jpeg';
  if (/\.png$/i.test(key)) return 'image/png';
  if (/\.webp$/i.test(key)) return 'image/webp';
  if (/\.avif$/i.test(key)) return 'image/avif';
  if (/\.gif$/i.test(key)) return 'image/gif';
  return 'application/octet-stream';
}

export async function GET(request: Request, context: RouteContext) {
  return withApiHandler(request, async () => {
    const { photoId: rawPhotoId } = await context.params;
    const photoId = requireId(rawPhotoId, 'photo id');
    const size = imageSize(new URL(request.url).searchParams.get('size'));
    if (!size) {
      return jsonError(404, 'Photo not found');
    }

    const photo = await db
      .select({
        id: photos.id,
        galleryId: photos.galleryId,
        previewR2Key: photos.previewR2Key,
        r2Key: photos.r2Key,
        bucketId: photos.bucketId,
      })
      .from(photos)
      .where(eq(photos.id, photoId))
      .then((res) => res[0]);

    if (!photo?.galleryId) {
      return jsonError(404, 'Photo not found');
    }

    const access = await resolveGalleryAccess({ galleryId: photo.galleryId });
    if (!IMAGE_ROLES.has(access.role)) {
      return jsonError(404, 'Photo not found');
    }

    const key = imageObjectKey(photo, access.role);
    if (!key) {
      return jsonError(404, 'Photo not found');
    }

    const bucket = await getR2BucketAccess(photo.bucketId);
    const object = await getR2ObjectPayload(bucket, key);
    if (!object) {
      return jsonError(404, 'Photo not found');
    }

    return new Response(object.body, {
      headers: {
        'Content-Type': imageContentType(object.contentType, key),
        'Cache-Control': 'private, max-age=60',
        ...(object.contentLength !== undefined
          ? { 'Content-Length': String(object.contentLength) }
          : {}),
      },
    });
  });
}
