'use client';

import { Check, Folder, Pencil, Trash2 } from 'lucide-react';
import { Link } from 'next-view-transitions';
import { RemoteImage, useRemoteImageFailure } from '@/shared/components/remote-image';
import { Button } from '@/shared/ui/button';
import { Card, CardHeader, CardTitle } from '@/shared/ui/card';
import { Input } from '@/shared/ui/input';

export type GalleryMode = 'easy' | 'pro';
export type GalleryStatus = 'proof' | 'delivery';

export type GalleryListItem = {
  id: string;
  name: string;
  slug: string;
  photoCount: number;
  previewUrl: string | null;
  previewBlurDataUrl?: string | null;
  mode?: GalleryMode;
  status?: GalleryStatus;
};

function GalleryCover({
  gallery,
  onOpen,
  onPreviewFailed,
}: {
  readonly gallery: GalleryListItem;
  readonly onOpen: () => void;
  readonly onPreviewFailed?: (failed: boolean) => void;
}) {
  const { failed, onFailedChange } = useRemoteImageFailure(gallery.previewUrl ?? '');

  const handleFailed = (next: boolean) => {
    onFailedChange(next);
    onPreviewFailed?.(next);
  };

  return (
    <div className="relative aspect-video overflow-hidden bg-muted">
      {gallery.previewUrl ? (
        <RemoteImage
          src={gallery.previewUrl}
          blurDataUrl={gallery.previewBlurDataUrl ?? undefined}
          alt=""
          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
          className="object-cover transition-[scale] duration-300 ease-out-strong group-hover:scale-103"
          onFailedChange={handleFailed}
        />
      ) : (
        <div className="flex size-full items-center justify-center text-muted-foreground">
          <Folder className="size-10" />
        </div>
      )}
      {failed ? null : (
        <Link
          href={`/gallery/${gallery.slug}`}
          prefetch={true}
          aria-label={gallery.name}
          onClick={onOpen}
          className="absolute inset-0 cursor-pointer"
        />
      )}
      <div className="pointer-events-none absolute right-2 bottom-2 z-30 rounded bg-black/60 px-2 py-1 text-[10px] text-white backdrop-blur">
        {gallery.photoCount} photos
      </div>
    </div>
  );
}

function galleryModeLabel(mode: GalleryMode | undefined) {
  if (mode === 'pro') return 'Pro';
  if (mode === 'easy') return 'Easy';
  return null;
}

function galleryStatusLabel(status: GalleryStatus | undefined) {
  if (status === 'delivery') return 'Delivery';
  if (status === 'proof') return 'Proof';
  return null;
}

function GalleryCardEditor({
  galleryName,
  editingName,
  onEditingNameChange,
  onSaveName,
}: {
  readonly galleryName: string;
  readonly editingName: string;
  readonly onEditingNameChange: (name: string) => void;
  readonly onSaveName: () => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <Input value={editingName} onChange={(e) => onEditingNameChange(e.target.value)} autoFocus />
      <Button size="icon-xs" aria-label={`Save ${galleryName}`} onClick={onSaveName}>
        <Check className="size-4" />
      </Button>
    </div>
  );
}

function GalleryCardTitle({
  gallery,
  previewFailed,
  onOpen,
}: {
  readonly gallery: GalleryListItem;
  readonly previewFailed: boolean;
  readonly onOpen: () => void;
}) {
  return (
    <CardTitle className="text-base truncate">
      {previewFailed ? (
        <Link href={`/gallery/${gallery.slug}`} prefetch={true} onClick={onOpen}>
          {gallery.name}
        </Link>
      ) : (
        gallery.name
      )}
    </CardTitle>
  );
}

function GalleryCardMeta({ gallery }: { readonly gallery: GalleryListItem }) {
  const modeLabel = galleryModeLabel(gallery.mode);
  const statusLabel = galleryStatusLabel(gallery.status);
  if (!modeLabel && !statusLabel) return null;
  return (
    <p className="text-xs text-muted-foreground">
      {modeLabel}
      {modeLabel && statusLabel ? ' · ' : null}
      {statusLabel}
    </p>
  );
}

function GalleryCardActions({
  galleryName,
  onStartEdit,
  onAskDelete,
}: {
  readonly galleryName: string;
  readonly onStartEdit: () => void;
  readonly onAskDelete: () => void;
}) {
  return (
    <div className="flex items-center gap-1 transition-opacity">
      <Button
        size="icon-xs"
        variant="ghost"
        aria-label={`Rename ${galleryName}`}
        onClick={onStartEdit}
      >
        <Pencil className="size-4" />
      </Button>
      <Button
        size="icon-xs"
        variant="ghost"
        className="text-destructive hover:bg-destructive/10"
        aria-label={`Delete ${galleryName}`}
        onClick={onAskDelete}
      >
        <Trash2 className="size-4" />
      </Button>
    </div>
  );
}

function GalleryCardSummary({
  gallery,
  previewFailed,
  onOpen,
  onStartEdit,
  onAskDelete,
}: {
  readonly gallery: GalleryListItem;
  readonly previewFailed: boolean;
  readonly onOpen: () => void;
  readonly onStartEdit: () => void;
  readonly onAskDelete: () => void;
}) {
  return (
    <div className="flex items-center justify-between">
      <div className="min-w-0">
        <GalleryCardTitle gallery={gallery} previewFailed={previewFailed} onOpen={onOpen} />
        <GalleryCardMeta gallery={gallery} />
      </div>
      <GalleryCardActions
        galleryName={gallery.name}
        onStartEdit={onStartEdit}
        onAskDelete={onAskDelete}
      />
    </div>
  );
}

export function GalleryCard({
  gallery,
  isEditing,
  editingName,
  previewFailed,
  onOpen,
  onPreviewFailed,
  onEditingNameChange,
  onSaveName,
  onStartEdit,
  onAskDelete,
}: {
  readonly gallery: GalleryListItem;
  readonly isEditing: boolean;
  readonly editingName: string;
  readonly previewFailed: boolean;
  readonly onOpen: () => void;
  readonly onPreviewFailed: (failed: boolean) => void;
  readonly onEditingNameChange: (name: string) => void;
  readonly onSaveName: () => void;
  readonly onStartEdit: () => void;
  readonly onAskDelete: () => void;
}) {
  return (
    <Card className="overflow-hidden group hover:border-primary transition-colors">
      <GalleryCover gallery={gallery} onOpen={onOpen} onPreviewFailed={onPreviewFailed} />
      <CardHeader className="p-4 space-y-0">
        {isEditing ? (
          <GalleryCardEditor
            galleryName={gallery.name}
            editingName={editingName}
            onEditingNameChange={onEditingNameChange}
            onSaveName={onSaveName}
          />
        ) : (
          <GalleryCardSummary
            gallery={gallery}
            previewFailed={previewFailed}
            onOpen={onOpen}
            onStartEdit={onStartEdit}
            onAskDelete={onAskDelete}
          />
        )}
      </CardHeader>
    </Card>
  );
}
