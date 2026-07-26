import { clampSettings, createDefaultSettings, type PhotoEditSettings } from './types';

export const MAX_HISTORY_PAST = 40;

export interface HistoryEntry {
  readonly id: string;
  readonly label: string;
  readonly settings: PhotoEditSettings;
  readonly createdAt: number;
}

export interface HistoryState<T> {
  readonly past: readonly T[];
  readonly present: T;
  readonly future: readonly T[];
}

export type EditorHistory = HistoryState<HistoryEntry>;

function createEntryId(): string {
  return `hist_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createHistoryEntry(label: string, settings: PhotoEditSettings): HistoryEntry {
  return {
    id: createEntryId(),
    label,
    settings: clampSettings(settings),
    createdAt: Date.now(),
  };
}

export function createInitialEditorHistory(settings?: PhotoEditSettings): EditorHistory {
  return createHistory(createHistoryEntry('Original', settings ?? createDefaultSettings()));
}

export function createHistory<T>(initial: T): HistoryState<T> {
  return { past: [], present: initial, future: [] };
}

export function pushHistory<T>(history: HistoryState<T>, next: T, maxPast: number = MAX_HISTORY_PAST): HistoryState<T> {
  const past = [...history.past, history.present];
  return {
    past: past.length > maxPast ? past.slice(past.length - maxPast) : past,
    present: next,
    future: [],
  };
}

export function undoHistory<T>(history: HistoryState<T>): HistoryState<T> {
  if (history.past.length === 0) return history;
  const previous = history.past[history.past.length - 1];
  if (previous === undefined) return history;
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
  };
}

export function redoHistory<T>(history: HistoryState<T>): HistoryState<T> {
  if (history.future.length === 0) return history;
  const next = history.future[0];
  if (next === undefined) return history;
  return {
    past: [...history.past, history.present],
    present: next,
    future: history.future.slice(1),
  };
}

export function jumpToHistoryIndex<T>(history: HistoryState<T>, index: number): HistoryState<T> {
  const stack = [...history.past, history.present, ...history.future];
  if (index < 0 || index >= stack.length) return history;
  const present = stack[index];
  if (present === undefined) return history;
  return {
    past: stack.slice(0, index),
    present,
    future: stack.slice(index + 1),
  };
}

export function withPresentSettings(entry: HistoryEntry, settings: PhotoEditSettings): HistoryEntry {
  return {
    ...entry,
    settings: clampSettings(settings),
  };
}

export function chronologicalEntries(history: EditorHistory): readonly HistoryEntry[] {
  return [...history.past, history.present, ...history.future];
}
