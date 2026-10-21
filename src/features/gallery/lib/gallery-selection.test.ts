import { describe, expect, it } from 'vitest';
import {
  gallerySelectionHotkey,
  hasActiveGalleryFilter,
  joinFilenamesCsv,
} from '@/features/gallery/lib/gallery-selection';

function keyEvent(init: {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
}) {
  return {
    key: init.key,
    ctrlKey: init.ctrlKey ?? false,
    metaKey: init.metaKey ?? false,
    altKey: init.altKey ?? false,
    shiftKey: init.shiftKey ?? false,
    target: null,
  };
}

describe('gallery selection helpers', () => {
  it('detects rating and color filters as active', () => {
    expect(hasActiveGalleryFilter({ minRating: null, color: null })).toBe(false);
    expect(hasActiveGalleryFilter({ minRating: 4, color: null })).toBe(true);
    expect(hasActiveGalleryFilter({ minRating: null, color: 'red' })).toBe(true);
  });

  it('joins filenames and skips empty values', () => {
    expect(joinFilenamesCsv(['a.jpg', null, '', 'b.jpg', undefined])).toBe('a.jpg,b.jpg');
    expect(joinFilenamesCsv([])).toBe('');
  });

  it('maps ctrl/meta a and d to selection hotkeys', () => {
    expect(gallerySelectionHotkey(keyEvent({ ctrlKey: true, key: 'a' }))).toBe('select-all');
    expect(gallerySelectionHotkey(keyEvent({ metaKey: true, key: 'A' }))).toBe('select-all');
    expect(gallerySelectionHotkey(keyEvent({ ctrlKey: true, key: 'd' }))).toBe('deselect-all');
    expect(gallerySelectionHotkey(keyEvent({ key: 'a' }))).toBeNull();
    expect(
      gallerySelectionHotkey(keyEvent({ ctrlKey: true, shiftKey: true, key: 'a' })),
    ).toBeNull();
    expect(
      gallerySelectionHotkey({
        ...keyEvent({ ctrlKey: true, key: 'a' }),
        target: { tagName: 'INPUT' },
      }),
    ).toBeNull();
  });
});
