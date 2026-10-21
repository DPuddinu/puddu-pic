export function hasActiveGalleryFilter(filters: {
  minRating: number | null;
  color: string | null;
}): boolean {
  return filters.minRating !== null || filters.color !== null;
}

export function joinFilenamesCsv(filenames: readonly (string | null | undefined)[]): string {
  return filenames.flatMap((filename) => (filename ? [filename] : [])).join(',');
}

export function isTypingTarget(target: unknown): boolean {
  if (!target || typeof target !== 'object') return false;

  if ('tagName' in target && typeof target.tagName === 'string') {
    const normalized = target.tagName.toUpperCase();
    if (normalized === 'INPUT' || normalized === 'TEXTAREA' || normalized === 'SELECT') {
      return true;
    }
  }

  return 'isContentEditable' in target && target.isContentEditable === true;
}

export function gallerySelectionHotkey(event: {
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  key: string;
  target: unknown;
}): 'select-all' | 'deselect-all' | null {
  if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return null;
  if (isTypingTarget(event.target)) return null;
  const key = event.key.toLowerCase();
  if (key === 'a') return 'select-all';
  if (key === 'd') return 'deselect-all';
  return null;
}
