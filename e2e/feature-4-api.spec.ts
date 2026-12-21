import { expect, test } from './fixtures';
import {
  GalleryJanitor,
  originHeaders,
  openVisitorPage,
  prepareProofGallery,
} from './feature-4-helpers';

test.describe.configure({ timeout: 180_000 });

test.describe('Feature 4 API access', () => {
  test('Pro anonymous download, rating, color, by-slug, photo get, and filenames are denied', async ({
    photographerPage,
    request,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop');
    const janitor = new GalleryJanitor();
    try {
      const { gallery, photos } = await prepareProofGallery(photographerPage, janitor, 'pro', [
        'w3-api-pro.jpg',
      ]);
      const photo = photos[0];
      if (!photo) {
        throw new Error('Pro gallery photo is missing');
      }
      const download = await request.get(`/api/v1/photos/${photo.id}/download`);
      expect([401, 404]).toContain(download.status());
      const rating = await request.put(`/api/v1/photos/${photo.id}/rating`, {
        headers: originHeaders(),
        data: { rating: 5, clientFingerprint: 'anonymous' },
      });
      expect([401, 404]).toContain(rating.status());
      const color = await request.put(`/api/v1/photos/${photo.id}/color`, {
        headers: originHeaders(),
        data: { color: 'red' },
      });
      expect([401, 404]).toContain(color.status());
      const bySlug = await request.get(`/api/v1/galleries/by-slug/${gallery.slug}`);
      expect([401, 404]).toContain(bySlug.status());
      const photoGet = await request.get(`/api/v1/photos/${photo.id}`);
      expect([401, 404]).toContain(photoGet.status());
      const filenames = await request.get(`/api/v1/galleries/${gallery.id}/photos/filenames`);
      expect([401, 404]).toContain(filenames.status());
    } finally {
      await janitor.cleanup(photographerPage.request);
    }
  });

  test('Easy download without photographer session is allowed with Easy cookie', async ({
    photographerPage,
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop');
    const janitor = new GalleryJanitor();
    try {
      const { gallery, photos } = await prepareProofGallery(photographerPage, janitor, 'easy', [
        'w3-api-easy.jpg',
      ]);
      const photo = photos[0];
      if (!photo) {
        throw new Error('Easy gallery photo is missing');
      }
      await openVisitorPage(browser, testInfo, async (page) => {
        await page.goto(`/e/${gallery.easyToken}`);
        await expect(page).toHaveURL(new RegExp(`/e/${gallery.easyToken}/g`));
        const download = await page.request.get(`/api/v1/photos/${photo.id}/download`);
        expect(download.status()).toBe(200);
        const payload: unknown = await download.json();
        expect(payload).toEqual(
          expect.objectContaining({
            url: expect.any(String),
            filename: expect.any(String),
          }),
        );
      });
    } finally {
      await janitor.cleanup(photographerPage.request);
    }
  });
});
