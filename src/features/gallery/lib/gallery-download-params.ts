import { parseOptionalNumber } from '@/shared/lib/utils';

export type GalleryDownloadFilters = {
  galleryId: string;
  minRating?: number;
  color?: string;
  searchTerm?: string;
};

const ALLOWED_COLORS = new Set(['red', 'orange', 'yellow', 'green', 'blue']);

export function parseGalleryDownloadFilters(input: {
  galleryId?: unknown;
  minRating?: unknown;
  color?: unknown;
  searchTerm?: unknown;
}): { filters: GalleryDownloadFilters } | { error: string; status: number } {
  const galleryId = typeof input.galleryId === 'string' ? input.galleryId.trim() : '';
  if (!galleryId || galleryId.length > 128) {
    return { error: 'galleryId is required', status: 400 };
  }

  const minRatingParam = parseOptionalNumber(input.minRating);
  const minRating =
    minRatingParam !== undefined && Number.isInteger(minRatingParam) ? minRatingParam : undefined;
  const color = typeof input.color === 'string' ? input.color : undefined;
  const rawSearch = typeof input.searchTerm === 'string' ? input.searchTerm.trim() : undefined;
  const searchTerm = rawSearch ? rawSearch.slice(0, 200) || undefined : undefined;

  if (
    input.minRating !== undefined &&
    input.minRating !== null &&
    input.minRating !== '' &&
    (minRating === undefined || minRating < 1 || minRating > 5)
  ) {
    return { error: 'Invalid minRating', status: 400 };
  }

  if (color && !ALLOWED_COLORS.has(color)) {
    return { error: 'Invalid color', status: 400 };
  }

  return {
    filters: {
      galleryId,
      minRating,
      color: color || undefined,
      searchTerm,
    },
  };
}

export function galleryDownloadQueryString(filters: GalleryDownloadFilters) {
  const params = new URLSearchParams();
  params.set('galleryId', filters.galleryId);
  if (filters.minRating !== undefined) params.set('minRating', String(filters.minRating));
  if (filters.color) params.set('color', filters.color);
  if (filters.searchTerm) params.set('searchTerm', filters.searchTerm);
  return params.toString();
}
