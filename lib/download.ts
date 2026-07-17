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

export async function downloadGalleryZip(args: {
  galleryId: string;
  minRating?: number;
  color?: string;
  searchTerm?: string;
}) {
  const response = await fetch('/api/gallery/download', {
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
    let message = 'Download failed';
    try {
      const payload: unknown = await response.json();
      if (
        typeof payload === 'object' &&
        payload !== null &&
        'error' in payload &&
        typeof payload.error === 'string'
      ) {
        message = payload.error;
      }
    } catch {
      // keep default message
    }
    throw new Error(message);
  }

  const disposition = response.headers.get('Content-Disposition');
  const filenameMatch = disposition?.match(/filename="([^"]+)"/);
  const filename = filenameMatch?.[1] ?? 'gallery.zip';
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  try {
    triggerDownload(objectUrl, filename);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
