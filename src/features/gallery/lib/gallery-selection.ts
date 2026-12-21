export type GalleryViewRole = 'photographer' | 'easy' | 'viewer' | 'delivery' | 'reviewer';

export type ShareGalleryKind = 'easy' | 'viewer' | 'reviewer' | 'delivery';

export type ShareGalleryPath = {
  kind: ShareGalleryKind;
  token: string;
};

export type GalleryChrome = {
  canDownload: boolean;
  canRate: boolean;
  canColor: boolean;
  canFilter: boolean;
  canCopyFilenames: boolean;
  canSelect: boolean;
  canUpload: boolean;
  canEditName: boolean;
  showWatermark: boolean;
  hideMissingPreview: boolean;
};

export function hasActiveGalleryFilter(filters: {
  minRating: number | null;
  color: string | null;
}): boolean {
  return filters.minRating !== null || filters.color !== null;
}

export function isGallerySearchPath(pathname: string): boolean {
  return (
    pathname.startsWith('/gallery/') ||
    pathname.startsWith('/e/') ||
    pathname.startsWith('/v/') ||
    pathname.startsWith('/r/') ||
    pathname.startsWith('/d/')
  );
}

export function isShareGalleryPath(pathname: string): boolean {
  return (
    pathname.startsWith('/e/') ||
    pathname.startsWith('/v/') ||
    pathname.startsWith('/r/') ||
    pathname.startsWith('/d/')
  );
}

export function parseShareGalleryPath(pathname: string): ShareGalleryPath | null {
  const match = pathname.match(/^\/(e|v|r|d)\/([^/]+)\/g\/?$/);
  if (!match) return null;
  const prefix = match[1];
  const rawToken = match[2];
  if (!prefix || !rawToken) return null;
  let token = rawToken;
  try {
    token = decodeURIComponent(rawToken);
  } catch {
    token = rawToken;
  }
  if (prefix === 'e') return { kind: 'easy', token };
  if (prefix === 'v') return { kind: 'viewer', token };
  if (prefix === 'r') return { kind: 'reviewer', token };
  return { kind: 'delivery', token };
}

export function galleryRoleFromPath(pathname: string): GalleryViewRole | null {
  if (pathname.startsWith('/gallery/')) return 'photographer';
  return parseShareGalleryPath(pathname)?.kind ?? null;
}

export function galleryCanDownload(args: {
  role: GalleryViewRole;
  mode?: string | null;
  downloadsEnabled?: number | boolean | null;
}): boolean {
  if (args.role === 'photographer') return true;
  if (args.role !== 'easy' && args.role !== 'delivery') return false;
  if (args.mode !== 'easy') return false;
  return args.downloadsEnabled === true || args.downloadsEnabled === 1;
}

export function galleryShowsWatermark(args: {
  role: GalleryViewRole;
  watermarkEnabled?: number | boolean | null;
}): boolean {
  if (args.role === 'delivery' || args.role === 'photographer') return false;
  if (args.role !== 'easy' && args.role !== 'viewer' && args.role !== 'reviewer') return false;
  return args.watermarkEnabled === true || args.watermarkEnabled === 1;
}

export function galleryWatermarkLabel(
  watermarkText: string | null | undefined,
  galleryName: string | null | undefined,
): string {
  const text = watermarkText?.trim();
  if (text) return text;
  return galleryName?.trim() ?? '';
}

export function galleryChrome(args: {
  role: GalleryViewRole;
  mode?: string | null;
  downloadsEnabled?: number | boolean | null;
  watermarkEnabled?: number | boolean | null;
}): GalleryChrome {
  const photographer = args.role === 'photographer';
  return {
    canDownload: galleryCanDownload(args),
    canRate: photographer,
    canColor: photographer,
    canFilter: photographer,
    canCopyFilenames: photographer,
    canSelect: photographer,
    canUpload: photographer,
    canEditName: photographer,
    showWatermark: galleryShowsWatermark(args),
    hideMissingPreview: !photographer,
  };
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
