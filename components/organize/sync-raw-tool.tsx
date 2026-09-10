'use client';

import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import Image from 'next/image';
import { ChevronLeft, ChevronRight, Maximize2, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { FolderField } from '@/components/organize/folder-field';
import { executeDeleteSyncRaw } from '@/lib/organize/execute';
import {
  isFileSystemAccessSupported,
  listDirectoryFilenames,
  pickDirectory,
  readDirectoryFile,
} from '@/lib/organize/fs/browser';
import { listJpegFilenames, planDeleteForJpeg } from '@/lib/organize/sync-raw';
import { findCompanionRaw, getStem } from '@/lib/organize/stems';

export function SyncRawTool() {
  const [rawFolder, setRawFolder] = useState<FileSystemDirectoryHandle | null>(null);
  const [jpegFolder, setJpegFolder] = useState<FileSystemDirectoryHandle | null>(null);
  const [jpegFilenames, setJpegFilenames] = useState<string[]>([]);
  const [rawFilenames, setRawFilenames] = useState<string[]>([]);
  const [index, setIndex] = useState(0);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  const jpegs = useMemo(() => listJpegFilenames(jpegFilenames), [jpegFilenames]);
  const current = jpegs[index] ?? null;
  const companionRaw = current ? findCompanionRaw(current, rawFilenames) : null;

  useEffect(() => {
    if (!jpegFolder) {
      setJpegFilenames([]);
      setIndex(0);
      setFullscreen(false);
      return;
    }
    void listDirectoryFilenames(jpegFolder).then((names) => {
      setJpegFilenames(names);
      setIndex(0);
      if (listJpegFilenames(names).length > 0) setFullscreen(true);
    });
  }, [jpegFolder]);

  useEffect(() => {
    if (!rawFolder) {
      setRawFilenames([]);
      return;
    }
    void listDirectoryFilenames(rawFolder).then(setRawFilenames);
  }, [rawFolder]);

  useEffect(() => {
    if (!jpegFolder || !current) {
      setPreviewUrl(null);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;

    void readDirectoryFile(jpegFolder, current)
      .then((file) => {
        objectUrl = URL.createObjectURL(file);
        if (!cancelled) setPreviewUrl(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setPreviewUrl(null);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [jpegFolder, current]);

  async function handlePickRawFolder() {
    const picked = await pickDirectory();
    if (picked) setRawFolder(picked);
  }

  async function handlePickJpegFolder() {
    const picked = await pickDirectory();
    if (picked) setJpegFolder(picked);
  }

  async function refreshListings() {
    if (jpegFolder) {
      const names = await listDirectoryFilenames(jpegFolder);
      setJpegFilenames(names);
      const nextJpegs = listJpegFilenames(names);
      setIndex((value) => Math.min(value, Math.max(nextJpegs.length - 1, 0)));
      if (nextJpegs.length === 0) setFullscreen(false);
    }
    if (rawFolder) {
      setRawFilenames(await listDirectoryFilenames(rawFolder));
    }
  }

  async function handleDelete() {
    if (!jpegFolder || !current) return;
    const plan = planDeleteForJpeg(current, rawFilenames);
    setRunning(true);
    try {
      await executeDeleteSyncRaw(jpegFolder, plan.jpeg, rawFolder, plan.raw);
      await refreshListings();
      toast.success(getStem(plan.jpeg));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Move to Bin failed');
    } finally {
      setRunning(false);
    }
  }

  const goPrevious = useEffectEvent(() => {
    setIndex((value) => Math.max(value - 1, 0));
  });

  const goNext = useEffectEvent(() => {
    setIndex((value) => Math.min(value + 1, Math.max(jpegs.length - 1, 0)));
  });

  const deleteCurrent = useEffectEvent(() => {
    if (!running) void handleDelete();
  });

  useEffect(() => {
    if (!fullscreen) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setFullscreen(false);
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        goPrevious();
        return;
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        goNext();
        return;
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        deleteCurrent();
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreen]);

  if (!isFileSystemAccessSupported()) {
    return (
      <p className='text-sm text-muted-foreground'>
        Folder selection requires a Chromium-based browser with File System Access support.
      </p>
    );
  }

  return (
    <div className='flex flex-col gap-4'>
      <p className='text-sm text-muted-foreground'>
        Scroll through JPGs and send rejects to Bin. Matching RAW files are moved to Bin in the RAW folder.
      </p>

      <div className='grid gap-3 sm:grid-cols-2'>
        <FolderField label='RAW folder' folderName={rawFolder?.name ?? null} onPick={handlePickRawFolder} />
        <FolderField label='JPG folder' folderName={jpegFolder?.name ?? null} onPick={handlePickJpegFolder} />
      </div>

      {jpegFolder && jpegs.length === 0 && (
        <p className='text-sm text-muted-foreground'>No JPG files found in this folder.</p>
      )}

      {jpegFolder && !rawFolder && jpegs.length > 0 && (
        <p className='text-sm text-muted-foreground'>Select the RAW folder to match companion files.</p>
      )}

      {current && !fullscreen && (
        <div className='flex flex-col gap-3'>
          <button
            type='button'
            onClick={() => setFullscreen(true)}
            className='relative mx-auto h-[min(42vh,22rem)] w-full max-w-2xl overflow-hidden rounded-md bg-muted'
          >
            {previewUrl ? (
              <Image src={previewUrl} alt={current} fill className='object-contain' unoptimized />
            ) : (
              <div className='flex size-full items-center justify-center text-sm text-muted-foreground'>
                Preview unavailable
              </div>
            )}
            <span className='absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md bg-background/80 px-2 py-1 text-xs'>
              <Maximize2 className='size-3.5' />
              Full screen
            </span>
          </button>
          <div className='flex flex-wrap items-center gap-2'>
            <Button type='button' variant='outline' size='sm' disabled={index <= 0 || running} onClick={goPrevious}>
              <ChevronLeft className='size-4' />
              Previous
            </Button>
            <Button
              type='button'
              variant='outline'
              size='sm'
              disabled={index >= jpegs.length - 1 || running}
              onClick={goNext}
            >
              Next
              <ChevronRight className='size-4' />
            </Button>
            <Button type='button' variant='destructive' size='sm' disabled={running} onClick={handleDelete}>
              <Trash2 className='size-4' />
              Bin{companionRaw ? ' + RAW' : ''}
            </Button>
            <span className='ml-auto text-xs tabular-nums text-muted-foreground'>
              {index + 1} / {jpegs.length}
            </span>
          </div>
        </div>
      )}

      {fullscreen && current && (
        <div className='fixed inset-0 z-400 flex flex-col bg-black text-white'>
          <div className='flex items-center gap-3 px-4 py-3'>
            <div className='min-w-0 flex-1'>
              <p className='truncate text-sm font-medium'>{current}</p>
              <p className='truncate text-xs text-white/60'>
                {!rawFolder
                  ? 'RAW folder not selected'
                  : companionRaw
                    ? `RAW: ${companionRaw}`
                    : 'No matching RAW'}
              </p>
            </div>
            <span className='shrink-0 text-xs tabular-nums text-white/60'>
              {index + 1} / {jpegs.length}
            </span>
            <Button
              type='button'
              variant='ghost'
              size='icon-sm'
              className='text-white hover:bg-white/10 hover:text-white'
              onClick={() => setFullscreen(false)}
            >
              <X className='size-4' />
              <span className='sr-only'>Exit full screen</span>
            </Button>
          </div>

          <div className='relative min-h-0 flex-1'>
            {previewUrl ? (
              <Image src={previewUrl} alt={current} fill className='object-contain' unoptimized priority />
            ) : (
              <div className='flex size-full items-center justify-center text-sm text-white/60'>
                Preview unavailable
              </div>
            )}
          </div>

          <div className='flex flex-wrap items-center justify-center gap-2 px-4 py-4'>
            <Button
              type='button'
              variant='secondary'
              size='sm'
              disabled={index <= 0 || running}
              onClick={goPrevious}
              className='gap-1'
            >
              <ChevronLeft className='size-4' />
              Previous
            </Button>
            <Button
              type='button'
              variant='secondary'
              size='sm'
              disabled={index >= jpegs.length - 1 || running}
              onClick={goNext}
              className='gap-1'
            >
              Next
              <ChevronRight className='size-4' />
            </Button>
            <Button
              type='button'
              variant='destructive'
              size='sm'
              disabled={running}
              onClick={handleDelete}
              className='gap-1'
            >
              <Trash2 className='size-4' />
              Bin{companionRaw ? ' + RAW' : ''}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
