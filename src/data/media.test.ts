import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { galleryImageUrl, photoDisplayKey, photoThumbKey, r2PublicUrl } from '@/data/media';

describe('photoThumbKey', () => {
  it('prefers the preview object when it exists', () => {
    expect(
      photoThumbKey({
        previewR2Key: 'preview.jpg',
        r2Key: 'original.jpg',
        sourceKind: 'raster',
      }),
    ).toBe('preview.jpg');
  });

  it('falls back to the original raster when no preview exists', () => {
    expect(
      photoThumbKey({
        previewR2Key: null,
        r2Key: 'original.jpg',
        sourceKind: 'raster',
      }),
    ).toBe('original.jpg');
  });

  it('does not use a RAW original as a thumb', () => {
    expect(
      photoThumbKey({
        previewR2Key: null,
        r2Key: 'shot.cr3',
        sourceKind: 'raw',
      }),
    ).toBeNull();
  });
});

describe('photoDisplayKey', () => {
  it('prefers the preview object when it exists', () => {
    expect(
      photoDisplayKey({
        previewR2Key: 'preview.jpg',
        r2Key: 'original.jpg',
        sourceKind: 'raster',
      }),
    ).toBe('preview.jpg');
  });

  it('falls back to a web-displayable original when no preview exists', () => {
    expect(
      photoDisplayKey({
        previewR2Key: null,
        r2Key: 'original.jpg',
        sourceKind: 'raster',
      }),
    ).toBe('original.jpg');
  });

  it('does not use a RAW original for display', () => {
    expect(
      photoDisplayKey({
        previewR2Key: null,
        r2Key: 'shot.cr3',
        sourceKind: 'raw',
      }),
    ).toBeNull();
  });
});

describe('r2PublicUrl', () => {
  it('returns null even when the key and R2_PUBLIC_URL are present', () => {
    process.env.R2_PUBLIC_URL = 'https://cdn.example';
    expect(r2PublicUrl('preview.jpg')).toBeNull();
    delete process.env.R2_PUBLIC_URL;
  });

  it('returns null when the key or public base is missing', () => {
    expect(r2PublicUrl(null)).toBeNull();
    expect(r2PublicUrl('preview.jpg')).toBeNull();
  });
});

describe('galleryImageUrl', () => {
  it('returns the same-origin thumb route', () => {
    expect(galleryImageUrl('photo-1', 'thumb')).toBe('/api/gallery/image/photo-1?size=thumb');
  });

  it('returns the same-origin display route', () => {
    expect(galleryImageUrl('photo-1', 'display')).toBe('/api/gallery/image/photo-1?size=display');
  });
});
