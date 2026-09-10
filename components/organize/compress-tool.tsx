'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { FolderField } from '@/components/organize/folder-field';
import {
  executeCompressInDirectory,
  planCompressTargets,
} from '@/lib/organize/compress-browser';
import {
  isFileSystemAccessSupported,
  listDirectoryFilenames,
  pickDirectory,
} from '@/lib/organize/fs/browser';

export function CompressTool() {
  const [sourceFolder, setSourceFolder] = useState<FileSystemDirectoryHandle | null>(null);
  const [destinationFolder, setDestinationFolder] = useState<FileSystemDirectoryHandle | null>(null);
  const [quality, setQuality] = useState(70);
  const [maxLongEdge, setMaxLongEdge] = useState(2400);
  const [running, setRunning] = useState(false);

  async function handlePickSource() {
    const picked = await pickDirectory();
    if (picked) setSourceFolder(picked);
  }

  async function handlePickDestination() {
    const picked = await pickDirectory();
    if (picked) setDestinationFolder(picked);
  }

  async function handleRun() {
    if (!sourceFolder || !destinationFolder) return;
    setRunning(true);
    try {
      const filenames = await listDirectoryFilenames(sourceFolder);
      const targets = planCompressTargets(filenames, destinationFolder.name);
      if (targets.length === 0) {
        toast.error('No compressible images found');
        return;
      }
      const written = await executeCompressInDirectory(
        sourceFolder,
        destinationFolder,
        targets.map((target) => target.source),
        { quality, maxLongEdge }
      );
      toast.success(`Compressed ${written.length} photo(s)`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Compress failed');
    } finally {
      setRunning(false);
    }
  }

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
        Create compressed JPG copies in a new folder to save space before uploading.
      </p>
      <div className='grid gap-3 sm:grid-cols-2'>
        <FolderField label='Source folder' folderName={sourceFolder?.name ?? null} onPick={handlePickSource} />
        <FolderField
          label='Output folder'
          folderName={destinationFolder?.name ?? null}
          onPick={handlePickDestination}
        />
      </div>
      <div className='grid gap-3 sm:grid-cols-2'>
        <div className='flex flex-col gap-1.5'>
          <div className='flex items-center justify-between text-xs'>
            <span className='font-medium text-muted-foreground'>Quality</span>
            <span className='tabular-nums text-muted-foreground'>{quality}</span>
          </div>
          <Slider
            value={quality}
            min={30}
            max={95}
            step={1}
            onValueChange={(value) => setQuality(typeof value === 'number' ? value : quality)}
          />
        </div>
        <div className='flex flex-col gap-1.5'>
          <div className='flex items-center justify-between text-xs'>
            <span className='font-medium text-muted-foreground'>Max long edge</span>
            <span className='tabular-nums text-muted-foreground'>{maxLongEdge}px</span>
          </div>
          <Slider
            value={maxLongEdge}
            min={1200}
            max={4000}
            step={100}
            onValueChange={(value) => setMaxLongEdge(typeof value === 'number' ? value : maxLongEdge)}
          />
        </div>
      </div>
      <Button
        type='button'
        size='sm'
        onClick={handleRun}
        disabled={!sourceFolder || !destinationFolder || running}
        className='self-start'
      >
        {running ? 'Compressing…' : 'Compress photos'}
      </Button>
    </div>
  );
}
