import { describe, expect, it } from 'vitest';
import {
  DUPLICATE_GALLERY_NAME_ERROR,
  DuplicateGalleryNameError,
  galleryCreateConflict,
  galleryNameKey,
  isDuplicateGalleryName,
} from '@/data/gallery-name';

describe('gallery name uniqueness', () => {
  it('compares trimmed names case-insensitively', () => {
    expect(galleryNameKey('  Wedding  ')).toBe('wedding');
    expect(isDuplicateGalleryName('Wedding', ['wedding'])).toBe(true);
    expect(isDuplicateGalleryName('  ALBUM ', ['album'])).toBe(true);
    expect(isDuplicateGalleryName('Reception', ['Wedding', 'Ceremony'])).toBe(false);
  });

  it('maps a duplicate create to HTTP 409', () => {
    expect(galleryCreateConflict(new DuplicateGalleryNameError())).toEqual({
      status: 409,
      error: DUPLICATE_GALLERY_NAME_ERROR,
    });
    expect(galleryCreateConflict(new Error('Failed to create gallery'))).toBeNull();
  });
});
