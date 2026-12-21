import { describe, expect, it } from 'vitest';
import {
  assertStorageKey,
  assertUploadContentType,
  sanitizeUploadFilename,
} from '@/data/upload-validation';

describe('upload validation', () => {
  it('strips path segments from filenames', () => {
    expect(sanitizeUploadFilename('..\\secret\\photo.jpg')).toBe('photo.jpg');
  });

  it('allows jpeg uploads and rejects html', () => {
    expect(() => assertUploadContentType('shot.jpg', 'image/jpeg')).not.toThrow();
    expect(() => assertUploadContentType('shot.jpg', 'text/html')).toThrow(
      'Unsupported upload type',
    );
    expect(() => assertUploadContentType('shot.jpg', 'image/png')).toThrow(
      'Unsupported upload type',
    );
  });

  it('keeps the extension when truncating long filenames', () => {
    const truncated = sanitizeUploadFilename(`${'a'.repeat(200)}.jpg`);
    expect(truncated.endsWith('.jpg')).toBe(true);
    expect(truncated.length).toBe(180);
  });

  it('infers raster types when the browser omits a MIME type', () => {
    expect(() => assertUploadContentType('shot.jpg', 'application/octet-stream')).not.toThrow();
    expect(() => assertUploadContentType('shot.heic', '')).not.toThrow();
    expect(() => assertUploadContentType('shot.tif', 'image/tiff')).not.toThrow();
  });

  it('rejects storage keys with path separators', () => {
    expect(() => assertStorageKey('1234567890-photo.jpg')).not.toThrow();
    expect(() => assertStorageKey('../bucket/key')).toThrow('Invalid storage key');
    expect(() => assertStorageKey('1234567890-folder/photo.jpg')).toThrow('Invalid storage key');
  });

  it('accepts legacy storage keys that contain filename characters', () => {
    expect(() => assertStorageKey('1795866389446-Filomena e Bianca00999-b&w.jpg')).not.toThrow();
  });
});
