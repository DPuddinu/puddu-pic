'use client';

import { X, ChevronLeft, ChevronRight, Pencil } from 'lucide-react';
import type { ReactNode } from 'react';
import { StarRating } from './star-rating';
import { cn } from '@/lib/utils';
import type { PhotoModalPhoto } from './photo-modal';

const SELECTION_COLORS = [
  { name: 'red', class: 'bg-red-500' },
  { name: 'orange', class: 'bg-orange-500' },
  { name: 'yellow', class: 'bg-yellow-400' },
  { name: 'green', class: 'bg-emerald-500' },
  { name: 'blue', class: 'bg-blue-500' },
];

interface PhotoModalChromeProps {
  readonly currentPhoto: PhotoModalPhoto;
  readonly fingerprint: string | null;
  readonly isAdmin?: boolean;
  readonly onClose: () => void;
  readonly onPrev: () => void;
  readonly onNext: () => void;
  readonly onRate: (rating: number) => void;
  readonly onColorSelect: (color: string) => void;
  readonly onEdit?: () => void;
  readonly children: ReactNode;
}

export function PhotoModalChrome({
  currentPhoto,
  fingerprint,
  isAdmin,
  onClose,
  onPrev,
  onNext,
  onRate,
  onColorSelect,
  onEdit,
  children,
}: PhotoModalChromeProps) {
  return (
    <div className='fixed inset-0 z-100 flex items-center justify-center bg-black photo-modal-open group/modal'>
      {isAdmin && (
        <button
          type='button'
          onClick={onEdit}
          aria-label='Edit photo'
          className='absolute top-6 right-20 z-110 cursor-pointer rounded-full border border-white/10 bg-black/50 p-2.5 text-white active:scale-90 hover:bg-black/70'
        >
          <Pencil className='size-6' />
        </button>
      )}
      <button
        type='button'
        onClick={onClose}
        aria-label='Close photo'
        className='absolute top-6 right-6 z-110 cursor-pointer rounded-full border border-white/10 bg-black/50 p-2.5 text-white active:scale-90 hover:bg-black/70'
      >
        <X className='size-6' />
      </button>

      <div className='relative flex size-full min-w-0 items-center justify-center overflow-hidden'>
        <button
          type='button'
          onClick={onPrev}
          aria-label='Previous photo'
          className='absolute left-4 md:left-6 z-110 p-3 md:p-4 rounded-full bg-black/50 hover:bg-black/70 text-white active:scale-90 border border-white/10 flex items-center justify-center opacity-0 group-hover/modal:opacity-100 transition-opacity cursor-pointer'
        >
          <ChevronLeft className='size-6 md:size-8' />
        </button>

        {children}

        <div className='absolute bottom-4 md:bottom-10 left-1/2 -translate-x-1/2 w-full max-w-sm px-4 z-110'>
          <div className='flex flex-col items-center gap-2.5 p-4 bg-black/70 rounded-3xl border border-white/10 shadow-2xl'>
            <div className='flex items-center justify-between gap-3 w-full'>
              <StarRating
                rating={currentPhoto.userRating || currentPhoto.avgRating}
                onRate={onRate}
                interactive={!!fingerprint}
                size='sm'
              />
              <div className='flex gap-3'>
                {SELECTION_COLORS.map((c) => (
                  <button
                    key={c.name}
                    type='button'
                    onClick={() => onColorSelect(c.name)}
                    className={cn(
                      'size-3 cursor-pointer rounded-full transition-all hover:scale-125 active:scale-95',
                      c.class,
                      currentPhoto.color === c.name ? 'ring-2 ring-offset-2 ring-white scale-110' : 'opacity-40 hover:opacity-100'
                    )}
                    title={`Mark as ${c.name}`}
                    aria-label={`Mark as ${c.name}`}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>

        <button
          type='button'
          onClick={onNext}
          aria-label='Next photo'
          className='absolute right-4 md:right-6 z-110 p-3 md:p-4 rounded-full bg-black/50 hover:bg-black/70 text-white active:scale-90 border border-white/10 flex items-center justify-center opacity-0 group-hover/modal:opacity-100 transition-opacity cursor-pointer'
        >
          <ChevronRight className='size-6 md:size-8' />
        </button>
      </div>
    </div>
  );
}
