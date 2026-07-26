const STORAGE_KEY = 'puddu-pic:favorite-presets:v1';

function readIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === 'string');
  } catch {
    return [];
  }
}

function writeIds(ids: readonly string[]): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...ids]));
}

export function loadFavoritePresetIds(): readonly string[] {
  return readIds();
}

export function toggleFavoritePreset(id: string): readonly string[] {
  const current = readIds();
  const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
  writeIds(next);
  return next;
}
