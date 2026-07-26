'use client';

import { useState } from 'react';
import { Pencil, Save, Star } from 'lucide-react';
import { cn } from '@/lib/utils';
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
  readonly favoritePresetIds: readonly string[];
  readonly onApplyBuiltIn: (id: string) => void;
  readonly onApplyCustom: (preset: CustomPreset) => void;
  readonly onSaveCurrentAsPreset: (name: string) => Promise<unknown>;
  readonly onRenamePreset: (id: string, name: string) => Promise<unknown>;
  readonly onOverwritePreset: (id: string) => Promise<unknown>;
  readonly onToggleFavorite: (id: string) => Promise<unknown>;
}

type NameDialogState = { readonly mode: 'create' } | { readonly mode: 'rename'; readonly preset: CustomPreset } | null;

type FavoriteEntry =
  | { readonly kind: 'builtIn'; readonly preset: BuiltInPreset }
  | { readonly kind: 'custom'; readonly preset: CustomPreset };

function FavoriteButton({
  id,
  name,
  isFavorite,
  disabled,
  onToggle,
}: {
  readonly id: string;
  readonly name: string;
  readonly isFavorite: boolean;
  readonly disabled: boolean;
  readonly onToggle: (id: string) => void;
}) {
  return (
    <button
      type='button'
      onClick={() => onToggle(id)}
      disabled={disabled}
      className={cn(
        'cursor-pointer rounded p-0.5 transition-colors',
        isFavorite
          ? 'text-amber-500 hover:text-amber-600'
          : 'text-muted-foreground hover:text-foreground',
        disabled && 'opacity-50'
      )}
      title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
      aria-label={isFavorite ? `Unfavorite ${name}` : `Favorite ${name}`}
      aria-pressed={isFavorite}
    >
      <Star className={cn('size-3.5', isFavorite && 'fill-current')} />
    </button>
  );
}

export function PresetsPanel({
  builtInPresets,
  customPresets,
  favoritePresetIds,
  onApplyBuiltIn,
  onApplyCustom,
  onSaveCurrentAsPreset,
  onRenamePreset,
  onOverwritePreset,
  onToggleFavorite,
}: PresetsPanelProps) {
  const [activeCategory, setActiveCategory] = useState<PresetCategoryId>('favorites');
  const [nameDialog, setNameDialog] = useState<NameDialogState>(null);
  const [nameInput, setNameInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [overwritingId, setOverwritingId] = useState<string | null>(null);
  const [togglingFavoriteId, setTogglingFavoriteId] = useState<string | null>(null);

  const favoriteIdSet = new Set(favoritePresetIds);
  const customById = new Map(customPresets.map((preset) => [preset.id, preset]));
  const builtInById = new Map(builtInPresets.map((preset) => [preset.id, preset]));

  const favoriteEntries: FavoriteEntry[] = favoritePresetIds.flatMap((id) => {
    const builtIn = builtInById.get(id);
    if (builtIn) return [{ kind: 'builtIn' as const, preset: builtIn }];
    const custom = customById.get(id);
    if (custom) return [{ kind: 'custom' as const, preset: custom }];
    return [];
  });

  const categoryPresets =
    activeCategory === 'personal' || activeCategory === 'favorites'
      ? []
      : builtInPresets.filter((preset) => preset.category === activeCategory);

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

  async function handleToggleFavorite(id: string) {
    setTogglingFavoriteId(id);
    await onToggleFavorite(id).finally(() => {
      setTogglingFavoriteId(null);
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
            {category.id === 'favorites' && favoriteEntries.length > 0
              ? ` (${favoriteEntries.length})`
              : ''}
            {category.id === 'personal' && customPresets.length > 0
              ? ` (${customPresets.length})`
              : ''}
          </button>
        ))}
      </div>

      {activeCategory === 'favorites' ? (
        <div className='space-y-2'>
          {favoriteEntries.length === 0 ? (
            <p className='text-xs text-muted-foreground'>
              Star presets to add them here.
            </p>
          ) : (
            <div className='flex flex-wrap gap-1.5'>
              {favoriteEntries.map((entry) => (
                <div
                  key={entry.preset.id}
                  className='flex items-center gap-0.5 rounded-md border border-input pl-2.5 pr-1 py-1 hover:bg-muted'
                >
                  <button
                    type='button'
                    onClick={() =>
                      entry.kind === 'builtIn'
                        ? onApplyBuiltIn(entry.preset.id)
                        : onApplyCustom(entry.preset)
                    }
                    className='cursor-pointer text-xs'
                  >
                    {entry.preset.name}
                  </button>
                  <FavoriteButton
                    id={entry.preset.id}
                    name={entry.preset.name}
                    isFavorite={favoriteIdSet.has(entry.preset.id)}
                    disabled={togglingFavoriteId === entry.preset.id}
                    onToggle={(id) => void handleToggleFavorite(id)}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      ) : activeCategory === 'personal' ? (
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
                    <FavoriteButton
                      id={preset.id}
                      name={preset.name}
                      isFavorite={favoriteIdSet.has(preset.id)}
                      disabled={togglingFavoriteId === preset.id}
                      onToggle={(id) => void handleToggleFavorite(id)}
                    />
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
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className='flex flex-wrap gap-1.5'>
          {categoryPresets.map((preset) => (
            <div
              key={preset.id}
              className='flex items-center gap-0.5 rounded-md border border-input pl-2.5 pr-1 py-1 hover:bg-muted'
            >
              <button
                type='button'
                onClick={() => onApplyBuiltIn(preset.id)}
                className='cursor-pointer text-xs'
              >
                {preset.name}
              </button>
              <FavoriteButton
                id={preset.id}
                name={preset.name}
                isFavorite={favoriteIdSet.has(preset.id)}
                disabled={togglingFavoriteId === preset.id}
                onToggle={(id) => void handleToggleFavorite(id)}
              />
            </div>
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
    </div>
  );
}
