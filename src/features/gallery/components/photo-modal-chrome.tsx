'use client';

import { X, ChevronLeft, ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { LazyMotion, MotionConfig, domAnimation, m } from 'motion/react';
import { StarRating } from './star-rating';
import { cn } from '@/shared/lib/utils';
import { SELECTION_COLORS } from '@/features/gallery/lib/selection-colors';
import { getDisplayRating } from '@/features/gallery/lib/rating';
import type { PhotoModalPhoto } from './photo-modal';
import { PhotoWatermark } from './photo-card';
import { galleryChrome, type GalleryViewRole } from '@/features/gallery/lib/gallery-selection';

const EASE_OUT_STRONG = [0.23, 1, 0.32, 1] as const;

interface PhotoModalChromeProps {
  readonly currentPhoto: PhotoModalPhoto;
  readonly galleryRole?: GalleryViewRole;
  readonly watermarkEnabled?: number | boolean | null;
  readonly watermarkText?: string;
  readonly onClose: () => void;
  readonly onPrev: () => void;
  readonly onNext: () => void;
  readonly onRate: (rating: number) => void;
  readonly onColorSelect: (color: string) => void;
  readonly children: ReactNode;
}

export function PhotoModalChrome({
  currentPhoto,
  galleryRole = 'photographer',
  watermarkEnabled,
  watermarkText,
  onClose,
  onPrev,
  onNext,
  onRate,
  onColorSelect,
  children,
}: PhotoModalChromeProps) {
  const chrome = galleryChrome({ role: galleryRole, watermarkEnabled });
  const showMarks = chrome.canRate || chrome.canColor;
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <m.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.2, ease: EASE_OUT_STRONG } }}
          exit={{ opacity: 0, transition: { duration: 0.15, ease: EASE_OUT_STRONG } }}
          className="fixed inset-0 z-100 flex items-center justify-center overscroll-none bg-black photo-modal-open group/modal"
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Close photo"
            className="absolute top-6 right-6 z-110 cursor-pointer rounded-full border border-white/10 bg-black/50 p-2.5 text-white transition-[scale,background-color] duration-150 ease-out-strong active:scale-90 hover:bg-black/70"
          >
            <X className="size-6" />
          </button>

          <div className="relative flex size-full min-w-0 items-center justify-center overflow-hidden">
            <button
              type="button"
              onClick={onPrev}
              aria-label="Previous photo"
              className="absolute left-4 md:left-6 z-110 p-3 md:p-4 rounded-full bg-black/50 hover:bg-black/70 text-white active:scale-90 border border-white/10 flex items-center justify-center opacity-0 group-hover/modal:opacity-100 transition-[opacity,scale,background-color] duration-200 ease-out-strong cursor-pointer"
            >
              <ChevronLeft className="size-6 md:size-8" />
            </button>

            <m.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{
                opacity: 1,
                scale: 1,
                transition: { duration: 0.22, ease: EASE_OUT_STRONG },
              }}
              exit={{
                opacity: 0,
                scale: 0.98,
                transition: { duration: 0.15, ease: EASE_OUT_STRONG },
              }}
              className="size-full min-w-0"
            >
              {children}
            </m.div>

            {chrome.showWatermark && watermarkText ? <PhotoWatermark text={watermarkText} /> : null}

            {showMarks ? (
              <m.div
                initial={{ opacity: 0, y: 8 }}
                animate={{
                  opacity: 1,
                  y: 0,
                  transition: { duration: 0.2, delay: 0.06, ease: EASE_OUT_STRONG },
                }}
                exit={{ opacity: 0, transition: { duration: 0.1 } }}
                className="absolute bottom-4 md:bottom-10 inset-x-0 mx-auto w-full max-w-sm px-4 z-110"
              >
                <div className="flex flex-col items-center gap-2.5 p-4 bg-black/70 rounded-3xl border border-white/10 shadow-2xl">
                  <div className="flex items-center justify-between gap-3 w-full">
                    {chrome.canRate ? (
                      <StarRating
                        rating={getDisplayRating({
                          avgRating: currentPhoto.avgRating,
                          userRating: currentPhoto.userRating,
                        })}
                        onRate={onRate}
                        size="sm"
                      />
                    ) : null}
                    {chrome.canColor ? (
                      <div className="flex gap-3">
                        {SELECTION_COLORS.map((c) => (
                          <button
                            key={c.name}
                            type="button"
                            onClick={() => onColorSelect(c.name)}
                            className={cn(
                              'size-3 cursor-pointer rounded-full transition-[scale,opacity,box-shadow] duration-160 ease-out-strong hover:scale-125 active:scale-90',
                              c.class,
                              currentPhoto.color === c.name
                                ? 'ring-2 ring-offset-2 ring-white scale-110'
                                : 'opacity-40 hover:opacity-100',
                            )}
                            title={`Mark as ${c.name}`}
                            aria-label={`Mark as ${c.name}`}
                          />
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
              </m.div>
            ) : null}

            <button
              type="button"
              onClick={onNext}
              aria-label="Next photo"
              className="absolute right-4 md:right-6 z-110 p-3 md:p-4 rounded-full bg-black/50 hover:bg-black/70 text-white active:scale-90 border border-white/10 flex items-center justify-center opacity-0 group-hover/modal:opacity-100 transition-[opacity,scale,background-color] duration-200 ease-out-strong cursor-pointer"
            >
              <ChevronRight className="size-6 md:size-8" />
            </button>
          </div>
        </m.div>
      </MotionConfig>
    </LazyMotion>
  );
}
