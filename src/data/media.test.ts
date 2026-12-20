import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { photoThumbKey } from '@/data/media';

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
