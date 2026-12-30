import { downloadZip } from 'client-zip';
import {
  CLIENT_ZIP_FETCH_CONCURRENCY,
  NATIVE_STREAM_MAX_PHOTOS,
} from '@/features/gallery/lib/download-constants';
import {
  readErrorMessage,
  triggerDownload,
  type DownloadProgress,
} from '@/features/gallery/lib/download-helpers';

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

export async function clientZipDownload(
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
