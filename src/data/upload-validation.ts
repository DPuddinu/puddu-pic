const RASTER_CONTENT_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/gif',
  'image/heic',
  'image/heif',
  'image/tiff',
]);

const RAW_CONTENT_TYPES = new Set([
  'image/tiff',
  'image/x-canon-cr2',
  'image/x-canon-cr3',
  'image/x-nikon-nef',
  'image/x-sony-arw',
  'image/x-adobe-dng',
  'image/x-fuji-raf',
  'image/x-olympus-orf',
  'image/x-panasonic-rw2',
  'application/octet-stream',
]);

const RASTER_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.avif',
  '.gif',
  '.heic',
  '.heif',
  '.tif',
  '.tiff',
]);

const RAW_EXTENSIONS = new Set([
  '.cr2',
  '.cr3',
  '.nef',
  '.arw',
  '.dng',
  '.raf',
  '.orf',
  '.rw2',
  '.raw',
]);

const CONTENT_TYPE_BY_EXTENSION: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
  '.cr2': 'image/x-canon-cr2',
  '.cr3': 'image/x-canon-cr3',
  '.nef': 'image/x-nikon-nef',
  '.arw': 'image/x-sony-arw',
  '.dng': 'image/x-adobe-dng',
  '.raf': 'image/x-fuji-raf',
  '.orf': 'image/x-olympus-orf',
  '.rw2': 'image/x-panasonic-rw2',
  '.raw': 'application/octet-stream',
};

const JPEG_ALIASES = new Set(['image/jpeg', 'image/jpg', 'image/pjpeg']);

function extensionOf(filename: string) {
  const index = filename.lastIndexOf('.');
  if (index <= 0) return '';
  return filename.slice(index).toLowerCase();
}

function truncateFilename(filename: string, maxLength: number) {
  if (filename.length <= maxLength) return filename;
  const extension = extensionOf(filename);
  if (!extension || extension.length >= maxLength) {
    return filename.slice(0, maxLength);
  }
  return `${filename.slice(0, maxLength - extension.length)}${extension}`;
}

export function sanitizeUploadFilename(filename: string) {
  const base = filename.replaceAll('\\', '/').split('/').pop() ?? '';
  const cleaned = base.replaceAll(/[^\w.\- ()[\]]+/g, '_').trim();
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    throw new Error('Invalid filename');
  }
  return truncateFilename(cleaned, 180);
}

function normalizeContentType(contentType: string) {
  const normalized = contentType.trim().toLowerCase();
  if (JPEG_ALIASES.has(normalized)) return 'image/jpeg';
  return normalized;
}

export function resolveUploadContentType(filename: string, contentType: string) {
  const normalizedType = normalizeContentType(contentType);
  if (normalizedType && normalizedType !== 'application/octet-stream') {
    return normalizedType;
  }
  return CONTENT_TYPE_BY_EXTENSION[extensionOf(filename)] ?? 'application/octet-stream';
}

export function assertUploadContentType(filename: string, contentType: string) {
  const extension = extensionOf(filename);
  const normalizedType = resolveUploadContentType(filename, contentType);
  const expectedType = CONTENT_TYPE_BY_EXTENSION[extension];
  if (!expectedType || normalizedType !== expectedType) {
    throw new Error('Unsupported upload type');
  }
  if (RASTER_EXTENSIONS.has(extension) && RASTER_CONTENT_TYPES.has(normalizedType)) {
    return;
  }
  if (RAW_EXTENSIONS.has(extension) && RAW_CONTENT_TYPES.has(normalizedType)) {
    return;
  }
  throw new Error('Unsupported upload type');
}

export function assertStorageKey(key: string) {
  if (!/^\d{10,}-[\w.\- ()[\]]+$/.test(key) || key.includes('..')) {
    throw new Error('Invalid storage key');
  }
}

export function filenameFromStorageKey(key: string) {
  const separator = key.indexOf('-');
  if (separator < 0) return key;
  const rest = key.slice(separator + 1);
  const uuidMatch =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}-(.+)$/i.exec(rest);
  return uuidMatch?.[1] ?? rest;
}
