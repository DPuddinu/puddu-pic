'use client';

import { X, ChevronLeft, ChevronRight } from 'lucide-react';
import Image from 'next/image';
import { useEffect, useState } from 'react';
import { StarRating } from './star-rating';
import { useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { usePhotoStore } from '@/lib/store';
import { Id } from '@/convex/_generated/dataModel';
import { cn } from '@/lib/utils';

const SELECTION_COLORS = [
  { name: 'red', class: 'bg-red-500' },
  { name: 'orange', class: 'bg-orange-500' },
  { name: 'yellow', class: 'bg-yellow-400' },
  { name: 'green', class: 'bg-emerald-500' },
  { name: 'blue', class: 'bg-blue-500' },
];

interface Photo {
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
  readonly photos: readonly Photo[];
  readonly initialIndex: number;
  readonly onClose: () => void;
}

export function PhotoModal({ photos, initialIndex, onClose }: PhotoModalProps) {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const ratePhoto = useMutation(api.photos.ratePhoto);
  const updateColor = useMutation(api.photos.updateColor);
  const fingerprint = usePhotoStore((state) => state.fingerprint);

  // Note: Avoiding useEffect for state updates, using it only for key listeners
  useEffect(() => {
    globalThis.addEventListener('keydown', handleKeyDown);
    return () => globalThis.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') onClose();
    if (e.key === 'ArrowLeft') handlePrev();
    if (e.key === 'ArrowRight') handleNext();
  };
  const handlePrev = () => {
    setCurrentIndex((prev) => (prev === 0 ? photos.length - 1 : prev - 1));
  };

  const handleNext = () => {
    setCurrentIndex((prev) => (prev === photos.length - 1 ? 0 : prev + 1));
  };

  const handleRate = async (newRating: number) => {
    if (!fingerprint || !currentPhoto) return;
    await ratePhoto({
      photoId: currentPhoto.id as Id<'photos'>,
      rating: newRating,
      clientFingerprint: fingerprint
    });
  };

  const handleColorSelect = async (newColor: string) => {
    if (!currentPhoto) return;
    await updateColor({
      photoId: currentPhoto.id as Id<'photos'>,
      color: currentPhoto.color === newColor ? undefined : newColor
    });
  };

  const currentPhoto = photos[currentIndex];

  if (!currentPhoto) return null;

  return (
    <div className='fixed inset-0 z-100 flex items-center justify-center bg-black/90 backdrop-blur-sm animate-in fade-in duration-200'>
      <button
        onClick={onClose}
        className='absolute top-4 right-4 z-110 p-2 rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors'
      >
        <X className='h-6 w-6' />
      </button>

      <div className='relative w-full h-full flex items-center justify-center p-4 md:p-12'>
        <button
          onClick={handlePrev}
          className='absolute left-4 z-110 p-3 rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors hidden md:block'
        >
          <ChevronLeft className='h-8 w-8' />
        </button>

        <div className='relative w-full h-full max-w-5xl flex flex-col items-center justify-center gap-4'>
          <div className='relative w-full flex-1 min-h-0'>
            <Image
              src={currentPhoto.imageUrl}
              alt='Full resolution'
              fill
              priority
              className='object-contain'
              sizes='100vw'
            />
          </div>

          <div className='flex flex-col items-center gap-3 p-4 bg-black/50 rounded-2xl border border-white/10 backdrop-blur-md'>
            <div className='text-center space-y-1'>
              {currentPhoto.caption && (
                <h3 className='text-white font-medium text-lg'>{currentPhoto.caption}</h3>
              )}
              {currentPhoto.filename && (
                <p className='text-white/40 text-[10px]'>{currentPhoto.filename}</p>
              )}
            </div>
            <div className='flex flex-col items-center gap-2'>
              <StarRating
                rating={currentPhoto.userRating || currentPhoto.avgRating}
                onRate={handleRate}
                interactive={!!fingerprint}
                size='lg'
              />
              <div className='flex gap-2 mt-1'>
                {SELECTION_COLORS.map((c) => (
                  <button
                    key={c.name}
                    type='button'
                    onClick={() => handleColorSelect(c.name)}
                    className={cn(
                      'h-4 w-4 rounded-full transition-all hover:scale-125',
                      c.class,
                      currentPhoto.color === c.name ? 'ring-2 ring-offset-2 ring-white scale-110' : 'opacity-40 hover:opacity-100'
                    )}
                    title={`Mark as ${c.name}`}
                  />
                ))}
              </div>
            </div>
            <p className='text-white/60 text-sm'>
              Photo {currentIndex + 1} of {photos.length}
            </p>
          </div>
        </div>

        <button
          onClick={handleNext}
          className='absolute right-4 z-110 p-3 rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors hidden md:block'
        >
          <ChevronRight className='h-8 w-8' />
        </button>
      </div>

      {/* Swipe hints for mobile */}
      <div className='absolute bottom-10 left-0 right-0 flex justify-center gap-2 md:hidden'>
        {photos.map((photo, i) => (
          <div
            key={photo.id}
            className={`h-1.5 rounded-full transition-all ${i === currentIndex ? 'w-6 bg-white' : 'w-1.5 bg-white/30'}`}
          />
        ))}
      </div>
    </div>
  );
}
