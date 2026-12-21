import { expect, test } from './fixtures';
import {
  GalleryJanitor,
  downloadOriginalFromCard,
  expectDownloadChrome,
  expectLookOnlyChrome,
  expectPhotosVisible,
  openFirstPhoto,
  openVisitorPage,
  prepareProofGallery,
  swipeLightbox,
  visibleLightboxAlt,
} from './feature-4-helpers';

test.describe.configure({ timeout: 180_000 });

test.describe('Feature 4 mobile gallery', () => {
  test('Pro viewer grid and lightbox swipe have no download', async ({
    photographerPage,
    browser,
  }, testInfo) => {
    const janitor = new GalleryJanitor();
    try {
      const { gallery } = await prepareProofGallery(photographerPage, janitor, 'pro', [
        'w3-mobile-viewer-a.jpg',
        'w3-mobile-viewer-b.jpg',
      ]);
      await openVisitorPage(browser, testInfo, async (page) => {
        await page.goto(`/v/${gallery.viewerToken}`);
        await expectPhotosVisible(page);
        await expect(page.getByText('w3-mobile-viewer-a.jpg')).toBeVisible();
        await expect(page.getByText('w3-mobile-viewer-b.jpg')).toBeVisible();
        await expectLookOnlyChrome(page);
        await openFirstPhoto(page);
        await expectLookOnlyChrome(page);
        const firstAlt = await visibleLightboxAlt(page);
        await swipeLightbox(page);
        await expect.poll(async () => visibleLightboxAlt(page)).not.toBe(firstAlt);
        await expect(page.getByRole('button', { name: 'Close photo' })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Download photo' })).toHaveCount(0);
      });
    } finally {
      await janitor.cleanup(photographerPage.request);
    }
  });

  test('Easy grid, download, and lightbox swipe', async ({
    photographerPage,
    browser,
  }, testInfo) => {
    const janitor = new GalleryJanitor();
    try {
      const { gallery, photos } = await prepareProofGallery(photographerPage, janitor, 'easy', [
        'w3-mobile-easy-a.jpg',
        'w3-mobile-easy-b.jpg',
      ]);
      const photo = photos[0];
      if (!photo) {
        throw new Error('Easy gallery photo is missing');
      }
      await openVisitorPage(browser, testInfo, async (page) => {
        await page.goto(`/e/${gallery.easyToken}`);
        await expectPhotosVisible(page);
        await expect(page.getByText('w3-mobile-easy-a.jpg')).toBeVisible();
        await expect(page.getByText('w3-mobile-easy-b.jpg')).toBeVisible();
        await expectDownloadChrome(page);
        await downloadOriginalFromCard(page, photo.id);
        await openFirstPhoto(page);
        const firstAlt = await visibleLightboxAlt(page);
        await swipeLightbox(page);
        await expect.poll(async () => visibleLightboxAlt(page)).not.toBe(firstAlt);
        await expect(page.getByRole('button', { name: 'Close photo' })).toBeVisible();
      });
    } finally {
      await janitor.cleanup(photographerPage.request);
    }
  });
});
