import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { UploadButton } from './upload-button';

const uploadRequests: string[] = [];

const { getR2UploadUrlAction, sendPhotoAction } = vi.hoisted(() => ({
  getR2UploadUrlAction:
    vi.fn<(filename: string, contentType: string) => Promise<{ uploadUrl: string; key: string }>>(),
  sendPhotoAction:
    vi.fn<(args: { r2Key?: string; galleryId: string; filename?: string }) => Promise<void>>(),
}));

vi.mock('@/features/admin/actions/r2', () => ({
  getR2UploadUrlAction,
}));

vi.mock('@/features/admin/actions/photos', () => ({
  sendPhotoAction,
}));

class FakeUploadRequest {
  status = 200;
  private loadHandler: (() => void) | undefined;
  readonly upload = {
    addEventListener: (_event: string, _handler: (event: ProgressEvent) => void) => {},
  };

  addEventListener(event: string, handler: () => void) {
    if (event === 'load') this.loadHandler = handler;
  }

  open(_method: string, url: string) {
    uploadRequests.push(url);
  }

  setRequestHeader(_name: string, _value: string) {}

  send(_body?: Document | XMLHttpRequestBodyInit | null) {
    this.loadHandler?.();
  }
}

beforeEach(() => {
  uploadRequests.length = 0;
  getR2UploadUrlAction.mockReset();
  sendPhotoAction.mockReset();
  getR2UploadUrlAction.mockResolvedValue({
    uploadUrl: 'https://uploads.test/put',
    key: 'photos/sample.jpg',
  });
  sendPhotoAction.mockResolvedValue();
  vi.stubGlobal('XMLHttpRequest', FakeUploadRequest);
});

test('uploads a photo through the mocked presign and save actions', async () => {
  const onUploadComplete = vi.fn<() => void>();
  render(<UploadButton galleryId="gallery-1" onUploadComplete={onUploadComplete} />);

  const input = document.querySelector('input[type="file"]');
  if (!(input instanceof HTMLInputElement)) throw new Error('File input missing');
  const file = new File(['photo'], 'sample.jpg', { type: 'image/jpeg' });
  Object.defineProperty(input, 'files', { configurable: true, value: [file] });
  fireEvent.change(input);

  await waitFor(() => {
    expect(sendPhotoAction).toHaveBeenCalledWith({
      r2Key: 'photos/sample.jpg',
      galleryId: 'gallery-1',
      filename: 'sample.jpg',
    });
  });
  expect(getR2UploadUrlAction).toHaveBeenCalledWith('sample.jpg', 'image/jpeg');
  expect(uploadRequests).toEqual(['https://uploads.test/put']);
  expect(onUploadComplete).toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Upload' })).toBeTruthy();
});
