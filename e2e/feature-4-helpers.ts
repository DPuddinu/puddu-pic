import type { Browser, Page, TestInfo } from '@playwright/test';
import {
  BASE_URL,
  GalleryJanitor,
  createGalleryViaApi,
  getPhotographerGallery,
  isRecord,
  jpegFile,
  listGalleryPhotos,
  uniqueGalleryName,
  type GalleryMode,
} from './feature-4-api';
import { expect } from './fixtures';

export {
  BASE_URL,
  GalleryJanitor,
  LIVE_GALLERY_NAMES,
  REVIEWER_PASSWORD,
  createDeliveryViaApi,
  createGalleryViaApi,
  deleteGalleryById,
  findGalleryIdByName,
  getPhotographerGallery,
  jpegFile,
  listGalleryPhotos,
  originHeaders,
  uniqueGalleryName,
  type CreatedGallery,
  type GalleryMode,
  type GalleryStatus,
  type ListedPhoto,
  type PhotographerGallery,
} from './feature-4-api';

export async function uploadTestPhotos(page: Page, slug: string, filenames: readonly string[]) {
  await page.goto(`/gallery/${slug}`);
  await expect(page.getByRole('button', { name: 'Upload' })).toBeVisible();
  await page.locator('input[type="file"]').first().setInputFiles(filenames.map(jpegFile));
  for (const filename of filenames) {
    await expect(page.getByText(filename)).toBeVisible({ timeout: 60_000 });
  }
}

export async function openSharePanel(page: Page) {
  await page.getByRole('button', { name: 'Share' }).click();
  await expect(page.getByRole('button', { name: 'Copy' }).first()).toBeVisible();
}

export async function readShareLink(page: Page, label: string) {
  const field = page.getByLabel(label, { exact: true });
  await expect(field).toBeVisible();
  const value = await field.inputValue();
  if (!value) {
    throw new Error(`${label} is empty`);
  }
  return value;
}

export function tokenFromShareUrl(url: string, prefix: '/e/' | '/v/' | '/r/' | '/d/') {
  const path = url.startsWith('http') ? new URL(url).pathname : url;
  const marker = path.indexOf(prefix);
  if (marker === -1) {
    throw new Error(`Share URL ${url} does not contain ${prefix}`);
  }
  const token = path.slice(marker + prefix.length).split('/')[0];
  if (!token) {
    throw new Error(`Share URL ${url} is missing a token`);
  }
  return token;
}

export async function setReviewerPassword(page: Page, password: string) {
  await page.getByLabel('Set password').fill(password);
  await page.getByRole('button', { name: 'Set password' }).click();
  await expect(page.getByText('Set a reviewer password first.')).toHaveCount(0);
}

export async function regenerateShareLink(page: Page, rowLabel: string) {
  const field = page.getByLabel(rowLabel, { exact: true });
  const previous = await field.inputValue();
  const row = field.locator('xpath=ancestor::div[contains(@class,"space-y-2")][1]');
  await row.getByRole('button', { name: 'Regenerate' }).click();
  await expect(page.getByText('The old link will stop working.')).toBeVisible();
  await page.getByRole('button', { name: 'Regenerate' }).last().click();
  await expect(field).not.toHaveValue(previous);
}

export function watermarkToggle(page: Page) {
  return page.getByRole('checkbox', { name: 'Watermark' });
}

export async function setWatermarkEnabled(page: Page, enabled: boolean) {
  const toggle = watermarkToggle(page);
  await expect(toggle).toBeVisible();
  const checked = await toggle.isChecked();
  if (checked !== enabled) {
    await toggle.click();
  }
  await page.getByRole('button', { name: 'Save watermark' }).click();
  await expect(page.getByRole('button', { name: 'Save watermark' })).toBeEnabled();
}

export async function createDeliveryFromSharePanel(page: Page) {
  await page.getByRole('button', { name: 'Create delivery gallery' }).click();
  await expect(
    page.getByText('Create a delivery gallery? Proof links stay as they are.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Create delivery' }).click();
}

export async function openVisitorPage(
  browser: Browser,
  testInfo: TestInfo,
  run: (page: Page) => Promise<void>,
) {
  const context = await browser.newContext({
    baseURL: BASE_URL,
    viewport: testInfo.project.use.viewport,
    isMobile: testInfo.project.use.isMobile,
    hasTouch: testInfo.project.use.hasTouch,
  });
  const page = await context.newPage();
  try {
    await run(page);
  } finally {
    await context.close();
  }
}

export async function expectNotFound(page: Page) {
  await expect(
    page.getByText('Pepe ha cercato ovunque, ma questa pagina sembra non esistere.'),
  ).toBeVisible();
}

export async function expectPhotosVisible(page: Page) {
  await expect(page.getByRole('button', { name: 'View photo' }).first()).toBeVisible({
    timeout: 30_000,
  });
}

export async function expectNoPasswordGate(page: Page) {
  await expect(page.getByRole('button', { name: 'Continue' })).toHaveCount(0);
  await expect(page.getByLabel('Password')).toHaveCount(0);
}

export async function expectNoStars(page: Page) {
  await expect(page.getByLabel('Rating')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Rate \d stars?/ })).toHaveCount(0);
}

export async function expectDownloadChrome(page: Page) {
  await expect(page.getByRole('button', { name: /Download/ }).first()).toBeVisible();
}

export async function expectLookOnlyChrome(page: Page) {
  await expect(page.getByRole('button', { name: /Download/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Download photo' })).toHaveCount(0);
  await expectNoStars(page);
}

export async function expectWatermarkOverlay(page: Page, text: string, visible: boolean) {
  const overlayMarks = page.locator('[aria-hidden="true"]').getByText(text, { exact: true });
  if (visible) {
    await expect(overlayMarks.first()).toBeVisible();
    expect(await overlayMarks.count()).toBeGreaterThan(1);
    return;
  }
  await expect(page.getByRole('heading', { name: text })).toBeVisible();
  await expect(overlayMarks).toHaveCount(0);
}

export async function downloadOriginalFromCard(page: Page, photoId: string) {
  const downloadButton = page.getByRole('button', { name: 'Download photo' }).first();
  await expect(downloadButton).toBeVisible();
  await downloadButton.click();
  const response = await page.request.get(`/api/v1/photos/${photoId}/download`);
  expect(response.status()).toBe(200);
  const payload: unknown = await response.json();
  if (!isRecord(payload) || typeof payload.url !== 'string') {
    throw new Error('Original download payload is missing a url');
  }
}

export async function openFirstPhoto(page: Page) {
  await page.getByRole('button', { name: 'View photo' }).first().click();
  await expect(page.getByRole('button', { name: 'Close photo' })).toBeVisible();
}

export async function visibleLightboxAlt(page: Page) {
  return page.evaluate(() => {
    const images = Array.from(document.querySelectorAll('.photo-modal-open img'));
    const mid = window.innerWidth / 2;
    for (const image of images) {
      if (!(image instanceof HTMLImageElement)) continue;
      const rect = image.getBoundingClientRect();
      if (rect.left <= mid && rect.right >= mid) {
        return image.getAttribute('alt');
      }
    }
    return null;
  });
}

export async function swipeLightbox(page: Page) {
  const carousel = page.getByLabel('Photo carousel');
  await expect(carousel).toBeVisible();
  const box = await carousel.boundingBox();
  if (!box) {
    throw new Error('Lightbox carousel is missing');
  }
  const y = box.y + box.height / 2;
  const startX = box.x + box.width * 0.85;
  const endX = box.x + box.width * 0.15;
  await page.mouse.move(startX, y);
  await page.mouse.down();
  await page.mouse.move(endX, y, { steps: 20 });
  await page.mouse.up();
  await carousel.evaluate((node) => {
    if (!(node instanceof HTMLElement)) return;
    node.scrollBy({ left: node.clientWidth, behavior: 'instant' });
  });
}

export async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => {
    return document.documentElement.scrollWidth - document.documentElement.clientWidth;
  });
  expect(overflow).toBeLessThanOrEqual(1);
}

export async function unlockReviewer(page: Page, token: string, password: string) {
  await page.goto(`/r/${token}`);
  await expect(page.getByLabel('Password')).toBeVisible();
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Continue' }).click();
}

export async function prepareProofGallery(
  photographerPage: Page,
  janitor: GalleryJanitor,
  mode: GalleryMode,
  photoNames: readonly string[],
) {
  const name = uniqueGalleryName(mode);
  const created = await createGalleryViaApi(photographerPage.request, name, mode);
  janitor.track(created);
  if (photoNames.length > 0) {
    await uploadTestPhotos(photographerPage, created.slug, photoNames);
  }
  const gallery = await getPhotographerGallery(photographerPage.request, created.slug);
  const photos =
    photoNames.length > 0 ? await listGalleryPhotos(photographerPage.request, gallery.id) : [];
  return { gallery, photos };
}
