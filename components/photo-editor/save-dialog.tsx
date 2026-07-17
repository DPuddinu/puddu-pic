'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface SaveDialogProps {
  readonly open: boolean;
  readonly filename: string;
  readonly isSaving: boolean;
  readonly onFilenameChange: (value: string) => void;
  readonly onOpenChange: (open: boolean) => void;
  readonly onConfirm: () => Promise<void>;
}

export function SaveDialog({ open, filename, isSaving, onFilenameChange, onOpenChange, onConfirm }: SaveDialogProps) {
  const [error, setError] = useState<string | null>(null);

  async function handleConfirm() {
    if (!filename.trim()) {
      setError('Filename is required');
      return;
    }
    setError(null);
    try {
      await onConfirm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save photo');
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Save as new photo</DialogTitle>
          <DialogDescription>The original photo is never modified. This creates a new photo in the gallery.</DialogDescription>
        </DialogHeader>
        <Input
          autoFocus
          value={filename}
          onChange={(event) => onFilenameChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void handleConfirm();
          }}
          placeholder='filename.jpg'
        />
        {error && <p className='text-xs text-destructive'>{error}</p>}
        <DialogFooter>
          <Button variant='outline' onClick={() => onOpenChange(false)} disabled={isSaving}>
            Cancel
          </Button>
          <Button onClick={() => void handleConfirm()} disabled={isSaving}>
            {isSaving && <Loader2 className='size-3.5 animate-spin' />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
