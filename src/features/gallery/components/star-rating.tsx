'use client';

import { Star } from 'lucide-react';
import { cn } from '@/shared/lib/utils';

const RATING_COLORS = [
  'text-red-500', // 1 star
  'text-orange-500', // 2 stars
  'text-yellow-400', // 3 stars
  'text-lime-500', // 4 stars
  'text-emerald-500', // 5 stars
];

const STAR_SIZE_CLASS = {
  sm: 'size-4',
  md: 'size-6',
  lg: 'size-8',
} as const;

interface StarRatingProps {
  readonly rating: number;
  readonly onRate?: (rating: number) => void;
  readonly interactive?: boolean;
  readonly className?: string;
  readonly size?: 'sm' | 'md' | 'lg';
}

export function StarRating({
  rating,
  onRate,
  interactive = onRate !== undefined,
  className,
  size = 'md',
}: StarRatingProps) {
  const iconSize = STAR_SIZE_CLASS[size];
  const roundedRating = Math.round(rating);
  const compact = size === 'sm';

  return (
    <div
      className={cn('flex items-center', compact ? 'gap-1' : '', className)}
      role="group"
      aria-label="Rating"
    >
      {[1, 2, 3, 4, 5].map((star) => {
        const isFilled = star <= roundedRating;
        let colorClass = 'text-muted-foreground/30';
        if (isFilled) {
          colorClass = RATING_COLORS[roundedRating - 1] || 'text-yellow-400';
        }

        return (
          <button
            key={star}
            type="button"
            disabled={!interactive}
            title={interactive ? `Rate ${star} star${star === 1 ? '' : 's'}` : undefined}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onRate?.(star);
            }}
            aria-label={`Rate ${star} star${star === 1 ? '' : 's'}`}
            className={cn(
              'group/star relative inline-flex shrink-0 touch-manipulation items-center justify-center',
              compact
                ? "size-4 before:absolute before:inset-x-[-6px] before:inset-y-[-14px] before:content-['']"
                : 'size-11',
              interactive ? 'cursor-pointer' : 'cursor-default',
              colorClass,
            )}
          >
            <Star
              className={cn(
                iconSize,
                'pointer-events-none',
                isFilled && 'fill-current',
                interactive && '[@media(hover:hover)]:group-hover/star:scale-110',
              )}
            />
          </button>
        );
      })}
    </div>
  );
}
