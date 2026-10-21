'use client';

import type { RefObject } from 'react';
import { cn } from '@/shared/lib/utils';
import { ModalSlide } from './modal-slide';
import type { PhotoModalPhoto } from './photo-modal';

const KEEP_RADIUS = 5;
const PRIORITY_RADIUS = 2;
const RENDER_ALL_LIMIT = 36;

interface PhotoModalCarouselProps {
  readonly photos: readonly PhotoModalPhoto[];
  readonly currentIndex: number;
  readonly isZoomed: boolean;
  readonly scrollRef: RefObject<HTMLDivElement | null>;
  readonly onZoomChange: (zoomed: boolean) => void;
}

export function PhotoModalCarousel({
  photos,
  currentIndex,
  isZoomed,
  scrollRef,
  onZoomChange,
}: PhotoModalCarouselProps) {
  const renderAll = photos.length <= RENDER_ALL_LIMIT;

  return (
    <section
      ref={scrollRef}
      aria-label="Photo carousel"
      className={cn(
        'grid size-full min-w-0 grid-flow-col auto-cols-[100%] overscroll-x-contain snap-x snap-mandatory no-scrollbar select-none',
        isZoomed ? 'overflow-hidden touch-none' : 'overflow-x-auto touch-pan-x',
      )}
    >
      {photos.map((photo, index) => {
        const distance = Math.abs(index - currentIndex);
        const shouldRender = renderAll || distance <= KEEP_RADIUS;
        const priority = distance <= PRIORITY_RADIUS;

        return (
          <ModalSlide
            key={photo.id}
            photo={photo}
            shouldRender={shouldRender}
            priority={priority}
            isActive={index === currentIndex}
            onZoomChange={onZoomChange}
          />
        );
      })}
    </section>
  );
}
