'use client';

import { useState } from 'react';
import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, m } from 'motion/react';
import { PhotoCard, PhotoCardSkeleton } from '@/features/gallery/components/photo-card';
import type { GalleryViewRole } from '@/features/gallery/lib/gallery-selection';

interface GalleryPhoto {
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
}

interface GalleryPhotoGridProps {
  readonly photos: readonly GalleryPhoto[];
  readonly selectedPhotoIds: ReadonlySet<string>;
  readonly selectionMode: boolean;
  readonly status: 'LoadingFirstPage' | 'CanLoadMore' | 'LoadingMore' | 'Exhausted';
  readonly isPhotosLoading: boolean;
  readonly searchTerm: string;
  readonly emptyDetail?: string;
  readonly galleryId?: string;
  readonly loadMoreRef: (node: HTMLDivElement | null) => void;
  readonly onImageClick: (photoId: string) => void;
  readonly onSelectClick: (e: React.SyntheticEvent, photoId: string) => void;
  readonly onRateOptimistic: (photoId: string, newRating: number) => void;
  readonly onRateConfirmed: (
    photoId: string,
    result: { avgRating: number; totalRatings: number; userRating: number },
  ) => void;
  readonly onColorOptimistic: (photoId: string, newColor: string | undefined) => void;
  readonly onColorConfirmed: (photoId: string, result: { color?: string } | null) => void;
  readonly onDeleted: (photoId: string) => void;
  readonly galleryRole?: GalleryViewRole;
  readonly mode?: string | null;
  readonly downloadsEnabled?: number | boolean | null;
  readonly watermarkEnabled?: number | boolean | null;
  readonly watermarkText?: string;
}

const photoMotion = {
  initial: { opacity: 0, y: 24 },
  animate: { opacity: 1, scale: 1, y: 0 },
  exit: { opacity: 0, scale: 0.92 },
  transition: {
    opacity: { duration: 0.35 },
    y: { duration: 0.45, ease: [0.23, 1, 0.32, 1] as const },
    scale: { type: 'spring' as const, bounce: 0.2, duration: 0.35 },
    layout: { type: 'spring' as const, bounce: 0.15, duration: 0.4 },
  },
};

const STAGGER_STEP = 0.04;
const STAGGER_LIMIT = 12;

const firstPageMotion = (index: number) => ({
  initial: { opacity: 0, y: 8 },
  animate: {
    ...photoMotion.animate,
    transition: {
      duration: 0.3,
      ease: [0.23, 1, 0.32, 1] as const,
      delay: Math.min(index, STAGGER_LIMIT) * STAGGER_STEP,
    },
  },
});

export function GalleryPhotoGrid({
  photos,
  selectedPhotoIds,
  selectionMode,
  status,
  isPhotosLoading,
  searchTerm,
  emptyDetail,
  galleryId,
  loadMoreRef,
  onImageClick,
  onSelectClick,
  onRateOptimistic,
  onRateConfirmed,
  onColorOptimistic,
  onColorConfirmed,
  onDeleted,
  galleryRole = 'photographer',
  mode,
  downloadsEnabled,
  watermarkEnabled,
  watermarkText,
}: GalleryPhotoGridProps) {
  const [firstPageIds, setFirstPageIds] = useState<ReadonlySet<string> | null>(null);
  if (isPhotosLoading && firstPageIds !== null) {
    setFirstPageIds(null);
  }
  if (!isPhotosLoading && firstPageIds === null && photos.length > 0) {
    setFirstPageIds(new Set(photos.map((p) => p.id)));
  }

  if (isPhotosLoading) {
    return (
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <PhotoCardSkeleton key={`photos-skeleton-${String(i)}`} />
        ))}
      </div>
    );
  }

  if (photos.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <p className="text-muted-foreground">
          {searchTerm ? 'No photos match your search' : (emptyDetail ?? 'This gallery is empty')}
        </p>
      </div>
    );
  }

  return (
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion="user">
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          <AnimatePresence mode="popLayout">
            {photos.map((photo, index) => {
              const firstPage = firstPageIds?.has(photo.id) ? firstPageMotion(index) : null;
              return (
                <m.div
                  key={photo.id}
                  layout
                  initial={firstPage?.initial ?? photoMotion.initial}
                  animate={firstPage?.animate}
                  whileInView={firstPage ? undefined : photoMotion.animate}
                  viewport={{ once: true, amount: 0.2 }}
                  exit={photoMotion.exit}
                  transition={photoMotion.transition}
                >
                  <PhotoCard
                    id={photo.id}
                    imageUrl={photo.imageUrl}
                    blurDataUrl={photo.blurDataUrl}
                    avgRating={photo.avgRating}
                    userRating={photo.userRating}
                    totalRatings={photo.totalRatings}
                    color={photo.color}
                    caption={photo.caption}
                    filename={photo.filename}
                    hasPreview={photo.hasPreview}
                    galleryRole={galleryRole}
                    mode={mode}
                    downloadsEnabled={downloadsEnabled}
                    watermarkEnabled={watermarkEnabled}
                    watermarkText={watermarkText}
                    isSelected={selectionMode && selectedPhotoIds.has(photo.id)}
                    selectionMode={selectionMode}
                    onImageClick={() => onImageClick(photo.id)}
                    onSelectClick={selectionMode ? (e) => onSelectClick(e, photo.id) : undefined}
                    onRateOptimistic={(newRating) => onRateOptimistic(photo.id, newRating)}
                    onRateConfirmed={(result) => onRateConfirmed(photo.id, result)}
                    onColorOptimistic={(newColor) => onColorOptimistic(photo.id, newColor)}
                    onColorConfirmed={(result) => onColorConfirmed(photo.id, result)}
                    onDeleted={onDeleted}
                  />
                </m.div>
              );
            })}
          </AnimatePresence>
        </div>

        <div ref={loadMoreRef} className="mt-8 flex justify-center py-4">
          {status === 'LoadingMore' && (
            <div className="grid w-full grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <PhotoCardSkeleton key={`loading-skeleton-${galleryId}-${i}`} />
              ))}
            </div>
          )}
        </div>
      </MotionConfig>
    </LazyMotion>
  );
}
