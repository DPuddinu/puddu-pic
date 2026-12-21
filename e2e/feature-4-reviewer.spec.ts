import { expect, test } from './fixtures';
import {
  GalleryJanitor,
  REVIEWER_PASSWORD,
  expectNoHorizontalOverflow,
  openSharePanel,
  openVisitorPage,
  prepareProofGallery,
  readShareLink,
  setReviewerPassword,
  tokenFromShareUrl,
} from './feature-4-helpers';

test.describe.configure({ timeout: 180_000 });

test.describe('Feature 4 reviewer password', () => {
  test('password 429 after repeated failures', async ({ photographerPage, browser }, testInfo) => {
    const janitor = new GalleryJanitor();
    try {
      const { gallery } = await prepareProofGallery(photographerPage, janitor, 'pro', []);
      await photographerPage.goto(`/gallery/${gallery.slug}`);
      await openSharePanel(photographerPage);
      await setReviewerPassword(photographerPage, REVIEWER_PASSWORD);
      const token = tokenFromShareUrl(
        await readShareLink(photographerPage, 'Reviewer link'),
        '/r/',
      );
      await openVisitorPage(browser, testInfo, async (page) => {
        await page.goto(`/r/${token}`);
        for (let attempt = 0; attempt < 8; attempt += 1) {
          await page.getByLabel('Password').fill(`wrong-${attempt}`);
          await page.getByRole('button', { name: 'Continue' }).click();
          await expect(page.getByText('That password is wrong.')).toBeVisible();
        }
        await page.getByLabel('Password').fill('wrong-again');
        await page.getByRole('button', { name: 'Continue' }).click();
        await expect(page.getByText('Too many attempts. Try again later.')).toBeVisible();
        await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled();
      });
    } finally {
      await janitor.cleanup(photographerPage.request);
    }
  });

  test('mobile password form is usable and does not overflow', async ({
    photographerPage,
    browser,
  }, testInfo) => {
    const janitor = new GalleryJanitor();
    try {
      const { gallery } = await prepareProofGallery(photographerPage, janitor, 'pro', []);
      await photographerPage.goto(`/gallery/${gallery.slug}`);
      await openSharePanel(photographerPage);
      await setReviewerPassword(photographerPage, REVIEWER_PASSWORD);
      const token = tokenFromShareUrl(
        await readShareLink(photographerPage, 'Reviewer link'),
        '/r/',
      );
      await openVisitorPage(browser, testInfo, async (page) => {
        await page.goto(`/r/${token}`);
        const password = page.getByLabel('Password');
        const continueButton = page.getByRole('button', { name: 'Continue' });
        await expect(password).toBeVisible();
        await expect(continueButton).toBeVisible();
        await password.fill(REVIEWER_PASSWORD);
        await expect(password).toHaveValue(REVIEWER_PASSWORD);
        await expectNoHorizontalOverflow(page);
        if (testInfo.project.name === 'mobile') {
          const buttonBox = await continueButton.boundingBox();
          expect(buttonBox?.height ?? 0).toBeGreaterThanOrEqual(44);
          const inputBox = await password.boundingBox();
          expect((inputBox?.x ?? 0) + (inputBox?.width ?? 0)).toBeLessThanOrEqual(390);
        }
      });
    } finally {
      await janitor.cleanup(photographerPage.request);
    }
  });
});
