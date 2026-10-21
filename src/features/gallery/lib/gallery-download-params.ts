import { parseOptionalNumber } from '@/shared/lib/utils';

export type GalleryDownloadFilters = {
  galleryId: string;
  minRating?: number;
  color?: string;
  searchTerm?: string;
};

export function parseGalleryDownloadFilters(input: {
  galleryId?: unknown;
  minRating?: unknown;
  color?: unknown;
  searchTerm?: unknown;
}): { filters: GalleryDownloadFilters } | { error: string; status: number } {
  const galleryId = typeof input.galleryId === 'string' ? input.galleryId.trim() : '';
  if (!galleryId) {
    return { error: 'galleryId is required', status: 400 };
  }

  const minRatingParam = parseOptionalNumber(input.minRating);
  const minRating =
    minRatingParam !== undefined && Number.isFinite(minRatingParam) ? minRatingParam : undefined;
  const color = typeof input.color === 'string' ? input.color : undefined;
  const searchTerm = typeof input.searchTerm === 'string' ? input.searchTerm : undefined;

  if (
    input.minRating !== undefined &&
    input.minRating !== null &&
    input.minRating !== '' &&
    (minRating === undefined || minRating <= 0)
  ) {
    return { error: 'Invalid minRating', status: 400 };
  }

  return {
    filters: {
      galleryId,
      minRating,
      color,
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
