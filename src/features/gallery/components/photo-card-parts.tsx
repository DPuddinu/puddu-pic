'use client';

import { Check, Download, Trash2 } from 'lucide-react';
import { RemoteImage } from '@/shared/components/remote-image';
import { SELECTION_COLORS } from '@/features/gallery/lib/selection-colors';
import { cn } from '@/shared/lib/utils';

function photoAlt(caption: string | undefined, filename: string | undefined) {
  return caption || filename || 'Photo';
}

function photoOpenLabel(selectionMode: boolean | undefined, isSelected: boolean | undefined) {
  if (!selectionMode) return 'View photo';
  if (isSelected) return 'Deselect photo';
  return 'Select photo';
}

export function PhotoWatermark({ text }: { readonly text: string }) {
  if (!text) return null;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
      <div className="flex size-full flex-wrap content-around justify-around gap-8 p-4 opacity-30">
        {Array.from({ length: 12 }).map((_, index) => (
          <span
            key={`watermark-${String(index)}`}
            className="rotate-[-24deg] text-sm font-medium text-white mix-blend-difference"
          >
            {text}
          </span>
        ))}
      </div>
    </div>
  );
}

export function PhotoDownloadButton({
  onDownload,
}: {
  readonly onDownload: (event: React.MouseEvent) => void;
}) {
  return (
    <button
      type="button"
      onClick={onDownload}
      className="absolute left-2 top-2 z-10 cursor-pointer rounded-full bg-black/60 p-1.5 text-white transition-opacity hover:bg-black/80"
      title="Download photo"
      aria-label="Download photo"
    >
      <Download className="size-4" />
    </button>
  );
}

export function PhotoDeleteButton({
  canDelete,
  onDelete,
}: {
  readonly canDelete: boolean;
  readonly onDelete: () => void;
}) {
  if (!canDelete) return null;
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onDelete();
      }}
      className="absolute right-2 top-2 z-10 cursor-pointer rounded-full bg-destructive/90 p-1.5 text-destructive-foreground transition-opacity"
      title="Delete photo"
      aria-label="Delete photo"
    >
      <Trash2 className="size-4" />
    </button>
  );
}

function PhotoCaptionText({
  caption,
  filename,
}: {
  readonly caption?: string;
  readonly filename?: string;
}) {
  return (
    <>
      {caption ? (
        <h3 className="font-medium text-sm line-clamp-1" title={caption}>
          {caption}
        </h3>
      ) : null}
      {filename ? (
        <p className="text-[10px] text-muted-foreground truncate" title={filename}>
          {filename}
        </p>
      ) : null}
    </>
  );
}

export function PhotoCardCaption({
  caption,
  filename,
  selectionMode,
  isSelected,
  onSelectClick,
}: {
  readonly caption?: string;
  readonly filename?: string;
  readonly selectionMode?: boolean;
  readonly isSelected?: boolean;
  readonly onSelectClick?: (event: React.SyntheticEvent) => void;
}) {
  if (selectionMode) {
    return (
      <button
        type="button"
        className="w-full space-y-1 cursor-pointer text-left"
        onClick={onSelectClick}
        aria-label={isSelected ? 'Deselect photo' : 'Select photo'}
        aria-pressed={isSelected}
      >
        <PhotoCaptionText caption={caption} filename={filename} />
      </button>
    );
  }

  return (
    <div className="space-y-1">
      <PhotoCaptionText caption={caption} filename={filename} />
    </div>
  );
}

export function PhotoCardFrame({
  imageUrl,
  blurDataUrl,
  caption,
  filename,
  failed,
  isSelected,
  selectionMode,
  watermarkText,
  missingPreview,
  onFailedChange,
  onImageClick,
}: {
  readonly imageUrl: string;
  readonly blurDataUrl?: string;
  readonly caption?: string;
  readonly filename?: string;
  readonly failed: boolean;
  readonly isSelected?: boolean;
  readonly selectionMode?: boolean;
  readonly watermarkText?: string;
  readonly missingPreview?: boolean;
  readonly onFailedChange: (failed: boolean) => void;
  readonly onImageClick?: () => void;
}) {
  return (
    <div className="relative z-0 aspect-4/5 w-full overflow-hidden bg-muted transition-[scale] duration-160 ease-out-strong active:scale-[0.98]">
      {imageUrl ? (
        <RemoteImage
          src={imageUrl}
          blurDataUrl={blurDataUrl}
          alt={photoAlt(caption, filename)}
          sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
          className={cn('object-cover group-hover:scale-103', isSelected && 'opacity-80')}
          onFailedChange={onFailedChange}
        />
      ) : null}
      {watermarkText ? <PhotoWatermark text={watermarkText} /> : null}
      {missingPreview ? (
        <span className="absolute bottom-2 left-2 z-20 rounded-md bg-black/70 px-2 py-0.5 text-[10px] font-medium text-white">
          No preview
        </span>
      ) : null}
      {failed ? null : (
        <button
          className={cn(
            'absolute inset-0 outline-none focus-visible:ring-2 focus-visible:ring-primary',
            selectionMode ? 'cursor-pointer' : 'cursor-zoom-in',
          )}
          onClick={onImageClick}
          type="button"
          aria-label={photoOpenLabel(selectionMode, isSelected)}
          aria-pressed={selectionMode ? Boolean(isSelected) : undefined}
        />
      )}
      {isSelected ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-primary/20 transition-opacity duration-150 ease-out-strong starting:opacity-0">
          <div className="rounded-full bg-primary p-2 text-white transition-[scale] duration-150 ease-out-strong starting:scale-90">
            <Check className="size-6" />
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function PhotoColorMarks({
  color,
  onSelect,
}: {
  readonly color?: string;
  readonly onSelect: (name: string, current: string | undefined) => void;
}) {
  return (
    <div className="flex gap-1">
      {SELECTION_COLORS.map((swatch) => (
        <button
          key={swatch.name}
          type="button"
          onClick={() => onSelect(swatch.name, color)}
          className={cn(
            'size-3 cursor-pointer rounded-full transition-[scale,opacity,box-shadow] duration-160 ease-out-strong hover:scale-125 active:scale-90',
            swatch.class,
            color === swatch.name
              ? 'ring-2 ring-offset-2 ring-primary scale-110'
              : 'opacity-40 hover:opacity-100',
          )}
          title={`Mark as ${swatch.name}`}
          aria-label={`Mark as ${swatch.name}`}
        />
      ))}
    </div>
  );
}

export function PhotoRatingSummary({
  totalRatings,
  avgRating,
}: {
  readonly totalRatings: number;
  readonly avgRating: number;
}) {
  const ratingLabel = totalRatings === 1 ? 'rating' : 'ratings';
  return (
    <p className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider">
      {totalRatings} {ratingLabel} · {avgRating.toFixed(1)} avg
    </p>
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
