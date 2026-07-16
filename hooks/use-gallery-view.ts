'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useDeferredValue } from 'react';
import { useSearchParams, usePathname, useRouter } from 'next/navigation';
import { useTransitionRouter } from 'next-view-transitions';
import { useIntersection } from '@mantine/hooks';
import { usePhotoStore } from '@/lib/store';
import { to } from '@/lib/utils';
import { toast } from 'sonner';
import { getGalleryBySlugAction, updateGalleryNameAction } from '@/actions/galleries';
import { listPhotosPaginatedAction, deletePhotoAction, listGalleryDownloadUrlsAction } from '@/actions/photos';
import { getNextOptimisticRatingState } from '@/lib/rating';
import { downloadFilesSequentially } from '@/lib/download';
import type { SortOrder } from '@/components/sort-popover';
import type { FilterState } from '@/components/filter-sheet';

const ITEMS_PER_PAGE = 12;

export type GalleryPhoto = {
  id: string;
  imageUrl: string;
  avgRating: number;
  userRating: number;
  totalRatings: number;
  color?: string;
  caption?: string;
  filename?: string;
};

export function useGalleryView(gallerySlug?: string, initialGallery?: { id?: string; _id?: string; name?: string } | null) {
  const router = useTransitionRouter();
  const softRouter = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [gallery, setGallery] = useState<{ id?: string; _id?: string; name?: string } | null | undefined>(initialGallery ?? undefined);
  const [hasFetchedGallery, setHasFetchedGallery] = useState(false);
  const [photos, setPhotos] = useState<GalleryPhoto[]>([]);
  const [status, setStatus] = useState<'LoadingFirstPage' | 'CanLoadMore' | 'LoadingMore' | 'Exhausted'>('LoadingFirstPage');
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<Set<string>>(new Set());
  const [isEditingGalleryName, setIsEditingGalleryName] = useState(false);
  const [galleryNameInput, setGalleryNameInput] = useState(initialGallery?.name ?? '');
  const [isSavingGalleryName, setIsSavingGalleryName] = useState(false);
  const [isDownloadingAll, setIsDownloadingAll] = useState(false);
  const isLoadingPhotosRef = useRef(false);
  const photosLengthRef = useRef(0);
  const photosRef = useRef(photos);
  const loadGenerationRef = useRef(0);

  const sortOrder = (searchParams.get('sort') as SortOrder) || 'newest';
  const searchTerm = searchParams.get('fileName') || '';
  const photoIdFromUrl = searchParams.get('photo');
  const ratingParam = searchParams.get('rating');
  const colorParam = searchParams.get('color');
  const deferredSearchTerm = useDeferredValue(searchTerm);
  const filters: FilterState = useMemo(
    () => ({
      minRating: ratingParam ? Number.parseInt(ratingParam, 10) : null,
      color: colorParam || null
    }),
    [ratingParam, colorParam]
  );

  const { isAdmin, fingerprint } = usePhotoStore();

  const fetchGallery = useCallback(async () => {
    if (!gallerySlug) {
      setHasFetchedGallery(true);
      return;
    }
    try {
      const g = await getGalleryBySlugAction(gallerySlug);
      setGallery(g);
      setGalleryNameInput(g?.name ?? '');
    } catch {
      setGallery(null);
    } finally {
      setHasFetchedGallery(true);
    }
  }, [gallerySlug]);

  const loadPhotos = useCallback(async (isFirstPage: boolean = false) => {
    const id = gallery?.id || gallery?._id;
    if (!id) return;
    if (!isFirstPage && isLoadingPhotosRef.current) return;

    isLoadingPhotosRef.current = true;
    const generation = isFirstPage ? ++loadGenerationRef.current : loadGenerationRef.current;

    setStatus((prev) => {
      if (!isFirstPage) return 'LoadingMore';
      if (prev === 'LoadingFirstPage') return 'LoadingFirstPage';
      return prev;
    });

    const offset = isFirstPage ? 0 : photosLengthRef.current;
    try {
      const { page, hasMore } = await listPhotosPaginatedAction({
        galleryId: id,
        clientFingerprint: fingerprint ?? undefined,
        limit: ITEMS_PER_PAGE,
        offset,
        sortOrder,
        minRating: filters.minRating ?? undefined,
        color: filters.color ?? undefined,
        searchTerm: searchTerm || undefined
      });

      if (generation !== loadGenerationRef.current) return;

      const mappedPhotos = page.map((p) => ({
        id: p.id,
        imageUrl: p.url ?? '',
        avgRating: p.avgRating,
        userRating: p.userRating,
        totalRatings: p.totalRatings,
        color: p.color ?? undefined,
        caption: p.caption ?? undefined,
        filename: p.filename ?? undefined
      }));

      if (isFirstPage) {
        setPhotos(mappedPhotos);
      } else {
        const prev = photosRef.current;
        const existingIds = new Set(prev.map((photo) => photo.id));
        const unique = mappedPhotos.filter((photo) => !existingIds.has(photo.id));
        setPhotos([...prev, ...unique]);
      }
      setStatus(hasMore ? 'CanLoadMore' : 'Exhausted');
    } finally {
      if (generation === loadGenerationRef.current) {
        isLoadingPhotosRef.current = false;
      }
    }
  }, [gallery?.id, gallery?._id, fingerprint, sortOrder, filters.minRating, filters.color, searchTerm]);

  useEffect(() => {
    photosRef.current = photos;
    photosLengthRef.current = photos.length;
  }, [photos]);

  useEffect(() => {
    fetchGallery();
  }, [fetchGallery]);

  useEffect(() => {
    loadPhotos(true);
  }, [loadPhotos]);

  const setPhotoInUrl = useCallback(
    (photoId: string | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (photoId) {
        params.set('photo', photoId);
      } else {
        params.delete('photo');
      }
      const qs = params.toString();
      softRouter.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [searchParams, pathname, softRouter]
  );

  const loadMorePhotos = useCallback(() => {
    if (status === 'CanLoadMore') {
      void loadPhotos(false);
    }
  }, [status, loadPhotos]);

  const handlePhotoSelectClick = (e: React.SyntheticEvent, photoId: string) => {
    e.preventDefault();
    const newSelected = new Set(selectedPhotoIds);
    if (newSelected.has(photoId)) {
      newSelected.delete(photoId);
    } else {
      newSelected.add(photoId);
    }
    setSelectedPhotoIds(newSelected);
  };

  const handleDeleteSelected = async () => {
    if (selectedPhotoIds.size === 0) return;
    if (confirm(`Are you sure you want to delete ${selectedPhotoIds.size} selected photos?`)) {
      const ids = Array.from(selectedPhotoIds);
      setPhotos((prev) => prev.filter((photo) => !selectedPhotoIds.has(photo.id)));
      setSelectedPhotoIds(new Set());
      const { error } = await to(Promise.all(ids.map((id) => deletePhotoAction(id))));
      if (error) {
        toast.error('Could not delete photos');
        loadPhotos(true);
        return;
      }
      toast.success(`Deleted ${ids.length} photos`);
    }
  };

  const handlePhotoRateOptimistic = useCallback((photoId: string, newRating: number) => {
    setPhotos((prev) =>
      prev.map((photo) => {
        if (photo.id !== photoId) return photo;
        const next = getNextOptimisticRatingState(
          {
            avgRating: photo.avgRating,
            totalRatings: photo.totalRatings,
            userRating: photo.userRating,
          },
          newRating
        );
        return { ...photo, ...next };
      })
    );
  }, []);

  const handlePhotoRateConfirmed = useCallback(
    (photoId: string, result: { avgRating: number; totalRatings: number; userRating: number }) => {
      setPhotos((prev) => prev.map((photo) => (photo.id === photoId ? { ...photo, ...result } : photo)));
    },
    []
  );

  const handlePhotoColorOptimistic = useCallback((photoId: string, newColor: string | undefined) => {
    setPhotos((prev) => prev.map((photo) => (photo.id === photoId ? { ...photo, color: newColor } : photo)));
  }, []);

  const handlePhotoColorConfirmed = useCallback((photoId: string, result: { color?: string } | null) => {
    if (!result) return;
    setPhotos((prev) => prev.map((photo) => (photo.id === photoId ? { ...photo, color: result.color } : photo)));
  }, []);

  const handlePhotoDeleted = useCallback((photoId: string) => {
    setPhotos((prev) => prev.filter((photo) => photo.id !== photoId));
    setSelectedPhotoIds((prev) => {
      if (!prev.has(photoId)) return prev;
      const next = new Set(prev);
      next.delete(photoId);
      return next;
    });
  }, []);

  const handleSaveGalleryName = async () => {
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
    const { error } = await to(updateGalleryNameAction(id, nextName));
    setIsSavingGalleryName(false);

    if (error) {
      if (gallery) {
        setGallery({ ...gallery, name: previousName });
      }
      setGalleryNameInput(previousName ?? '');
      toast.error('Could not save gallery name');
      return;
    }

    toast.success('Gallery name updated');
  };

  const setSortOrder = (newOrder: SortOrder) => {
    const params = new URLSearchParams(searchParams.toString());
    if (newOrder === 'newest') {
      params.delete('sort');
    } else {
      params.set('sort', newOrder);
    }
    router.push(`${pathname}?${params.toString()}`, { scroll: false });
  };

  const setFilters = (newFilters: FilterState) => {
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
    router.push(`${pathname}?${params.toString()}`, { scroll: false });
  };

  const { ref: loadMoreRef, entry } = useIntersection({
    threshold: 0.1,
  });

  useEffect(() => {
    if (entry?.isIntersecting && status === 'CanLoadMore') {
      loadPhotos();
    }
  }, [entry?.isIntersecting, status, loadPhotos]);

  const filteredPhotos = useMemo(() => {
    if (!deferredSearchTerm) return photos;

    const lowerSearch = deferredSearchTerm.toLowerCase();
    return photos.filter(p =>
      p.filename?.toLowerCase().includes(lowerSearch) ||
      p.caption?.toLowerCase().includes(lowerSearch)
    );
  }, [photos, deferredSearchTerm]);

  const selectedPhotoIndex = useMemo(() => {
    if (!photoIdFromUrl) return null;
    const index = filteredPhotos.findIndex((photo) => photo.id === photoIdFromUrl);
    return index === -1 ? null : index;
  }, [photoIdFromUrl, filteredPhotos]);

  useEffect(() => {
    if (!photoIdFromUrl || status === 'LoadingFirstPage') return;
    const found = filteredPhotos.some((photo) => photo.id === photoIdFromUrl);
    if (found) return;
    if (status === 'CanLoadMore') {
      loadPhotos();
    } else if (status === 'Exhausted') {
      setPhotoInUrl(null);
    }
  }, [photoIdFromUrl, filteredPhotos, status, loadPhotos, setPhotoInUrl]);

  const selectedFilenamesCsv = useMemo(() => {
    return filteredPhotos
      .flatMap((photo) =>
        selectedPhotoIds.has(photo.id) && photo.filename ? [photo.filename] : []
      )
      .join(',');
  }, [filteredPhotos, selectedPhotoIds]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'a') return;

      const target = event.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLElement && target.isContentEditable)
      ) {
        return;
      }

      event.preventDefault();
      setSelectedPhotoIds(new Set(filteredPhotos.map((photo) => photo.id)));
    };

    globalThis.addEventListener('keydown', handleKeyDown);
    return () => {
      globalThis.removeEventListener('keydown', handleKeyDown);
    };
  }, [filteredPhotos]);

  const handleCopySelectionForLightroom = async () => {
    if (!selectedFilenamesCsv) return;
    if (!navigator.clipboard) {
      toast.error('Clipboard is not available');
      return;
    }
    const { error } = await to(navigator.clipboard.writeText(selectedFilenamesCsv));
    if (error) {
      toast.error('Could not copy selected filenames');
      return;
    }
    toast.success('Selected filenames copied');
  };

  const handleDownloadAll = async () => {
    const galleryId = gallery?.id || gallery?._id;
    if (!galleryId || isDownloadingAll) return;

    setIsDownloadingAll(true);
    try {
      const { data, error } = await to(
        listGalleryDownloadUrlsAction({
          galleryId,
          minRating: filters.minRating ?? undefined,
          color: filters.color ?? undefined,
          searchTerm: searchTerm || undefined,
        })
      );

      if (error || !data) return;

      if (data.length === 0) {
        toast.error('No photos to download');
        return;
      }

      toast.success(`Downloading ${data.length} photo${data.length === 1 ? '' : 's'}`);
      await downloadFilesSequentially(data);
    } finally {
      setIsDownloadingAll(false);
    }
  };

  return {
    gallery,
    gallerySlug,
    hasFetchedGallery,
    status,
    selectedPhotoIds,
    isEditingGalleryName,
    galleryNameInput,
    setGalleryNameInput,
    isSavingGalleryName,
    isDownloadingAll,
    sortOrder,
    searchTerm,
    filters,
    isAdmin,
    filteredPhotos,
    selectedPhotoIndex,
    photoIdFromUrl,
    selectedFilenamesCsv,
    loadMoreRef,
    isGalleryLoading: Boolean(gallerySlug) && !hasFetchedGallery && gallery === undefined,
    isPhotosLoading: status === 'LoadingFirstPage',
    loadPhotos,
    loadMorePhotos,
    setPhotoInUrl,
    handlePhotoSelectClick,
    handlePhotoImageClick: (photoId: string) => setPhotoInUrl(photoId),
    handleDeleteSelected,
    handlePhotoRateOptimistic,
    handlePhotoRateConfirmed,
    handlePhotoColorOptimistic,
    handlePhotoColorConfirmed,
    handlePhotoDeleted,
    handleSaveGalleryName,
    setSortOrder,
    setFilters,
    handleCopySelectionForLightroom,
    handleDownloadAll,
    setIsEditingGalleryName,
  };
}
