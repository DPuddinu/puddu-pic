'use client';

import Image from 'next/image';
import { Trash2 } from 'lucide-react';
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

interface PhotoCardProps {
  readonly id: string;
  readonly imageUrl: string;
  readonly avgRating: number;
  readonly userRating: number;
  readonly totalRatings: number;
  readonly color?: string;
  readonly caption?: string;
  readonly filename?: string;
  readonly onClick?: () => void;
}

export function PhotoCard({ id, imageUrl, avgRating, userRating, totalRatings, color, caption, filename, onClick }: PhotoCardProps) {
  const ratePhoto = useMutation(api.photos.ratePhoto);
  const updateColor = useMutation(api.photos.updateColor);
  const deletePhoto = useMutation(api.photos.deletePhoto);
  const fingerprint = usePhotoStore((state) => state.fingerprint);
  const isAdmin = usePhotoStore((state) => state.isAdmin);

  const handleRate = async (newRating: number) => {
    if (!fingerprint) return;
    await ratePhoto({
      photoId: id as Id<'photos'>,
      rating: newRating,
      clientFingerprint: fingerprint
    });
  };

  const handleColorSelect = async (newColor: string) => {
    await updateColor({
      photoId: id as Id<'photos'>,
      color: color === newColor ? undefined : newColor
    });
  };

  const handleDelete = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (confirm('Are you sure you want to delete this photo?')) {
      await deletePhoto({ photoId: id as Id<'photos'> });
    }
  };

  return (
    <div className='group relative overflow-hidden rounded-xl border bg-card text-card-foreground shadow-sm transition-all hover:shadow-md'>
      {isAdmin && (
        <button
          onClick={handleDelete}
          className='absolute right-2 top-2 z-10 rounded-full bg-destructive/90 p-1.5 text-destructive-foreground opacity-0 transition-opacity hover:bg-destructive group-hover:opacity-100'
          title='Delete photo'
        >
          <Trash2 className='h-4 w-4' />
        </button>
      )}
      <button
        className='relative aspect-4/5 w-full bg-muted overflow-hidden cursor-zoom-in outline-none focus-visible:ring-2 focus-visible:ring-primary'
        onClick={onClick}
        type='button'
        aria-label='View photo in full resolution'
      >
        {imageUrl ? (
          <Image
            src={imageUrl}
            alt='Client Photo'
            fill
            sizes='(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw'
            className='object-cover transition-transform group-hover:scale-105'
          />
        ) : (
          <div className='absolute inset-0 flex items-center justify-center text-muted-foreground/50'>Loading...</div>
        )}
      </button>

      <div className='p-4 space-y-3'>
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
        <div className='flex items-center justify-between'>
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
                onClick={() => handleColorSelect(c.name)}
                className={cn(
                  'h-3 w-3 rounded-full transition-all hover:scale-125',
                  c.class,
                  color === c.name ? 'ring-2 ring-offset-2 ring-primary scale-110' : 'opacity-40 hover:opacity-100'
                )}
                title={`Mark as ${c.name}`}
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
              <div key={i} className='h-3 w-3 animate-pulse rounded-full bg-muted' />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
