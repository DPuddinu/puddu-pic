import { createPrefixedId } from '@/lib/math';
import { clampSettings, createDefaultSettings, serializePhotoEditSettings, type PhotoEditSettings } from './types';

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

export function createHistoryEntry(label: string, settings: PhotoEditSettings): HistoryEntry {
  return {
    id: createPrefixedId('hist'),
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

export function pushHistoryIfChanged(
  history: EditorHistory,
  next: HistoryEntry,
  maxPast: number = MAX_HISTORY_PAST
): EditorHistory {
  if (serializePhotoEditSettings(history.present.settings) === serializePhotoEditSettings(next.settings)) {
    return history;
  }
  return pushHistory(history, next, maxPast);
}

export function replacePresentHistory<T>(history: HistoryState<T>, next: T): HistoryState<T> {
  return {
    past: history.past,
    present: next,
    future: [],
  };
}

export function pushHistoryFromDraft(
  history: EditorHistory,
  draftBase: PhotoEditSettings | null,
  next: HistoryEntry,
  maxPast: number = MAX_HISTORY_PAST
): EditorHistory {
  if (!draftBase) {
    return pushHistory(history, next, maxPast);
  }
  return pushHistory(
    { ...history, present: withPresentSettings(history.present, draftBase) },
    next,
    maxPast
  );
}

export function isPresetHistoryLabel(label: string): boolean {
  return label.startsWith('Preset:');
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
