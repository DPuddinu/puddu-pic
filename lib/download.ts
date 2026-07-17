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

export function buildGalleryDownloadUrl(args: {
  galleryId: string;
  minRating?: number;
  color?: string;
  searchTerm?: string;
}) {
  const params = new URLSearchParams({ galleryId: args.galleryId });
  if (args.minRating) params.set('minRating', String(args.minRating));
  if (args.color) params.set('color', args.color);
  if (args.searchTerm) params.set('searchTerm', args.searchTerm);
  return `/api/gallery/download?${params.toString()}`;
}
