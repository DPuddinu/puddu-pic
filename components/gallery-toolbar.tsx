'use client';

import { CheckSquare, Copy, Download, ListChecks, Pencil, Save, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { UploadButton } from '@/components/upload-button';
import { SortPopover, type SortOrder } from '@/components/sort-popover';
import { FilterSheet, type FilterState } from '@/components/filter-sheet';

interface GalleryTitleProps {
  readonly galleryName?: string;
  readonly role: 'admin' | 'viewer';
  readonly editMode: 'viewing' | 'editing';
  readonly galleryNameInput: string;
  readonly saving: boolean;
  readonly selectedCount: number;
  readonly onGalleryNameInputChange: (value: string) => void;
  readonly onSaveGalleryName: () => void;
  readonly onCancelEditGalleryName: () => void;
  readonly onStartEditGalleryName: () => void;
}

function GalleryTitle({
  galleryName,
  role,
  editMode,
  galleryNameInput,
  saving,
  selectedCount,
  onGalleryNameInputChange,
  onSaveGalleryName,
  onCancelEditGalleryName,
  onStartEditGalleryName,
}: GalleryTitleProps) {
  return (
    <div className='flex flex-col gap-1'>
      <div className='flex items-center gap-2'>
        {editMode === 'editing' ? (
          <input
            value={galleryNameInput}
            onChange={(e) => onGalleryNameInputChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                void onSaveGalleryName();
              }
              if (e.key === 'Escape') {
                onCancelEditGalleryName();
              }
            }}
            className='h-9 rounded-md border bg-background px-3 text-2xl font-bold tracking-tight'
            disabled={saving}
            autoFocus
            aria-label='Gallery name'
          />
        ) : (
          <h2 className='text-2xl font-bold tracking-tight'>{galleryName}</h2>
        )}
        {role === 'admin' && (
          <Button
            type='button'
            variant='ghost'
            size='icon'
            onClick={() => {
              if (editMode === 'editing') {
                void onSaveGalleryName();
                return;
              }
              onStartEditGalleryName();
            }}
            disabled={saving}
            aria-label={editMode === 'editing' ? 'Save gallery name' : 'Edit gallery name'}
          >
            {editMode === 'editing' ? <Save className='size-4' /> : <Pencil className='size-4' />}
          </Button>
        )}
      </div>
      {selectedCount > 0 && (
        <p className='text-xs text-muted-foreground'>
          {selectedCount} photo{selectedCount > 1 ? 's' : ''} selected
        </p>
      )}
    </div>
  );
}

interface GalleryActionsProps {
  readonly galleryId?: string;
  readonly role: 'admin' | 'viewer';
  readonly selectedCount: number;
  readonly downloadDisabled: boolean;
  readonly downloadLabel: string;
  readonly filters: FilterState;
  readonly sortOrder: SortOrder;
  readonly hasActiveFilter: boolean;
  readonly selectionMode: boolean;
  readonly onCopySelection: () => void;
  readonly onSelectAll: () => void;
  readonly onDeleteSelected: () => void;
  readonly onUploadComplete: () => void;
  readonly onDownloadAll: () => void;
  readonly onToggleSelectionMode: () => void;
  readonly onFiltersChange: (filters: FilterState) => void;
  readonly onSortChange: (order: SortOrder) => void;
}

function GalleryActions({
  galleryId,
  role,
  selectedCount,
  downloadDisabled,
  downloadLabel,
  filters,
  sortOrder,
  selectionMode,
  onCopySelection,
  onSelectAll,
  onDeleteSelected,
  onUploadComplete,
  onDownloadAll,
  onToggleSelectionMode,
  onFiltersChange,
  onSortChange,
}: GalleryActionsProps) {
  return (
    <div className='flex min-w-0 flex-wrap items-center gap-2'>
      {selectionMode && (
        <Button
          variant='secondary'
          size='sm'
          className='h-9'
          onClick={onCopySelection}
          disabled={selectedCount === 0}
        >
          <Copy className='mr-2 size-4' />
          <span className='hidden sm:inline'>Copy Selection String</span>
          <span className='sm:hidden'>Copy</span>
        </Button>
      )}
      {selectionMode && (
        <Button variant='outline' size='sm' className='h-9' onClick={onSelectAll}>
          <ListChecks className='mr-2 size-4' />
          <span className='hidden sm:inline'>Select All</span>
          <span className='sm:hidden'>All</span>
        </Button>
      )}
      {selectedCount > 0 && role === 'admin' && (
        <Button variant='destructive' size='sm' className='h-9' onClick={onDeleteSelected}>
          <Trash2 className='mr-2 size-4' />
          <span className='hidden sm:inline'>Delete Selected</span>
          <span className='sm:hidden'>Delete</span>
        </Button>
      )}
      {role === 'admin' && (
        <UploadButton galleryId={galleryId} onUploadComplete={onUploadComplete} />
      )}
      <Button
        type='button'
        variant='outline'
        size='sm'
        className='h-9 gap-2 px-3'
        onClick={onDownloadAll}
        disabled={downloadDisabled}
      >
        <Download className='size-4' />
        <span>{downloadLabel}</span>
      </Button>
      {role === 'admin' && (
        <Button
          type='button'
          variant={selectionMode ? 'secondary' : 'outline'}
          size='sm'
          className='h-9 gap-2 px-3'
          onClick={onToggleSelectionMode}
          aria-pressed={selectionMode}
        >
          <CheckSquare className='size-4' />
          <span>Select</span>
        </Button>
      )}
      <FilterSheet filters={filters} onFiltersChange={onFiltersChange} />
      <SortPopover value={sortOrder} onChange={onSortChange} />
    </div>
  );
}

interface GalleryToolbarProps {
  readonly galleryName?: string;
  readonly galleryId?: string;
  readonly role: 'admin' | 'viewer';
  readonly editMode: 'viewing' | 'editing';
  readonly galleryNameInput: string;
  readonly saving: boolean;
  readonly selectedCount: number;
  readonly downloadDisabled: boolean;
  readonly downloadLabel: string;
  readonly filters: FilterState;
  readonly sortOrder: SortOrder;
  readonly hasActiveFilter: boolean;
  readonly selectionMode: boolean;
  readonly onGalleryNameInputChange: (value: string) => void;
  readonly onSaveGalleryName: () => void;
  readonly onCancelEditGalleryName: () => void;
  readonly onStartEditGalleryName: () => void;
  readonly onCopySelection: () => void;
  readonly onSelectAll: () => void;
  readonly onDeleteSelected: () => void;
  readonly onUploadComplete: () => void;
  readonly onDownloadAll: () => void;
  readonly onToggleSelectionMode: () => void;
  readonly onFiltersChange: (filters: FilterState) => void;
  readonly onSortChange: (order: SortOrder) => void;
}

export function GalleryToolbar(props: GalleryToolbarProps) {
  return (
    <div className='flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center sm:justify-between'>
      <GalleryTitle
        galleryName={props.galleryName}
        role={props.role}
        editMode={props.editMode}
        galleryNameInput={props.galleryNameInput}
        saving={props.saving}
        selectedCount={props.selectedCount}
        onGalleryNameInputChange={props.onGalleryNameInputChange}
        onSaveGalleryName={props.onSaveGalleryName}
        onCancelEditGalleryName={props.onCancelEditGalleryName}
        onStartEditGalleryName={props.onStartEditGalleryName}
      />
      <GalleryActions
        galleryId={props.galleryId}
        role={props.role}
        selectedCount={props.selectedCount}
        downloadDisabled={props.downloadDisabled}
        downloadLabel={props.downloadLabel}
        filters={props.filters}
        sortOrder={props.sortOrder}
        hasActiveFilter={props.hasActiveFilter}
        selectionMode={props.selectionMode}
        onCopySelection={props.onCopySelection}
        onSelectAll={props.onSelectAll}
        onDeleteSelected={props.onDeleteSelected}
        onUploadComplete={props.onUploadComplete}
        onDownloadAll={props.onDownloadAll}
        onToggleSelectionMode={props.onToggleSelectionMode}
        onFiltersChange={props.onFiltersChange}
        onSortChange={props.onSortChange}
      />
    </div>
  );
}
