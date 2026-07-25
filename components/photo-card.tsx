'use client';

import Image from 'next/image';
import { Trash2, Check, Download } from 'lucide-react';
import { useState } from 'react';
import { StarRating } from './star-rating';
import { usePhotoActions } from '@/hooks/use-photo-actions';
import { cn, to } from '@/lib/utils';
import { getPhotoDownloadUrlAction } from '@/actions/photos';
import { triggerDownload } from '@/lib/download';

const SELECTION_COLORS = [
  { name: 'red', class: 'bg-red-500' },
  { name: 'orange', class: 'bg-orange-500' },
  { name: 'yellow', class: 'bg-yellow-400' },
  { name: 'green', class: 'bg-emerald-500' },
  { name: 'blue', class: 'bg-blue-500' },
];

interface PhotoCardProps {
  readonly id: string;
  readonly imageUrl: string;
  readonly avgRating: number;
  readonly userRating: number;
  readonly totalRatings: number;
  readonly color?: string;
  readonly caption?: string;
  readonly filename?: string;
  readonly isSelected?: boolean;
  readonly onImageClick?: () => void;
  readonly onSelectClick?: (e: React.SyntheticEvent) => void;
  readonly onRateOptimistic?: (newRating: number) => void;
  readonly onRateConfirmed?: (result: { avgRating: number; totalRatings: number; userRating: number }) => void;
  readonly onColorOptimistic?: (newColor: string | undefined) => void;
  readonly onColorConfirmed?: (result: { color?: string } | null) => void;
  readonly onDeleted?: (photoId: string) => void;
}

export function PhotoCard({ id, imageUrl, avgRating, userRating, totalRatings, color, caption, filename, isSelected, onImageClick, onSelectClick, onRateOptimistic, onRateConfirmed, onColorOptimistic, onColorConfirmed, onDeleted }: PhotoCardProps) {
  const [loaded, setLoaded] = useState(false);
  const { handleRate, handleColorSelect, handleDelete, isAdmin, fingerprint } = usePhotoActions(id, {
    onRateOptimistic,
    onRateConfirmed,
    onColorOptimistic,
    onColorConfirmed,
    onDeleted,
  });

  const handleDownload = async (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const { data, error } = await to(getPhotoDownloadUrlAction(id));
    if (error || !data) return;
    triggerDownload(data.url, data.filename);
  };

  return (
    <div className={cn(
      'group relative overflow-hidden rounded-xl border bg-card text-card-foreground shadow-sm transition-all hover:shadow-md',
      isSelected && 'ring-2 ring-primary ring-offset-2'
    )}>
      <button
        type='button'
        onClick={handleDownload}
        className='absolute left-2 top-2 z-10 rounded-full bg-black/60 p-1.5 text-white transition-opacity hover:bg-black/80'
        title='Download photo'
        aria-label='Download photo'
      >
        <Download className='size-4' />
      </button>
      {isAdmin && (
        <button
          type='button'
          onClick={handleDelete}
          className='absolute right-2 top-2 z-10 rounded-full bg-destructive/90 p-1.5 text-destructive-foreground transition-opacity '
          title='Delete photo'
          aria-label='Delete photo'
        >
          <Trash2 className='size-4' />
        </button>
      )}
      <button
        className='relative aspect-4/5 w-full bg-muted overflow-hidden cursor-zoom-in outline-none focus-visible:ring-2 focus-visible:ring-primary'
        onClick={onImageClick}
        type='button'
        aria-label='View photo'
      >
        {imageUrl ? (
          <Image
            src={imageUrl}
            alt='Client Photo'
            fill
            sizes='(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw'
            quality={90}
            onLoad={() => setLoaded(true)}
            className={cn(
              'object-cover transition-all duration-300 group-hover:scale-105',
              loaded ? 'opacity-100' : 'opacity-0',
              isSelected && 'opacity-80'
            )}
          />
        ) : (
          <div className='absolute inset-0 flex items-center justify-center text-muted-foreground/50'>Loading...</div>
        )}
        {isSelected && (
          <div className="absolute inset-0 flex items-center justify-center bg-primary/20">
            <div className="rounded-full bg-primary p-2 text-white">
              <Check className="size-6" />
            </div>
          </div>
        )}
      </button>

      <div
        role='button'
        tabIndex={0}
        className='p-4 space-y-3 cursor-pointer'
        onClick={onSelectClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelectClick?.(e);
          }
        }}
        aria-label={isSelected ? 'Deselect photo' : 'Select photo'}
        aria-pressed={isSelected}
      >
        <div className='space-y-1'>
          {caption && (
            <h3 className='font-medium text-sm line-clamp-1' title={caption}>
              {caption}
            </h3>
          )}
          {filename && (
            <p className='text-[10px] text-muted-foreground truncate' title={filename}>
              {filename}
            </p>
          )}
        </div>
        <div className='flex items-center justify-between' onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          <div className='space-y-1'>
            <StarRating rating={userRating || avgRating} onRate={handleRate} interactive={!!fingerprint} size='sm' />
            <p className='text-[10px] text-muted-foreground font-medium uppercase tracking-wider'>
              {totalRatings} {totalRatings === 1 ? 'rating' : 'ratings'} · {avgRating.toFixed(1)} avg
            </p>
          </div>

          <div className='flex gap-1'>
            {SELECTION_COLORS.map((c) => (
              <button
                key={c.name}
                type='button'
                onClick={() => handleColorSelect(c.name, color)}
                className={cn(
                  'size-3 rounded-full transition-all hover:scale-125',
                  c.class,
                  color === c.name ? 'ring-2 ring-offset-2 ring-primary scale-110' : 'opacity-40 hover:opacity-100'
                )}
                title={`Mark as ${c.name}`}
                aria-label={`Mark as ${c.name}`}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function PhotoCardSkeleton() {
  return (
    <div className='overflow-hidden rounded-xl border bg-card shadow-sm'>
      <div className='aspect-4/5 w-full animate-pulse bg-muted' />
      <div className='p-4 space-y-3'>
        <div className='space-y-1'>
          <div className='h-4 w-3/4 animate-pulse rounded bg-muted' />
          <div className='h-3 w-1/2 animate-pulse rounded bg-muted' />
        </div>
        <div className='flex items-center justify-between'>
          <div className='space-y-2'>
            <div className='h-4 w-24 animate-pulse rounded bg-muted' />
            <div className='h-3 w-32 animate-pulse rounded bg-muted' />
          </div>
          <div className='flex gap-1'>
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className='size-3 animate-pulse rounded-full bg-muted' />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
