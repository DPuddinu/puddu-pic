import { describe, expect, it } from 'vitest';
import {
  createHistoryEntry,
  createInitialEditorHistory,
  jumpToHistoryIndex,
  pushHistory,
  redoHistory,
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
});
