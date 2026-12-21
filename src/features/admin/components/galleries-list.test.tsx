import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, expect, test, vi } from 'vitest';
import { ClientSessionProvider } from '@/shared/components/providers/client-session';
import { GalleriesList } from './galleries-list';

const { createGalleryAction, updateGalleryNameAction, deleteGalleryAction, getStorageUsageAction } =
  vi.hoisted(() => ({
    createGalleryAction: vi.fn<
      (
        name: string,
        mode: 'easy' | 'pro',
      ) => Promise<{
        id: string;
        name: string;
        slug: string;
        mode: 'easy' | 'pro';
        status: 'proof' | 'delivery';
      }>
    >(),
    updateGalleryNameAction: vi.fn<(id: string, name: string) => Promise<void>>(),
    deleteGalleryAction: vi.fn<(id: string) => Promise<void>>(),
    getStorageUsageAction:
      vi.fn<() => Promise<{ count: number; usedBytes: number; limit: number }>>(),
  }));

vi.mock('@/features/admin/actions/galleries', () => ({
  createGalleryAction,
  updateGalleryNameAction,
  deleteGalleryAction,
}));

vi.mock('@/features/admin/actions/photos', () => ({
  getStorageUsageAction,
}));

vi.mock('@/features/admin/actions/buckets', () => ({
  addR2BucketAction: vi.fn<() => Promise<void>>(),
  listR2BucketsAction: vi.fn<() => Promise<[]>>(async () => []),
}));

vi.mock('next/image', () => ({
  default: function MockImage({ alt }: { alt: string }) {
    return <span role="img" aria-label={alt} />;
  },
}));

vi.mock('motion/react', () => ({
  AnimatePresence: ({ children }: { children: ReactNode }) => children,
  LazyMotion: ({ children }: { children: ReactNode }) => children,
  MotionConfig: ({ children }: { children: ReactNode }) => children,
  domAnimation: {},
  m: {
    div: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  },
}));

vi.mock('next-view-transitions', () => ({
  Link: ({
    children,
    href,
    onClick,
  }: {
    children: ReactNode;
    href: string;
    onClick?: () => void;
  }) => (
    <a href={href} onClick={onClick}>
      {children}
    </a>
  ),
}));

const storage = { count: 0, usedBytes: 0, limit: 1024 };

beforeEach(() => {
  createGalleryAction.mockReset();
  updateGalleryNameAction.mockReset();
  deleteGalleryAction.mockReset();
  getStorageUsageAction.mockReset();
  getStorageUsageAction.mockResolvedValue(storage);
});

function renderAdmin(ui: ReactNode) {
  return render(<ClientSessionProvider isAdmin>{ui}</ClientSessionProvider>);
}

test('creates a gallery through the mocked action', async () => {
  createGalleryAction.mockImplementation(async (name, mode) => ({
    id: 'gallery-1',
    name,
    slug: 'wedding',
    mode,
    status: 'proof',
  }));

  renderAdmin(
    <GalleriesList
      initialGalleries={[]}
      initialStorageUsage={storage}
      initialBuckets={[
        {
          id: 'bucket-1',
          label: 'Main',
          bucketName: 'photos',
          usedBytes: 0,
          limit: 1024,
          filling: true,
        },
      ]}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'New gallery' }));
  fireEvent.change(screen.getByPlaceholderText('Gallery name...'), {
    target: { value: 'Wedding' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Easy' }));
  fireEvent.click(screen.getByRole('button', { name: 'Create' }));

  expect(await screen.findByRole('heading', { name: 'Wedding' })).toBeTruthy();
  expect(createGalleryAction).toHaveBeenCalledWith('Wedding', 'easy');
  expect(screen.queryByRole('heading', { name: 'R2 Buckets' })).toBeNull();

  fireEvent.click(screen.getByRole('tab', { name: 'Storage' }));
  expect(screen.getByRole('heading', { name: 'R2 Buckets' })).toBeTruthy();
  expect(screen.getByText('Filling')).toBeTruthy();
  expect(process.env.TURSO_CONNECTION_URL).toBeUndefined();
});

test('renames a gallery through the mocked action', async () => {
  updateGalleryNameAction.mockResolvedValue();
  renderAdmin(
    <GalleriesList
      initialGalleries={[
        { id: 'gallery-1', name: 'Spring', slug: 'spring', photoCount: 1, previewUrl: null },
      ]}
      initialStorageUsage={storage}
    />,
  );

  fireEvent.click(screen.getByRole('button', { name: 'Rename Spring' }));
  const nameInput = screen.getByDisplayValue('Spring');
  fireEvent.change(nameInput, { target: { value: 'Summer' } });
  const saveButton = nameInput.parentElement?.querySelector('button');
  if (!saveButton) throw new Error('Save button missing');
  fireEvent.click(saveButton);

  await waitFor(() => {
    expect(updateGalleryNameAction).toHaveBeenCalledWith('gallery-1', 'Summer');
  });
  expect(screen.getByRole('heading', { name: 'Summer' })).toBeTruthy();
});

test('deletes a gallery through the mocked action', async () => {
  deleteGalleryAction.mockResolvedValue();
  renderAdmin(
    <GalleriesList
      initialGalleries={[
        { id: 'gallery-1', name: 'Spring', slug: 'spring', photoCount: 1, previewUrl: null },
      ]}
      initialStorageUsage={storage}
    />,
  );

  fireEvent.click(screen.getByRole('button', { name: 'Delete Spring' }));
  fireEvent.click(await screen.findByRole('button', { name: (name) => name === 'Delete' }));

  await waitFor(() => {
    expect(deleteGalleryAction).toHaveBeenCalledWith('gallery-1');
    expect(screen.queryByRole('heading', { name: 'Spring' })).toBeNull();
  });
});
