'use client';

import Image from 'next/image';
import { cn } from '@/shared/lib/utils';
import { useModalSlideZoom } from '@/features/gallery/hooks/use-modal-slide-zoom';
import type { PhotoModalPhoto } from './photo-modal';

const MODAL_IMAGE_SIZES = '100vw';
const MODAL_IMAGE_QUALITY = 90;

interface ModalSlideProps {
  readonly photo: PhotoModalPhoto;
  readonly shouldRender: boolean;
  readonly priority: boolean;
  readonly isActive: boolean;
  readonly onZoomChange: (zoomed: boolean) => void;
}

export function ModalSlide({
  photo,
  shouldRender,
  priority,
  isActive,
  onZoomChange,
}: ModalSlideProps) {
  const { viewportRef, contentRef, touchLocked } = useModalSlideZoom({
    photoId: photo.id,
    shouldRender,
    isActive,
    onZoomChange,
  });

  if (!shouldRender) {
    return <div className="relative size-full shrink-0 snap-center snap-always bg-black" />;
  }

  return (
    <div className="relative size-full shrink-0 snap-center snap-always bg-black">
      <div
        ref={viewportRef}
        className={cn(
          'absolute inset-4 overflow-hidden',
          touchLocked ? 'touch-none' : 'touch-pan-x',
        )}
      >
        <div
          ref={contentRef}
          className={cn('relative size-full origin-center', touchLocked && 'will-change-transform')}
        >
          <Image
            src={photo.imageUrl}
            alt={photo.caption || photo.filename || 'Photo'}
            fill
            sizes={MODAL_IMAGE_SIZES}
            quality={MODAL_IMAGE_QUALITY}
            priority={priority}
            className="object-contain object-center pointer-events-none"
            draggable={false}
          />
        </div>
      </div>
    </div>
  );
}
