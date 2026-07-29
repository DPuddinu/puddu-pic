'use client';

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { listGalleriesAction } from '@/actions/galleries';
import { useOnlineStatus } from '@/hooks/use-online-status';

interface GalleryOption {
  readonly id: string;
  readonly name: string;
}

interface SaveDialogProps {
  readonly open: boolean;
  readonly filename: string;
  readonly isSaving: boolean;
  readonly isLocal: boolean;
  readonly canSaveToGallery: boolean;
  readonly defaultGalleryId?: string;
  readonly onFilenameChange: (value: string) => void;
  readonly onOpenChange: (open: boolean) => void;
  readonly onDownload: () => Promise<void>;
  readonly onSaveToGallery: (galleryId: string) => Promise<void>;
}

export function SaveDialog({
  open,
  filename,
  isSaving,
  isLocal,
  canSaveToGallery,
  defaultGalleryId,
  onFilenameChange,
  onOpenChange,
  onDownload,
  onSaveToGallery,
}: SaveDialogProps) {
  const online = useOnlineStatus();
  const gallerySaveAvailable = canSaveToGallery && online;
  const [error, setError] = useState<string | null>(null);
  const [galleries, setGalleries] = useState<GalleryOption[]>([]);
  const [selectedGalleryId, setSelectedGalleryId] = useState(defaultGalleryId ?? '');
  const [galleriesReady, setGalleriesReady] = useState(false);
  const [prevOpen, setPrevOpen] = useState(open);

  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setGalleriesReady(false);
      setError(null);
    }
  }

  const galleriesLoading = open && gallerySaveAvailable && !galleriesReady;

  useEffect(() => {
    if (!open || !gallerySaveAvailable) return;
    let cancelled = false;
    listGalleriesAction()
      .then((items) => {
        if (cancelled) return;
        const options = items.map((g) => ({ id: g.id, name: g.name }));
        setGalleries(options);
        setSelectedGalleryId((current) => {
          if (current && options.some((g) => g.id === current)) return current;
          if (defaultGalleryId && options.some((g) => g.id === defaultGalleryId)) return defaultGalleryId;
          return options[0]?.id ?? '';
        });
        setGalleriesReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        setGalleries([]);
        setGalleriesReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [open, gallerySaveAvailable, defaultGalleryId]);

  async function handleDownload() {
    if (isSaving) return;
    if (!filename.trim()) {
      setError('Filename is required');
      return;
    }
    setError(null);
    try {
      await onDownload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to download photo');
    }
  }

  async function handleSaveToGallery() {
    if (isSaving) return;
    if (!filename.trim()) {
      setError('Filename is required');
      return;
    }
    if (!selectedGalleryId) {
      setError('Select a gallery');
      return;
    }
    setError(null);
    try {
      await onSaveToGallery(selectedGalleryId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save photo');
    }
  }

  const title = isLocal ? 'Download edited photo' : 'Save as new photo';
  const description = isLocal
    ? online
      ? 'Download the edited JPEG to your device. Optionally save a copy to a gallery if you are signed in as admin.'
      : 'You are offline. Download the edited JPEG to this device.'
    : 'The original photo is never modified. This creates a new photo in the gallery.';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <Input
          autoFocus
          value={filename}
          onChange={(event) => onFilenameChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || isSaving) return;
            if (isLocal) void handleDownload();
            else void handleSaveToGallery();
          }}
          placeholder='filename.jpg'
        />
        {gallerySaveAvailable && (isLocal || !defaultGalleryId) && (
          <div className='space-y-1.5'>
            <label htmlFor='save-gallery' className='text-xs font-medium text-muted-foreground'>
              Gallery
            </label>
            <select
              id='save-gallery'
              className='flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
              value={selectedGalleryId}
              onChange={(event) => setSelectedGalleryId(event.target.value)}
              disabled={galleriesLoading || isSaving}
            >
              {galleriesLoading && <option value=''>Loading galleries…</option>}
              {!galleriesLoading && galleries.length === 0 && <option value=''>No galleries</option>}
              {galleries.map((gallery) => (
                <option key={gallery.id} value={gallery.id}>
                  {gallery.name}
                </option>
              ))}
            </select>
          </div>
        )}
        {error && <p className='text-xs text-destructive'>{error}</p>}
        <DialogFooter>
          <Button variant='outline' onClick={() => onOpenChange(false)} disabled={isSaving}>
            Cancel
          </Button>
          {isLocal ? (
            <>
              {gallerySaveAvailable && (
                <Button variant='secondary' onClick={() => void handleSaveToGallery()} disabled={isSaving || !selectedGalleryId}>
                  {isSaving && <Loader2 className='size-3.5 animate-spin' />}
                  Save to gallery
                </Button>
              )}
              <Button onClick={() => void handleDownload()} disabled={isSaving}>
                {isSaving && <Loader2 className='size-3.5 animate-spin' />}
                Download
              </Button>
            </>
          ) : (
            <Button onClick={() => void handleSaveToGallery()} disabled={isSaving || !selectedGalleryId || !online}>
              {isSaving && <Loader2 className='size-3.5 animate-spin' />}
              Save
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
