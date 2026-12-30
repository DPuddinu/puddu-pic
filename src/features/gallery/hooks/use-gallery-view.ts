'use client';

import { useDeferredValue, useEffect, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { getGalleryBySlugAction } from '@/features/admin/actions/galleries';
import { getShareGalleryAction } from '@/features/gallery/actions/get-share-gallery';
import {
  galleryViewIsLoading,
  readGalleryQuery,
  seededGalleryView,
  type GallerySeed,
} from '@/features/gallery/hooks/gallery-view-helpers';
import { useGalleryActions } from '@/features/gallery/hooks/use-gallery-actions';
import { useGalleryPhotos } from '@/features/gallery/hooks/use-gallery-photos';
import type { GalleryPhoto } from '@/features/gallery/lib/gallery-photos';
import {
  galleryChrome,
  galleryRoleFromPath,
  galleryWatermarkLabel,
  hasActiveGalleryFilter,
  parseShareGalleryPath,
  type GalleryViewRole,
} from '@/features/gallery/lib/gallery-selection';
import { useClientSession } from '@/shared/components/providers/client-session';

export type { GalleryPhoto };

export function useGalleryView(
  gallerySlug?: string,
  initialGallery?: { id?: string; _id?: string; name?: string } | null,
) {
  const { isAdmin, fingerprint, pendingGallery } = useClientSession();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [galleryScrollY, setGalleryScrollY] = useState(0);
  const shareRoute = parseShareGalleryPath(pathname);
  const shareKind = shareRoute?.kind;
  const shareToken = shareRoute?.token;
  const role: GalleryViewRole = galleryRoleFromPath(pathname) ?? 'photographer';

  const seededGallery = seededGalleryView(gallerySlug, initialGallery, pendingGallery);
  const [gallery, setGallery] = useState<GallerySeed>(seededGallery.gallery);
  const [galleryLoadState, setGalleryLoadState] = useState<'idle' | 'loading' | 'done'>(
    shareRoute ? 'loading' : seededGallery.galleryLoadState,
  );
  const [galleryNameInput, setGalleryNameInput] = useState(seededGallery.galleryNameInput);
  const galleryLoadKey = shareKind && shareToken ? `${shareKind}:${shareToken}` : gallerySlug;
  const [prevGalleryLoadKey, setPrevGalleryLoadKey] = useState(galleryLoadKey);

  if (prevGalleryLoadKey !== galleryLoadKey) {
    const nextSeed = seededGalleryView(gallerySlug, initialGallery, pendingGallery);
    setPrevGalleryLoadKey(galleryLoadKey);
    setGallery(nextSeed.gallery);
    setGalleryNameInput(nextSeed.galleryNameInput);
    setGalleryLoadState(shareRoute ? 'loading' : nextSeed.galleryLoadState);
  }

  const query = readGalleryQuery(searchParams);
  const sortOrder = query.sortOrder;
  const searchTerm = query.searchTerm;
  const photoIdFromUrl = query.photoIdFromUrl;
  const filters = role === 'photographer' ? query.filters : { minRating: null, color: null };
  const deferredSearchTerm = useDeferredValue(searchTerm);

  const galleryId = gallery?.id || gallery?._id;
  const hasFetchedGallery = galleryLoadState === 'done';
  const hasActiveFilter = hasActiveGalleryFilter(filters);

  useEffect(() => {
    if (shareKind && shareToken) {
      let cancelled = false;
      getShareGalleryAction({ token: shareToken, kind: shareKind }).then(
        (g) => {
          if (cancelled) return;
          setGallery(g);
          setGalleryNameInput(g?.name ?? '');
          setGalleryLoadState('done');
        },
        () => {
          if (cancelled) return;
          setGallery(null);
          setGalleryLoadState('done');
        },
      );

      return () => {
        cancelled = true;
      };
    }

    if (!gallerySlug) return;

    let cancelled = false;
    getGalleryBySlugAction(gallerySlug).then(
      (g) => {
        if (cancelled) return;
        setGallery(g);
        setGalleryNameInput(g?.name ?? '');
        setGalleryLoadState('done');
      },
      () => {
        if (cancelled) return;
        setGallery(null);
        setGalleryLoadState('done');
      },
    );

    return () => {
      cancelled = true;
    };
  }, [gallerySlug, shareKind, shareToken]);

  function setPhotoInUrl(photoId: string | null) {
    if (photoId && !searchParams.get('photo')) {
      setGalleryScrollY(window.scrollY);
    }
    const params = new URLSearchParams(searchParams.toString());
    if (photoId) {
      params.set('photo', photoId);
    } else {
      params.delete('photo');
    }
    const qs = params.toString();
    window.history.replaceState(null, '', qs ? `${pathname}?${qs}` : pathname);
  }

  const photoState = useGalleryPhotos({
    galleryId,
    galleryLoadKey,
    fingerprint,
    sortOrder,
    filters,
    searchTerm,
    deferredSearchTerm,
    photoIdFromUrl,
    role,
    onClearPhotoFromUrl: () => setPhotoInUrl(null),
  });

  const actions = useGalleryActions({
    gallery,
    setGallery,
    galleryId,
    galleryNameInput,
    setGalleryNameInput,
    pathname,
    searchParams,
    role,
    filters,
    searchTerm,
    hasActiveFilter,
    filteredTotalCount: photoState.filteredTotalCount,
  });

  return {
    gallery,
    gallerySlug,
    hasFetchedGallery,
    status: photoState.status,
    selectedPhotoIds: photoState.selectedPhotoIds,
    selectionMode: photoState.selectionMode,
    hasActiveFilter,
    isEditingGalleryName: actions.isEditingGalleryName,
    galleryNameInput,
    setGalleryNameInput,
    isSavingGalleryName: actions.isSavingGalleryName,
    isDownloadingAll: actions.isDownloadingAll,
    downloadProgressLabel: actions.downloadProgressLabel,
    sortOrder,
    searchTerm,
    filters,
    isAdmin,
    role,
    chrome: galleryChrome({
      role,
      mode: gallery?.mode,
      downloadsEnabled: gallery?.downloadsEnabled,
      watermarkEnabled: gallery?.watermarkEnabled,
    }),
    watermarkText: galleryChrome({
      role,
      watermarkEnabled: gallery?.watermarkEnabled,
    }).showWatermark
      ? galleryWatermarkLabel(gallery?.watermarkText, gallery?.name)
      : '',
    filteredPhotos: photoState.filteredPhotos,
    filteredTotalCount: photoState.filteredTotalCount,
    selectedPhotoIndex: photoState.selectedPhotoIndex,
    photoIdFromUrl,
    galleryScrollY,
    loadMoreRef: photoState.loadMoreRef,
    isGalleryLoading: galleryViewIsLoading(
      gallerySlug,
      Boolean(shareRoute),
      hasFetchedGallery,
      gallery,
    ),
    isPhotosLoading: photoState.isPhotosLoading,
    loadPhotos: photoState.loadPhotos,
    loadMorePhotos: photoState.loadMorePhotos,
    setPhotoInUrl,
    handlePhotoSelectClick: photoState.handlePhotoSelectClick,
    handlePhotoImageClick: (photoId: string) => {
      if (photoState.selectionMode) {
        photoState.togglePhotoSelected(photoId);
        return;
      }
      setPhotoInUrl(photoId);
    },
    handleToggleSelectionMode: photoState.handleToggleSelectionMode,
    handleDeleteSelected: photoState.handleDeleteSelected,
    confirmDeleteSelected: photoState.confirmDeleteSelected,
    deleteSelectedOpen: photoState.deleteSelectedOpen,
    setDeleteSelectedOpen: photoState.setDeleteSelectedOpen,
    handlePhotoRateOptimistic: photoState.handlePhotoRateOptimistic,
    handlePhotoRateConfirmed: photoState.handlePhotoRateConfirmed,
    handlePhotoColorOptimistic: photoState.handlePhotoColorOptimistic,
    handlePhotoColorConfirmed: photoState.handlePhotoColorConfirmed,
    handlePhotoDeleted: photoState.handlePhotoDeleted,
    handleSaveGalleryName: actions.handleSaveGalleryName,
    setSortOrder: actions.setSortOrder,
    setFilters: actions.setFilters,
    handleCopySelectionString: actions.handleCopySelectionString,
    handleDownloadAll: actions.handleDownloadAll,
    setIsEditingGalleryName: actions.setIsEditingGalleryName,
  };
}
