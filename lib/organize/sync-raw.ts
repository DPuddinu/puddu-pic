import { findCompanionRaw, isJpegFilename } from '@/lib/organize/stems';

export type DeletePlan = {
  jpeg: string;
  raw: string | null;
};

export function listJpegFilenames(filenames: readonly string[]): string[] {
  return filenames.filter((name) => isJpegFilename(name)).sort((a, b) => a.localeCompare(b));
}

export function planDeleteForJpeg(
  jpegFilename: string,
  filenames: readonly string[]
): DeletePlan {
  return {
    jpeg: jpegFilename,
    raw: findCompanionRaw(jpegFilename, filenames),
  };
}
