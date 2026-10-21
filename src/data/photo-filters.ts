import { type SQL, eq, like, or, sql } from 'drizzle-orm';
import { photos } from '@/db/schema';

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
    const searchPattern = `%${args.searchTerm}%`;
    const searchCondition = or(
      like(photos.filename, searchPattern),
      like(photos.caption, searchPattern),
    );
    if (searchCondition) {
      conditions.push(searchCondition);
    }
  }

  return conditions;
}
