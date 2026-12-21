import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { UploadButton } from './upload-button';

const uploadRequests: string[] = [];

const { getR2UploadUrlAction, sendPhotoAction, createBlurDataUrl } = vi.hoisted(() => ({
  getR2UploadUrlAction:
    vi.fn<
      (
        filename: string,
        contentType: string,
        contentLength?: number,
      ) => Promise<{ uploadUrl: string; key: string; contentType: string; bucketId: string }>
    >(),
  sendPhotoAction:
    vi.fn<
      (args: {
        r2Key?: string;
        bucketId?: string;
        galleryId: string;
        filename?: string;
        blurDataUrl?: string;
      }) => Promise<void>
    >(),
  createBlurDataUrl: vi.fn<(file: Blob) => Promise<string | undefined>>(),
}));

vi.mock('@/features/admin/actions/r2', () => ({
  getR2UploadUrlAction,
}));

vi.mock('@/features/admin/actions/photos', () => ({
  sendPhotoAction,
}));

vi.mock('@/shared/lib/blur-data-url', () => ({
  createBlurDataUrl,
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
  createBlurDataUrl.mockReset();
  createBlurDataUrl.mockResolvedValue(undefined);
  getR2UploadUrlAction.mockResolvedValue({
    uploadUrl: 'https://uploads.test/put',
    key: 'photos/sample.jpg',
    contentType: 'image/jpeg',
    bucketId: 'bucket-1',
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
      bucketId: 'bucket-1',
      galleryId: 'gallery-1',
      filename: 'sample.jpg',
    });
  });
  expect(getR2UploadUrlAction).toHaveBeenCalledWith('sample.jpg', 'image/jpeg', 5);
  expect(uploadRequests).toEqual(['https://uploads.test/put']);
  expect(onUploadComplete).toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Upload' })).toBeTruthy();
});

test('saves the tiny jpeg generated during upload', async () => {
  createBlurDataUrl.mockResolvedValue('data:image/jpeg;base64,tiny');
  render(<UploadButton galleryId="gallery-1" />);

  const input = document.querySelector('input[type="file"]');
  if (!(input instanceof HTMLInputElement)) throw new Error('File input missing');
  const file = new File(['photo'], 'sample.jpg', { type: 'image/jpeg' });
  Object.defineProperty(input, 'files', { configurable: true, value: [file] });
  fireEvent.change(input);

  await waitFor(() => {
    expect(sendPhotoAction).toHaveBeenCalledWith({
      r2Key: 'photos/sample.jpg',
      bucketId: 'bucket-1',
      galleryId: 'gallery-1',
      filename: 'sample.jpg',
      blurDataUrl: 'data:image/jpeg;base64,tiny',
    });
  });
});
