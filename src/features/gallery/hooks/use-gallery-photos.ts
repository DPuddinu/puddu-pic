'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useIntersection } from '@mantine/hooks';
import { listPhotosPaginatedAction } from '@/features/admin/actions/photos';
import type { FilterState } from '@/features/gallery/components/filter-sheet';
import type { SortOrder } from '@/features/gallery/components/sort-popover';
import {
  ITEMS_PER_PAGE,
  visibleGalleryPhotos,
} from '@/features/gallery/hooks/gallery-view-helpers';
import { useGallerySelection } from '@/features/gallery/hooks/use-gallery-selection';
import {
  appendUniquePhotos,
  mapGalleryPhotoDto,
  mergeFirstPagePhotos,
  photosToLoadAfterDelete,
  type GalleryPhoto,
} from '@/features/gallery/lib/gallery-photos';
import type { GalleryViewRole } from '@/features/gallery/lib/gallery-selection';
import { getNextOptimisticRatingState } from '@/features/gallery/lib/rating';

type UseGalleryPhotosArgs = {
  galleryId: string | undefined;
  galleryLoadKey: string | undefined;
  fingerprint: string | null;
  sortOrder: SortOrder;
  filters: FilterState;
  searchTerm: string;
  deferredSearchTerm: string;
  photoIdFromUrl: string | null;
  role: GalleryViewRole;
  onClearPhotoFromUrl: () => void;
};

export function useGalleryPhotos({
  galleryId,
  galleryLoadKey,
  fingerprint,
  sortOrder,
  filters,
  searchTerm,
  deferredSearchTerm,
  photoIdFromUrl,
  role,
  onClearPhotoFromUrl,
}: UseGalleryPhotosArgs) {
  const [photos, setPhotos] = useState<GalleryPhoto[]>([]);
  const [status, setStatus] = useState<
    'LoadingFirstPage' | 'CanLoadMore' | 'LoadingMore' | 'Exhausted'
  >('LoadingFirstPage');
  const [filteredTotalCount, setFilteredTotalCount] = useState(0);
  const isLoadingPhotosRef = useRef(false);
  const photosLengthRef = useRef(0);
  const photosRef = useRef(photos);
  const filteredPhotosRef = useRef<GalleryPhoto[]>([]);
  const loadGenerationRef = useRef(0);
  const [prevGalleryLoadKey, setPrevGalleryLoadKey] = useState(galleryLoadKey);

  if (prevGalleryLoadKey !== galleryLoadKey) {
    setPrevGalleryLoadKey(galleryLoadKey);
    setPhotos([]);
    setFilteredTotalCount(0);
    setStatus('LoadingFirstPage');
  }

  async function loadPhotos(
    isFirstPage: boolean = false,
    options?: { merge?: boolean; offset?: number; limit?: number },
  ) {
    if (!galleryId) return;
    if (!isFirstPage && isLoadingPhotosRef.current) return;

    isLoadingPhotosRef.current = true;
    const generation = isFirstPage ? ++loadGenerationRef.current : loadGenerationRef.current;
    const merge = options?.merge === true;

    if (isFirstPage && !merge) {
      setFilteredTotalCount(0);
      setStatus('LoadingFirstPage');
    } else {
      setStatus((prev) => {
        if (!isFirstPage) return 'LoadingMore';
        if (prev === 'LoadingFirstPage') return 'LoadingFirstPage';
        return prev;
      });
    }

    const offset = isFirstPage ? 0 : (options?.offset ?? photosLengthRef.current);
    const limit =
      options?.limit ??
      (isFirstPage && merge
        ? Math.max(ITEMS_PER_PAGE, photosLengthRef.current + ITEMS_PER_PAGE)
        : ITEMS_PER_PAGE);

    await listPhotosPaginatedAction({
      galleryId,
      clientFingerprint: fingerprint ?? undefined,
      limit,
      offset,
      sortOrder,
      minRating: filters.minRating ?? undefined,
      color: filters.color ?? undefined,
      searchTerm: searchTerm || undefined,
    })
      .then(({ page, hasMore, totalCount }) => {
        if (generation !== loadGenerationRef.current) return;

        const mappedPhotos = page.map(mapGalleryPhotoDto);

        if (isFirstPage) {
          setFilteredTotalCount(totalCount);
          if (merge) {
            setPhotos((prev) => mergeFirstPagePhotos(prev, mappedPhotos));
          } else {
            setPhotos(mappedPhotos);
          }
        } else {
          setPhotos(appendUniquePhotos(photosRef.current, mappedPhotos));
        }
        setStatus(hasMore ? 'CanLoadMore' : 'Exhausted');
      })
      .finally(() => {
        if (generation === loadGenerationRef.current) {
          isLoadingPhotosRef.current = false;
        }
      });
  }

  function applyPhotosRemoval(removedIds: ReadonlySet<string>) {
    const nextPhotos = photosRef.current.filter((photo) => !removedIds.has(photo.id));
    photosRef.current = nextPhotos;
    photosLengthRef.current = nextPhotos.length;
    setPhotos(nextPhotos);
  }

  function backfillPhotosAfterDelete(deletedCount: number) {
    const toLoad = photosToLoadAfterDelete(
      deletedCount,
      filteredTotalCount,
      photosRef.current.length + deletedCount,
    );
    if (toLoad <= 0) return;
    const offset = photosRef.current.length;
    void loadPhotos(false, { offset, limit: toLoad });
  }

  const selection = useGallerySelection({
    galleryLoadKey,
    role,
    filteredPhotosRef,
    onRemovePhotos: applyPhotosRemoval,
    onDecrementTotal: (count) => setFilteredTotalCount((prev) => Math.max(0, prev - count)),
    onBackfillAfterDelete: backfillPhotosAfterDelete,
    onReloadFirstPage: () => {
      void loadPhotos(true);
    },
  });

  useEffect(() => {
    photosRef.current = photos;
    photosLengthRef.current = photos.length;
  }, [photos]);

  const onLoadFirstPage = useEffectEvent(() => {
    void loadPhotos(true);
  });

  const onLoadMorePage = useEffectEvent(() => {
    void loadPhotos(false);
  });

  const onClearMissingPhoto = useEffectEvent(() => {
    onClearPhotoFromUrl();
  });

  // react-doctor-disable-next-line react-hooks-js/set-state-in-effect
  useEffect(() => {
    onLoadFirstPage();
  }, [galleryId, fingerprint, sortOrder, filters.minRating, filters.color, searchTerm]);

  const { ref: loadMoreRef, entry } = useIntersection({
    threshold: 0.1,
  });

  // react-doctor-disable-next-line react-hooks-js/set-state-in-effect
  useEffect(() => {
    if (entry?.isIntersecting && status === 'CanLoadMore') {
      onLoadMorePage();
    }
  }, [
    entry?.isIntersecting,
    status,
    galleryId,
    fingerprint,
    sortOrder,
    filters.minRating,
    filters.color,
    searchTerm,
  ]);

  const { filteredPhotos, selectedPhotoIndex } = visibleGalleryPhotos(
    photos,
    deferredSearchTerm,
    photoIdFromUrl,
  );

  useEffect(() => {
    filteredPhotosRef.current = filteredPhotos;
  }, [filteredPhotos]);

  // react-doctor-disable-next-line react-hooks-js/set-state-in-effect
  useEffect(() => {
    if (!photoIdFromUrl || status === 'LoadingFirstPage') return;
    const found = filteredPhotos.some((photo) => photo.id === photoIdFromUrl);
    if (found) return;
    if (status === 'CanLoadMore') {
      onLoadMorePage();
    } else if (status === 'Exhausted') {
      onClearMissingPhoto();
    }
  }, [
    photoIdFromUrl,
    filteredPhotos,
    status,
    galleryId,
    fingerprint,
    sortOrder,
    filters.minRating,
    filters.color,
    searchTerm,
  ]);

  function loadMorePhotos() {
    if (status === 'CanLoadMore') {
      void loadPhotos(false);
    }
  }

  function handlePhotoRateOptimistic(photoId: string, newRating: number) {
    setPhotos((prev) =>
      prev.map((photo) => {
        if (photo.id !== photoId) return photo;
        const next = getNextOptimisticRatingState(
          {
            avgRating: photo.avgRating,
            totalRatings: photo.totalRatings,
            userRating: photo.userRating,
          },
          newRating,
        );
        return { ...photo, ...next };
      }),
    );
  }

  function handlePhotoRateConfirmed(
    photoId: string,
    result: { avgRating: number; totalRatings: number; userRating: number },
  ) {
    setPhotos((prev) =>
      prev.map((photo) => (photo.id === photoId ? { ...photo, ...result } : photo)),
    );
  }

  function handlePhotoColorOptimistic(photoId: string, newColor: string | undefined) {
    setPhotos((prev) =>
      prev.map((photo) => (photo.id === photoId ? { ...photo, color: newColor } : photo)),
    );
  }

  function handlePhotoColorConfirmed(photoId: string, result: { color?: string } | null) {
    if (!result) return;
    setPhotos((prev) =>
      prev.map((photo) => (photo.id === photoId ? { ...photo, color: result.color } : photo)),
    );
  }

  function handlePhotoDeleted(photoId: string) {
    applyPhotosRemoval(new Set([photoId]));
    setFilteredTotalCount((prev) => Math.max(0, prev - 1));
    selection.deselectPhoto(photoId);
    backfillPhotosAfterDelete(1);
  }

  return {
    photos,
    status,
    filteredPhotos,
    filteredTotalCount,
    selectedPhotoIndex,
    selectedPhotoIds: selection.selectedPhotoIds,
    selectionMode: selection.selectionMode,
    deleteSelectedOpen: selection.deleteSelectedOpen,
    setDeleteSelectedOpen: selection.setDeleteSelectedOpen,
    loadMoreRef,
    isPhotosLoading:
      status === 'LoadingFirstPage' ||
      (photos.length === 0 && filteredTotalCount > 0 && status === 'LoadingMore'),
    loadPhotos,
    loadMorePhotos,
    togglePhotoSelected: selection.togglePhotoSelected,
    handlePhotoSelectClick: selection.handlePhotoSelectClick,
    handleToggleSelectionMode: selection.handleToggleSelectionMode,
    handleDeleteSelected: selection.handleDeleteSelected,
    confirmDeleteSelected: selection.confirmDeleteSelected,
    handlePhotoRateOptimistic,
    handlePhotoRateConfirmed,
    handlePhotoColorOptimistic,
    handlePhotoColorConfirmed,
    handlePhotoDeleted,
  };
}
