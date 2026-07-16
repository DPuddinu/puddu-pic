'use client';

import { PhotoCard, PhotoCardSkeleton } from '@/components/photo-card';
import { usePhotoStore } from '@/lib/store';
import { useIntersection } from '@mantine/hooks';
import { useEffect, useMemo, useState, useDeferredValue, useCallback, useRef } from 'react';
import { PhotoModal } from '@/components/photo-modal';
import { SortPopover, type SortOrder } from '@/components/sort-popover';
import { FilterSheet, type FilterState } from '@/components/filter-sheet';
import { useSearchParams, usePathname } from 'next/navigation';
import { UploadButton } from '@/components/upload-button';
import { Copy, Download, Pencil, Save, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Link, useTransitionRouter } from 'next-view-transitions';
import { to } from '@/lib/utils';
import { toast } from 'sonner';
import { getGalleryBySlugAction, updateGalleryNameAction } from '@/actions/galleries';
import { listPhotosPaginatedAction, deletePhotoAction, listGalleryDownloadUrlsAction } from '@/actions/photos';
import { getNextOptimisticRatingState } from '@/lib/rating';
import { downloadFilesSequentially } from '@/lib/download';

const ITEMS_PER_PAGE = 12;

interface GalleryViewProps {
  readonly gallerySlug?: string;
  readonly initialGallery?: any;
}

export function GalleryView({ gallerySlug, initialGallery }: GalleryViewProps) {
  const router = useTransitionRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [gallery, setGallery] = useState<any>(initialGallery ?? undefined);
  const [hasFetchedGallery, setHasFetchedGallery] = useState(false);
  const [photos, setPhotos] = useState<any[]>([]);
  const [status, setStatus] = useState<'LoadingFirstPage' | 'CanLoadMore' | 'LoadingMore' | 'Exhausted'>('LoadingFirstPage');
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<Set<string>>(new Set());
  const [isEditingGalleryName, setIsEditingGalleryName] = useState(false);
  const [galleryNameInput, setGalleryNameInput] = useState(initialGallery?.name ?? '');
  const [isSavingGalleryName, setIsSavingGalleryName] = useState(false);
  const [isDownloadingAll, setIsDownloadingAll] = useState(false);
  const isLoadingPhotosRef = useRef(false);
  const photosLengthRef = useRef(0);
  const loadGenerationRef = useRef(0);

  // Sync state with URL
  const sortOrder = (searchParams.get('sort') as SortOrder) || 'newest';
  const searchTerm = searchParams.get('fileName') || '';
  const photoIdFromUrl = searchParams.get('photo');
  const deferredSearchTerm = useDeferredValue(searchTerm);
  const filters: FilterState = useMemo(
    () => ({
      minRating: searchParams.get('rating') ? Number.parseInt(searchParams.get('rating')!, 10) : null,
      color: searchParams.get('color') || null
    }),
    [searchParams]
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
        color: p.color,
        caption: p.caption,
        filename: p.filename
      }));

      setPhotos((prev) => {
        if (isFirstPage) {
          photosLengthRef.current = mappedPhotos.length;
          return mappedPhotos;
        }
        const existingIds = new Set(prev.map((photo) => photo.id));
        const unique = mappedPhotos.filter((photo) => !existingIds.has(photo.id));
        const next = [...prev, ...unique];
        photosLengthRef.current = next.length;
        return next;
      });
      setStatus(hasMore ? 'CanLoadMore' : 'Exhausted');
    } finally {
      if (generation === loadGenerationRef.current) {
        isLoadingPhotosRef.current = false;
      }
    }
  }, [gallery?.id, fingerprint, sortOrder, filters, searchTerm]);

  useEffect(() => {
    fetchGallery();
  }, [fetchGallery]);

  useEffect(() => {
    loadPhotos(true);
  }, [gallery?.id, gallery?._id, sortOrder, filters.minRating, filters.color, searchTerm]);

  const handlePhotoSelectClick = (e: React.MouseEvent, photoId: string) => {
    e.preventDefault();
    const newSelected = new Set(selectedPhotoIds);
    if (newSelected.has(photoId)) {
      newSelected.delete(photoId);
    } else {
      newSelected.add(photoId);
    }
    setSelectedPhotoIds(newSelected);
  };

  const handlePhotoImageClick = (photoId: string) => {
    setPhotoInUrl(photoId);
  };

  const handleDeleteSelected = async () => {
    if (selectedPhotoIds.size === 0) return;
    if (confirm(`Are you sure you want to delete ${selectedPhotoIds.size} selected photos?`)) {
      const ids = Array.from(selectedPhotoIds);
      setPhotos((prev) => {
        const next = prev.filter((photo) => !selectedPhotoIds.has(photo.id));
        photosLengthRef.current = next.length;
        return next;
      });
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
    setPhotos((prev) => {
      const next = prev.filter((photo) => photo.id !== photoId);
      photosLengthRef.current = next.length;
      return next;
    });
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

  const setPhotoInUrl = useCallback(
    (photoId: string | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (photoId) {
        params.set('photo', photoId);
      } else {
        params.delete('photo');
      }
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [searchParams, pathname, router]
  );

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

  // Keep loading pages until the shared/refreshed photo is found or there's nothing left to load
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
    const filenames = filteredPhotos
      .filter((photo) => selectedPhotoIds.has(photo.id))
      .map((photo) => photo.filename)
      .filter((filename): filename is string => Boolean(filename));
    return filenames.join(',');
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

  const isGalleryLoading = Boolean(gallerySlug) && !hasFetchedGallery && gallery === undefined;
  const isPhotosLoading = status === 'LoadingFirstPage';

  if (!gallerySlug && !isGalleryLoading) {
    return (
      <div className='flex flex-col items-center justify-center py-20 text-center'>
        <p className='text-muted-foreground text-lg'>Select a gallery to view photos.</p>
        <Link href='/galleries' className='mt-4 text-primary hover:underline'>
          View all galleries
        </Link>
      </div>
    );
  }

  if (hasFetchedGallery && gallery === null) {
    return (
      <div className='flex flex-col items-center justify-center py-20 text-center'>
        <p className='text-muted-foreground text-lg'>Gallery not found.</p>
        <Link href='/' className='mt-4 text-primary hover:underline'>
          Go back to galleries
        </Link>
      </div>
    );
  }

  if (isGalleryLoading) {
    return (
      <div className='flex-1 bg-zinc-50 dark:bg-black'>
        <main className='container mx-auto py-8 px-4'>
          <div className='flex flex-col gap-8'>
            <section className='space-y-4'>
              <div className='h-8 w-48 animate-pulse rounded bg-muted' />
              <div className='grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3'>
                {Array.from({ length: 6 }).map((_, i) => (
                  <PhotoCardSkeleton key={`skeleton-${gallerySlug}-${i}`} />
                ))}
              </div>
            </section>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className='flex-1 bg-zinc-50 dark:bg-black'>
      <main className='container mx-auto py-8 px-4'>
        <div className='flex flex-col gap-8'>
          <section className='space-y-4'>
            <div className='flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center sm:justify-between'>
              <div className='flex flex-col gap-1'>
                <div className='flex items-center gap-2'>
                  {isEditingGalleryName ? (
                    <input
                      value={galleryNameInput}
                      onChange={(e) => setGalleryNameInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          void handleSaveGalleryName();
                        }
                        if (e.key === 'Escape') {
                          setIsEditingGalleryName(false);
                          setGalleryNameInput(gallery?.name ?? '');
                        }
                      }}
                      className='h-9 rounded-md border bg-background px-3 text-2xl font-bold tracking-tight'
                      disabled={isSavingGalleryName}
                      autoFocus
                    />
                  ) : (
                    <h2 className='text-2xl font-bold tracking-tight'>{gallery?.name}</h2>
                  )}
                  {isAdmin && (
                    <Button
                      type='button'
                      variant='ghost'
                      size='icon'
                      onClick={() => {
                        if (isEditingGalleryName) {
                          void handleSaveGalleryName();
                          return;
                        }
                        setGalleryNameInput(gallery?.name ?? '');
                        setIsEditingGalleryName(true);
                      }}
                      disabled={isSavingGalleryName}
                      aria-label={isEditingGalleryName ? 'Save gallery name' : 'Edit gallery name'}
                    >
                      {isEditingGalleryName ? <Save className='size-4' /> : <Pencil className='size-4' />}
                    </Button>
                  )}
                </div>
                {selectedPhotoIds.size > 0 && (
                  <p className='text-xs text-muted-foreground'>
                    {selectedPhotoIds.size} photo{selectedPhotoIds.size > 1 ? 's' : ''} selected
                  </p>
                )}
              </div>
              <div className='flex min-w-0 flex-wrap items-center gap-2'>
                {selectedPhotoIds.size > 0 && (
                  <>
                    <Button variant='secondary' size='sm' className='h-9' onClick={handleCopySelectionForLightroom}>
                      <Copy className='mr-2 size-4' />
                      <span className='hidden sm:inline'>Copy Lightroom String</span>
                      <span className='sm:hidden'>Copy</span>
                    </Button>
                    <input
                      readOnly
                      value={selectedFilenamesCsv}
                      className='h-9 w-full min-w-0 max-w-72 rounded-md border bg-background px-3 text-xs sm:w-72'
                      aria-label='Selected filenames for Lightroom'
                    />
                  </>
                )}
                {selectedPhotoIds.size > 0 && isAdmin && (
                  <Button variant='destructive' size='sm' className='h-9' onClick={handleDeleteSelected}>
                    <Trash2 className='mr-2 size-4' />
                    <span className='hidden sm:inline'>Delete Selected</span>
                    <span className='sm:hidden'>Delete</span>
                  </Button>
                )}
                {isAdmin && (
                  <UploadButton
                    galleryId={gallery?.id || gallery?._id}
                    onUploadComplete={() => loadPhotos(true)}
                  />
                )}
                <Button
                  type='button'
                  variant='outline'
                  size='sm'
                  className='h-9 gap-2 px-3'
                  onClick={handleDownloadAll}
                  disabled={isDownloadingAll || isPhotosLoading || filteredPhotos.length === 0}
                >
                  <Download className='size-4' />
                  <span>{isDownloadingAll ? 'Preparing…' : 'Download'}</span>
                </Button>
                <FilterSheet filters={filters} onFiltersChange={setFilters} />
                <SortPopover value={sortOrder} onChange={setSortOrder} />
              </div>
            </div>

            {isPhotosLoading ? (
              <div className='grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3'>
                {Array.from({ length: 6 }).map((_, i) => (
                  <PhotoCardSkeleton key={`photos-skeleton-${String(i)}`} />
                ))}
              </div>
            ) : null}

            {!isPhotosLoading && filteredPhotos.length === 0 && (
              <div className='flex flex-col items-center justify-center py-20 text-center'>
                <p className='text-muted-foreground'>
                  {searchTerm ? 'No photos match your search' : 'This gallery is empty'}
                </p>
              </div>
            )}

            {!isPhotosLoading && filteredPhotos.length > 0 && (
              <>
                <div className='grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3'>
                  {filteredPhotos.map((photo) => (
                    <PhotoCard
                      key={photo.id}
                      id={photo.id}
                      imageUrl={photo.imageUrl}
                      avgRating={photo.avgRating}
                      userRating={photo.userRating}
                      totalRatings={photo.totalRatings}
                      color={photo.color}
                      caption={photo.caption}
                      filename={photo.filename}
                      isSelected={selectedPhotoIds.has(photo.id)}
                      onImageClick={() => handlePhotoImageClick(photo.id)}
                      onSelectClick={(e) => handlePhotoSelectClick(e, photo.id)}
                      onRateOptimistic={(newRating) => handlePhotoRateOptimistic(photo.id, newRating)}
                      onRateConfirmed={(result) => handlePhotoRateConfirmed(photo.id, result)}
                      onColorOptimistic={(newColor) => handlePhotoColorOptimistic(photo.id, newColor)}
                      onColorConfirmed={(result) => handlePhotoColorConfirmed(photo.id, result)}
                      onDeleted={handlePhotoDeleted}
                    />
                  ))}
                </div>

                <div ref={loadMoreRef} className='mt-8 flex justify-center py-4'>
                  {status === 'LoadingMore' && (
                    <div className='grid w-full grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3'>
                      {Array.from({ length: 3 }).map((_, i) => (
                        <PhotoCardSkeleton key={`loading-skeleton-${gallery?.id}-${i}`} />
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      </main>

      {selectedPhotoIndex !== null && (
        <PhotoModal
          photos={filteredPhotos}
          initialIndex={selectedPhotoIndex}
          onClose={() => setPhotoInUrl(null)}
          onIndexChange={(index) => setPhotoInUrl(filteredPhotos[index]?.id ?? null)}
          onPhotoRated={handlePhotoRateConfirmed}
        />
      )}
    </div>
  );
}
