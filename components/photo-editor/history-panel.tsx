'use client';

import { useState } from 'react';
import { Camera, Pencil, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import type { HistoryEntry } from '@/lib/photo-editor/history';
import type { PhotoEditSnapshot } from '@/actions/photo-edits';

interface HistoryPanelProps {
  readonly historyEntries: readonly HistoryEntry[];
  readonly activeHistoryIndex: number;
  readonly onJumpToHistory: (index: number) => void;
  readonly snapshots: readonly PhotoEditSnapshot[];
  readonly onCreateSnapshot: (name: string) => Promise<unknown>;
  readonly onRenameSnapshot: (id: string, name: string) => Promise<unknown>;
  readonly onDeleteSnapshot: (id: string) => Promise<unknown>;
  readonly onRestoreSnapshot: (snapshot: PhotoEditSnapshot) => void;
}

type NameDialogState =
  | { readonly mode: 'create' }
  | { readonly mode: 'rename'; readonly snapshot: PhotoEditSnapshot }
  | null;

export function HistoryPanel({
  historyEntries,
  activeHistoryIndex,
  onJumpToHistory,
  snapshots,
  onCreateSnapshot,
  onRenameSnapshot,
  onDeleteSnapshot,
  onRestoreSnapshot,
}: HistoryPanelProps) {
  const [nameDialog, setNameDialog] = useState<NameDialogState>(null);
  const [nameInput, setNameInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [snapshotToDelete, setSnapshotToDelete] = useState<PhotoEditSnapshot | null>(null);

  async function handleNameSubmit() {
    const trimmed = nameInput.trim();
    if (!trimmed || !nameDialog) return;

    setIsSubmitting(true);
    const submit =
      nameDialog.mode === 'create'
        ? onCreateSnapshot(trimmed)
        : onRenameSnapshot(nameDialog.snapshot.id, trimmed);

    await submit
      .then(() => {
        setNameDialog(null);
        setNameInput('');
      })
      .finally(() => {
        setIsSubmitting(false);
      });
  }

  async function handleDeleteConfirm() {
    if (!snapshotToDelete) return;
    const snapshot = snapshotToDelete;
    setSnapshotToDelete(null);
    setDeletingId(snapshot.id);
    await onDeleteSnapshot(snapshot.id).finally(() => {
      setDeletingId(null);
    });
  }

  return (
    <div className='space-y-5'>
      <div className='space-y-2'>
        <p className='text-xs font-semibold text-foreground'>History</p>
        <ul className='max-h-64 space-y-0.5 overflow-y-auto'>
          {historyEntries.map((entry, index) => {
            const isActive = index === activeHistoryIndex;
            const isFuture = index > activeHistoryIndex;
            return (
              <li key={entry.id}>
                <button
                  type='button'
                  onClick={() => onJumpToHistory(index)}
                  className={cn(
                    'flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors',
                    isActive
                      ? 'bg-muted font-medium text-foreground'
                      : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                    isFuture && 'opacity-40'
                  )}
                >
                  <span
                    className={cn(
                      'size-1.5 shrink-0 rounded-full',
                      isActive ? 'bg-foreground' : 'bg-border'
                    )}
                  />
                  <span className='truncate'>{entry.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div className='h-px bg-border' />

      <div className='space-y-2'>
        <div className='flex items-center justify-between gap-2'>
          <p className='text-xs font-semibold text-foreground'>Snapshots</p>
          <Button
            variant='outline'
            size='sm'
            className='h-7 text-xs'
            onClick={() => {
              setNameDialog({ mode: 'create' });
              setNameInput(`Snapshot ${snapshots.length + 1}`);
            }}
          >
            <Camera className='size-3.5' />
            Add
          </Button>
        </div>

        {snapshots.length === 0 ? (
          <p className='text-xs text-muted-foreground'>No snapshots yet.</p>
        ) : (
          <ul className='space-y-1'>
            {snapshots.map((snapshot) => (
              <li
                key={snapshot.id}
                className='flex items-center justify-between gap-1 rounded-md border border-input px-2 py-1'
              >
                <button
                  type='button'
                  onClick={() => onRestoreSnapshot(snapshot)}
                  className='flex-1 cursor-pointer truncate text-left text-xs hover:text-primary'
                  title='Restore snapshot'
                >
                  {snapshot.name}
                </button>
                <div className='flex items-center gap-0.5'>
                  <button
                    type='button'
                    onClick={() => {
                      setNameDialog({ mode: 'rename', snapshot });
                      setNameInput(snapshot.name);
                    }}
                    className='cursor-pointer rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground'
                    title='Rename'
                    aria-label='Rename snapshot'
                  >
                    <Pencil className='size-3.5' />
                  </button>
                  <button
                    type='button'
                    onClick={() => setSnapshotToDelete(snapshot)}
                    disabled={deletingId === snapshot.id}
                    className={cn(
                      'cursor-pointer rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive',
                      deletingId === snapshot.id && 'opacity-50'
                    )}
                    title='Delete'
                    aria-label='Delete snapshot'
                  >
                    <Trash2 className='size-3.5' />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Dialog open={nameDialog !== null} onOpenChange={(open) => !open && setNameDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {nameDialog?.mode === 'rename' ? 'Rename snapshot' : 'Add snapshot'}
            </DialogTitle>
          </DialogHeader>
          <Input
            autoFocus
            value={nameInput}
            onChange={(event) => setNameInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void handleNameSubmit();
            }}
            placeholder='Snapshot name'
          />
          <DialogFooter>
            <Button variant='outline' onClick={() => setNameDialog(null)}>
              Cancel
            </Button>
            <Button onClick={() => void handleNameSubmit()} disabled={isSubmitting || !nameInput.trim()}>
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={snapshotToDelete !== null}
        onOpenChange={(open) => !open && setSnapshotToDelete(null)}
        title='Delete snapshot?'
        description={`"${snapshotToDelete?.name ?? ''}" will be permanently deleted. This cannot be undone.`}
        onConfirm={() => {
          void handleDeleteConfirm();
        }}
      />
    </div>
  );
}
