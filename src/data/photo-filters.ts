import { type SQL, eq, sql } from 'drizzle-orm';
import { photos } from '@/db/schema';

function likeContainsPattern(term: string) {
  const escaped = term.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
  return `%${escaped}%`;
}

export function galleryPhotoFilterConditions(args: {
  galleryId: string;
  minRating?: number;
  color?: string;
  searchTerm?: string;
}): SQL[] {
  const conditions: SQL[] = [eq(photos.galleryId, args.galleryId)];

  if (args.minRating) {
    conditions.push(sql`round(${photos.avgRating}) = ${args.minRating}`);
  }

  if (args.color) {
    conditions.push(eq(photos.color, args.color));
  }

  if (args.searchTerm) {
    const searchTerm = args.searchTerm.trim();
    if (!searchTerm) {
      return conditions;
    }
    const searchPattern = likeContainsPattern(searchTerm);
    conditions.push(
      sql`(${photos.filename} LIKE ${searchPattern} ESCAPE '\\' OR ${photos.caption} LIKE ${searchPattern} ESCAPE '\\')`,
    );
  }

  return conditions;
}
