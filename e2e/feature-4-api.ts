import type { APIRequestContext, APIResponse } from '@playwright/test';
import { expect } from './fixtures';

export const BASE_URL = 'http://localhost:3000';
export const REVIEWER_PASSWORD = 'review-secret';
export const LIVE_GALLERY_NAMES = ['FIlo', 'Gemma tramonto editate', 'Landscapes'] as const;

const JPEG_1X1 = Buffer.from(
  '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
  'base64',
);

export type GalleryMode = 'easy' | 'pro';
export type GalleryStatus = 'proof' | 'delivery';

export type CreatedGallery = {
  id: string;
  name: string;
  slug: string;
  mode: GalleryMode;
  status: GalleryStatus;
  easyToken: string | null;
  viewerToken: string | null;
  reviewerToken: string | null;
  deliveryToken: string | null;
};

export type PhotographerGallery = CreatedGallery & {
  downloadsEnabled: number;
  watermarkEnabled: number;
  watermarkText: string | null;
  hasReviewerPassword: boolean;
};

export type ListedPhoto = {
  id: string;
  filename: string | null;
};

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readString(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  return typeof value === 'string' ? value : null;
}

function readNumber(record: Record<string, unknown>, key: string): number | null {
  const value = record[key];
  return typeof value === 'number' ? value : null;
}

function readBoolean(record: Record<string, unknown>, key: string): boolean | null {
  const value = record[key];
  return typeof value === 'boolean' ? value : null;
}

function readMode(value: string | null): GalleryMode | null {
  if (value === 'easy' || value === 'pro') return value;
  return null;
}

function readStatus(value: string | null): GalleryStatus | null {
  if (value === 'proof' || value === 'delivery') return value;
  return null;
}

export function originHeaders() {
  return {
    Origin: BASE_URL,
    Referer: `${BASE_URL}/admin`,
  };
}

export function uniqueGalleryName(prefix: string) {
  return `W3e2e ${prefix} ${Date.now()} ${Math.random().toString(36).slice(2, 8)}`;
}

export function jpegFile(name: string) {
  return {
    name,
    mimeType: 'image/jpeg',
    buffer: JPEG_1X1,
  };
}

async function readJson(response: APIResponse): Promise<unknown> {
  const payload: unknown = await response.json();
  return payload;
}

function parseCreatedGallery(value: unknown): CreatedGallery {
  if (!isRecord(value)) {
    throw new Error('Gallery payload is missing');
  }
  const id = readString(value, 'id');
  const name = readString(value, 'name');
  const slug = readString(value, 'slug');
  const mode = readMode(readString(value, 'mode'));
  const status = readStatus(readString(value, 'status'));
  if (!id || !name || !slug || !mode || !status) {
    throw new Error('Gallery payload is incomplete');
  }
  return {
    id,
    name,
    slug,
    mode,
    status,
    easyToken: readString(value, 'easyToken'),
    viewerToken: readString(value, 'viewerToken'),
    reviewerToken: readString(value, 'reviewerToken'),
    deliveryToken: readString(value, 'deliveryToken'),
  };
}

function parsePhotographerGallery(value: unknown): PhotographerGallery {
  const created = parseCreatedGallery(value);
  if (!isRecord(value)) {
    throw new Error('Photographer gallery payload is missing');
  }
  const downloadsEnabled = readNumber(value, 'downloadsEnabled');
  const watermarkEnabled = readNumber(value, 'watermarkEnabled');
  const hasReviewerPassword = readBoolean(value, 'hasReviewerPassword');
  if (downloadsEnabled === null || watermarkEnabled === null || hasReviewerPassword === null) {
    throw new Error('Photographer gallery payload is incomplete');
  }
  return {
    ...created,
    downloadsEnabled,
    watermarkEnabled,
    watermarkText: readString(value, 'watermarkText'),
    hasReviewerPassword,
  };
}

export async function createGalleryViaApi(
  request: APIRequestContext,
  name: string,
  mode: GalleryMode,
): Promise<CreatedGallery> {
  const response = await request.post('/api/v1/galleries', {
    headers: originHeaders(),
    data: { name, mode },
  });
  expect(response.status()).toBe(201);
  const payload = await readJson(response);
  if (!isRecord(payload)) {
    throw new Error('Create gallery response is missing');
  }
  return parseCreatedGallery(payload.gallery);
}

export async function createDeliveryViaApi(
  request: APIRequestContext,
  proofGalleryId: string,
): Promise<CreatedGallery> {
  const response = await request.post(`/api/v1/galleries/${proofGalleryId}`, {
    headers: originHeaders(),
  });
  expect(response.status()).toBe(201);
  const payload = await readJson(response);
  if (!isRecord(payload)) {
    throw new Error('Create delivery response is missing');
  }
  return parseCreatedGallery(payload.gallery);
}

export async function getPhotographerGallery(
  request: APIRequestContext,
  slug: string,
): Promise<PhotographerGallery> {
  const response = await request.get(`/api/v1/galleries/by-slug/${slug}`);
  expect(response.status()).toBe(200);
  const payload = await readJson(response);
  if (!isRecord(payload)) {
    throw new Error('Gallery by slug response is missing');
  }
  return parsePhotographerGallery(payload.gallery);
}

export async function listGalleryPhotos(
  request: APIRequestContext,
  galleryId: string,
): Promise<ListedPhoto[]> {
  const response = await request.get(`/api/v1/galleries/${galleryId}/photos`);
  expect(response.status()).toBe(200);
  const payload = await readJson(response);
  if (!isRecord(payload) || !Array.isArray(payload.page)) {
    throw new Error('Photo list payload is missing');
  }
  return payload.page.map((item) => {
    if (!isRecord(item)) {
      throw new Error('Photo payload is missing');
    }
    const id = readString(item, 'id');
    if (!id) {
      throw new Error('Photo id is missing');
    }
    return {
      id,
      filename: readString(item, 'filename'),
    };
  });
}

export async function findGalleryIdByName(
  request: APIRequestContext,
  name: string,
): Promise<string> {
  const response = await request.get('/api/v1/galleries');
  expect(response.status()).toBe(200);
  const payload = await readJson(response);
  if (!isRecord(payload) || !Array.isArray(payload.galleries)) {
    throw new Error('Gallery list payload is missing');
  }
  for (const item of payload.galleries) {
    if (!isRecord(item)) continue;
    if (readString(item, 'name') === name) {
      const id = readString(item, 'id');
      if (id) return id;
    }
  }
  throw new Error(`Gallery ${name} was not found`);
}

export async function deleteGalleryById(request: APIRequestContext, galleryId: string) {
  const response = await request.delete(`/api/v1/galleries/${galleryId}`, {
    headers: originHeaders(),
  });
  expect([200, 404]).toContain(response.status());
}

export class GalleryJanitor {
  private readonly ids: string[] = [];

  track(gallery: { id: string; name: string }) {
    if ((LIVE_GALLERY_NAMES as readonly string[]).includes(gallery.name)) {
      throw new Error(`Refusing to track live gallery ${gallery.name}`);
    }
    this.ids.push(gallery.id);
  }

  async cleanup(request: APIRequestContext) {
    const ids = [...this.ids].reverse();
    this.ids.length = 0;
    for (const id of ids) {
      await deleteGalleryById(request, id);
    }
  }
}
