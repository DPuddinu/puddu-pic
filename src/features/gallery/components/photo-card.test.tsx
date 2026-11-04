import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, expect, test, vi } from 'vitest';
import { ClientSessionProvider } from '@/shared/components/providers/client-session';
import { PhotoCard } from './photo-card';

const { ratePhotoAction, updatePhotoColorAction, deletePhotoAction, getPhotoDownloadUrlAction } =
  vi.hoisted(() => ({
    ratePhotoAction: vi.fn<
      (args: { photoId: string; rating: number; clientFingerprint: string }) => Promise<{
        avgRating: number;
        totalRatings: number;
        userRating: number;
      }>
    >(),
    updatePhotoColorAction:
      vi.fn<(photoId: string, color?: string) => Promise<{ color?: string } | null>>(),
    deletePhotoAction: vi.fn<(photoId: string) => Promise<void>>(),
    getPhotoDownloadUrlAction:
      vi.fn<(photoId: string) => Promise<{ url: string; filename: string }>>(),
  }));

vi.mock('@/features/admin/actions/photos', () => ({
  ratePhotoAction,
  updatePhotoColorAction,
  deletePhotoAction,
  getPhotoDownloadUrlAction,
}));

vi.mock('next/image', () => ({
  default: function MockImage({ alt, onError }: { alt: string; onError?: () => void }) {
    return (
      <button type="button" aria-label={alt} onClick={() => onError?.()}>
        {alt}
      </button>
    );
  },
}));

const photo = {
  id: 'photo-1',
  imageUrl: 'https://photos.test/photo.jpg',
  avgRating: 0,
  userRating: 0,
  totalRatings: 0,
  filename: 'sample.jpg',
};

beforeEach(() => {
  ratePhotoAction.mockReset();
  updatePhotoColorAction.mockReset();
  deletePhotoAction.mockReset();
  getPhotoDownloadUrlAction.mockReset();
  ratePhotoAction.mockResolvedValue({ avgRating: 3, totalRatings: 1, userRating: 3 });
  updatePhotoColorAction.mockResolvedValue({ color: 'red' });
  deletePhotoAction.mockResolvedValue();
});

function renderCard(ui: ReactNode) {
  return render(
    <ClientSessionProvider isAdmin fingerprint="client-1">
      {ui}
    </ClientSessionProvider>,
  );
}

test('rates, recolors, and deletes a photo through mocked actions', async () => {
  renderCard(<PhotoCard {...photo} />);

  fireEvent.click(screen.getByRole('button', { name: 'Rate 3 stars' }));
  await waitFor(() => {
    expect(ratePhotoAction).toHaveBeenCalledWith({
      photoId: 'photo-1',
      rating: 3,
      clientFingerprint: 'client-1',
    });
  });

  fireEvent.click(screen.getByRole('button', { name: 'Mark as red' }));
  await waitFor(() => {
    expect(updatePhotoColorAction).toHaveBeenCalledWith('photo-1', 'red');
  });

  fireEvent.click(screen.getByRole('button', { name: 'Delete photo' }));
  fireEvent.click(await screen.findByRole('button', { name: (name) => name === 'Delete' }));
  await waitFor(() => {
    expect(deletePhotoAction).toHaveBeenCalledWith('photo-1');
  });
  expect(getPhotoDownloadUrlAction).not.toHaveBeenCalled();
});

test('fills stars from the average when the visitor has not voted', () => {
  renderCard(<PhotoCard {...photo} avgRating={5} totalRatings={1} userRating={0} />);

  const filled = screen.getAllByRole('button').filter((button) => {
    return button.querySelector('svg')?.getAttribute('class')?.includes('fill-current');
  });
  expect(filled).toHaveLength(5);
});

test('replaces the photo with a retry when loading fails', () => {
  renderCard(<PhotoCard {...photo} />);

  fireEvent.click(screen.getByRole('button', { name: 'sample.jpg' }));
  expect(screen.getByRole('button', { name: 'View photo' })).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'sample.jpg' }));

  expect(screen.queryByRole('button', { name: 'View photo' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Retry photo' })).toBeTruthy();
  expect(screen.queryByText('Could not load this photo')).toBeNull();
});
