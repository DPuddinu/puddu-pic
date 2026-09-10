'use client';

import { useState } from 'react';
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
import { executeMoveRaw } from '@/lib/organize/execute';
import { defaultMoveRawFolderName } from '@/lib/organize/move-raw';
import { isFileSystemAccessSupported, pickDirectory } from '@/lib/organize/fs/browser';

export function MoveRawTool() {
  const [folder, setFolder] = useState<FileSystemDirectoryHandle | null>(null);
  const [targetFolder, setTargetFolder] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [running, setRunning] = useState(false);

  async function handlePickFolder() {
    const picked = await pickDirectory();
    if (!picked) return;
    setFolder(picked);
    setTargetFolder(defaultMoveRawFolderName(picked.name));
  }

  function handleOpenDialog() {
    if (!folder) return;
    setTargetFolder((current) => current.trim() || defaultMoveRawFolderName(folder.name));
    setDialogOpen(true);
  }

  async function handleConfirm() {
    if (!folder) return;
    const destination = targetFolder.trim();
    if (!destination) {
      toast.error('Enter a destination folder name');
      return;
    }

    setRunning(true);
    try {
      const result = await executeMoveRaw(folder, { targetFolder: destination });
      toast.success(`Moved ${result.moved.length} RAW file(s) to ${destination}/`);
      setDialogOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Move RAW failed');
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
        Move every RAW file in the selected folder into a named subfolder.
      </p>
      <div className='flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between'>
        <FolderField label='Photo folder' folderName={folder?.name ?? null} onPick={handlePickFolder} />
        <Button type='button' size='sm' onClick={handleOpenDialog} disabled={!folder || running} className='sm:shrink-0'>
          Move RAW files
        </Button>
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Destination folder</DialogTitle>
            <DialogDescription>
              RAW files will be moved into this subfolder inside {folder?.name ?? 'the selected folder'}.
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
            placeholder='summer RAW'
            autoFocus
            disabled={running}
          />
          <DialogFooter>
            <Button variant='outline' onClick={() => setDialogOpen(false)} disabled={running}>
              Cancel
            </Button>
            <Button onClick={() => void handleConfirm()} disabled={running || !targetFolder.trim()}>
              {running ? 'Moving…' : 'Move RAW files'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
