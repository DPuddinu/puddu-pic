import { describe, expect, it } from 'vitest';
import {
  createHistoryEntry,
  createInitialEditorHistory,
  isPresetHistoryLabel,
  jumpToHistoryIndex,
  pushHistory,
  pushHistoryFromDraft,
  pushHistoryIfChanged,
  redoHistory,
  replacePresentHistory,
  undoHistory,
  withPresentSettings,
} from '@/lib/photo-editor/history';
import { createDefaultSettings } from '@/lib/photo-editor/types';

describe('history', () => {
  it('push / undo / redo preserves settings', () => {
    const a = createDefaultSettings(1);
    const b = { ...a, adjustments: { ...a.adjustments, exposure: 1 } };
    const c = { ...a, adjustments: { ...a.adjustments, exposure: 2 } };

    let history = createInitialEditorHistory(a);
    history = pushHistory(history, createHistoryEntry('Exposure', b));
    history = pushHistory(history, createHistoryEntry('Exposure', c));
    expect(history.present.settings.adjustments.exposure).toBe(2);

    history = undoHistory(history);
    expect(history.present.settings.adjustments.exposure).toBe(1);
    history = undoHistory(history);
    expect(history.present.settings.adjustments.exposure).toBe(0);
    history = redoHistory(history);
    expect(history.present.settings.adjustments.exposure).toBe(1);
  });

  it('jump and withPresentSettings work', () => {
    const a = createDefaultSettings(1);
    const b = { ...a, adjustments: { ...a.adjustments, contrast: 20 } };
    let history = createInitialEditorHistory(a);
    history = pushHistory(history, createHistoryEntry('Contrast', b));
    history = jumpToHistoryIndex(history, 0);
    expect(history.present.settings.adjustments.contrast).toBe(0);
    const patched = withPresentSettings(history.present, b);
    expect(patched.settings.adjustments.contrast).toBe(20);
  });

  it('coalesces consecutive preset replaces into one history step', () => {
    const a = createDefaultSettings(1);
    const b = { ...a, adjustments: { ...a.adjustments, contrast: 10 } };
    const c = { ...a, adjustments: { ...a.adjustments, contrast: 20 } };

    let history = createInitialEditorHistory(a);
    history = pushHistory(history, createHistoryEntry('Preset: Punchy', b));
    expect(isPresetHistoryLabel(history.present.label)).toBe(true);

    history = replacePresentHistory(history, createHistoryEntry('Preset: Soft Portrait', c));
    expect(history.past).toHaveLength(1);
    expect(history.past[0]!.label).toBe('Original');
    expect(history.present.label).toBe('Preset: Soft Portrait');
    expect(history.present.settings.adjustments.contrast).toBe(20);

    history = undoHistory(history);
    expect(history.present.label).toBe('Original');
    expect(history.present.settings.adjustments.contrast).toBe(0);
  });

  it('pushHistoryFromDraft restores pre-draft settings into past', () => {
    const a = createDefaultSettings(1);
    const b = { ...a, adjustments: { ...a.adjustments, exposure: 1.5 } };

    let history = createInitialEditorHistory(a);
    history = {
      ...history,
      present: withPresentSettings(history.present, b),
    };
    expect(history.present.settings.adjustments.exposure).toBe(1.5);

    history = pushHistoryFromDraft(history, a, createHistoryEntry('Exposure', b));
    expect(history.past).toHaveLength(1);
    expect(history.past[0]!.settings.adjustments.exposure).toBe(0);
    expect(history.present.settings.adjustments.exposure).toBe(1.5);

    history = undoHistory(history);
    expect(history.present.settings.adjustments.exposure).toBe(0);
  });

  it('pushHistoryIfChanged skips duplicate settings and undo steps through real edits', () => {
    const original = createDefaultSettings(1);
    const exposure = { ...original, adjustments: { ...original.adjustments, exposure: 1 } };
    const contrast = { ...exposure, adjustments: { ...exposure.adjustments, contrast: 20 } };
    const whites = { ...contrast, adjustments: { ...contrast.adjustments, whites: 15 } };

    let history = createInitialEditorHistory(original);
    history = pushHistoryIfChanged(history, createHistoryEntry('Exposure', exposure));
    history = pushHistoryIfChanged(history, createHistoryEntry('Exposure', exposure));
    history = pushHistoryIfChanged(history, createHistoryEntry('Contrast', contrast));
    history = pushHistoryIfChanged(history, createHistoryEntry('Contrast', contrast));
    history = pushHistoryIfChanged(history, createHistoryEntry('Whites', whites));
    history = pushHistoryIfChanged(history, createHistoryEntry('Whites', whites));

    expect(history.past).toHaveLength(3);
    expect(history.present.settings.adjustments.whites).toBe(15);

    history = undoHistory(history);
    expect(history.present.settings.adjustments.whites).toBe(0);
    expect(history.present.settings.adjustments.contrast).toBe(20);
    expect(history.future).toHaveLength(1);

    history = undoHistory(history);
    expect(history.present.settings.adjustments.contrast).toBe(0);
    expect(history.present.settings.adjustments.exposure).toBe(1);

    history = undoHistory(history);
    expect(history.present.settings.adjustments.exposure).toBe(0);
    expect(history.present.label).toBe('Original');
  });
});
