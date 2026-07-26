'use client';

import { Eye, Loader2, Maximize2, Redo2, RotateCcw, Undo2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface EditorToolbarProps {
  readonly filename: string;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly canResetZoom: boolean;
  readonly beforeAfter: boolean;
  readonly isSaving: boolean;
  readonly saveLabel: string;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onReset: () => void;
  readonly onResetZoom: () => void;
  readonly onBeforeAfterChange: (pressed: boolean) => void;
  readonly onDiscard: () => void;
  readonly onSaveClick: () => void;
}

export function EditorToolbar({
  filename,
  canUndo,
  canRedo,
  canResetZoom,
  beforeAfter,
  isSaving,
  saveLabel,
  onUndo,
  onRedo,
  onReset,
  onResetZoom,
  onBeforeAfterChange,
  onDiscard,
  onSaveClick,
}: EditorToolbarProps) {
  return (
    <div className='flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-background px-4'>
      <div className='flex min-w-0 items-center gap-2'>
        <Button variant='ghost' size='icon-sm' onClick={onDiscard} title='Discard and close' aria-label='Discard and close'>
          <X className='size-4' />
        </Button>
        <p className='truncate text-sm font-medium text-foreground/80'>{filename}</p>
      </div>

      <div className='flex items-center gap-1'>
        <Button
          variant='ghost'
          size='icon-sm'
          onClick={onUndo}
          disabled={!canUndo}
          title='Undo (⌘Z / Ctrl+Z)'
          aria-label='Undo'
        >
          <Undo2 className='size-4' />
        </Button>
        <Button
          variant='ghost'
          size='icon-sm'
          onClick={onRedo}
          disabled={!canRedo}
          title='Redo (⌘⇧Z / Ctrl+Y)'
          aria-label='Redo'
        >
          <Redo2 className='size-4' />
        </Button>
        <Button
          variant='ghost'
          size='icon-sm'
          onClick={onResetZoom}
          disabled={!canResetZoom}
          title='Reset zoom'
          aria-label='Reset zoom'
        >
          <Maximize2 className='size-4' />
        </Button>
        <Button variant='ghost' size='icon-sm' onClick={onReset} title='Reset all edits' aria-label='Reset all edits'>
          <RotateCcw className='size-4' />
        </Button>
        <Button
          variant={beforeAfter ? 'secondary' : 'ghost'}
          size='icon-sm'
          onMouseDown={() => onBeforeAfterChange(true)}
          onMouseUp={() => onBeforeAfterChange(false)}
          onMouseLeave={() => onBeforeAfterChange(false)}
          onTouchStart={() => onBeforeAfterChange(true)}
          onTouchEnd={() => onBeforeAfterChange(false)}
          title='Hold to see original'
          aria-label='Hold to see original'
        >
          <Eye className='size-4' />
        </Button>
      </div>

      <Button onClick={onSaveClick} disabled={isSaving} size='sm'>
        {isSaving && <Loader2 className='size-3.5 animate-spin' />}
        {saveLabel}
      </Button>
    </div>
  );
}
