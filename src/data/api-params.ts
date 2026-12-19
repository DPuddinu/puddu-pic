import { ApiError } from '@/data/api-csrf';

const MAX_ID_LENGTH = 128;
const MAX_SLUG_LENGTH = 200;
const MAX_SEARCH_LENGTH = 200;
const MAX_FILENAME_LENGTH = 255;
const MAX_FINGERPRINT_LENGTH = 200;
const DEFAULT_PAGE_LIMIT = 12;
const MAX_PAGE_LIMIT = 100;
export const MAX_BULK_PHOTO_IDS = 100;

const ALLOWED_SORTS = new Set(['newest', 'rating-high', 'rating-low']);
const ALLOWED_COLORS = new Set(['red', 'orange', 'yellow', 'green', 'blue']);
const ALLOWED_RATINGS = new Set([1, 2, 3, 4, 5]);

export function requireId(value: string, label: string) {
  const id = value.trim();
  if (!id || id.length > MAX_ID_LENGTH) {
    throw new ApiError(400, `Invalid ${label}`);
  }
  return id;
}

export function requireSlug(value: string) {
  const slug = value.trim();
  if (!slug || slug.length > MAX_SLUG_LENGTH) {
    throw new ApiError(400, 'Invalid slug');
  }
  return slug;
}

export function parsePageLimit(value: string | null) {
  if (value === null || value === '') return DEFAULT_PAGE_LIMIT;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new ApiError(400, 'Invalid limit');
  }
  return Math.min(parsed, MAX_PAGE_LIMIT);
}

export function parsePageOffset(value: string | null) {
  if (value === null || value === '') return 0;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new ApiError(400, 'Invalid offset');
  }
  return Math.min(parsed, 100_000);
}

export function parseSortOrder(value: string | null) {
  if (value === null || value === '') return 'newest';
  if (!ALLOWED_SORTS.has(value)) {
    throw new ApiError(400, 'Invalid sort');
  }
  return value;
}

export function parseRatingFilter(value: string | null) {
  if (value === null || value === '') return undefined;
  const parsed = Number(value);
  if (!ALLOWED_RATINGS.has(parsed)) {
    throw new ApiError(400, 'Invalid rating');
  }
  return parsed;
}

export function parseColorFilter(value: string | null) {
  if (value === null || value === '') return undefined;
  if (!ALLOWED_COLORS.has(value)) {
    throw new ApiError(400, 'Invalid color');
  }
  return value;
}

export function parseSearchTerm(value: string | null) {
  if (value === null) return undefined;
  const term = value.trim();
  if (!term) return undefined;
  if (term.length > MAX_SEARCH_LENGTH) {
    throw new ApiError(400, 'Search term is too long');
  }
  return term;
}

export function parseFingerprint(value: string | null | undefined) {
  if (value === null || value === undefined || value === '') return undefined;
  const fingerprint = value.trim();
  if (!fingerprint || fingerprint.length > MAX_FINGERPRINT_LENGTH) {
    throw new ApiError(400, 'Invalid fingerprint');
  }
  if (!/^[A-Za-z0-9._:-]+$/.test(fingerprint)) {
    throw new ApiError(400, 'Invalid fingerprint');
  }
  return fingerprint;
}

export function requireFingerprint(value: unknown) {
  if (typeof value !== 'string') {
    throw new ApiError(400, 'Invalid fingerprint');
  }
  const fingerprint = parseFingerprint(value);
  if (!fingerprint) {
    throw new ApiError(400, 'Invalid fingerprint');
  }
  return fingerprint;
}

export function requireRating(value: unknown) {
  if (typeof value !== 'number' || !ALLOWED_RATINGS.has(value)) {
    throw new ApiError(400, 'Invalid rating');
  }
  return value;
}

export function parseOptionalRating(value: unknown) {
  if (value === undefined || value === null || value === '') return undefined;
  return requireRating(value);
}

export function parseColorValue(value: unknown) {
  if (value === null || value === undefined || value === '') return undefined;
  if (typeof value !== 'string' || !ALLOWED_COLORS.has(value)) {
    throw new ApiError(400, 'Invalid color');
  }
  return value;
}

export function requireGalleryName(value: unknown) {
  if (typeof value !== 'string') {
    throw new ApiError(400, 'Invalid gallery name');
  }
  const name = value.trim();
  if (!name || name.length > 120) {
    throw new ApiError(400, 'Invalid gallery name');
  }
  return name;
}

export function requireFilename(value: unknown) {
  if (typeof value !== 'string') {
    throw new ApiError(400, 'Invalid filename');
  }
  const filename = value.trim();
  if (!filename || filename.length > MAX_FILENAME_LENGTH) {
    throw new ApiError(400, 'Invalid filename');
  }
  return filename;
}

export function parsePhotoIds(value: unknown) {
  if (!Array.isArray(value)) {
    throw new ApiError(400, 'photoIds must be an array');
  }
  if (value.length === 0 || value.length > MAX_BULK_PHOTO_IDS) {
    throw new ApiError(400, 'Invalid photoIds length');
  }
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== 'string') {
      throw new ApiError(400, 'Invalid photo id');
    }
    const id = requireId(item, 'photo id');
    if (seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

export { ALLOWED_COLORS, DEFAULT_PAGE_LIMIT, MAX_PAGE_LIMIT };
