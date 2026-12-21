import 'server-only';

export function r2PublicUrl(_key: string | null | undefined): string | null {
  return null;
}

export type GalleryImageSize = 'thumb' | 'display';

export function galleryImageUrl(photoId: string, size: GalleryImageSize): string {
  return `/api/gallery/image/${encodeURIComponent(photoId)}?size=${size}`;
}

function isWebDisplayableKey(key: string | null | undefined): boolean {
  if (!key) return false;
  return /\.(jpe?g|png|webp|avif|gif)(?:$|\?)/i.test(key);
}

/** Lightweight key for gallery-list thumbs (preview preferred). */
export function photoThumbKey(photo: {
  previewR2Key: string | null;
  r2Key: string | null;
  sourceKind: string | null;
}): string | null {
  return photo.previewR2Key ?? (photo.sourceKind === 'raw' ? null : photo.r2Key);
}

/**
 * Best displayable key for in-gallery viewing.
 * Raster JPEG/PNG/etc: prefer the full original so cards/modal stay sharp.
 * RAW / HEIC / other non-web sources: only the JPEG preview is safe in next/image.
 */
export function photoDisplayKey(photo: {
  previewR2Key: string | null;
  r2Key: string | null;
  sourceKind: string | null;
}): string | null {
  if (photo.previewR2Key) return photo.previewR2Key;
  if (photo.sourceKind === 'raw') return null;
  if (isWebDisplayableKey(photo.r2Key)) return photo.r2Key;
  return photo.previewR2Key ?? photo.r2Key;
}
