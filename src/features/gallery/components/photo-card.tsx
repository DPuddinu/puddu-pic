'use client';

import Image from 'next/image';
import { Trash2, Check, Download } from 'lucide-react';
import { useState } from 'react';
import { StarRating } from './star-rating';
import { usePhotoActions } from '@/features/admin/hooks/use-photo-actions';
import { ConfirmDialog } from '@/shared/components/confirm-dialog';
import { cn, to } from '@/shared/lib/utils';
import { SELECTION_COLORS } from '@/features/gallery/lib/selection-colors';
import { getPhotoDownloadUrlAction } from '@/features/admin/actions/photos';
import { triggerDownload } from '@/features/gallery/lib/download';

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
  readonly selectionMode?: boolean;
  readonly onImageClick?: () => void;
  readonly onSelectClick?: (e: React.SyntheticEvent) => void;
  readonly onRateOptimistic?: (newRating: number) => void;
  readonly onRateConfirmed?: (result: {
    avgRating: number;
    totalRatings: number;
    userRating: number;
  }) => void;
  readonly onColorOptimistic?: (newColor: string | undefined) => void;
  readonly onColorConfirmed?: (result: { color?: string } | null) => void;
  readonly onDeleted?: (photoId: string) => void;
}

export function PhotoCard({
  id,
  imageUrl,
  avgRating,
  userRating,
  totalRatings,
  color,
  caption,
  filename,
  isSelected,
  selectionMode,
  onImageClick,
  onSelectClick,
  onRateOptimistic,
  onRateConfirmed,
  onColorOptimistic,
  onColorConfirmed,
  onDeleted,
}: PhotoCardProps) {
  const [loaded, setLoaded] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const { handleRate, handleColorSelect, handleDelete, isAdmin } = usePhotoActions(id, {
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
    <div
      className={cn(
        'group relative overflow-hidden rounded-xl border bg-card text-card-foreground shadow-sm transition-shadow hover:shadow-md',
        isSelected && 'ring-2 ring-primary ring-offset-2',
      )}
    >
      <button
        type="button"
        onClick={handleDownload}
        className="absolute left-2 top-2 z-10 cursor-pointer rounded-full bg-black/60 p-1.5 text-white transition-opacity hover:bg-black/80"
        title="Download photo"
        aria-label="Download photo"
      >
        <Download className="size-4" />
      </button>
      {isAdmin && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setDeleteOpen(true);
          }}
          className="absolute right-2 top-2 z-10 cursor-pointer rounded-full bg-destructive/90 p-1.5 text-destructive-foreground transition-opacity"
          title="Delete photo"
          aria-label="Delete photo"
        >
          <Trash2 className="size-4" />
        </button>
      )}
      <button
        className={cn(
          'relative aspect-4/5 w-full bg-muted overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-primary',
          selectionMode ? 'cursor-pointer' : 'cursor-zoom-in',
        )}
        onClick={onImageClick}
        type="button"
        aria-label={selectionMode ? (isSelected ? 'Deselect photo' : 'Select photo') : 'View photo'}
        aria-pressed={selectionMode ? Boolean(isSelected) : undefined}
      >
        {!loaded && <div className="absolute inset-0 skeleton" />}
        {imageUrl ? (
          <Image
            src={imageUrl}
            alt="Client Photo"
            fill
            sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
            quality={90}
            onLoad={() => setLoaded(true)}
            className={cn(
              'object-cover transition-[opacity,transform] duration-300 group-hover:scale-105',
              loaded ? 'opacity-100' : 'opacity-0',
              isSelected && 'opacity-80',
            )}
          />
        ) : null}
        {isSelected && (
          <div className="absolute inset-0 flex items-center justify-center bg-primary/20">
            <div className="rounded-full bg-primary p-2 text-white">
              <Check className="size-6" />
            </div>
          </div>
        )}
      </button>

      <div className="p-4 space-y-3">
        {selectionMode ? (
          <button
            type="button"
            className="w-full space-y-1 cursor-pointer text-left"
            onClick={onSelectClick}
            aria-label={isSelected ? 'Deselect photo' : 'Select photo'}
            aria-pressed={isSelected}
          >
            {caption && (
              <h3 className="font-medium text-sm line-clamp-1" title={caption}>
                {caption}
              </h3>
            )}
            {filename && (
              <p className="text-[10px] text-muted-foreground truncate" title={filename}>
                {filename}
              </p>
            )}
          </button>
        ) : (
          <div className="space-y-1">
            {caption && (
              <h3 className="font-medium text-sm line-clamp-1" title={caption}>
                {caption}
              </h3>
            )}
            {filename && (
              <p className="text-[10px] text-muted-foreground truncate" title={filename}>
                {filename}
              </p>
            )}
          </div>
        )}
        <div className="flex items-center justify-between">
          <div className="space-y-1">
            <StarRating rating={userRating} onRate={handleRate} size="sm" />
            <p className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider">
              {totalRatings} {totalRatings === 1 ? 'rating' : 'ratings'} · {avgRating.toFixed(1)}{' '}
              avg
            </p>
          </div>

          <div className="flex gap-1">
            {SELECTION_COLORS.map((c) => (
              <button
                key={c.name}
                type="button"
                onClick={() => handleColorSelect(c.name, color)}
                className={cn(
                  'size-3 cursor-pointer rounded-full transition-[transform,opacity] hover:scale-125',
                  c.class,
                  color === c.name
                    ? 'ring-2 ring-offset-2 ring-primary scale-110'
                    : 'opacity-40 hover:opacity-100',
                )}
                title={`Mark as ${c.name}`}
                aria-label={`Mark as ${c.name}`}
              />
            ))}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete photo?"
        description="This photo will be permanently deleted. This cannot be undone."
        onConfirm={() => {
          setDeleteOpen(false);
          void handleDelete();
        }}
      />
    </div>
  );
}

export function PhotoCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
      <div className="aspect-4/5 w-full skeleton" />
      <div className="p-4 space-y-3">
        <div className="space-y-1">
          <div className="h-4 w-3/4 rounded skeleton" />
          <div className="h-3 w-1/2 rounded skeleton" />
        </div>
        <div className="flex items-center justify-between">
          <div className="space-y-2">
            <div className="h-4 w-24 rounded skeleton" />
            <div className="h-3 w-32 rounded skeleton" />
          </div>
          <div className="flex gap-1">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="size-3 rounded-full skeleton" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
