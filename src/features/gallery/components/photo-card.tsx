'use client';

import { useState } from 'react';
import { getPhotoDownloadUrlAction } from '@/features/admin/actions/photos';
import { usePhotoActions } from '@/features/admin/hooks/use-photo-actions';
import {
  PhotoCardCaption,
  PhotoCardFrame,
  PhotoColorMarks,
  PhotoDeleteButton,
  PhotoDownloadButton,
  PhotoRatingSummary,
} from '@/features/gallery/components/photo-card-parts';
import { StarRating } from '@/features/gallery/components/star-rating';
import { triggerDownload } from '@/features/gallery/lib/download';
import { galleryChrome, type GalleryViewRole } from '@/features/gallery/lib/gallery-selection';
import { getDisplayRating } from '@/features/gallery/lib/rating';
import { ConfirmDialog } from '@/shared/components/confirm-dialog';
import { useRemoteImageFailure } from '@/shared/components/remote-image';
import { cn, to } from '@/shared/lib/utils';

export { PhotoCardSkeleton, PhotoWatermark } from '@/features/gallery/components/photo-card-parts';

interface PhotoCardProps {
  readonly id: string;
  readonly imageUrl: string;
  readonly blurDataUrl?: string;
  readonly avgRating: number;
  readonly userRating: number;
  readonly totalRatings: number;
  readonly color?: string;
  readonly caption?: string;
  readonly filename?: string;
  readonly hasPreview?: boolean;
  readonly galleryRole?: GalleryViewRole;
  readonly mode?: string | null;
  readonly downloadsEnabled?: number | boolean | null;
  readonly watermarkEnabled?: number | boolean | null;
  readonly watermarkText?: string;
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
  blurDataUrl,
  avgRating,
  userRating,
  totalRatings,
  color,
  caption,
  filename,
  hasPreview,
  galleryRole = 'photographer',
  mode,
  downloadsEnabled,
  watermarkEnabled,
  watermarkText,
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
  const [deleteOpen, setDeleteOpen] = useState(false);
  const { failed, onFailedChange } = useRemoteImageFailure(imageUrl);
  const { handleRate, handleColorSelect, handleDelete } = usePhotoActions(id, {
    onRateOptimistic,
    onRateConfirmed,
    onColorOptimistic,
    onColorConfirmed,
    onDeleted,
  });
  const chrome = galleryChrome({
    role: galleryRole,
    mode,
    downloadsEnabled,
    watermarkEnabled,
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
      {chrome.canDownload ? <PhotoDownloadButton onDownload={handleDownload} /> : null}
      <PhotoDeleteButton canDelete={chrome.canSelect} onDelete={() => setDeleteOpen(true)} />
      <PhotoCardFrame
        imageUrl={imageUrl}
        blurDataUrl={blurDataUrl}
        caption={caption}
        filename={filename}
        failed={failed}
        isSelected={isSelected}
        selectionMode={selectionMode}
        watermarkText={chrome.showWatermark ? watermarkText : undefined}
        missingPreview={galleryRole === 'photographer' && hasPreview === false}
        onFailedChange={onFailedChange}
        onImageClick={onImageClick}
      />

      <div className="p-4 space-y-3">
        <PhotoCardCaption
          caption={caption}
          filename={filename}
          selectionMode={selectionMode}
          isSelected={isSelected}
          onSelectClick={onSelectClick}
        />
        {chrome.canRate || chrome.canColor ? (
          <div className="flex items-center justify-between">
            {chrome.canRate ? (
              <div className="space-y-1">
                <StarRating
                  rating={getDisplayRating({ avgRating, userRating })}
                  onRate={handleRate}
                  size="sm"
                />
                <PhotoRatingSummary totalRatings={totalRatings} avgRating={avgRating} />
              </div>
            ) : null}
            {chrome.canColor ? (
              <PhotoColorMarks color={color} onSelect={handleColorSelect} />
            ) : null}
          </div>
        ) : null}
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
