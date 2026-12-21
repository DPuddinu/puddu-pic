'use client';

import { useEffect, useEffectEvent, useRef, useState, useDeferredValue } from 'react';
import { useSearchParams, usePathname } from 'next/navigation';
import { useTransitionRouter } from 'next-view-transitions';
import { useIntersection } from '@mantine/hooks';
import {
  useClientSession,
  type PendingGallery,
} from '@/shared/components/providers/client-session';
import { getErrorMessage, to } from '@/shared/lib/utils';
import { toast } from 'sonner';
import {
  getGalleryBySlugAction,
  updateGalleryNameAction,
} from '@/features/admin/actions/galleries';
import { getShareGalleryAction } from '@/features/gallery/actions/get-share-gallery';
import {
  listPhotosPaginatedAction,
  listFilteredPhotoFilenamesAction,
  deletePhotoAction,
} from '@/features/admin/actions/photos';
import { getNextOptimisticRatingState } from '@/features/gallery/lib/rating';
import { downloadGallery } from '@/features/gallery/lib/download';
import {
  appendUniquePhotos,
  mapGalleryPhotoDto,
  mergeFirstPagePhotos,
  photosToLoadAfterDelete,
  type GalleryPhoto,
} from '@/features/gallery/lib/gallery-photos';
import type { SortOrder } from '@/features/gallery/components/sort-popover';
import type { FilterState } from '@/features/gallery/components/filter-sheet';
import {
  galleryChrome,
  galleryRoleFromPath,
  gallerySelectionHotkey,
  galleryWatermarkLabel,
  hasActiveGalleryFilter,
  joinFilenamesCsv,
  parseShareGalleryPath,
  type GalleryViewRole,
} from '@/features/gallery/lib/gallery-selection';

export type { GalleryPhoto };

const ITEMS_PER_PAGE = 12;

type GallerySeed =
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

function resolveSeedGallery(
  gallerySlug: string | undefined,
  initialGallery: GallerySeed,
  pendingGallery: PendingGallery | null,
) {
  if (initialGallery !== undefined) return initialGallery;
  if (!gallerySlug) return undefined;
  if (pendingGallery?.slug !== gallerySlug) return undefined;
  return { id: pendingGallery.id, _id: pendingGallery.id, name: pendingGallery.name };
}

function seededGalleryView(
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

function readGalleryQuery(searchParams: { get(name: string): string | null }) {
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

function visibleGalleryPhotos(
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

function galleryViewIsLoading(
  gallerySlug: string | undefined,
  sharePath: boolean,
  hasFetchedGallery: boolean,
  gallery: GallerySeed,
) {
  if (sharePath) return !hasFetchedGallery;
  return Boolean(gallerySlug) && !hasFetchedGallery && gallery === undefined;
}

export function useGalleryView(
  gallerySlug?: string,
  initialGallery?: { id?: string; _id?: string; name?: string } | null,
) {
  const { isAdmin, fingerprint, pendingGallery } = useClientSession();
  const transitionRouter = useTransitionRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const galleryScrollYRef = useRef(0);
  const shareRoute = parseShareGalleryPath(pathname);
  const shareKind = shareRoute?.kind;
  const shareToken = shareRoute?.token;
  const role: GalleryViewRole = galleryRoleFromPath(pathname) ?? 'photographer';

  const seededGallery = seededGalleryView(gallerySlug, initialGallery, pendingGallery);
  const [gallery, setGallery] = useState<GallerySeed>(seededGallery.gallery);
  const [galleryLoadState, setGalleryLoadState] = useState<'idle' | 'loading' | 'done'>(
    shareRoute ? 'loading' : seededGallery.galleryLoadState,
  );
  const [photos, setPhotos] = useState<GalleryPhoto[]>([]);
  const [status, setStatus] = useState<
    'LoadingFirstPage' | 'CanLoadMore' | 'LoadingMore' | 'Exhausted'
  >('LoadingFirstPage');
  const [filteredTotalCount, setFilteredTotalCount] = useState(0);
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<Set<string>>(new Set());
  const [selectionMode, setSelectionMode] = useState(false);
  const [deleteSelectedOpen, setDeleteSelectedOpen] = useState(false);
  const [isEditingGalleryName, setIsEditingGalleryName] = useState(false);
  const [galleryNameInput, setGalleryNameInput] = useState(seededGallery.galleryNameInput);
  const [isSavingGalleryName, setIsSavingGalleryName] = useState(false);
  const [isDownloadingAll, setIsDownloadingAll] = useState(false);
  const [downloadProgressLabel, setDownloadProgressLabel] = useState<string | null>(null);
  const isLoadingPhotosRef = useRef(false);
  const photosLengthRef = useRef(0);
  const photosRef = useRef(photos);
  const filteredPhotosRef = useRef<GalleryPhoto[]>([]);
  const loadGenerationRef = useRef(0);
  const galleryLoadKey = shareKind && shareToken ? `${shareKind}:${shareToken}` : gallerySlug;
  const [prevGalleryLoadKey, setPrevGalleryLoadKey] = useState(galleryLoadKey);

  if (prevGalleryLoadKey !== galleryLoadKey) {
    const nextSeed = seededGalleryView(gallerySlug, initialGallery, pendingGallery);
    setPrevGalleryLoadKey(galleryLoadKey);
    setGallery(nextSeed.gallery);
    setGalleryNameInput(nextSeed.galleryNameInput);
    setGalleryLoadState(shareRoute ? 'loading' : nextSeed.galleryLoadState);
    setPhotos([]);
    setFilteredTotalCount(0);
    setStatus('LoadingFirstPage');
    setSelectedPhotoIds(new Set());
    setSelectionMode(false);
  }

  const query = readGalleryQuery(searchParams);
  const sortOrder = query.sortOrder;
  const searchTerm = query.searchTerm;
  const photoIdFromUrl = query.photoIdFromUrl;
  const filters = role === 'photographer' ? query.filters : { minRating: null, color: null };
  const deferredSearchTerm = useDeferredValue(searchTerm);

  const galleryId = gallery?.id || gallery?._id;
  const hasFetchedGallery = galleryLoadState === 'done';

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

  useEffect(() => {
    photosRef.current = photos;
    photosLengthRef.current = photos.length;
  }, [photos]);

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

  const onLoadFirstPage = useEffectEvent(() => {
    void loadPhotos(true);
  });

  const onLoadMorePage = useEffectEvent(() => {
    void loadPhotos(false);
  });

  const onClearPhotoFromUrl = useEffectEvent(() => {
    setPhotoInUrl(null);
  });

  // react-doctor-disable-next-line react-hooks-js/set-state-in-effect
  useEffect(() => {
    onLoadFirstPage();
  }, [galleryId, fingerprint, sortOrder, filters.minRating, filters.color, searchTerm]);

  function setPhotoInUrl(photoId: string | null) {
    if (photoId && !searchParams.get('photo')) {
      galleryScrollYRef.current = window.scrollY;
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

  function loadMorePhotos() {
    if (status === 'CanLoadMore') {
      void loadPhotos(false);
    }
  }

  function togglePhotoSelected(photoId: string) {
    setSelectedPhotoIds((prev) => {
      const next = new Set(prev);
      if (next.has(photoId)) {
        next.delete(photoId);
      } else {
        next.add(photoId);
      }
      return next;
    });
  }

  function handlePhotoSelectClick(e: React.SyntheticEvent, photoId: string) {
    e.preventDefault();
    togglePhotoSelected(photoId);
  }

  function handleToggleSelectionMode() {
    if (selectionMode) {
      setSelectionMode(false);
      setSelectedPhotoIds(new Set());
      return;
    }
    setSelectionMode(true);
  }

  async function handleDeleteSelected() {
    if (selectedPhotoIds.size === 0) return;
    setDeleteSelectedOpen(true);
  }

  async function confirmDeleteSelected() {
    const ids = Array.from(selectedPhotoIds);
    const removedIds = new Set(selectedPhotoIds);
    setDeleteSelectedOpen(false);
    applyPhotosRemoval(removedIds);
    setFilteredTotalCount((prev) => Math.max(0, prev - ids.length));
    setSelectedPhotoIds(new Set());
    backfillPhotosAfterDelete(ids.length);
    const { error } = await to(Promise.all(ids.map((id) => deletePhotoAction(id))));
    if (error) {
      toast.error('Could not delete photos');
      void loadPhotos(true);
      return;
    }
    toast.success(`Deleted ${ids.length} photos`);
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
    setSelectedPhotoIds((prev) => {
      if (!prev.has(photoId)) return prev;
      const next = new Set(prev);
      next.delete(photoId);
      return next;
    });
    backfillPhotosAfterDelete(1);
  }

  async function handleSaveGalleryName() {
    const id = gallery?.id || gallery?._id;
    const nextName = galleryNameInput.trim();
    if (!id || !nextName) return;
    const previousName = gallery?.name;
    if (nextName === previousName) {
      setIsEditingGalleryName(false);
      return;
    }

    if (gallery) {
      setGallery({ ...gallery, name: nextName });
    }
    setIsEditingGalleryName(false);
    setIsSavingGalleryName(true);
    const outcome = await to(updateGalleryNameAction(id, nextName)).finally(() => {
      setIsSavingGalleryName(false);
    });

    if (outcome.error) {
      if (gallery) {
        setGallery({ ...gallery, name: previousName });
      }
      setGalleryNameInput(previousName ?? '');
      toast.error('Could not save gallery name');
      return;
    }

    toast.success('Gallery name updated');
  }

  function setSortOrder(newOrder: SortOrder) {
    const params = new URLSearchParams(searchParams.toString());
    if (newOrder === 'newest') {
      params.delete('sort');
    } else {
      params.set('sort', newOrder);
    }
    transitionRouter.push(`${pathname}?${params.toString()}`, { scroll: false });
  }

  function setFilters(newFilters: FilterState) {
    const params = new URLSearchParams(searchParams.toString());
    if (newFilters.minRating) {
      params.set('rating', newFilters.minRating.toString());
    } else {
      params.delete('rating');
    }
    if (newFilters.color) {
      params.set('color', newFilters.color);
    } else {
      params.delete('color');
    }
    transitionRouter.push(`${pathname}?${params.toString()}`, { scroll: false });
  }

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
  const hasActiveFilter = hasActiveGalleryFilter(filters);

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
      onClearPhotoFromUrl();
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

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (role !== 'photographer') return;
      const hotkey = gallerySelectionHotkey(event);
      if (!hotkey) return;

      event.preventDefault();
      if (hotkey === 'select-all') {
        setSelectionMode(true);
        setSelectedPhotoIds(new Set(filteredPhotosRef.current.map((photo) => photo.id)));
        return;
      }
      setSelectedPhotoIds(new Set());
    };

    globalThis.addEventListener('keydown', handleKeyDown);
    return () => {
      globalThis.removeEventListener('keydown', handleKeyDown);
    };
  }, [role]);

  async function handleCopySelectionString() {
    if (role !== 'photographer' || !galleryId || !hasActiveFilter) return;
    if (!navigator.clipboard) {
      toast.error('Clipboard is not available');
      return;
    }
    try {
      const filenames = await listFilteredPhotoFilenamesAction({
        galleryId,
        minRating: filters.minRating ?? undefined,
        color: filters.color ?? undefined,
        searchTerm: searchTerm || undefined,
      });
      const csv = joinFilenamesCsv(filenames);
      if (!csv) {
        toast.error('No filenames to copy');
        return;
      }
      await navigator.clipboard.writeText(csv);
      toast.success('Selection string copied');
    } catch {
      toast.error('Could not copy selection string');
    }
  }

  async function handleDownloadAll() {
    if (!galleryId || isDownloadingAll) return;
    if (
      !galleryChrome({
        role,
        mode: gallery?.mode,
        downloadsEnabled: gallery?.downloadsEnabled,
      }).canDownload
    ) {
      return;
    }

    if (filteredTotalCount === 0) {
      toast.error('No photos to download');
      return;
    }

    setIsDownloadingAll(true);
    setDownloadProgressLabel('Starting download…');
    await downloadGallery({
      galleryId,
      photoCount: filteredTotalCount,
      minRating: filters.minRating ?? undefined,
      color: filters.color ?? undefined,
      searchTerm: searchTerm || undefined,
      onProgress: (progress) => {
        setDownloadProgressLabel(progress.label);
      },
    })
      .then((result) => {
        if (result.mode === 'native') {
          toast.success(
            `Download started (${filteredTotalCount} photo${filteredTotalCount === 1 ? '' : 's'})`,
          );
        } else if (result.mode === 'client-zip') {
          toast.success(
            `Downloaded ${filteredTotalCount} photo${filteredTotalCount === 1 ? '' : 's'} as ZIP`,
          );
        } else {
          toast.success(
            `Download started (${filteredTotalCount} photo${filteredTotalCount === 1 ? '' : 's'})`,
          );
        }
      })
      .catch((error: unknown) => {
        toast.error(getErrorMessage(error, 'Download failed'));
      })
      .finally(() => {
        setIsDownloadingAll(false);
        setDownloadProgressLabel(null);
      });
  }

  return {
    gallery,
    gallerySlug,
    hasFetchedGallery,
    status,
    selectedPhotoIds,
    selectionMode,
    hasActiveFilter,
    isEditingGalleryName,
    galleryNameInput,
    setGalleryNameInput,
    isSavingGalleryName,
    isDownloadingAll,
    downloadProgressLabel,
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
    filteredPhotos,
    filteredTotalCount,
    selectedPhotoIndex,
    photoIdFromUrl,
    galleryScrollY: galleryScrollYRef.current,
    loadMoreRef,
    isGalleryLoading: galleryViewIsLoading(
      gallerySlug,
      Boolean(shareRoute),
      hasFetchedGallery,
      gallery,
    ),
    isPhotosLoading:
      status === 'LoadingFirstPage' ||
      (photos.length === 0 && filteredTotalCount > 0 && status === 'LoadingMore'),
    loadPhotos,
    loadMorePhotos,
    setPhotoInUrl,
    handlePhotoSelectClick,
    handlePhotoImageClick: (photoId: string) => {
      if (selectionMode) {
        togglePhotoSelected(photoId);
        return;
      }
      setPhotoInUrl(photoId);
    },
    handleToggleSelectionMode,
    handleDeleteSelected,
    confirmDeleteSelected,
    deleteSelectedOpen,
    setDeleteSelectedOpen,
    handlePhotoRateOptimistic,
    handlePhotoRateConfirmed,
    handlePhotoColorOptimistic,
    handlePhotoColorConfirmed,
    handlePhotoDeleted,
    handleSaveGalleryName,
    setSortOrder,
    setFilters,
    handleCopySelectionString,
    handleDownloadAll,
    setIsEditingGalleryName,
  };
}
