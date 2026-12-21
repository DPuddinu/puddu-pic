import 'server-only';

import { ApiError } from '@/data/api-csrf';
import { resolveGalleryAccess } from '@/data/gallery-access';
import { galleryPhotoFilterConditions } from '@/data/photo-filters';
import { db } from '@/db';
import { galleries, photos } from '@/db/schema';
import { and, eq } from 'drizzle-orm';

export function photoDownloadFilename(filename: string | null, r2Key: string) {
  const raw = filename || r2Key.split('/').pop() || 'photo.jpg';
  return (
    raw
      .replaceAll('\\', '/')
      .split('/')
      .pop()
      ?.replaceAll(/[\r\n"]/g, '_') || 'photo.jpg'
  );
}

export function uniqueDownloadFilename(filename: string, used: Map<string, number>) {
  const count = used.get(filename) ?? 0;
  used.set(filename, count + 1);
  if (count === 0) return filename;

  const extensionIndex = filename.lastIndexOf('.');
  if (extensionIndex <= 0) {
    return `${filename} (${count})`;
  }

  return `${filename.slice(0, extensionIndex)} (${count})${filename.slice(extensionIndex)}`;
}

export async function readPhotoGalleryId(photoId: string) {
  const photo = await db
    .select({ galleryId: photos.galleryId })
    .from(photos)
    .where(eq(photos.id, photoId))
    .then((rows) => rows[0]);
  return photo?.galleryId ?? null;
}

export async function assertPhotographerGalleryAccess(galleryId: string) {
  const access = await resolveGalleryAccess({ galleryId });
  if (access.role === 'photographer') {
    return;
  }
  if (access.role !== 'none') {
    throw new ApiError(404, 'Not found');
  }
  if (access.missingPhotographer) {
    throw new ApiError(401, 'Unauthorized');
  }
  throw new ApiError(404, 'Not found');
}

export async function assertGalleryDownloadAccess(galleryId: string) {
  const access = await resolveGalleryAccess({ galleryId });
  if (access.role === 'photographer') {
    return;
  }
  if (
    (access.role === 'easy' || access.role === 'delivery') &&
    access.mode === 'easy' &&
    access.downloadsEnabled
  ) {
    return;
  }
  throw new ApiError(404, 'Gallery not found');
}

export async function readGalleryDownloadPhotos(args: {
  galleryId: string;
  minRating?: number;
  color?: string;
  searchTerm?: string;
}) {
  const conditions = galleryPhotoFilterConditions(args);

  const results = await db
    .select({
      r2Key: photos.r2Key,
      bucketId: photos.bucketId,
      filename: photos.filename,
    })
    .from(photos)
    .where(and(...conditions));

  return results.filter(
    (photo): photo is { r2Key: string; bucketId: string | null; filename: string | null } =>
      Boolean(photo.r2Key),
  );
}

export async function listGalleryDownloadPhotos(args: {
  galleryId: string;
  minRating?: number;
  color?: string;
  searchTerm?: string;
}) {
  await assertGalleryDownloadAccess(args.galleryId);
  return readGalleryDownloadPhotos(args);
}

export async function listGalleryPhotoFilenames(args: {
  galleryId: string;
  minRating?: number;
  color?: string;
  searchTerm?: string;
}) {
  await assertPhotographerGalleryAccess(args.galleryId);
  const results = await db
    .select({ filename: photos.filename })
    .from(photos)
    .where(and(...galleryPhotoFilterConditions(args)));

  return results.flatMap((photo) => (photo.filename ? [photo.filename] : []));
}

export async function getGalleryDownloadMeta(galleryId: string) {
  await assertGalleryDownloadAccess(galleryId);
  const gallery = await db
    .select({ name: galleries.name, slug: galleries.slug })
    .from(galleries)
    .where(eq(galleries.id, galleryId))
    .then((rows) => rows[0]);

  return gallery ?? null;
}

export function sanitizeZipBasename(name: string) {
  return name.replace(/[^\w\s.-]+/g, '_').trim() || 'gallery';
}
