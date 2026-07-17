export function splitFilename(filename: string): { base: string; extension: string } {
  const lastDot = filename.lastIndexOf('.');
  if (lastDot <= 0) return { base: filename, extension: '' };
  return { base: filename.slice(0, lastDot), extension: filename.slice(lastDot + 1) };
}

export function defaultEditFilename(originalFilename: string | undefined, outputExtension: string): string {
  const base = originalFilename ? splitFilename(originalFilename).base : 'photo';
  return sanitizeFilename(`${base}_edit.${outputExtension}`);
}

export function sanitizeFilename(filename: string): string {
  const trimmed = filename.trim().replaceAll(/[/\\]+/g, '-');
  const cleaned = trimmed.replaceAll(/[^\w\s.-]+/g, '');
  return cleaned || 'photo_edit';
}

export function ensureExtension(filename: string, extension: string): string {
  const { base, extension: currentExtension } = splitFilename(filename);
  if (currentExtension.toLowerCase() === extension.toLowerCase()) return filename;
  return `${base || filename}.${extension}`;
}

const MIME_BY_EXTENSION: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
};

export function mimeTypeForExtension(extension: string): string | undefined {
  return MIME_BY_EXTENSION[extension.toLowerCase()];
}

export function extensionForR2Key(key: string): string {
  const { extension } = splitFilename(key);
  return extension || 'jpg';
}
