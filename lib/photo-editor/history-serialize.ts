import {
  createHistoryEntry,
  MAX_HISTORY_PAST,
  type EditorHistory,
  type HistoryEntry,
} from './history';
import { clampSettings, isPhotoEditSettings } from './types';

const MAX_FUTURE = 20;

export function normalizeHistoryEntry(value: unknown, allowLegacySettings = false): HistoryEntry | null {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;

  if (
    allowLegacySettings &&
    isPhotoEditSettings(value) &&
    !('settings' in record && typeof record.settings === 'object')
  ) {
    return createHistoryEntry('Edit', clampSettings(value));
  }

  if (typeof record.label !== 'string' || !isPhotoEditSettings(record.settings)) return null;
  return {
    id: typeof record.id === 'string' ? record.id : createHistoryEntry(record.label, record.settings).id,
    label: record.label,
    settings: clampSettings(record.settings),
    createdAt: typeof record.createdAt === 'number' ? record.createdAt : Date.now(),
  };
}

export function parseEditorHistory(raw: unknown, options?: { allowLegacySettings?: boolean }): EditorHistory | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const record = raw as Record<string, unknown>;
  const allowLegacy = options?.allowLegacySettings ?? false;

  if (allowLegacy && isPhotoEditSettings(record.present)) {
    const pastRaw = Array.isArray(record.past) ? record.past : [];
    const futureRaw = Array.isArray(record.future) ? record.future : [];
    const past = pastRaw
      .map((item) =>
        isPhotoEditSettings(item) ? createHistoryEntry('Edit', item) : normalizeHistoryEntry(item, true)
      )
      .filter((entry): entry is HistoryEntry => entry !== null)
      .slice(-MAX_HISTORY_PAST);
    const future = futureRaw
      .map((item) =>
        isPhotoEditSettings(item) ? createHistoryEntry('Edit', item) : normalizeHistoryEntry(item, true)
      )
      .filter((entry): entry is HistoryEntry => entry !== null)
      .slice(0, MAX_FUTURE);
    return {
      past,
      present: createHistoryEntry('Edit', record.present),
      future,
    };
  }

  const present = normalizeHistoryEntry(record.present, allowLegacy);
  if (!present) return null;

  const pastRaw = Array.isArray(record.past) ? record.past : [];
  const futureRaw = Array.isArray(record.future) ? record.future : [];
  const past = pastRaw
    .map((item) => normalizeHistoryEntry(item, allowLegacy))
    .filter((entry): entry is HistoryEntry => entry !== null)
    .slice(-MAX_HISTORY_PAST);
  const future = futureRaw
    .map((item) => normalizeHistoryEntry(item, allowLegacy))
    .filter((entry): entry is HistoryEntry => entry !== null)
    .slice(0, MAX_FUTURE);

  return { past, present, future };
}

export function parseEditorHistoryJson(json: string, options?: { allowLegacySettings?: boolean }): EditorHistory | null {
  try {
    return parseEditorHistory(JSON.parse(json), options);
  } catch {
    return null;
  }
}

export function serializeEditorHistory(history: EditorHistory): string {
  return JSON.stringify({
    past: history.past.map((entry) => ({
      id: entry.id,
      label: entry.label,
      createdAt: entry.createdAt,
      settings: entry.settings,
    })),
    present: {
      id: history.present.id,
      label: history.present.label,
      createdAt: history.present.createdAt,
      settings: history.present.settings,
    },
    future: history.future.map((entry) => ({
      id: entry.id,
      label: entry.label,
      createdAt: entry.createdAt,
      settings: entry.settings,
    })),
  });
}

export { MAX_FUTURE };
