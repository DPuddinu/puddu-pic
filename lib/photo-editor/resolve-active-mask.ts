import type { EditorHistory } from './history';

export function resolveActiveMaskId(
  preferredId: string | null | undefined,
  history: EditorHistory
): string | null {
  const masks = history.present.settings.masks;
  if (preferredId && masks.some((mask) => mask.id === preferredId)) {
    return preferredId;
  }
  return masks[0]?.id ?? null;
}
