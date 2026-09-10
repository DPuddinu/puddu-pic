import { isRawFilename } from '@/lib/photo-editor/raw-formats';

export type MoveRawEntry = {
  source: string;
  destination: string;
};

export type MoveRawOptions = {
  targetFolder?: string;
};

export function defaultMoveRawFolderName(sourceFolderName: string): string {
  const trimmed = sourceFolderName.trim();
  if (!trimmed) return 'RAW';
  return `${trimmed} RAW`;
}

function isInsideFolder(filename: string, folderName: string): boolean {
  const normalized = filename.replace(/\\/g, '/');
  return normalized.startsWith(`${folderName}/`) || normalized.startsWith(`${folderName}\\`);
}

export function planMoveRaw(
  filenames: readonly string[],
  options: MoveRawOptions = {}
): MoveRawEntry[] {
  const targetFolder = options.targetFolder ?? 'RAW';

  return filenames
    .filter((name) => isRawFilename(name) && !isInsideFolder(name, targetFolder))
    .map((source) => ({
      source,
      destination: `${targetFolder}/${source.split(/[/\\]/).pop() ?? source}`,
    }));
}
