import { describe, expect, it } from 'vitest';
import { ApiError } from '@/data/api-csrf';
import {
  parseColorFilter,
  parsePageLimit,
  parseRatingFilter,
  parsePageOffset,
  parseSearchTerm,
  parseSortOrder,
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
});
