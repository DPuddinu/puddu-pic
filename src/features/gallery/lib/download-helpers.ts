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

export async function readErrorMessage(response: Response, fallback: string) {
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

export function nativeStreamDownload(args: {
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
