import { isBlurDataUrl } from '@/shared/lib/blur-data-url';

export type GalleryPhoto = {
  id: string;
  imageUrl: string;
  blurDataUrl?: string;
  avgRating: number;
  userRating: number;
  totalRatings: number;
  color?: string;
  caption?: string;
  filename?: string;
  hasPreview?: boolean;
};

export interface GalleryPhotoDto {
  readonly id: string;
  readonly url?: string | null;
  readonly thumbUrl?: string | null;
  readonly blurDataUrl?: string | null;
  readonly avgRating: number;
  readonly userRating: number;
  readonly totalRatings: number;
  readonly color?: string | null;
  readonly caption?: string | null;
  readonly filename?: string | null;
  readonly hasPreview?: boolean;
}

export function mapGalleryPhotoDto(photo: GalleryPhotoDto): GalleryPhoto {
  return {
    id: photo.id,
    imageUrl: photo.url ?? '',
    blurDataUrl:
      photo.blurDataUrl && isBlurDataUrl(photo.blurDataUrl) ? photo.blurDataUrl : undefined,
    avgRating: photo.avgRating,
    userRating: photo.userRating,
    totalRatings: photo.totalRatings,
    color: photo.color ?? undefined,
    caption: photo.caption ?? undefined,
    filename: photo.filename ?? undefined,
    hasPreview: photo.hasPreview,
  };
}

export function mergeFirstPagePhotos(
  previous: readonly GalleryPhoto[],
  page: readonly GalleryPhoto[],
): GalleryPhoto[] {
  const pageIds = new Set(page.map((photo) => photo.id));
  const retained = previous.filter((photo) => !pageIds.has(photo.id));
  return [...page, ...retained];
}

export function appendUniquePhotos(
  previous: readonly GalleryPhoto[],
  page: readonly GalleryPhoto[],
): GalleryPhoto[] {
  const existingIds = new Set(previous.map((photo) => photo.id));
  const unique = page.filter((photo) => !existingIds.has(photo.id));
  return [...previous, ...unique];
}

export function photosToLoadAfterDelete(
  deletedCount: number,
  filteredTotalCount: number,
  loadedCount: number,
): number {
  const unloaded = filteredTotalCount - loadedCount;
  return Math.min(deletedCount, Math.max(0, unloaded));
}
