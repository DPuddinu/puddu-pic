'use client';

import { X, ChevronLeft, ChevronRight } from 'lucide-react';
import Image from 'next/image';
import { useEffect, useState, useRef, useCallback, useOptimistic } from 'react';
import { StarRating } from './star-rating';
import { usePhotoStore } from '@/lib/store';
import { cn } from '@/lib/utils';
import { ratePhotoAction, updatePhotoColorAction } from '@/actions/photos';
import { getNextOptimisticRatingState } from '@/lib/rating';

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
  readonly onPhotoRated?: (photoId: string, rating: { avgRating: number; totalRatings: number; userRating: number }) => void;
  readonly onPhotoColorChanged?: (photoId: string, color: { color?: string } | null) => void;
  readonly onIndexChange?: (index: number) => void;
}

interface ModalSlideProps {
  readonly photo: Photo;
  readonly isActive: boolean;
  readonly priority: boolean;
}

function ModalSlide({ photo, isActive, priority }: ModalSlideProps) {
  const [loaded, setLoaded] = useState(false);

  if (!isActive) {
    return <div className='relative size-full snap-center' />;
  }

  return (
    <div className='relative size-full snap-center'>
      <div className='absolute inset-4'>
        <Image
          src={photo.imageUrl}
          alt=''
          aria-hidden
          fill
          sizes='(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw'
          priority={priority}
          className='object-contain object-center pointer-events-none'
          draggable={false}
        />
        <Image
          src={photo.imageUrl}
          alt={photo.caption || 'Full resolution'}
          fill
          sizes='100vw'
          quality={70}
          priority={priority}
          onLoad={() => setLoaded(true)}
          className={cn(
            'object-contain object-center pointer-events-none transition-opacity duration-300',
            loaded ? 'opacity-100' : 'opacity-0'
          )}
          draggable={false}
        />
      </div>
    </div>
  );
}

export function PhotoModal({ photos, initialIndex, onClose, onPhotoRated, onPhotoColorChanged, onIndexChange }: PhotoModalProps) {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const scrollRef = useRef<HTMLDivElement>(null);
  const currentIndexRef = useRef(initialIndex);
  const lastNavIndexRef = useRef(-1);
  
  const fingerprint = usePhotoStore((state) => state.fingerprint);

  currentIndexRef.current = currentIndex;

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

  const scrollToIndex = useCallback((index: number, behavior: ScrollBehavior = 'smooth') => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollTo({
      left: index * scrollRef.current.clientWidth,
      behavior,
    });
  }, []);

  const goToIndex = useCallback(
    (index: number, behavior: ScrollBehavior = 'smooth') => {
      const len = optimisticPhotos.length;
      if (len === 0) return;
      const nextIndex = ((index % len) + len) % len;
      lastNavIndexRef.current = nextIndex;
      currentIndexRef.current = nextIndex;
      setCurrentIndex(nextIndex);
      scrollToIndex(nextIndex, behavior);
      onIndexChange?.(nextIndex);
    },
    [optimisticPhotos.length, onIndexChange, scrollToIndex]
  );

  useEffect(() => {
    if (initialIndex === lastNavIndexRef.current) {
      setCurrentIndex(initialIndex);
      return;
    }
    lastNavIndexRef.current = initialIndex;
    currentIndexRef.current = initialIndex;
    setCurrentIndex(initialIndex);
    scrollToIndex(initialIndex, 'instant');
  }, [initialIndex, scrollToIndex]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    const alignToNearest = () => {
      const width = el.clientWidth;
      if (width === 0) return;
      const newIndex = Math.min(
        Math.max(0, Math.round(el.scrollLeft / width)),
        optimisticPhotos.length - 1
      );
      const target = newIndex * width;
      if (Math.abs(el.scrollLeft - target) > 1) {
        el.scrollTo({ left: target, behavior: 'instant' });
      }
      if (newIndex !== lastNavIndexRef.current) {
        lastNavIndexRef.current = newIndex;
        currentIndexRef.current = newIndex;
        setCurrentIndex(newIndex);
        onIndexChange?.(newIndex);
      }
    };

    const handleResize = () => {
      el.scrollTo({
        left: currentIndexRef.current * el.clientWidth,
        behavior: 'instant',
      });
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goToIndex(currentIndexRef.current - 1);
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToIndex(currentIndexRef.current + 1);
      }
    };

    el.addEventListener('scrollend', alignToNearest);
    globalThis.addEventListener('resize', handleResize);
    globalThis.addEventListener('keydown', handleKeyDown);

    return () => {
      el.removeEventListener('scrollend', alignToNearest);
      globalThis.removeEventListener('resize', handleResize);
      globalThis.removeEventListener('keydown', handleKeyDown);
    };
  }, [goToIndex, onClose, onIndexChange, optimisticPhotos.length]);

  const handlePrev = () => goToIndex(currentIndexRef.current - 1);
  const handleNext = () => goToIndex(currentIndexRef.current + 1);

  const currentPhoto = optimisticPhotos[currentIndex];

  const handleRate = async (newRating: number) => {
    if (!fingerprint || !currentPhoto) return;
    setOptimisticPhotos({ type: 'rate', id: currentPhoto.id, value: newRating });
    const result = await ratePhotoAction({
      photoId: currentPhoto.id,
      rating: newRating,
      clientFingerprint: fingerprint
    });
    setOptimisticPhotos({ type: 'rateConfirmed', id: currentPhoto.id, value: result });
    onPhotoRated?.(currentPhoto.id, result);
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
    <div className='fixed inset-0 z-100 flex items-center justify-center bg-black/95 backdrop-blur-sm animate-in fade-in duration-200 photo-modal-open group/modal'>
      <button
        onClick={onClose}
        className='absolute top-6 right-6 z-110 p-2.5 rounded-full bg-black/20 hover:bg-black/40 text-white backdrop-blur-md active:scale-90 border border-white/10'
      >
        <X className='size-6' />
      </button>

      <div className='relative flex size-full min-w-0 items-center justify-center overflow-hidden'>
        <button
          onClick={handlePrev}
          className='absolute left-4 md:left-6 z-110 p-3 md:p-4 rounded-full bg-black/20 hover:bg-black/40 text-white backdrop-blur-md active:scale-90 border border-white/10 flex items-center justify-center opacity-0 group-hover/modal:opacity-100 transition-all cursor-pointer'
        >
          <ChevronLeft className='size-6 md:size-8' />
        </button>


        <section
          ref={scrollRef}
          aria-label='Photo carousel'
          className='grid size-full min-w-0 grid-flow-col auto-cols-[100%] overflow-x-auto snap-x snap-mandatory no-scrollbar select-none'
        >
          {optimisticPhotos.map((photo, index) => {
            const len = optimisticPhotos.length;
            const forwardDistance = (index - currentIndex + len) % len;
            const backwardDistance = (currentIndex - index + len) % len;
            const circularDistance = Math.min(forwardDistance, backwardDistance);
            const isActive = circularDistance <= 2;
            const shouldPreload = forwardDistance <= 2 || backwardDistance <= 1;

            return (
              <ModalSlide key={photo.id} photo={photo} isActive={isActive} priority={shouldPreload} />
            );
          })}
        </section>

        <div className='absolute bottom-4 md:bottom-10 left-1/2 -translate-x-1/2 w-full max-w-sm px-4 z-110'>
          <div className='flex flex-col items-center gap-2.5 p-4 bg-black/40 hover:bg-black/50 rounded-3xl border border-white/10 backdrop-blur-xl transition-all shadow-2xl'>
            <div className='flex items-center justify-between gap-3 w-full'>
              <StarRating
                rating={currentPhoto.userRating || currentPhoto.avgRating}
                onRate={handleRate}
                interactive={!!fingerprint}
                size='sm'
              />
              <div className='flex gap-3'>
                {SELECTION_COLORS.map((c) => (
                  <button
                    key={c.name}
                    type='button'
                    onClick={() => handleColorSelect(c.name)}
                    className={cn(
                      'size-3 rounded-full transition-all hover:scale-125 active:scale-95',
                      c.class,
                      currentPhoto.color === c.name ? 'ring-2 ring-offset-2 ring-white scale-110' : 'opacity-40 hover:opacity-100'
                    )}
                    title={`Mark as ${c.name}`}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>

        <button
          onClick={handleNext}
          className='absolute right-4 md:right-6 z-110 p-3 md:p-4 rounded-full bg-black/20 hover:bg-black/40 text-white backdrop-blur-md active:scale-90 border border-white/10 flex items-center justify-center opacity-0 group-hover/modal:opacity-100 transition-all cursor-pointer'
        >
          <ChevronRight className='size-6 md:size-8' />
        </button>
      </div>
    </div>
  );
}
