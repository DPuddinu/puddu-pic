'use client';

import { usePaginatedQuery, useQuery, useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { PhotoCard, PhotoCardSkeleton } from '@/components/photo-card';
import { usePhotoStore } from '@/lib/store';
import { useIntersection } from '@mantine/hooks';
import { useEffect, useMemo, useState, useDeferredValue } from 'react';
import { PhotoModal } from '@/components/photo-modal';
import { SortPopover, type SortOrder } from '@/components/sort-popover';
import { FilterSheet, type FilterState } from '@/components/filter-sheet';
import { useSearchParams, usePathname } from 'next/navigation';
import { Id } from '@/convex/_generated/dataModel';
import { UploadButton } from '@/components/upload-button';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Link, useTransitionRouter } from 'next-view-transitions';
import { to } from '@/lib/utils';
import { toast } from 'sonner';

const ITEMS_PER_PAGE = 12;

interface GalleryViewProps {
  readonly gallerySlug?: string;
  readonly initialGallery?: any;
}

export function GalleryView({ gallerySlug, initialGallery }: GalleryViewProps) {
  const router = useTransitionRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const galleryQuery = useQuery(api.galleries.getBySlug, gallerySlug ? { slug: gallerySlug } : 'skip');
  const gallery = galleryQuery ?? initialGallery;

  const [selectedPhotoIndex, setSelectedPhotoIndex] = useState<number | null>(null);
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<Set<Id<'photos'>>>(new Set());

  // Sync state with URL
  const sortOrder = (searchParams.get('sort') as SortOrder) || 'newest';
  const searchTerm = searchParams.get('fileName') || '';
  const deferredSearchTerm = useDeferredValue(searchTerm);
  const filters: FilterState = useMemo(
    () => ({
      minRating: searchParams.get('rating') ? Number.parseInt(searchParams.get('rating')!, 10) : null,
      color: searchParams.get('color') || null
    }),
    [searchParams]
  );

  const { isAdmin } = usePhotoStore();
  const deletePhoto = useMutation(api.photos.deletePhoto);

  const handlePhotoClick = (e: React.MouseEvent, index: number, photoId: Id<'photos'>) => {
    if ((e.metaKey || e.ctrlKey) && isAdmin) {
      e.preventDefault();
      const newSelected = new Set(selectedPhotoIds);
      if (newSelected.has(photoId)) {
        newSelected.delete(photoId);
      } else {
        newSelected.add(photoId);
      }
      setSelectedPhotoIds(newSelected);
    } else {
      setSelectedPhotoIndex(index);
    }
  };

  const handleDeleteSelected = async () => {
    if (selectedPhotoIds.size === 0) return;
    if (confirm(`Are you sure you want to delete ${selectedPhotoIds.size} selected photos?`)) {
      const ids = Array.from(selectedPhotoIds);
      const { error } = await to(Promise.all(ids.map((id) => deletePhoto({ photoId: id }))));
      if (!error) {
        toast.success(`Deleted ${ids.length} photos`);
        setSelectedPhotoIds(new Set());
      }
    }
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

  const fingerprint = usePhotoStore((state) => state.fingerprint);
  const { ref: loadMoreRef, entry } = useIntersection({
    threshold: 0.1,
  });

  const {
    results: convexPhotos,
    status,
    loadMore
  } = usePaginatedQuery(
    api.photos.listPaginated,
    gallery?._id
      ? {
          galleryId: gallery._id,
          clientFingerprint: fingerprint ?? undefined,
          sortOrder,
          minRating: filters.minRating ?? undefined,
          color: filters.color ?? undefined,
          searchTerm: searchTerm || undefined
        }
      : 'skip',
    { initialNumItems: ITEMS_PER_PAGE }
  );

  useEffect(() => {
    if (entry?.isIntersecting && status === 'CanLoadMore') {
      loadMore(ITEMS_PER_PAGE);
    }
  }, [entry?.isIntersecting, status, loadMore]);

  const photos = useMemo(() => {
    const mapped = convexPhotos.map((p) => ({
      id: p._id,
      imageUrl: p.url ?? '',
      avgRating: p.avgRating,
      userRating: p.userRating,
      totalRatings: p.totalRatings,
      color: p.color,
      caption: p.caption,
      filename: p.filename
    }));

    if (!deferredSearchTerm) return mapped;

    const lowerSearch = deferredSearchTerm.toLowerCase();
    return mapped.filter(p => 
      p.filename?.toLowerCase().includes(lowerSearch) ||
      p.caption?.toLowerCase().includes(lowerSearch)
    );
  }, [convexPhotos, deferredSearchTerm]);

  const isGalleryLoading = gallerySlug && gallery === undefined;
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

  if (gallery === null && !isGalleryLoading) {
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
            <div className='flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between'>
              <div className='flex flex-col gap-1'>
                <h2
                  className='text-2xl font-bold tracking-tight'
                  style={{ viewTransitionName: `gallery-name-${gallerySlug}` }}
                >
                  {gallery?.name}
                </h2>
                {selectedPhotoIds.size > 0 && (
                  <p className='text-xs text-muted-foreground'>
                    {selectedPhotoIds.size} photo{selectedPhotoIds.size > 1 ? 's' : ''} selected
                  </p>
                )}
              </div>
              <div className='flex items-center gap-2'>
                {selectedPhotoIds.size > 0 && isAdmin && (
                  <Button variant='destructive' size='sm' onClick={handleDeleteSelected}>
                    <Trash2 className='mr-2 size-4' />
                    Delete Selected
                  </Button>
                )}
                <UploadButton galleryId={gallery?._id} />
                <FilterSheet filters={filters} onFiltersChange={setFilters} />
                <SortPopover value={sortOrder} onChange={setSortOrder} />
              </div>
            </div>

            {isPhotosLoading ? (
              <div className='grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3'>
                {Array.from({ length: 6 }).map((_, i) => (
                  <PhotoCardSkeleton key={`photos-skeleton-${i}`} />
                ))}
              </div>
            ) : photos.length === 0 ? (
              <div className='flex flex-col items-center justify-center py-20 text-center'>
                <p className='text-muted-foreground'>
                  {searchTerm ? 'No photos match your search' : 'This gallery is empty'}
                </p>
              </div>
            ) : (
              <>
                <div className='grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3'>
                  {photos.map((photo, index) => (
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
                      isSelected={selectedPhotoIds.has(photo.id as Id<'photos'>)}
                      onClick={(e) => handlePhotoClick(e, index, photo.id as Id<'photos'>)}
                    />
                  ))}
                </div>

                <div ref={loadMoreRef} className='mt-8 flex justify-center py-4'>
                  {status === 'LoadingMore' && (
                    <div className='grid w-full grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3'>
                      {Array.from({ length: 3 }).map((_, i) => (
                        <PhotoCardSkeleton key={`loading-skeleton-${gallery?._id}-${i}`} />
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
        <PhotoModal photos={photos} initialIndex={selectedPhotoIndex} onClose={() => setSelectedPhotoIndex(null)} />
      )}
    </div>
  );
}
