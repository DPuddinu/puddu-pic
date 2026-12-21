import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { PhotoUploadProvider } from '@/features/admin/components/photo-upload-provider';
import { GalleryDropZone } from './gallery-drop-zone';

const uploadRequests: string[] = [];

const { getR2UploadUrlAction, sendPhotoAction, createBlurDataUrl, toastError } = vi.hoisted(() => ({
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
  toastError: vi.fn<(message: string) => void>(),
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

vi.mock('sonner', () => ({
  toast: { error: toastError },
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

function renderDropZone() {
  return render(
    <PhotoUploadProvider galleryId="gallery-1">
      <GalleryDropZone>
        <p>Open gallery</p>
      </GalleryDropZone>
    </PhotoUploadProvider>,
  );
}

function dropFiles(files: File[]) {
  fireEvent.drop(screen.getByText('Open gallery'), {
    dataTransfer: {
      types: ['Files'],
      files,
    },
  });
}

beforeEach(() => {
  uploadRequests.length = 0;
  getR2UploadUrlAction.mockReset();
  sendPhotoAction.mockReset();
  createBlurDataUrl.mockReset();
  toastError.mockReset();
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

test('shows a drop target while image files are dragged over the gallery', () => {
  renderDropZone();

  fireEvent.dragEnter(screen.getByText('Open gallery'), {
    dataTransfer: { types: ['Files'], files: [] },
  });

  expect(screen.getByRole('status').textContent).toContain('Drop images to upload');
});

test('uploads a dropped image into the open gallery', async () => {
  renderDropZone();
  dropFiles([new File(['photo'], 'sample.jpg', { type: 'image/jpeg' })]);

  await waitFor(() => {
    expect(sendPhotoAction).toHaveBeenCalledWith({
      r2Key: 'photos/sample.jpg',
      bucketId: 'bucket-1',
      galleryId: 'gallery-1',
      filename: 'sample.jpg',
    });
  });
  expect(uploadRequests).toEqual(['https://uploads.test/put']);
  expect(screen.queryByRole('status')).toBeNull();
});

test('rejects a dropped file that is not an image', async () => {
  renderDropZone();
  dropFiles([new File(['notes'], 'notes.txt', { type: 'text/plain' })]);

  expect(toastError).toHaveBeenCalledWith('Only image files can be uploaded');
  await waitFor(() => {
    expect(sendPhotoAction).not.toHaveBeenCalled();
  });
});
