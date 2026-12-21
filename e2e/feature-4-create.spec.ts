import { expect, test } from './fixtures';
import {
  GalleryJanitor,
  createGalleryViaApi,
  findGalleryIdByName,
  getPhotographerGallery,
  openSharePanel,
  readShareLink,
  uniqueGalleryName,
  watermarkToggle,
} from './feature-4-helpers';

test.describe.configure({ timeout: 120_000 });

test.describe('Feature 4 create gallery', () => {
  test('new Easy gallery has one Easy link, downloads on, watermark off', async ({
    photographerPage,
  }) => {
    const janitor = new GalleryJanitor();
    const name = uniqueGalleryName('easy-create');
    try {
      await photographerPage.goto('/admin');
      await photographerPage.getByPlaceholder('Gallery name...').fill(name);
      await photographerPage.getByRole('button', { name: 'Easy' }).click();
      await photographerPage.getByRole('button', { name: 'Create' }).click();
      await expect(photographerPage.getByText(name)).toBeVisible();
      const galleryId = await findGalleryIdByName(photographerPage.request, name);
      janitor.track({ id: galleryId, name });
      await photographerPage.getByRole('link', { name }).click();
      await expect(photographerPage).toHaveURL(/\/gallery\//);
      await expect(photographerPage.getByRole('heading', { name })).toBeVisible();
      await openSharePanel(photographerPage);
      const easyLink = await readShareLink(photographerPage, 'Easy link');
      expect(easyLink).toContain('/e/');
      await expect(photographerPage.getByLabel('Viewer link', { exact: true })).toHaveCount(0);
      await expect(photographerPage.getByLabel('Reviewer link', { exact: true })).toHaveCount(0);
      await expect(watermarkToggle(photographerPage)).not.toBeChecked();
      const slug = new URL(photographerPage.url()).pathname.split('/gallery/')[1] ?? '';
      const gallery = await getPhotographerGallery(photographerPage.request, slug);
      expect(gallery.mode).toBe('easy');
      expect(gallery.easyToken).toBeTruthy();
      expect(gallery.viewerToken).toBeNull();
      expect(gallery.reviewerToken).toBeNull();
      expect(gallery.downloadsEnabled).toBe(1);
      expect(gallery.watermarkEnabled).toBe(0);
    } finally {
      await janitor.cleanup(photographerPage.request);
    }
  });

  test('new Pro gallery has viewer and reviewer links, downloads off, watermark off', async ({
    photographerPage,
  }) => {
    const janitor = new GalleryJanitor();
    const name = uniqueGalleryName('pro-create');
    try {
      await photographerPage.goto('/admin');
      await photographerPage.getByPlaceholder('Gallery name...').fill(name);
      await photographerPage.getByRole('button', { name: 'Pro' }).click();
      await photographerPage.getByRole('button', { name: 'Create' }).click();
      await expect(photographerPage.getByText(name)).toBeVisible();
      const galleryId = await findGalleryIdByName(photographerPage.request, name);
      janitor.track({ id: galleryId, name });
      await photographerPage.getByRole('link', { name }).click();
      await expect(photographerPage).toHaveURL(/\/gallery\//);
      await expect(photographerPage.getByRole('heading', { name })).toBeVisible();
      await openSharePanel(photographerPage);
      const viewerLink = await readShareLink(photographerPage, 'Viewer link');
      const reviewerLink = await readShareLink(photographerPage, 'Reviewer link');
      expect(viewerLink).toContain('/v/');
      expect(reviewerLink).toContain('/r/');
      await expect(photographerPage.getByLabel('Easy link', { exact: true })).toHaveCount(0);
      await expect(watermarkToggle(photographerPage)).not.toBeChecked();
      const slug = new URL(photographerPage.url()).pathname.split('/gallery/')[1] ?? '';
      const gallery = await getPhotographerGallery(photographerPage.request, slug);
      expect(gallery.mode).toBe('pro');
      expect(gallery.viewerToken).toBeTruthy();
      expect(gallery.reviewerToken).toBeTruthy();
      expect(gallery.easyToken).toBeNull();
      expect(gallery.downloadsEnabled).toBe(0);
      expect(gallery.watermarkEnabled).toBe(0);
    } finally {
      await janitor.cleanup(photographerPage.request);
    }
  });

  test('API create still requires Easy or Pro mode', async ({ photographerPage }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop');
    const janitor = new GalleryJanitor();
    try {
      const easy = await createGalleryViaApi(
        photographerPage.request,
        uniqueGalleryName('easy-api'),
        'easy',
      );
      janitor.track(easy);
      const pro = await createGalleryViaApi(
        photographerPage.request,
        uniqueGalleryName('pro-api'),
        'pro',
      );
      janitor.track(pro);
      const easyGallery = await getPhotographerGallery(photographerPage.request, easy.slug);
      const proGallery = await getPhotographerGallery(photographerPage.request, pro.slug);
      expect(easyGallery.downloadsEnabled).toBe(1);
      expect(easyGallery.watermarkEnabled).toBe(0);
      expect(proGallery.downloadsEnabled).toBe(0);
      expect(proGallery.watermarkEnabled).toBe(0);
    } finally {
      await janitor.cleanup(photographerPage.request);
    }
  });
});
