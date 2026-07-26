import {
  createHistoryEntry,
  createInitialEditorHistory,
  MAX_HISTORY_PAST,
  type EditorHistory,
  type HistoryEntry,
} from './history';
import { clampSettings, isPhotoEditSettings } from './types';

const STORAGE_PREFIX = 'puddu-pic:editor-draft:v2:';
const DRAFT_VERSION = 2 as const;
const MAX_FUTURE = 20;

export interface PersistedEditorDraft {
  readonly version: typeof DRAFT_VERSION;
  readonly savedAt: number;
  readonly history: EditorHistory;
  readonly activeMaskId: string | null;
}

function storageKey(sourceKey: string): string {
  return `${STORAGE_PREFIX}${sourceKey}`;
}

function normalizeEntry(value: unknown): HistoryEntry | null {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  if (isPhotoEditSettings(value) && !('settings' in record && typeof record.settings === 'object')) {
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

function normalizeHistory(raw: unknown): EditorHistory | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const record = raw as Record<string, unknown>;

  if (isPhotoEditSettings(record.present)) {
    const pastRaw = Array.isArray(record.past) ? record.past : [];
    const futureRaw = Array.isArray(record.future) ? record.future : [];
    const past = pastRaw
      .map((item) => (isPhotoEditSettings(item) ? createHistoryEntry('Edit', item) : normalizeEntry(item)))
      .filter((entry): entry is HistoryEntry => entry !== null)
      .slice(-MAX_HISTORY_PAST);
    const future = futureRaw
      .map((item) => (isPhotoEditSettings(item) ? createHistoryEntry('Edit', item) : normalizeEntry(item)))
      .filter((entry): entry is HistoryEntry => entry !== null)
      .slice(0, MAX_FUTURE);
    return {
      past,
      present: createHistoryEntry('Edit', record.present),
      future,
    };
  }

  const present = normalizeEntry(record.present);
  if (!present) return null;

  const pastRaw = Array.isArray(record.past) ? record.past : [];
  const futureRaw = Array.isArray(record.future) ? record.future : [];
  const past = pastRaw
    .map(normalizeEntry)
    .filter((entry): entry is HistoryEntry => entry !== null)
    .slice(-MAX_HISTORY_PAST);
  const future = futureRaw
    .map(normalizeEntry)
    .filter((entry): entry is HistoryEntry => entry !== null)
    .slice(0, MAX_FUTURE);

  return { past, present, future };
}

export function loadEditorDraft(sourceKey: string): PersistedEditorDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(storageKey(sourceKey));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const record = parsed as Record<string, unknown>;
    if (record.version !== DRAFT_VERSION && record.version !== 1) return null;
    const history = normalizeHistory(record.history);
    if (!history) return null;
    return {
      version: DRAFT_VERSION,
      savedAt: typeof record.savedAt === 'number' ? record.savedAt : Date.now(),
      history,
      activeMaskId: typeof record.activeMaskId === 'string' ? record.activeMaskId : null,
    };
  } catch {
    return null;
  }
}

export function saveEditorDraft(
  sourceKey: string,
  history: EditorHistory,
  activeMaskId: string | null
): void {
  if (typeof window === 'undefined') return;
  const draft: PersistedEditorDraft = {
    version: DRAFT_VERSION,
    savedAt: Date.now(),
    history: {
      past: history.past.slice(-MAX_HISTORY_PAST),
      present: history.present,
      future: history.future.slice(0, MAX_FUTURE),
    },
    activeMaskId,
  };
  try {
    window.localStorage.setItem(storageKey(sourceKey), JSON.stringify(draft));
  } catch {
    try {
      const slim: PersistedEditorDraft = {
        ...draft,
        history: createInitialEditorHistory(draft.history.present.settings),
      };
      window.localStorage.setItem(storageKey(sourceKey), JSON.stringify(slim));
    } catch {
      // Quota exceeded — ignore
    }
  }
}

export function clearEditorDraft(sourceKey: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(storageKey(sourceKey));
    window.localStorage.removeItem(`puddu-pic:editor-draft:v1:${sourceKey}`);
  } catch {
    // ignore
  }
}
