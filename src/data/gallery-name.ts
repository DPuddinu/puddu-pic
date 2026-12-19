export const DUPLICATE_GALLERY_NAME_ERROR = 'A gallery with this name already exists';

export class DuplicateGalleryNameError extends Error {
  constructor() {
    super(DUPLICATE_GALLERY_NAME_ERROR);
    this.name = 'DuplicateGalleryNameError';
  }
}

export function galleryNameKey(name: string) {
  return name.trim().toLowerCase();
}

export function isDuplicateGalleryName(name: string, existingNames: readonly string[]) {
  const key = galleryNameKey(name);
  if (!key) return false;
  return existingNames.some((existing) => galleryNameKey(existing) === key);
}

export function isDuplicateGalleryNameError(error: unknown): error is DuplicateGalleryNameError {
  return error instanceof DuplicateGalleryNameError;
}

export function galleryCreateConflict(error: unknown): { status: 409; error: string } | null {
  if (!isDuplicateGalleryNameError(error)) return null;
  return { status: 409, error: DUPLICATE_GALLERY_NAME_ERROR };
}
