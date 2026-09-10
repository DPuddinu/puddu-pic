import { isRawFilename } from '@/lib/photo-editor/raw-formats';

export function getStem(filename: string): string {
  const base = filename.split(/[/\\]/).pop() ?? filename;
  const dot = base.lastIndexOf('.');
  if (dot <= 0) return base;
  return base.slice(0, dot);
}

export function isJpegFilename(filename: string): boolean {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  return ext === 'jpg' || ext === 'jpeg';
}

export function listRawFilenames(filenames: readonly string[]): string[] {
  return filenames.filter((name) => isRawFilename(name));
}

export function findCompanionRaw(
  referenceFilename: string,
  filenames: readonly string[]
): string | null {
  const stem = getStem(referenceFilename).toLowerCase();
  const raw = filenames.find(
    (name) => isRawFilename(name) && getStem(name).toLowerCase() === stem
  );
  return raw ?? null;
}
