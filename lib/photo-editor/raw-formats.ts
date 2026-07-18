export const RAW_EXTENSIONS = [
  'dng',
  'cr2',
  'cr3',
  'nef',
  'nrw',
  'arw',
  'srf',
  'sr2',
  'raf',
  'rw2',
  'orf',
  'pef',
  'ptx',
  'rwl',
  'raw',
  '3fr',
  'fff',
  'iiq',
  'mos',
  'mef',
  'mrw',
  'x3f',
] as const;

export type RawExtension = (typeof RAW_EXTENSIONS)[number];

export const RASTER_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'avif', 'gif', 'tif', 'tiff', 'heic', 'heif'] as const;

const RAW_SET = new Set<string>(RAW_EXTENSIONS);
const RASTER_SET = new Set<string>(RASTER_EXTENSIONS);

function extensionOf(filename: string): string {
  const dot = filename.lastIndexOf('.');
  if (dot < 0) return '';
  return filename.slice(dot + 1).toLowerCase();
}

export function isRawExtension(extension: string): boolean {
  return RAW_SET.has(extension.toLowerCase());
}

export function isRasterExtension(extension: string): boolean {
  return RASTER_SET.has(extension.toLowerCase());
}

export function isRawFilename(filename: string): boolean {
  return isRawExtension(extensionOf(filename));
}

export function isRasterFilename(filename: string): boolean {
  return isRasterExtension(extensionOf(filename));
}

export function mimeTypeForUpload(filename: string, fileType: string): string {
  if (fileType && fileType !== 'application/octet-stream') return fileType;
  const ext = extensionOf(filename);
  if (isRawExtension(ext)) return 'application/octet-stream';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'avif') return 'image/avif';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'tif' || ext === 'tiff') return 'image/tiff';
  if (ext === 'heic') return 'image/heic';
  if (ext === 'heif') return 'image/heif';
  return fileType || 'application/octet-stream';
}

export const UPLOAD_ACCEPT =
  'image/*,.png,.jpg,.jpeg,.webp,.avif,.gif,.tif,.tiff,.heic,.heif,.dng,.cr2,.cr3,.nef,.nrw,.arw,.raf,.rw2,.orf,.pef,.raw,.3fr,.fff,.iiq,.mos,.mef,.mrw,.x3f';
