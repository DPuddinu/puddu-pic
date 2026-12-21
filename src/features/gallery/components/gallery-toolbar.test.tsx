import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, test, vi } from 'vitest';
import { ClientSessionProvider } from '@/shared/components/providers/client-session';
import { GalleryToolbar } from './gallery-toolbar';
import type { GalleryViewRole } from '@/features/gallery/lib/gallery-selection';

vi.mock('@/features/admin/components/upload-button', () => ({
  UploadButton: () => <button type="button">Upload</button>,
}));

vi.mock('@/features/gallery/components/filter-sheet', () => ({
  FilterSheet: () => <button type="button">Filter</button>,
}));

vi.mock('@/features/gallery/components/sort-popover', () => ({
  SortPopover: () => <button type="button">Sort</button>,
}));

const noop = () => {};

function renderToolbar(args: { role: GalleryViewRole; mode?: string; downloadsEnabled?: number }) {
  const ui: ReactNode = (
    <GalleryToolbar
      galleryName="Spring"
      galleryId="gallery-1"
      galleryRole={args.role}
      mode={args.mode}
      downloadsEnabled={args.downloadsEnabled}
      editMode="viewing"
      galleryNameInput="Spring"
      saving={false}
      selectedCount={0}
      downloadDisabled={false}
      downloadLabel="Download"
      filters={{ minRating: null, color: null }}
      sortOrder="newest"
      hasActiveFilter={false}
      selectionMode={false}
      onGalleryNameInputChange={noop}
      onSaveGalleryName={noop}
      onCancelEditGalleryName={noop}
      onStartEditGalleryName={noop}
      onCopySelection={noop}
      onDeleteSelected={noop}
      onUploadComplete={noop}
      onDownloadAll={noop}
      onToggleSelectionMode={noop}
      onFiltersChange={noop}
      onSortChange={noop}
    />
  );
  return render(
    <ClientSessionProvider isAdmin={false} fingerprint="client-1">
      {ui}
    </ClientSessionProvider>,
  );
}

test('Easy toolbar shows download', () => {
  renderToolbar({ role: 'easy', mode: 'easy', downloadsEnabled: 1 });

  expect(screen.getByRole('button', { name: 'Download' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Filter' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Select' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Upload' })).toBeNull();
});

test('Pro viewer toolbar is look-only', () => {
  renderToolbar({ role: 'viewer', mode: 'pro', downloadsEnabled: 0 });

  expect(screen.queryByRole('button', { name: 'Download' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Filter' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Select' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Copy Selection String' })).toBeNull();
  expect(screen.getByRole('heading', { name: 'Spring' })).toBeTruthy();
});

test('Easy delivery toolbar shows download', () => {
  renderToolbar({ role: 'delivery', mode: 'easy', downloadsEnabled: 1 });

  expect(screen.getByRole('button', { name: 'Download' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Filter' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Select' })).toBeNull();
});

test('Pro delivery toolbar is look-only', () => {
  renderToolbar({ role: 'delivery', mode: 'pro', downloadsEnabled: 0 });

  expect(screen.queryByRole('button', { name: 'Download' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Filter' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Select' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Copy Selection String' })).toBeNull();
});
