'use client';

import { useOptimistic, useState } from 'react';
import { useIsPresent } from 'motion/react';
import { useClientSession } from '@/shared/components/providers/client-session';
import { ensureFingerprint } from '@/shared/lib/fingerprint';
import { ratePhotoAction, updatePhotoColorAction } from '@/features/admin/actions/photos';
import { getNextOptimisticRatingState } from '@/features/gallery/lib/rating';
import { getErrorMessage, to } from '@/shared/lib/utils';
import { toast } from 'sonner';
import { useLockBodyScroll } from '@/shared/hooks/use-lock-body-scroll';
import { usePhotoModalCarousel } from '@/features/gallery/hooks/use-photo-modal-carousel';
import { PhotoModalCarousel } from './photo-modal-carousel';
import { PhotoModalChrome } from './photo-modal-chrome';
import type { GalleryViewRole } from '@/features/gallery/lib/gallery-selection';

export interface PhotoModalPhoto {
  id: string;
  imageUrl: string;
  blurDataUrl?: string;
  avgRating: number;
  userRating: number;
  totalRatings: number;
  color?: string;
  caption?: string;
  filename?: string;
}

interface PhotoModalProps {
  readonly photos: readonly PhotoModalPhoto[];
  readonly initialIndex: number;
  readonly lockScrollY: number;
  readonly onClose: () => void;
  readonly onPhotoRated?: (
    photoId: string,
    rating: { avgRating: number; totalRatings: number; userRating: number },
  ) => void;
  readonly onPhotoColorChanged?: (photoId: string, color: { color?: string } | null) => void;
  readonly onIndexChange?: (index: number) => void;
  readonly onNearEnd?: () => void;
  readonly galleryRole?: GalleryViewRole;
  readonly watermarkEnabled?: number | boolean | null;
  readonly watermarkText?: string;
}

export function PhotoModal({
  photos,
  initialIndex,
  lockScrollY,
  onClose,
  onPhotoRated,
  onPhotoColorChanged,
  onIndexChange,
  onNearEnd,
  galleryRole = 'photographer',
  watermarkEnabled,
  watermarkText,
}: PhotoModalProps) {
  const { fingerprint } = useClientSession();
  const [isZoomed, setIsZoomed] = useState(false);
  useLockBodyScroll(lockScrollY);

  const [optimisticPhotos, setOptimisticPhotos] = useOptimistic(
    photos,
    (
      state,
      action:
        | { type: 'rate'; id: string; value: number }
        | {
            type: 'rateConfirmed';
            id: string;
            value: { avgRating: number; totalRatings: number; userRating: number };
          }
        | { type: 'color'; id: string; value: string | undefined },
    ) => {
      return state.map((p) => {
        if (p.id !== action.id) return p;
        if (action.type === 'rate') {
          const next = getNextOptimisticRatingState(
            {
              avgRating: p.avgRating,
              totalRatings: p.totalRatings,
              userRating: p.userRating,
            },
            action.value,
          );
          return { ...p, ...next };
        }
        if (action.type === 'rateConfirmed') {
          return { ...p, ...action.value };
        }
        if (action.type === 'color') {
          return { ...p, color: action.value };
        }
        return p;
      });
    },
  );

  const isPresent = useIsPresent();

  const { scrollRef, currentIndex, handlePrev, handleNext } = usePhotoModalCarousel({
    photoCount: optimisticPhotos.length,
    initialIndex,
    onIndexChange: isPresent ? onIndexChange : undefined,
    onClose,
    onNearEnd: isPresent ? onNearEnd : undefined,
  });

  const [prevCurrentIndex, setPrevCurrentIndex] = useState(currentIndex);
  if (prevCurrentIndex !== currentIndex) {
    setPrevCurrentIndex(currentIndex);
    setIsZoomed(false);
  }

  const currentPhoto = optimisticPhotos[currentIndex];

  const handleRate = async (newRating: number) => {
    if (!currentPhoto) return;
    const clientFingerprint = fingerprint ?? ensureFingerprint();
    setOptimisticPhotos({ type: 'rate', id: currentPhoto.id, value: newRating });
    const { data, error } = await to(
      ratePhotoAction({
        photoId: currentPhoto.id,
        rating: newRating,
        clientFingerprint,
      }),
    );
    if (error || !data) {
      toast.error(getErrorMessage(error, 'Could not save rating'));
      return;
    }
    setOptimisticPhotos({ type: 'rateConfirmed', id: currentPhoto.id, value: data });
    onPhotoRated?.(currentPhoto.id, data);
  };

  const handleColorSelect = async (newColor: string) => {
    if (!currentPhoto) return;
    const value = currentPhoto.color === newColor ? undefined : newColor;
    setOptimisticPhotos({ type: 'color', id: currentPhoto.id, value });
    onPhotoColorChanged?.(currentPhoto.id, { color: value });
    const result = await updatePhotoColorAction(currentPhoto.id, value);
    onPhotoColorChanged?.(currentPhoto.id, result);
  };

  if (!currentPhoto) return null;

  return (
    <PhotoModalChrome
      currentPhoto={currentPhoto}
      galleryRole={galleryRole}
      watermarkEnabled={watermarkEnabled}
      watermarkText={watermarkText}
      onClose={onClose}
      onPrev={handlePrev}
      onNext={handleNext}
      onRate={handleRate}
      onColorSelect={handleColorSelect}
    >
      <PhotoModalCarousel
        photos={optimisticPhotos}
        currentIndex={currentIndex}
        isZoomed={isZoomed}
        scrollRef={scrollRef}
        onZoomChange={setIsZoomed}
      />
    </PhotoModalChrome>
  );
}
