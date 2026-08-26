import { db } from '@/db';
import { galleries, photos } from '@/db/schema';
import { and, eq, like, or, sql } from 'drizzle-orm';

export function photoDownloadFilename(filename: string | null, r2Key: string) {
  return filename || r2Key.split('/').pop() || 'photo.jpg';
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

function galleryPhotoFilterConditions(args: {
  galleryId: string;
  minRating?: number;
  color?: string;
  searchTerm?: string;
}) {
  const conditions = [eq(photos.galleryId, args.galleryId)];

  if (args.minRating) {
    conditions.push(sql`round(${photos.avgRating}) = ${args.minRating}`);
  }

  if (args.color) {
    conditions.push(eq(photos.color, args.color));
  }

  if (args.searchTerm) {
    const searchPattern = `%${args.searchTerm}%`;
    const searchCondition = or(
      like(photos.filename, searchPattern),
      like(photos.caption, searchPattern)
    );
    if (searchCondition) {
      conditions.push(searchCondition);
    }
  }

  return conditions;
}

export async function listGalleryDownloadPhotos(args: {
  galleryId: string;
  minRating?: number;
  color?: string;
  searchTerm?: string;
}) {
  const conditions = galleryPhotoFilterConditions(args);

  const results = await db
    .select({
      r2Key: photos.r2Key,
      filename: photos.filename,
    })
    .from(photos)
    .where(and(...conditions));

  return results.filter(
    (photo): photo is { r2Key: string; filename: string | null } => Boolean(photo.r2Key)
  );
}

export async function listGalleryPhotoFilenames(args: {
  galleryId: string;
  minRating?: number;
  color?: string;
  searchTerm?: string;
}) {
  const results = await db
    .select({ filename: photos.filename })
    .from(photos)
    .where(and(...galleryPhotoFilterConditions(args)));

  return results.flatMap((photo) => (photo.filename ? [photo.filename] : []));
}

export async function getGalleryDownloadMeta(galleryId: string) {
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
