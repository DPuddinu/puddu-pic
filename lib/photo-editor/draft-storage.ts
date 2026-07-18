import { clampSettings, type PhotoEditSettings } from './types';
import type { HistoryState } from './history';

const STORAGE_PREFIX = 'puddu-pic:editor-draft:v1:';
const DRAFT_VERSION = 1 as const;
const MAX_PAST = 40;
const MAX_FUTURE = 20;

export interface PersistedEditorDraft {
  readonly version: typeof DRAFT_VERSION;
  readonly savedAt: number;
  readonly history: HistoryState<PhotoEditSettings>;
  readonly activeMaskId: string | null;
}

function storageKey(sourceKey: string): string {
  return `${STORAGE_PREFIX}${sourceKey}`;
}

function isSettingsLike(value: unknown): value is PhotoEditSettings {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.adjustments === 'object' &&
    record.adjustments !== null &&
    typeof record.effects === 'object' &&
    record.effects !== null &&
    typeof record.crop === 'object' &&
    record.crop !== null
  );
}

function normalizeHistory(raw: unknown): HistoryState<PhotoEditSettings> | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const record = raw as Record<string, unknown>;
  if (!isSettingsLike(record.present)) return null;

  const pastRaw = Array.isArray(record.past) ? record.past : [];
  const futureRaw = Array.isArray(record.future) ? record.future : [];

  const past = pastRaw.filter(isSettingsLike).slice(-MAX_PAST).map((item) => clampSettings(item));
  const future = futureRaw.filter(isSettingsLike).slice(0, MAX_FUTURE).map((item) => clampSettings(item));

  return {
    past,
    present: clampSettings(record.present),
    future,
  };
}

export function loadEditorDraft(sourceKey: string): PersistedEditorDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(storageKey(sourceKey));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const record = parsed as Record<string, unknown>;
    if (record.version !== DRAFT_VERSION) return null;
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
  history: HistoryState<PhotoEditSettings>,
  activeMaskId: string | null
): void {
  if (typeof window === 'undefined') return;
  const draft: PersistedEditorDraft = {
    version: DRAFT_VERSION,
    savedAt: Date.now(),
    history: {
      past: history.past.slice(-MAX_PAST).map((item) => clampSettings(item)),
      present: clampSettings(history.present),
      future: history.future.slice(0, MAX_FUTURE).map((item) => clampSettings(item)),
    },
    activeMaskId,
  };
  try {
    window.localStorage.setItem(storageKey(sourceKey), JSON.stringify(draft));
  } catch {
    try {
      const slim: PersistedEditorDraft = {
        ...draft,
        history: { past: [], present: draft.history.present, future: [] },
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
  } catch {
    // ignore
  }
}
