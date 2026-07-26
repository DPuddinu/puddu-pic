'use client';

import { useState } from 'react';
import { Pencil, Save, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import {
  PRESET_CATEGORIES,
  type BuiltInPreset,
  type PresetCategoryId,
} from '@/lib/photo-editor/presets';
import type { CustomPreset } from '@/actions/photo-presets';

interface PresetsPanelProps {
  readonly builtInPresets: readonly BuiltInPreset[];
  readonly customPresets: readonly CustomPreset[];
  readonly onApplyBuiltIn: (id: string) => void;
  readonly onApplyCustom: (preset: CustomPreset) => void;
  readonly onSaveCurrentAsPreset: (name: string) => Promise<unknown>;
  readonly onRenamePreset: (id: string, name: string) => Promise<unknown>;
  readonly onOverwritePreset: (id: string) => Promise<unknown>;
  readonly onDeletePreset: (id: string) => Promise<unknown>;
}

type NameDialogState = { readonly mode: 'create' } | { readonly mode: 'rename'; readonly preset: CustomPreset } | null;

export function PresetsPanel({
  builtInPresets,
  customPresets,
  onApplyBuiltIn,
  onApplyCustom,
  onSaveCurrentAsPreset,
  onRenamePreset,
  onOverwritePreset,
  onDeletePreset,
}: PresetsPanelProps) {
  const [activeCategory, setActiveCategory] = useState<PresetCategoryId>('essentials');
  const [nameDialog, setNameDialog] = useState<NameDialogState>(null);
  const [nameInput, setNameInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [overwritingId, setOverwritingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [presetToDelete, setPresetToDelete] = useState<CustomPreset | null>(null);

  const categoryPresets =
    activeCategory === 'personal' ? [] : builtInPresets.filter((preset) => preset.category === activeCategory);

  async function handleNameSubmit() {
    const trimmed = nameInput.trim();
    if (!trimmed || !nameDialog) return;

    setIsSubmitting(true);
    const submit =
      nameDialog.mode === 'create'
        ? onSaveCurrentAsPreset(trimmed)
        : onRenamePreset(nameDialog.preset.id, trimmed);

    await submit
      .then(() => {
        setNameDialog(null);
        setNameInput('');
        if (nameDialog.mode === 'create') setActiveCategory('personal');
      })
      .finally(() => {
        setIsSubmitting(false);
      });
  }

  async function handleOverwrite(preset: CustomPreset) {
    setOverwritingId(preset.id);
    await onOverwritePreset(preset.id).finally(() => {
      setOverwritingId(null);
    });
  }

  async function handleDeleteConfirm() {
    if (!presetToDelete) return;
    const preset = presetToDelete;
    setPresetToDelete(null);
    setDeletingId(preset.id);
    await onDeletePreset(preset.id).finally(() => {
      setDeletingId(null);
    });
  }

  return (
    <div className='space-y-4'>
      <div className='flex flex-wrap gap-1'>
        {PRESET_CATEGORIES.map((category) => (
          <button
            key={category.id}
            type='button'
            onClick={() => setActiveCategory(category.id)}
            className={cn(
              'cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors',
              activeCategory === category.id
                ? 'bg-muted text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {category.name}
            {category.id === 'personal' && customPresets.length > 0 ? ` (${customPresets.length})` : ''}
          </button>
        ))}
      </div>

      {activeCategory === 'personal' ? (
        <div className='space-y-2'>
          <div className='flex items-center justify-between'>
            <p className='text-xs text-muted-foreground'>Your saved presets</p>
            <Button
              variant='outline'
              size='sm'
              className='h-7 text-xs'
              onClick={() => {
                setNameDialog({ mode: 'create' });
                setNameInput('');
              }}
            >
              Save current
            </Button>
          </div>

          {customPresets.length === 0 ? (
            <p className='text-xs text-muted-foreground'>No personal presets yet.</p>
          ) : (
            <ul className='space-y-1'>
              {customPresets.map((preset) => (
                <li
                  key={preset.id}
                  className='flex items-center justify-between gap-1 rounded-md border border-input px-2 py-1'
                >
                  <button
                    type='button'
                    onClick={() => onApplyCustom(preset)}
                    className='flex-1 cursor-pointer truncate text-left text-xs hover:text-primary'
                    title='Apply preset'
                  >
                    {preset.name}
                  </button>
                  <div className='flex items-center gap-0.5'>
                    <button
                      type='button'
                      onClick={() => {
                        setNameDialog({ mode: 'rename', preset });
                        setNameInput(preset.name);
                      }}
                      className='cursor-pointer rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground'
                      title='Rename'
                      aria-label='Rename preset'
                    >
                      <Pencil className='size-3.5' />
                    </button>
                    <button
                      type='button'
                      onClick={() => handleOverwrite(preset)}
                      disabled={overwritingId === preset.id}
                      className={cn(
                        'cursor-pointer rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground',
                        overwritingId === preset.id && 'opacity-50'
                      )}
                      title='Overwrite with current settings'
                      aria-label='Overwrite preset'
                    >
                      <Save className='size-3.5' />
                    </button>
                    <button
                      type='button'
                      onClick={() => setPresetToDelete(preset)}
                      disabled={deletingId === preset.id}
                      className={cn(
                        'cursor-pointer rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive',
                        deletingId === preset.id && 'opacity-50'
                      )}
                      title='Delete'
                      aria-label='Delete preset'
                    >
                      <Trash2 className='size-3.5' />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className='flex flex-wrap gap-1.5'>
          {categoryPresets.map((preset) => (
            <button
              key={preset.id}
              type='button'
              onClick={() => onApplyBuiltIn(preset.id)}
              className='cursor-pointer rounded-md border border-input px-2.5 py-1 text-xs hover:bg-muted'
            >
              {preset.name}
            </button>
          ))}
        </div>
      )}

      <Dialog open={nameDialog !== null} onOpenChange={(open) => !open && setNameDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{nameDialog?.mode === 'rename' ? 'Rename preset' : 'Save current as preset'}</DialogTitle>
          </DialogHeader>
          <Input
            autoFocus
            value={nameInput}
            onChange={(event) => setNameInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void handleNameSubmit();
            }}
            placeholder='Preset name'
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
        open={presetToDelete !== null}
        onOpenChange={(open) => !open && setPresetToDelete(null)}
        title='Delete preset?'
        description={`"${presetToDelete?.name ?? ''}" will be permanently deleted. This cannot be undone.`}
        onConfirm={() => {
          void handleDeleteConfirm();
        }}
      />
    </div>
  );
}
