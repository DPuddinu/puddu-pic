'use client';

import dynamic from 'next/dynamic';
import { useOptimistic, useState } from 'react';
import { getOrCreateClientFingerprint } from '@/lib/store';
import { ratePhotoAction, updatePhotoColorAction } from '@/actions/photos';
import { getNextOptimisticRatingState } from '@/lib/rating';
import { getErrorMessage, to } from '@/lib/utils';
import { toast } from 'sonner';
import { useLockBodyScroll } from '@/hooks/use-lock-body-scroll';
import { usePhotoModalCarousel } from '@/hooks/use-photo-modal-carousel';
import { PhotoModalCarousel } from './photo-modal-carousel';
import { PhotoModalChrome } from './photo-modal-chrome';

const PhotoEditor = dynamic(() => import('./photo-editor/photo-editor').then((mod) => mod.PhotoEditor), { ssr: false });

export interface PhotoModalPhoto {
  id: string;
  imageUrl: string;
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
  readonly isAdmin?: boolean;
  readonly galleryId?: string;
  readonly onClose: () => void;
  readonly onPhotoRated?: (photoId: string, rating: { avgRating: number; totalRatings: number; userRating: number }) => void;
  readonly onPhotoColorChanged?: (photoId: string, color: { color?: string } | null) => void;
  readonly onIndexChange?: (index: number) => void;
  readonly onNearEnd?: () => void;
  readonly onPhotoEdited?: () => void;
}

export function PhotoModal({
  photos,
  initialIndex,
  lockScrollY,
  isAdmin,
  galleryId,
  onClose,
  onPhotoRated,
  onPhotoColorChanged,
  onIndexChange,
  onNearEnd,
  onPhotoEdited,
}: PhotoModalProps) {
  const [isZoomed, setIsZoomed] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  useLockBodyScroll(lockScrollY);

  const [optimisticPhotos, setOptimisticPhotos] = useOptimistic(
    photos,
    (
      state,
      action:
        | { type: 'rate'; id: string; value: number }
        | { type: 'rateConfirmed'; id: string; value: { avgRating: number; totalRatings: number; userRating: number } }
        | { type: 'color'; id: string; value: string | undefined }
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
            action.value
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
    }
  );

  const { scrollRef, currentIndex, handlePrev, handleNext } = usePhotoModalCarousel({
    photoCount: optimisticPhotos.length,
    initialIndex,
    isEditing,
    onIndexChange,
    onClose,
    onNearEnd,
  });

  const [prevCurrentIndex, setPrevCurrentIndex] = useState(currentIndex);
  if (prevCurrentIndex !== currentIndex) {
    setPrevCurrentIndex(currentIndex);
    setIsZoomed(false);
  }

  const currentPhoto = optimisticPhotos[currentIndex];

  const handleRate = async (newRating: number) => {
    if (!currentPhoto) return;
    const clientFingerprint = getOrCreateClientFingerprint();
    setOptimisticPhotos({ type: 'rate', id: currentPhoto.id, value: newRating });
    const { data, error } = await to(
      ratePhotoAction({
        photoId: currentPhoto.id,
        rating: newRating,
        clientFingerprint,
      })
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

  if (isEditing) {
    return (
      <PhotoEditor
        source={{
          kind: 'remote',
          photoId: currentPhoto.id,
          galleryId,
          originalFilename: currentPhoto.filename,
        }}
        onClose={onClose}
        onSaved={() => {
          onPhotoEdited?.();
        }}
      />
    );
  }

  return (
    <PhotoModalChrome
      currentPhoto={currentPhoto}
      isAdmin={isAdmin}
      onClose={onClose}
      onPrev={handlePrev}
      onNext={handleNext}
      onRate={handleRate}
      onColorSelect={handleColorSelect}
      onEdit={() => setIsEditing(true)}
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
