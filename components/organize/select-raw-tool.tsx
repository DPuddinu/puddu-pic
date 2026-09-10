'use client';

import { useState } from 'react';
import { FileText } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FolderField } from '@/components/organize/folder-field';
import { executeSelectRaw } from '@/lib/organize/execute';
import {
  isFileSystemAccessSupported,
  listDirectoryFilenames,
  pickDirectory,
  pickTextFile,
} from '@/lib/organize/fs/browser';
import {
  defaultSelectRawFolderName,
  parseFilenameList,
  planSelectRaw,
} from '@/lib/organize/select-raw';
import { listRawFilenames } from '@/lib/organize/stems';

export function SelectRawTool() {
  const [sourceFolder, setSourceFolder] = useState<FileSystemDirectoryHandle | null>(null);
  const [filenameList, setFilenameList] = useState('');
  const [targetFolder, setTargetFolder] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [running, setRunning] = useState(false);

  async function handlePickSource() {
    const picked = await pickDirectory();
    if (!picked) return;
    setSourceFolder(picked);
    setTargetFolder(defaultSelectRawFolderName(picked.name));
  }

  async function handlePickListFile() {
    const file = await pickTextFile();
    if (!file) return;
    const text = await file.text();
    setFilenameList(text);
  }

  function handleOpenDialog() {
    if (!sourceFolder) return;
    const selected = parseFilenameList(filenameList);
    if (selected.length === 0) {
      toast.error('Add at least one filename');
      return;
    }
    setTargetFolder((current) => current.trim() || defaultSelectRawFolderName(sourceFolder.name));
    setDialogOpen(true);
  }

  async function handleConfirm() {
    if (!sourceFolder) return;
    const destination = targetFolder.trim();
    if (!destination) {
      toast.error('Enter a destination folder name');
      return;
    }

    const selected = parseFilenameList(filenameList);
    if (selected.length === 0) {
      toast.error('Add at least one filename');
      return;
    }

    setRunning(true);
    try {
      const filenames = await listDirectoryFilenames(sourceFolder);
      const plan = planSelectRaw(selected, listRawFilenames(filenames));
      if (plan.length === 0) {
        toast.error('No matching RAW files found');
        return;
      }
      const moved = await executeSelectRaw(sourceFolder, plan, { targetFolder: destination });
      toast.success(`Moved ${moved.length} RAW file(s) to ${destination}/`);
      setDialogOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Select RAW failed');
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
        Paste a selection string, then move matching RAW files into a named subfolder.
      </p>
      <FolderField label='Source folder' folderName={sourceFolder?.name ?? null} onPick={handlePickSource} />
      <div className='flex flex-col gap-1.5'>
        <div className='flex items-center justify-between gap-2'>
          <span className='text-xs font-medium text-muted-foreground'>Selection string</span>
          <Button type='button' variant='ghost' size='sm' onClick={handlePickListFile} className='h-7 gap-1.5 px-2'>
            <FileText className='size-3.5' />
            Load file
          </Button>
        </div>
        <textarea
          value={filenameList}
          onChange={(event) => setFilenameList(event.target.value)}
          rows={5}
          placeholder={'IMG_0001.jpg, IMG_0002.jpg'}
          className='max-h-48 min-h-24 w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2'
        />
      </div>
      <Button
        type='button'
        size='sm'
        onClick={handleOpenDialog}
        disabled={!sourceFolder || running}
        className='self-start'
      >
        Move selected RAW files
      </Button>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Destination folder</DialogTitle>
            <DialogDescription>
              Matching RAW files will be moved into this subfolder inside {sourceFolder?.name ?? 'the selected folder'}.
            </DialogDescription>
          </DialogHeader>
          <Input
            value={targetFolder}
            onChange={(event) => setTargetFolder(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void handleConfirm();
              }
            }}
            placeholder='summer selected'
            autoFocus
            disabled={running}
          />
          <DialogFooter>
            <Button variant='outline' onClick={() => setDialogOpen(false)} disabled={running}>
              Cancel
            </Button>
            <Button onClick={() => void handleConfirm()} disabled={running || !targetFolder.trim()}>
              {running ? 'Moving…' : 'Move selected RAW files'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
