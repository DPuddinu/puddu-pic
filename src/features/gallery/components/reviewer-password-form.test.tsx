import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { ReviewerPasswordForm } from './reviewer-password-form';

const { unlockReviewerGallery } = vi.hoisted(() => ({
  unlockReviewerGallery:
    vi.fn<
      (input: {
        token: string;
        password: string;
      }) => Promise<
        | { ok: false; status: 401; error: 'That password is wrong.' }
        | { ok: false; status: 429; error: 'Too many attempts. Try again later.' }
      >
    >(),
}));

vi.mock('@/features/gallery/actions/unlock-reviewer-gallery', () => ({
  unlockReviewerGallery,
}));

vi.mock('next/navigation', () => ({
  unstable_rethrow: vi.fn<(error: unknown) => void>(),
}));

beforeEach(() => {
  unlockReviewerGallery.mockReset();
});

test('renders the reviewer password gate', () => {
  render(<ReviewerPasswordForm token="reviewer-token" galleryName="Spring Wedding" />);

  expect(screen.getByRole('heading', { name: 'Spring Wedding' })).toBeTruthy();
  expect(screen.getByText('Enter the reviewer password from your photographer.')).toBeTruthy();
  expect(screen.getByLabelText('Password')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Continue' })).toBeTruthy();
});

test('shows the wrong password error', async () => {
  unlockReviewerGallery.mockResolvedValue({
    ok: false,
    status: 401,
    error: 'That password is wrong.',
  });

  render(<ReviewerPasswordForm token="reviewer-token" galleryName="Spring Wedding" />);
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'bad-password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

  expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'That password is wrong.');
  expect(unlockReviewerGallery).toHaveBeenCalledWith({
    token: 'reviewer-token',
    password: 'bad-password',
  });
});

test('shows the rate limit error', async () => {
  unlockReviewerGallery.mockResolvedValue({
    ok: false,
    status: 429,
    error: 'Too many attempts. Try again later.',
  });

  render(<ReviewerPasswordForm token="reviewer-token" galleryName="Spring Wedding" />);
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

  expect(await screen.findByRole('alert')).toHaveProperty(
    'textContent',
    'Too many attempts. Try again later.',
  );
  expect(screen.getByRole('button', { name: 'Continue' })).toHaveProperty('disabled', true);
});

test('disables continue when already limited', () => {
  render(<ReviewerPasswordForm token="reviewer-token" galleryName="Spring Wedding" limited />);

  expect(screen.getByRole('alert')).toHaveProperty(
    'textContent',
    'Too many attempts. Try again later.',
  );
  expect(screen.getByRole('button', { name: 'Continue' })).toHaveProperty('disabled', true);
  expect(unlockReviewerGallery).not.toHaveBeenCalled();
});

test('does not submit an empty password', async () => {
  render(<ReviewerPasswordForm token="reviewer-token" galleryName="Spring Wedding" />);
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

  await waitFor(() => {
    expect(unlockReviewerGallery).not.toHaveBeenCalled();
  });
});
