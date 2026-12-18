import { describe, expect, it } from 'vitest';
import { parseGalleryDownloadFilters } from '@/features/gallery/lib/gallery-download-params';

describe('parseGalleryDownloadFilters', () => {
  it('accepts a gallery id and optional filters', () => {
    const parsed = parseGalleryDownloadFilters({
      galleryId: 'gal_1',
      minRating: 4,
      color: 'red',
      searchTerm: 'shot%_1',
    });
    expect(parsed).toEqual({
      filters: {
        galleryId: 'gal_1',
        minRating: 4,
        color: 'red',
        searchTerm: 'shot%_1',
      },
    });
  });

  it('rejects invalid rating and color', () => {
    expect(parseGalleryDownloadFilters({ galleryId: 'gal_1', minRating: 9 })).toEqual({
      error: 'Invalid minRating',
      status: 400,
    });
    expect(parseGalleryDownloadFilters({ galleryId: 'gal_1', color: 'purple' })).toEqual({
      error: 'Invalid color',
      status: 400,
    });
  });
});
