import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { GallerySharePanel, type GallerySharePanelGallery } from './gallery-share-panel';

const {
  createDeliveryGalleryAction,
  regenerateGalleryShareTokenAction,
  setReviewerPasswordAction,
  updateGalleryPickLimitAction,
  updateGalleryWatermarkAction,
  toastSuccess,
  push,
  isMobile,
} = vi.hoisted(() => ({
  createDeliveryGalleryAction: vi.fn<(sourceProofGalleryId: string) => Promise<{ slug: string }>>(),
  regenerateGalleryShareTokenAction:
    vi.fn<
      (
        id: string,
        kind: 'easy' | 'viewer' | 'reviewer' | 'delivery',
      ) => Promise<GallerySharePanelGallery>
    >(),
  setReviewerPasswordAction:
    vi.fn<(id: string, password: string) => Promise<GallerySharePanelGallery>>(),
  updateGalleryPickLimitAction:
    vi.fn<(id: string, pickLimit: number | null) => Promise<GallerySharePanelGallery>>(),
  updateGalleryWatermarkAction:
    vi.fn<(id: string, enabled: boolean, text: string) => Promise<GallerySharePanelGallery>>(),
  toastSuccess: vi.fn<(message: string) => void>(),
  push: vi.fn<(href: string) => void>(),
  isMobile: { current: false },
}));

vi.mock('@/features/admin/actions/galleries', () => ({
  createDeliveryGalleryAction,
  regenerateGalleryShareTokenAction,
  setReviewerPasswordAction,
  updateGalleryPickLimitAction,
  updateGalleryWatermarkAction,
}));

vi.mock('sonner', () => ({
  toast: { success: toastSuccess, error: vi.fn<(message: string) => void>() },
}));

vi.mock('next-view-transitions', () => ({
  useTransitionRouter: () => ({ push }),
}));

vi.mock('@/shared/hooks/use-mobile', () => ({
  useIsMobile: () => isMobile.current,
}));

const easyProof: GallerySharePanelGallery = {
  id: 'gallery-easy',
  name: 'Easy Proof',
  slug: 'easy-proof',
  mode: 'easy',
  status: 'proof',
  downloadsEnabled: 1,
  watermarkEnabled: 0,
  watermarkText: 'Easy Proof',
  pickLimit: null,
  easyToken: 'easy-token',
  viewerToken: null,
  reviewerToken: null,
  deliveryToken: null,
  hasReviewerPassword: false,
};

const proProof: GallerySharePanelGallery = {
  id: 'gallery-pro',
  name: 'Pro Proof',
  slug: 'pro-proof',
  mode: 'pro',
  status: 'proof',
  downloadsEnabled: 0,
  watermarkEnabled: 0,
  watermarkText: 'Pro Proof',
  pickLimit: null,
  easyToken: null,
  viewerToken: 'viewer-token',
  reviewerToken: 'reviewer-token',
  deliveryToken: null,
  hasReviewerPassword: false,
};

const easyDelivery: GallerySharePanelGallery = {
  id: 'gallery-delivery',
  name: 'Easy Proof delivery',
  slug: 'easy-proof-delivery',
  mode: 'easy',
  status: 'delivery',
  downloadsEnabled: 1,
  watermarkEnabled: 0,
  watermarkText: 'Easy Proof delivery',
  pickLimit: null,
  easyToken: null,
  viewerToken: null,
  reviewerToken: null,
  deliveryToken: 'delivery-token',
  hasReviewerPassword: false,
};

beforeEach(() => {
  createDeliveryGalleryAction.mockReset();
  regenerateGalleryShareTokenAction.mockReset();
  setReviewerPasswordAction.mockReset();
  updateGalleryPickLimitAction.mockReset();
  updateGalleryWatermarkAction.mockReset();
  toastSuccess.mockReset();
  push.mockReset();
  isMobile.current = false;
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { origin: 'https://puddu.test' },
  });
  Object.assign(navigator, {
    clipboard: {
      writeText: vi.fn<(value: string) => Promise<void>>().mockResolvedValue(),
    },
  });
});

function openShare() {
  fireEvent.click(screen.getByRole('button', { name: 'Share' }));
}

test('easy proof share controls omit password and pick limit', async () => {
  render(<GallerySharePanel gallery={easyProof} />);
  openShare();

  expect(await screen.findByLabelText('Easy link')).toHaveProperty(
    'value',
    'https://puddu.test/e/easy-token',
  );
  expect(screen.getByRole('button', { name: 'Copy' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Regenerate' })).toBeTruthy();
  expect(screen.getByText('Watermark')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Create delivery gallery' })).toBeTruthy();
  expect(screen.queryByLabelText('Set password')).toBeNull();
  expect(screen.queryByLabelText('Pick limit')).toBeNull();
  expect(screen.queryByLabelText('Viewer link')).toBeNull();
});

test('pro proof disables reviewer copy until a password exists', async () => {
  render(<GallerySharePanel gallery={proProof} />);
  openShare();

  expect(await screen.findByLabelText('Viewer link')).toBeTruthy();
  expect(screen.getByLabelText('Reviewer link')).toBeTruthy();
  expect(screen.getByText('Set a reviewer password first.')).toBeTruthy();
  const copyButtons = screen.getAllByRole('button', { name: 'Copy' });
  expect(copyButtons[1]).toHaveProperty('disabled', true);
  expect(screen.getByLabelText('Set password')).toBeTruthy();
  expect(screen.getByLabelText('Pick limit')).toBeTruthy();
  expect(screen.getByText('Watermark')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Create delivery gallery' })).toBeTruthy();
});

test('easy delivery share copy says the link can download', async () => {
  render(<GallerySharePanel gallery={easyDelivery} />);
  openShare();

  expect(await screen.findByLabelText('Delivery link')).toHaveProperty(
    'value',
    'https://puddu.test/d/delivery-token',
  );
  expect(screen.getByText('This link can download.')).toBeTruthy();
  expect(screen.queryByText('Watermark')).toBeNull();
  expect(screen.queryByLabelText('Pick limit')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Create delivery gallery' })).toBeNull();
  expect(screen.queryByLabelText('Set password')).toBeNull();
});

test('copy success toasts Link copied', async () => {
  render(<GallerySharePanel gallery={easyProof} />);
  openShare();
  fireEvent.click(await screen.findByRole('button', { name: 'Copy' }));

  await waitFor(() => {
    expect(toastSuccess).toHaveBeenCalledWith('Link copied.');
  });
  expect(navigator.clipboard.writeText).toHaveBeenCalledWith('https://puddu.test/e/easy-token');
});

test('clipboard failure keeps the url selectable', async () => {
  Object.assign(navigator, {
    clipboard: {
      writeText: vi.fn<(value: string) => Promise<void>>().mockRejectedValue(new Error('denied')),
    },
  });

  render(<GallerySharePanel gallery={easyProof} />);
  openShare();
  const field = await screen.findByLabelText('Easy link');
  fireEvent.click(screen.getByRole('button', { name: 'Copy' }));

  expect(await screen.findByText('Select the link and copy it yourself.')).toBeTruthy();
  expect(field).toHaveProperty('readOnly', true);
});

test('regenerate asks for confirmation', async () => {
  regenerateGalleryShareTokenAction.mockResolvedValue({
    ...easyProof,
    easyToken: 'easy-token-2',
  });

  render(<GallerySharePanel gallery={easyProof} />);
  openShare();
  fireEvent.click(await screen.findByRole('button', { name: 'Regenerate' }));

  expect(await screen.findByText('The old link will stop working.')).toBeTruthy();
  const regenerateButtons = screen.getAllByRole('button', { name: 'Regenerate' });
  const confirmRegenerate = regenerateButtons[regenerateButtons.length - 1];
  if (!confirmRegenerate) throw new Error('Confirm regenerate missing');
  fireEvent.click(confirmRegenerate);

  await waitFor(() => {
    expect(regenerateGalleryShareTokenAction).toHaveBeenCalledWith('gallery-easy', 'easy');
  });
});

test('create delivery asks for confirmation', async () => {
  createDeliveryGalleryAction.mockResolvedValue({ slug: 'easy-proof-delivery' });

  render(<GallerySharePanel gallery={easyProof} />);
  openShare();
  fireEvent.click(await screen.findByRole('button', { name: 'Create delivery gallery' }));

  expect(
    await screen.findByText('Create a delivery gallery? Proof links stay as they are.'),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Create delivery' }));

  await waitFor(() => {
    expect(createDeliveryGalleryAction).toHaveBeenCalledWith('gallery-easy');
    expect(push).toHaveBeenCalledWith('/gallery/easy-proof-delivery');
  });
});

test('sets a reviewer password from the pro share panel', async () => {
  setReviewerPasswordAction.mockResolvedValue({
    ...proProof,
    hasReviewerPassword: true,
  });

  render(<GallerySharePanel gallery={proProof} />);
  openShare();
  fireEvent.change(await screen.findByLabelText('Set password'), {
    target: { value: 'secret1' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Set password' }));

  await waitFor(() => {
    expect(setReviewerPasswordAction).toHaveBeenCalledWith('gallery-pro', 'secret1');
  });
});

test('mobile share opens a full-width sheet', async () => {
  isMobile.current = true;
  render(<GallerySharePanel gallery={easyProof} />);
  openShare();

  expect(await screen.findByRole('dialog', { name: 'Share' })).toBeTruthy();
  expect(screen.getByLabelText('Easy link')).toBeTruthy();
});
