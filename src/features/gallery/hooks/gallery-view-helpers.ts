import type { PendingGallery } from '@/shared/components/providers/client-session';
import type { FilterState } from '@/features/gallery/components/filter-sheet';
import type { SortOrder } from '@/features/gallery/components/sort-popover';
import type { GalleryPhoto } from '@/features/gallery/lib/gallery-photos';

export const ITEMS_PER_PAGE = 12;

export type GallerySeed =
  | {
      id?: string;
      _id?: string;
      name?: string;
      slug?: string;
      mode?: string;
      status?: string;
      downloadsEnabled?: number;
      watermarkEnabled?: number;
      watermarkText?: string | null;
      pickLimit?: number | null;
      easyToken?: string | null;
      viewerToken?: string | null;
      reviewerToken?: string | null;
      deliveryToken?: string | null;
      hasReviewerPassword?: boolean;
    }
  | null
  | undefined;

export function resolveSeedGallery(
  gallerySlug: string | undefined,
  initialGallery: GallerySeed,
  pendingGallery: PendingGallery | null,
) {
  if (initialGallery !== undefined) return initialGallery;
  if (!gallerySlug) return undefined;
  if (pendingGallery?.slug !== gallerySlug) return undefined;
  return { id: pendingGallery.id, _id: pendingGallery.id, name: pendingGallery.name };
}

export function seededGalleryView(
  gallerySlug: string | undefined,
  initialGallery: GallerySeed,
  pendingGallery: PendingGallery | null,
) {
  const gallery = resolveSeedGallery(gallerySlug, initialGallery, pendingGallery);
  const galleryLoadState: 'done' | 'loading' =
    gallery !== undefined || !gallerySlug ? 'done' : 'loading';
  return {
    gallery,
    galleryLoadState,
    galleryNameInput: gallery?.name ?? '',
  };
}

export function readGalleryQuery(searchParams: { get(name: string): string | null }) {
  const sortOrder = (searchParams.get('sort') as SortOrder) || 'newest';
  const searchTerm = searchParams.get('fileName') || '';
  const photoIdFromUrl = searchParams.get('photo');
  const ratingParam = searchParams.get('rating');
  const colorParam = searchParams.get('color');
  const filters: FilterState = {
    minRating: ratingParam ? Number.parseInt(ratingParam, 10) : null,
    color: colorParam || null,
  };
  return { sortOrder, searchTerm, photoIdFromUrl, filters };
}

export function visibleGalleryPhotos(
  photos: GalleryPhoto[],
  deferredSearchTerm: string,
  photoIdFromUrl: string | null,
) {
  const filteredPhotos = deferredSearchTerm
    ? photos.filter((photo) => {
        const lowerSearch = deferredSearchTerm.toLowerCase();
        return (
          photo.filename?.toLowerCase().includes(lowerSearch) ||
          photo.caption?.toLowerCase().includes(lowerSearch)
        );
      })
    : photos;
  if (!photoIdFromUrl) return { filteredPhotos, selectedPhotoIndex: null };
  const index = filteredPhotos.findIndex((photo) => photo.id === photoIdFromUrl);
  return { filteredPhotos, selectedPhotoIndex: index === -1 ? null : index };
}

export function galleryViewIsLoading(
  gallerySlug: string | undefined,
  sharePath: boolean,
  hasFetchedGallery: boolean,
  gallery: GallerySeed,
) {
  if (sharePath) return !hasFetchedGallery;
  return Boolean(gallerySlug) && !hasFetchedGallery && gallery === undefined;
}
