import { describe, expect, it } from 'vitest';
import { ApiError } from '@/data/api-csrf';
import {
  parseColorFilter,
  parsePageLimit,
  parseRatingFilter,
  parsePageOffset,
  parseOptionalRating,
  parsePhotoIds,
  parseSearchTerm,
  parseSortOrder,
  requireGalleryName,
  requireSlug,
} from '@/data/api-params';

describe('api params', () => {
  it('caps page size', () => {
    expect(parsePageLimit(null)).toBe(12);
    expect(parsePageLimit('50')).toBe(50);
    expect(parsePageLimit('500')).toBe(100);
  });

  it('rejects invalid filters', () => {
    expect(() => parseSortOrder('oldest')).toThrow(ApiError);
    expect(() => parseRatingFilter('9')).toThrow(ApiError);
    expect(() => parseColorFilter('purple')).toThrow(ApiError);
    expect(() => requireSlug('')).toThrow(ApiError);
  });

  it('keeps LIKE wildcards in search terms', () => {
    expect(parseSearchTerm('  foo%_bar  ')).toBe('foo%_bar');
  });

  it('caps offset', () => {
    expect(parsePageOffset('12')).toBe(12);
    expect(parsePageOffset('999999')).toBe(100_000);
  });

  it('trims gallery names and rejects empty or oversized values', () => {
    expect(requireGalleryName('  Wedding  ')).toBe('Wedding');
    expect(() => requireGalleryName('')).toThrow(ApiError);
    expect(() => requireGalleryName('   ')).toThrow(ApiError);
    expect(() => requireGalleryName('a'.repeat(121))).toThrow(ApiError);
    expect(requireGalleryName('a'.repeat(120))).toBe('a'.repeat(120));
  });

  it('accepts an optional uploaded rating', () => {
    expect(parseOptionalRating(undefined)).toBeUndefined();
    expect(parseOptionalRating(4)).toBe(4);
    expect(() => parseOptionalRating(0)).toThrow(ApiError);
    expect(() => parseOptionalRating(6)).toThrow(ApiError);
  });

  it('parses unique photo ids for bulk actions', () => {
    expect(parsePhotoIds([' a ', 'b', 'a'])).toEqual(['a', 'b']);
    expect(() => parsePhotoIds([])).toThrow(ApiError);
    expect(() => parsePhotoIds('a')).toThrow(ApiError);
    expect(() => parsePhotoIds([1])).toThrow(ApiError);
  });
});
