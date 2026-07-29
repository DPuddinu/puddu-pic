'use client';

import { useRef, useState, type ReactNode } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { EditMask } from '@/lib/photo-editor/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { COMPONENT_KIND_LABELS, modeBadge } from './masks-panel-constants';

interface MasksListProps {
  readonly masks: readonly EditMask[];
  readonly activeMaskId: string | null;
  readonly activeComponentId: string | null;
  readonly onSelectMask: (id: string) => void;
  readonly onSelectComponent: (id: string) => void;
  readonly onAddMask: () => void;
  readonly onDeleteMask: (id: string) => void;
  readonly onRenameMask: (id: string, name: string) => void;
  readonly onDeleteComponent: (maskId: string, componentId: string) => void;
  readonly onRenameComponent: (maskId: string, componentId: string, name: string) => void;
}

export function MasksList({
  masks,
  activeMaskId,
  activeComponentId,
  onSelectMask,
  onSelectComponent,
  onAddMask,
  onDeleteMask,
  onRenameMask,
  onDeleteComponent,
  onRenameComponent,
}: MasksListProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const skipRenameCommitRef = useRef(false);
  const active = masks.find((mask) => mask.id === activeMaskId) ?? null;

  function startRename(id: string, name: string) {
    skipRenameCommitRef.current = false;
    setEditingId(id);
    setDraftName(name);
  }

  function commitRename() {
    if (skipRenameCommitRef.current) {
      skipRenameCommitRef.current = false;
      return;
    }
    if (!editingId) return;
    const mask = masks.find((item) => item.id === editingId);
    if (mask) {
      onRenameMask(editingId, draftName);
      setEditingId(null);
      return;
    }
    if (!active) return;
    onRenameComponent(active.id, editingId, draftName);
    setEditingId(null);
  }

  function cancelRename() {
    skipRenameCommitRef.current = true;
    setEditingId(null);
  }

  const renameInput: ReactNode = (
    <Input
      autoFocus
      value={draftName}
      onChange={(event) => setDraftName(event.target.value)}
      onFocus={(event) => event.currentTarget.select()}
      onBlur={commitRename}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          commitRename();
        } else if (event.key === 'Escape') {
          event.preventDefault();
          cancelRename();
        }
      }}
      className='h-7 text-xs'
    />
  );

  return (
    <div className='space-y-2'>
      <div className='flex items-center justify-between gap-2'>
        <p className='text-xs font-semibold text-foreground'>Masks</p>
        <Button type='button' size='icon-sm' variant='secondary' onClick={onAddMask} aria-label='Create new mask' title='Create new mask'>
          <Plus className='size-4' />
        </Button>
      </div>

      <ul className='space-y-0.5 rounded-lg border border-border p-1'>
        {masks.map((mask) => {
          const selected = mask.id === activeMaskId;
          return (
            <li key={mask.id}>
              {editingId === mask.id ? (
                <div className='px-1 py-0.5'>{renameInput}</div>
              ) : (
                <div
                  className={cn(
                    'flex items-center gap-1 rounded-md px-1.5 py-1',
                    selected ? 'bg-muted' : 'hover:bg-muted/50'
                  )}
                >
                  <button
                    type='button'
                    onClick={() => onSelectMask(mask.id)}
                    onDoubleClick={(event) => {
                      event.preventDefault();
                      startRename(mask.id, mask.name);
                    }}
                    className={cn(
                      'min-w-0 flex-1 cursor-pointer truncate text-left text-xs font-medium',
                      selected ? 'text-foreground' : 'text-muted-foreground'
                    )}
                  >
                    {mask.name}
                    {mask.components.length > 0 ? (
                      <span className='ml-1.5 font-normal text-muted-foreground'>({mask.components.length})</span>
                    ) : null}
                  </button>
                  <button
                    type='button'
                    className='flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-background hover:text-destructive'
                    aria-label={`Delete ${mask.name}`}
                    title='Delete mask'
                    onClick={() => onDeleteMask(mask.id)}
                  >
                    <Trash2 className='size-3.5' />
                  </button>
                </div>
              )}

              {selected && mask.components.length > 0 ? (
                <ul className='mb-1 ml-3 space-y-0.5 border-l border-border pl-2'>
                  {mask.components.map((component) => {
                    if (editingId === component.id) {
                      return (
                        <li key={component.id} className='py-0.5'>
                          {renameInput}
                        </li>
                      );
                    }
                    const componentSelected = component.id === activeComponentId;
                    return (
                      <li key={component.id}>
                        <div
                          className={cn(
                            'flex items-center gap-1 rounded-md px-1.5 py-1',
                            componentSelected ? 'bg-background shadow-sm' : 'hover:bg-muted/60'
                          )}
                        >
                          <button
                            type='button'
                            onClick={() => onSelectComponent(component.id)}
                            onDoubleClick={(event) => {
                              event.preventDefault();
                              startRename(component.id, component.name);
                            }}
                            className={cn(
                              'min-w-0 flex-1 cursor-pointer truncate text-left text-[11px]',
                              componentSelected ? 'text-foreground' : 'text-muted-foreground'
                            )}
                          >
                            <span className='mr-1.5 inline-block w-3 text-center font-semibold text-muted-foreground'>
                              {modeBadge(component.mode)}
                            </span>
                            {component.name || COMPONENT_KIND_LABELS[component.kind]}
                          </button>
                          <button
                            type='button'
                            className='flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-destructive'
                            aria-label={`Delete ${component.name}`}
                            title='Delete component'
                            onClick={() => onDeleteComponent(mask.id, component.id)}
                          >
                            <Trash2 className='size-3' />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
