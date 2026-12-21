import { describe, expect, it } from 'vitest';
import {
  appendUniquePhotos,
  mapGalleryPhotoDto,
  mergeFirstPagePhotos,
  photosToLoadAfterDelete,
} from '@/features/gallery/lib/gallery-photos';

describe('gallery-photos helpers', () => {
  it('maps DTOs and merges pages without duplicates', () => {
    const mapped = mapGalleryPhotoDto({
      id: 'a',
      url: 'https://example.com/a.jpg',
      avgRating: 4,
      userRating: 5,
      totalRatings: 2,
      color: 'red',
      caption: null,
      filename: 'a.jpg',
      blurDataUrl: 'data:image/jpeg;base64,tiny',
    });
    expect(mapped.imageUrl).toBe('https://example.com/a.jpg');
    expect(mapped.blurDataUrl).toBe('data:image/jpeg;base64,tiny');
    expect(mapped.color).toBe('red');
    expect(
      mapGalleryPhotoDto({
        id: 'missing',
        url: '/api/gallery/image/missing?size=display',
        avgRating: 0,
        userRating: 0,
        totalRatings: 0,
        hasPreview: false,
      }).hasPreview,
    ).toBe(false);
    expect(
      mapGalleryPhotoDto({
        id: 'bad',
        url: 'https://example.com/b.jpg',
        avgRating: 0,
        userRating: 0,
        totalRatings: 0,
        blurDataUrl: 'not-an-image',
      }).blurDataUrl,
    ).toBeUndefined();

    const first = mergeFirstPagePhotos(
      [{ ...mapped, id: 'b' }],
      [
        { ...mapped, id: 'a' },
        { ...mapped, id: 'b', avgRating: 1 },
      ],
    );
    expect(first.map((p) => p.id)).toEqual(['a', 'b']);
    expect(first[1]?.avgRating).toBe(1);

    const appended = appendUniquePhotos(
      [{ ...mapped, id: 'a' }],
      [
        { ...mapped, id: 'a' },
        { ...mapped, id: 'c' },
      ],
    );
    expect(appended.map((p) => p.id)).toEqual(['a', 'c']);
  });

  it('computes backfill count after delete', () => {
    expect(photosToLoadAfterDelete(12, 24, 12)).toBe(12);
    expect(photosToLoadAfterDelete(12, 14, 12)).toBe(2);
    expect(photosToLoadAfterDelete(3, 24, 12)).toBe(3);
    expect(photosToLoadAfterDelete(12, 12, 12)).toBe(0);
    expect(photosToLoadAfterDelete(5, 10, 10)).toBe(0);
  });
});
