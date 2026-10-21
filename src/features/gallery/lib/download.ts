import { downloadZip } from 'client-zip';
import {
  CLIENT_ZIP_FETCH_CONCURRENCY,
  CLIENT_ZIP_MAX_PHOTOS,
  NATIVE_STREAM_MAX_PHOTOS,
} from '@/features/gallery/lib/download-constants';
import { galleryDownloadQueryString } from '@/features/gallery/lib/gallery-download-params';

export type DownloadProgress = {
  phase: 'starting' | 'client-zip' | 'job' | 'done';
  completed: number;
  total: number;
  label: string;
};

export function triggerDownload(url: string, filename?: string) {
  const anchor = document.createElement('a');
  anchor.href = url;
  if (filename) {
    anchor.download = filename;
  }
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

async function readErrorMessage(response: Response, fallback: string) {
  try {
    const payload: unknown = await response.json();
    if (
      typeof payload === 'object' &&
      payload !== null &&
      'error' in payload &&
      typeof payload.error === 'string'
    ) {
      return payload.error;
    }
  } catch {
    // keep default
  }
  return fallback;
}

function nativeStreamDownload(args: {
  galleryId: string;
  minRating?: number;
  color?: string;
  searchTerm?: string;
}) {
  const query = galleryDownloadQueryString({
    galleryId: args.galleryId,
    minRating: args.minRating,
    color: args.color,
    searchTerm: args.searchTerm,
  });
  triggerDownload(`/api/gallery/download?${query}`);
}

type ManifestFile = { filename: string; url: string };

type ManifestResponse = {
  zipName: string;
  files: ManifestFile[];
};

function isManifestResponse(value: unknown): value is ManifestResponse {
  if (typeof value !== 'object' || value === null) return false;
  if (!('zipName' in value) || typeof value.zipName !== 'string') return false;
  if (!('files' in value) || !Array.isArray(value.files)) return false;
  return value.files.every((file) => {
    if (typeof file !== 'object' || file === null) return false;
    return (
      'filename' in file &&
      typeof file.filename === 'string' &&
      'url' in file &&
      typeof file.url === 'string'
    );
  });
}

async function fetchManifest(args: {
  galleryId: string;
  minRating?: number;
  color?: string;
  searchTerm?: string;
}): Promise<ManifestResponse> {
  const response = await fetch('/api/gallery/download-manifest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      galleryId: args.galleryId,
      minRating: args.minRating,
      color: args.color,
      searchTerm: args.searchTerm,
    }),
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response, 'Failed to prepare download'));
  }

  const payload: unknown = await response.json();
  if (!isManifestResponse(payload)) {
    throw new Error('Invalid download manifest');
  }
  return payload;
}

type SaveTarget =
  { kind: 'file-picker'; writable: FileSystemWritableFileStream } | { kind: 'blob' };

async function openSaveTarget(zipName: string, fileCount: number): Promise<SaveTarget> {
  if ('showSaveFilePicker' in window && typeof window.showSaveFilePicker === 'function') {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: zipName,
        types: [
          {
            description: 'ZIP archive',
            accept: { 'application/zip': ['.zip'] },
          },
        ],
      });
      const writable = await handle.createWritable();
      return { kind: 'file-picker', writable };
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        throw new Error('Download cancelled');
      }
    }
  }

  if (fileCount > NATIVE_STREAM_MAX_PHOTOS) {
    console.warn(
      'File System Access API unavailable; falling back to in-memory ZIP. Large galleries may use a lot of RAM.',
    );
  }

  return { kind: 'blob' };
}

async function* prefetchFiles(
  files: ManifestFile[],
  concurrency: number,
  onFileDone: (completed: number, total: number) => void,
) {
  const total = files.length;
  const queue: Array<Promise<{ name: string; input: Response }>> = [];
  let cursor = 0;
  let completed = 0;

  const enqueue = (file: ManifestFile) => {
    queue.push(
      fetch(file.url).then((response) => {
        if (!response.ok) {
          throw new Error(`Failed to download ${file.filename}`);
        }
        return { name: file.filename, input: response };
      }),
    );
  };

  while (cursor < files.length && queue.length < concurrency) {
    const file = files[cursor];
    cursor += 1;
    if (file) enqueue(file);
  }

  while (queue.length > 0) {
    const pending = queue.shift();
    if (!pending) break;
    const item = await pending;
    completed += 1;
    onFileDone(completed, total);
    yield item;

    if (cursor < files.length) {
      const file = files[cursor];
      cursor += 1;
      if (file) enqueue(file);
    }
  }
}

async function clientZipDownload(
  args: {
    galleryId: string;
    minRating?: number;
    color?: string;
    searchTerm?: string;
  },
  onProgress?: (progress: DownloadProgress) => void,
) {
  const manifest = await fetchManifest(args);
  const saveTarget = await openSaveTarget(manifest.zipName, manifest.files.length);

  onProgress?.({
    phase: 'client-zip',
    completed: 0,
    total: manifest.files.length,
    label: `Downloading 0/${manifest.files.length}…`,
  });

  const zipResponse = downloadZip(
    prefetchFiles(manifest.files, CLIENT_ZIP_FETCH_CONCURRENCY, (completed, total) => {
      onProgress?.({
        phase: 'client-zip',
        completed,
        total,
        label: `Downloading ${completed}/${total}…`,
      });
    }),
  );

  const body = zipResponse.body;
  if (!body) {
    throw new Error('ZIP stream unavailable');
  }

  if (saveTarget.kind === 'file-picker') {
    await body.pipeTo(saveTarget.writable);
    return;
  }

  const blob = await new Response(body).blob();
  const objectUrl = URL.createObjectURL(blob);
  try {
    triggerDownload(objectUrl, manifest.zipName);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

type JobView = {
  id: string;
  status: 'pending' | 'processing' | 'ready' | 'failed';
  zipName: string;
  photoCount: number;
  processedCount: number;
  error: string | null;
  downloadUrl?: string;
};

function isJobView(value: unknown): value is JobView {
  if (typeof value !== 'object' || value === null) return false;
  if (!('id' in value) || typeof value.id !== 'string') return false;
  if (!('status' in value) || typeof value.status !== 'string') return false;
  if (!('zipName' in value) || typeof value.zipName !== 'string') return false;
  if (!('photoCount' in value) || typeof value.photoCount !== 'number') return false;
  if (!('processedCount' in value) || typeof value.processedCount !== 'number') return false;
  return (
    value.status === 'pending' ||
    value.status === 'processing' ||
    value.status === 'ready' ||
    value.status === 'failed'
  );
}

async function wait(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function backgroundJobDownload(
  args: {
    galleryId: string;
    minRating?: number;
    color?: string;
    searchTerm?: string;
  },
  onProgress?: (progress: DownloadProgress) => void,
) {
  const createResponse = await fetch('/api/gallery/download-jobs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      galleryId: args.galleryId,
      minRating: args.minRating,
      color: args.color,
      searchTerm: args.searchTerm,
    }),
  });

  if (!createResponse.ok) {
    throw new Error(await readErrorMessage(createResponse, 'Failed to start download job'));
  }

  const created: unknown = await createResponse.json();
  if (
    typeof created !== 'object' ||
    created === null ||
    !('jobId' in created) ||
    typeof created.jobId !== 'string'
  ) {
    throw new Error('Invalid download job response');
  }

  const jobId = created.jobId;
  const total =
    'photoCount' in created && typeof created.photoCount === 'number' ? created.photoCount : 0;

  onProgress?.({
    phase: 'job',
    completed: 0,
    total,
    label: 'Preparing ZIP on server…',
  });

  for (;;) {
    await wait(2000);
    const statusResponse = await fetch(`/api/gallery/download-jobs/${jobId}`);
    if (!statusResponse.ok) {
      throw new Error(await readErrorMessage(statusResponse, 'Download job failed'));
    }

    const view: unknown = await statusResponse.json();
    if (!isJobView(view)) {
      throw new Error('Invalid download job status');
    }

    onProgress?.({
      phase: 'job',
      completed: view.processedCount,
      total: view.photoCount,
      label:
        view.status === 'ready'
          ? 'Download ready'
          : `Preparing ZIP on server… ${view.processedCount}/${view.photoCount}`,
    });

    if (view.status === 'ready') {
      if (!view.downloadUrl) {
        throw new Error('Download URL missing');
      }
      triggerDownload(view.downloadUrl, view.zipName);
      return;
    }

    if (view.status === 'failed') {
      throw new Error(view.error || 'Download job failed');
    }
  }
}

export async function downloadGallery(args: {
  galleryId: string;
  photoCount: number;
  minRating?: number;
  color?: string;
  searchTerm?: string;
  onProgress?: (progress: DownloadProgress) => void;
}) {
  args.onProgress?.({
    phase: 'starting',
    completed: 0,
    total: args.photoCount,
    label: 'Starting download…',
  });

  if (args.photoCount <= NATIVE_STREAM_MAX_PHOTOS) {
    nativeStreamDownload(args);
    args.onProgress?.({
      phase: 'done',
      completed: args.photoCount,
      total: args.photoCount,
      label: 'Download started',
    });
    return { mode: 'native' as const };
  }

  if (args.photoCount <= CLIENT_ZIP_MAX_PHOTOS) {
    await clientZipDownload(args, args.onProgress);
    args.onProgress?.({
      phase: 'done',
      completed: args.photoCount,
      total: args.photoCount,
      label: 'Download complete',
    });
    return { mode: 'client-zip' as const };
  }

  await backgroundJobDownload(args, args.onProgress);
  args.onProgress?.({
    phase: 'done',
    completed: args.photoCount,
    total: args.photoCount,
    label: 'Download started',
  });
  return { mode: 'job' as const };
}

/** @deprecated Use downloadGallery */
export async function downloadGalleryZip(args: {
  galleryId: string;
  minRating?: number;
  color?: string;
  searchTerm?: string;
  photoCount?: number;
}) {
  await downloadGallery({
    ...args,
    photoCount: args.photoCount ?? CLIENT_ZIP_MAX_PHOTOS,
  });
}
