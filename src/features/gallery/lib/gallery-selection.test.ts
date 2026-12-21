import { describe, expect, it } from 'vitest';
import {
  galleryCanDownload,
  galleryChrome,
  gallerySelectionHotkey,
  galleryShowsWatermark,
  hasActiveGalleryFilter,
  isGallerySearchPath,
  joinFilenamesCsv,
  parseShareGalleryPath,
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

  it('parses share gallery paths without lowercasing tokens', () => {
    expect(parseShareGalleryPath('/e/AbC_12/g')).toEqual({ kind: 'easy', token: 'AbC_12' });
    expect(parseShareGalleryPath('/v/ViewerToken/g')).toEqual({
      kind: 'viewer',
      token: 'ViewerToken',
    });
    expect(parseShareGalleryPath('/r/RevToken/g')).toEqual({
      kind: 'reviewer',
      token: 'RevToken',
    });
    expect(parseShareGalleryPath('/d/DelToken/g')).toEqual({
      kind: 'delivery',
      token: 'DelToken',
    });
    expect(parseShareGalleryPath('/gallery/spring')).toBeNull();
    expect(isGallerySearchPath('/e/AbC_12/g')).toBe(true);
    expect(isGallerySearchPath('/gallery/spring')).toBe(true);
    expect(isGallerySearchPath('/admin')).toBe(false);
  });

  it('sets Feature 4 download and watermark chrome by role', () => {
    expect(galleryCanDownload({ role: 'easy', mode: 'easy', downloadsEnabled: 1 })).toBe(true);
    expect(galleryCanDownload({ role: 'delivery', mode: 'easy', downloadsEnabled: 1 })).toBe(true);
    expect(galleryCanDownload({ role: 'viewer', mode: 'pro', downloadsEnabled: 0 })).toBe(false);
    expect(galleryCanDownload({ role: 'delivery', mode: 'pro', downloadsEnabled: 0 })).toBe(false);
    expect(galleryShowsWatermark({ role: 'easy', watermarkEnabled: 1 })).toBe(true);
    expect(galleryShowsWatermark({ role: 'viewer', watermarkEnabled: 1 })).toBe(true);
    expect(galleryShowsWatermark({ role: 'reviewer', watermarkEnabled: 1 })).toBe(true);
    expect(galleryShowsWatermark({ role: 'delivery', watermarkEnabled: 1 })).toBe(false);
    expect(galleryShowsWatermark({ role: 'photographer', watermarkEnabled: 1 })).toBe(false);
    expect(galleryChrome({ role: 'easy', watermarkEnabled: 1 }).showWatermark).toBe(true);
    expect(galleryChrome({ role: 'viewer', watermarkEnabled: 1 }).showWatermark).toBe(true);
    expect(galleryChrome({ role: 'reviewer', watermarkEnabled: 1 }).showWatermark).toBe(true);
    expect(galleryChrome({ role: 'easy' }).showWatermark).toBe(false);
    expect(galleryChrome({ role: 'delivery', watermarkEnabled: 1 }).showWatermark).toBe(false);
    expect(galleryChrome({ role: 'viewer' }).canRate).toBe(false);
    expect(galleryChrome({ role: 'photographer' }).canRate).toBe(true);
  });
});
