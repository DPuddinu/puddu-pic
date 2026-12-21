import { expect, test } from './fixtures';
import {
  GalleryJanitor,
  createDeliveryViaApi,
  downloadOriginalFromCard,
  expectDownloadChrome,
  expectLookOnlyChrome,
  expectNoPasswordGate,
  expectNoStars,
  expectNotFound,
  expectPhotosVisible,
  expectWatermarkOverlay,
  getPhotographerGallery,
  openSharePanel,
  openVisitorPage,
  prepareProofGallery,
  readShareLink,
  regenerateShareLink,
  setReviewerPassword,
  setWatermarkEnabled,
  tokenFromShareUrl,
  unlockReviewer,
  jpegFile,
  listGalleryPhotos,
  REVIEWER_PASSWORD,
} from './feature-4-helpers';

test.describe.configure({ timeout: 180_000 });

test.describe('Feature 4 share links', () => {
  test('Easy link shows photos and original download, no password, no stars', async ({
    photographerPage,
    browser,
  }, testInfo) => {
    const janitor = new GalleryJanitor();
    try {
      const { gallery, photos } = await prepareProofGallery(photographerPage, janitor, 'easy', [
        'w3-easy-a.jpg',
      ]);
      const photo = photos[0];
      if (!photo) {
        throw new Error('Easy gallery photo is missing');
      }
      expect(gallery.easyToken).toBeTruthy();
      await openVisitorPage(browser, testInfo, async (page) => {
        await page.goto(`/e/${gallery.easyToken}`);
        await expect(page).toHaveURL(new RegExp(`/e/${gallery.easyToken}/g`));
        await expectPhotosVisible(page);
        await expectNoPasswordGate(page);
        await expectNoStars(page);
        await expectDownloadChrome(page);
        await downloadOriginalFromCard(page, photo.id);
      });
    } finally {
      await janitor.cleanup(photographerPage.request);
    }
  });

  test('Easy delivery link shows photos and original download with no watermark', async ({
    photographerPage,
    browser,
  }, testInfo) => {
    const janitor = new GalleryJanitor();
    try {
      const { gallery } = await prepareProofGallery(photographerPage, janitor, 'easy', [
        'w3-easy-delivery.jpg',
      ]);
      const delivery = await createDeliveryViaApi(photographerPage.request, gallery.id);
      janitor.track(delivery);
      await photographerPage.goto(`/gallery/${delivery.slug}`);
      await photographerPage.getByRole('button', { name: 'Upload' }).waitFor();
      await photographerPage
        .locator('input[type="file"]')
        .first()
        .setInputFiles(jpegFile('w3-easy-delivery-final.jpg'));
      await expect(photographerPage.getByText('w3-easy-delivery-final.jpg')).toBeVisible({
        timeout: 60_000,
      });
      const deliveryGallery = await getPhotographerGallery(photographerPage.request, delivery.slug);
      const deliveryPhotos = await listGalleryPhotos(photographerPage.request, deliveryGallery.id);
      const deliveryPhoto = deliveryPhotos[0];
      if (!deliveryPhoto) {
        throw new Error('Easy delivery photo is missing');
      }
      expect(deliveryGallery.deliveryToken).toBeTruthy();
      expect(deliveryGallery.watermarkEnabled).toBe(0);
      await openVisitorPage(browser, testInfo, async (page) => {
        await page.goto(`/d/${deliveryGallery.deliveryToken}`);
        await expect(page).toHaveURL(new RegExp(`/d/${deliveryGallery.deliveryToken}/g`));
        await expectPhotosVisible(page);
        await expectDownloadChrome(page);
        await expectNoStars(page);
        await expectWatermarkOverlay(page, deliveryGallery.name, false);
        await downloadOriginalFromCard(page, deliveryPhoto.id);
      });
    } finally {
      await janitor.cleanup(photographerPage.request);
    }
  });

  test('Pro viewer link shows photos with no password, no download, no stars', async ({
    photographerPage,
    browser,
  }, testInfo) => {
    const janitor = new GalleryJanitor();
    try {
      const { gallery } = await prepareProofGallery(photographerPage, janitor, 'pro', [
        'w3-viewer.jpg',
      ]);
      expect(gallery.viewerToken).toBeTruthy();
      await openVisitorPage(browser, testInfo, async (page) => {
        await page.goto(`/v/${gallery.viewerToken}`);
        await expect(page).toHaveURL(new RegExp(`/v/${gallery.viewerToken}/g`));
        await expectPhotosVisible(page);
        await expectNoPasswordGate(page);
        await expectLookOnlyChrome(page);
      });
    } finally {
      await janitor.cleanup(photographerPage.request);
    }
  });

  test('Pro reviewer link requires a password, rejects a wrong one, then shows look-only photos', async ({
    photographerPage,
    browser,
  }, testInfo) => {
    const janitor = new GalleryJanitor();
    try {
      const { gallery } = await prepareProofGallery(photographerPage, janitor, 'pro', [
        'w3-reviewer.jpg',
      ]);
      await photographerPage.goto(`/gallery/${gallery.slug}`);
      await openSharePanel(photographerPage);
      await setReviewerPassword(photographerPage, REVIEWER_PASSWORD);
      const reviewerLink = await readShareLink(photographerPage, 'Reviewer link');
      const token = tokenFromShareUrl(reviewerLink, '/r/');
      await openVisitorPage(browser, testInfo, async (page) => {
        await page.goto(`/r/${token}`);
        await expect(page.getByLabel('Password')).toBeVisible();
        await expect(page.getByRole('button', { name: 'View photo' })).toHaveCount(0);
        await page.getByLabel('Password').fill('wrong-password');
        await page.getByRole('button', { name: 'Continue' }).click();
        await expect(page.getByText('That password is wrong.')).toBeVisible();
        await expect(page).toHaveURL(new RegExp(`/r/${token}`));
        await unlockReviewer(page, token, REVIEWER_PASSWORD);
        await expect(page).toHaveURL(new RegExp(`/r/${token}/g`));
        await expectPhotosVisible(page);
        await expectLookOnlyChrome(page);
      });
    } finally {
      await janitor.cleanup(photographerPage.request);
    }
  });

  test('Pro delivery link is look-only with no watermark and no download', async ({
    photographerPage,
    browser,
  }, testInfo) => {
    const janitor = new GalleryJanitor();
    try {
      const { gallery } = await prepareProofGallery(photographerPage, janitor, 'pro', [
        'w3-pro-delivery.jpg',
      ]);
      const delivery = await createDeliveryViaApi(photographerPage.request, gallery.id);
      janitor.track(delivery);
      await photographerPage.goto(`/gallery/${delivery.slug}`);
      await photographerPage
        .locator('input[type="file"]')
        .first()
        .setInputFiles(jpegFile('w3-pro-delivery-final.jpg'));
      await expect(photographerPage.getByText('w3-pro-delivery-final.jpg')).toBeVisible({
        timeout: 60_000,
      });
      const deliveryGallery = await getPhotographerGallery(photographerPage.request, delivery.slug);
      expect(deliveryGallery.deliveryToken).toBeTruthy();
      await openVisitorPage(browser, testInfo, async (page) => {
        await page.goto(`/d/${deliveryGallery.deliveryToken}`);
        await expectPhotosVisible(page);
        await expectLookOnlyChrome(page);
        await expectWatermarkOverlay(page, deliveryGallery.name, false);
      });
    } finally {
      await janitor.cleanup(photographerPage.request);
    }
  });

  test('logged-out photographer slug is not found', async ({
    photographerPage,
    browser,
  }, testInfo) => {
    const janitor = new GalleryJanitor();
    try {
      const { gallery } = await prepareProofGallery(photographerPage, janitor, 'easy', []);
      await openVisitorPage(browser, testInfo, async (page) => {
        await page.goto(`/gallery/${gallery.slug}`);
        await expectNotFound(page);
        await expect(page.getByRole('heading', { name: gallery.name })).toHaveCount(0);
      });
    } finally {
      await janitor.cleanup(photographerPage.request);
    }
  });

  test('regenerate Easy, viewer, reviewer, and delivery links', async ({
    photographerPage,
    browser,
  }, testInfo) => {
    const janitor = new GalleryJanitor();
    try {
      const easy = await prepareProofGallery(photographerPage, janitor, 'easy', [
        'w3-regen-easy.jpg',
      ]);
      await photographerPage.goto(`/gallery/${easy.gallery.slug}`);
      await openSharePanel(photographerPage);
      const oldEasy = await readShareLink(photographerPage, 'Easy link');
      await regenerateShareLink(photographerPage, 'Easy link');
      const newEasy = await readShareLink(photographerPage, 'Easy link');
      expect(newEasy).not.toBe(oldEasy);
      await openVisitorPage(browser, testInfo, async (page) => {
        await page.goto(
          oldEasy.startsWith('http') ? oldEasy : new URL(oldEasy, 'http://localhost:3000').pathname,
        );
        await expectNotFound(page);
        await page.goto(
          newEasy.startsWith('http') ? newEasy : new URL(newEasy, 'http://localhost:3000').pathname,
        );
        await expectPhotosVisible(page);
      });

      const pro = await prepareProofGallery(photographerPage, janitor, 'pro', ['w3-regen-pro.jpg']);
      await photographerPage.goto(`/gallery/${pro.gallery.slug}`);
      await openSharePanel(photographerPage);
      await setReviewerPassword(photographerPage, REVIEWER_PASSWORD);
      const oldViewer = await readShareLink(photographerPage, 'Viewer link');
      await regenerateShareLink(photographerPage, 'Viewer link');
      const newViewer = await readShareLink(photographerPage, 'Viewer link');
      expect(newViewer).not.toBe(oldViewer);
      const oldReviewer = await readShareLink(photographerPage, 'Reviewer link');
      await regenerateShareLink(photographerPage, 'Reviewer link');
      const newReviewer = await readShareLink(photographerPage, 'Reviewer link');
      expect(newReviewer).not.toBe(oldReviewer);

      const delivery = await createDeliveryViaApi(photographerPage.request, pro.gallery.id);
      janitor.track(delivery);
      await photographerPage.goto(`/gallery/${delivery.slug}`);
      await openSharePanel(photographerPage);
      const oldDelivery = await readShareLink(photographerPage, 'Delivery link');
      await regenerateShareLink(photographerPage, 'Delivery link');
      const newDelivery = await readShareLink(photographerPage, 'Delivery link');
      expect(newDelivery).not.toBe(oldDelivery);

      await openVisitorPage(browser, testInfo, async (page) => {
        await page.goto(new URL(oldViewer, 'http://localhost:3000').pathname);
        await expectNotFound(page);
        await page.goto(new URL(newViewer, 'http://localhost:3000').pathname);
        await expectPhotosVisible(page);
        await page.goto(new URL(oldReviewer, 'http://localhost:3000').pathname);
        await expectNotFound(page);
        await page.goto(new URL(oldDelivery, 'http://localhost:3000').pathname);
        await expectNotFound(page);
        await page.goto(new URL(newDelivery, 'http://localhost:3000').pathname);
        await expect(page.getByRole('heading', { name: delivery.name })).toBeVisible();
      });
    } finally {
      await janitor.cleanup(photographerPage.request);
    }
  });

  test('watermark on overlays Easy and Pro viewer, watermark off shows none', async ({
    photographerPage,
    browser,
  }, testInfo) => {
    const janitor = new GalleryJanitor();
    try {
      const easy = await prepareProofGallery(photographerPage, janitor, 'easy', ['w3-wm-easy.jpg']);
      await photographerPage.goto(`/gallery/${easy.gallery.slug}`);
      await openSharePanel(photographerPage);
      await setWatermarkEnabled(photographerPage, true);
      await openVisitorPage(browser, testInfo, async (page) => {
        await page.goto(`/e/${easy.gallery.easyToken}`);
        await expectPhotosVisible(page);
        await expectWatermarkOverlay(page, easy.gallery.name, true);
      });
      await photographerPage.goto(`/gallery/${easy.gallery.slug}`);
      await openSharePanel(photographerPage);
      await setWatermarkEnabled(photographerPage, false);
      await openVisitorPage(browser, testInfo, async (page) => {
        await page.goto(`/e/${easy.gallery.easyToken}`);
        await expectPhotosVisible(page);
        await expectWatermarkOverlay(page, easy.gallery.name, false);
      });

      const pro = await prepareProofGallery(photographerPage, janitor, 'pro', ['w3-wm-pro.jpg']);
      await photographerPage.goto(`/gallery/${pro.gallery.slug}`);
      await openSharePanel(photographerPage);
      await setWatermarkEnabled(photographerPage, true);
      await openVisitorPage(browser, testInfo, async (page) => {
        await page.goto(`/v/${pro.gallery.viewerToken}`);
        await expectPhotosVisible(page);
        await expectWatermarkOverlay(page, pro.gallery.name, true);
      });
      await photographerPage.goto(`/gallery/${pro.gallery.slug}`);
      await openSharePanel(photographerPage);
      await setWatermarkEnabled(photographerPage, false);
      await openVisitorPage(browser, testInfo, async (page) => {
        await page.goto(`/v/${pro.gallery.viewerToken}`);
        await expectPhotosVisible(page);
        await expectWatermarkOverlay(page, pro.gallery.name, false);
      });
    } finally {
      await janitor.cleanup(photographerPage.request);
    }
  });

  test('photographer signed in can download', async ({ photographerPage }) => {
    const janitor = new GalleryJanitor();
    try {
      const { gallery, photos } = await prepareProofGallery(photographerPage, janitor, 'pro', [
        'w3-photo-dl.jpg',
      ]);
      const photo = photos[0];
      if (!photo) {
        throw new Error('Photographer gallery photo is missing');
      }
      await photographerPage.goto(`/gallery/${gallery.slug}`);
      await expectPhotosVisible(photographerPage);
      await downloadOriginalFromCard(photographerPage, photo.id);
    } finally {
      await janitor.cleanup(photographerPage.request);
    }
  });
});
