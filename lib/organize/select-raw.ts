import { findCompanionRaw } from '@/lib/organize/stems';

export type SelectRawEntry = {
  source: string;
  matchedFrom: string;
};

export function defaultSelectRawFolderName(sourceFolderName: string): string {
  const trimmed = sourceFolderName.trim();
  if (!trimmed) return 'selected';
  return `${trimmed} selected`;
}

export function parseFilenameList(text: string): string[] {
  return text
    .split(/[\n,]+/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

export function planSelectRaw(
  selectedNames: readonly string[],
  rawFilenames: readonly string[]
): SelectRawEntry[] {
  const plan: SelectRawEntry[] = [];

  for (const selected of selectedNames) {
    const raw = findCompanionRaw(selected, rawFilenames);
    if (raw) {
      plan.push({ source: raw, matchedFrom: selected });
    }
  }

  return plan;
}
