'use client';

import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Image as ImageIcon, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { UPLOAD_ACCEPT } from '@/lib/photo-editor/raw-formats';
import {
  listLocalEditRecents,
  loadLocalEditRecent,
  removeLocalEditRecent,
  type LocalEditRecentSummary,
} from '@/lib/photo-editor/local-edit-session';
import { cn } from '@/lib/utils';

interface LocalEditPickerProps {
  readonly onFile: (file: File) => void;
}

interface RecentRow {
  readonly id: string;
  readonly name: string;
  readonly thumbnailUrl: string | null;
  readonly editedAt: number;
}

let editedAtFormatter: Intl.DateTimeFormat | undefined;

function formatEditedAt(editedAt: number): string {
  try {
    editedAtFormatter ??= new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    return editedAtFormatter.format(editedAt);
  } catch {
    return '';
  }
}

export function LocalEditPicker({ onFile }: LocalEditPickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [recents, setRecents] = useState<RecentRow[]>([]);

  useEffect(() => {
    let cancelled = false;
    const urls: string[] = [];

    void (async () => {
      const items = await listLocalEditRecents();
      if (cancelled) return;
      const rows = items.map((item: LocalEditRecentSummary) => {
        const thumbnailUrl = item.thumbnail ? URL.createObjectURL(item.thumbnail) : null;
        if (thumbnailUrl) urls.push(thumbnailUrl);
        return {
          id: item.id,
          name: item.name,
          thumbnailUrl,
          editedAt: item.editedAt,
        };
      });
      if (cancelled) {
        for (const url of urls) URL.revokeObjectURL(url);
        return;
      }
      setRecents(rows);
    })();

    return () => {
      cancelled = true;
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, []);

  function takeFirstFile(files: FileList | null) {
    const file = files?.[0];
    if (file) onFile(file);
  }

  async function handleOpenRecent(id: string) {
    const file = await loadLocalEditRecent(id);
    if (file) onFile(file);
  }

  async function handleRemoveRecent(id: string) {
    await removeLocalEditRecent(id);
    setRecents((prev) => {
      const removed = prev.find((row) => row.id === id);
      if (removed?.thumbnailUrl) URL.revokeObjectURL(removed.thumbnailUrl);
      return prev.filter((row) => row.id !== id);
    });
  }

  return (
    <div className='flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-10'>
      <div className='flex w-full max-w-lg flex-col gap-8'>
        <div
          className={cn(
            'flex w-full flex-col items-center gap-4 rounded-xl border border-dashed border-border bg-muted/30 px-8 py-16 text-center transition-colors',
            isDragging && 'border-primary bg-primary/5'
          )}
          onDragEnter={(event) => {
            event.preventDefault();
            setIsDragging(true);
          }}
          onDragOver={(event) => {
            event.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={(event) => {
            event.preventDefault();
            setIsDragging(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            setIsDragging(false);
            takeFirstFile(event.dataTransfer.files);
          }}
        >
          <ImagePlus className='size-10 text-muted-foreground' />
          <div className='space-y-1'>
            <h1 className='text-lg font-semibold tracking-tight'>Edit a photo locally</h1>
            <p className='text-sm text-muted-foreground'>Drop an image or RAW file here</p>
            <p className='text-xs text-muted-foreground'>Works offline after the first visit.</p>
          </div>
          <input
            ref={inputRef}
            type='file'
            accept={UPLOAD_ACCEPT}
            className='hidden'
            onChange={(event) => {
              takeFirstFile(event.target.files);
              event.target.value = '';
            }}
          />
          <Button onClick={() => inputRef.current?.click()}>Choose file</Button>
        </div>

        {recents.length > 0 && (
          <div className='space-y-3'>
            <h2 className='text-sm font-medium text-muted-foreground'>Recent</h2>
            <ul className='divide-y divide-border overflow-hidden rounded-xl border border-border bg-muted/20'>
              {recents.map((item) => (
                <li key={item.id} className='flex items-center gap-3 px-3 py-2.5'>
                  <button
                    type='button'
                    className='flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left transition-colors hover:opacity-90'
                    onClick={() => void handleOpenRecent(item.id)}
                  >
                    <span className='flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted'>
                      {item.thumbnailUrl ? (
                        <img src={item.thumbnailUrl} alt='' className='size-full object-cover' />
                      ) : (
                        <ImageIcon className='size-5 text-muted-foreground' />
                      )}
                    </span>
                    <span className='min-w-0 flex-1'>
                      <span className='block truncate text-sm font-medium'>{item.name}</span>
                      <span className='block truncate text-xs text-muted-foreground'>
                        {formatEditedAt(item.editedAt)}
                      </span>
                    </span>
                  </button>
                  <Button
                    type='button'
                    variant='ghost'
                    size='icon'
                    className='size-8 shrink-0 text-muted-foreground hover:text-destructive'
                    title='Remove from recent'
                    onClick={() => void handleRemoveRecent(item.id)}
                  >
                    <X className='size-4' />
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
