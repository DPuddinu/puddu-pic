import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sql } from 'drizzle-orm';
import { SignJWT } from 'jose';

vi.mock('server-only', () => ({}));

process.env.TURSO_CONNECTION_URL = ':memory:';
process.env.JWT_SECRET = 't'.repeat(32);

const cookieJar = new Map<string, string>();
const headerJar = new Map<string, string>();

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = cookieJar.get(name);
      return value ? { name, value } : undefined;
    },
    set: (name: string, value: string) => {
      cookieJar.set(name, value);
    },
    delete: (name: string) => {
      cookieJar.delete(name);
    },
  }),
  headers: async () => ({
    get: (name: string) => headerJar.get(name.toLowerCase()) ?? null,
  }),
}));

const EASY_ID = 'gallery-easy';
const PRO_ID = 'gallery-pro';
const DELIVERY_ID = 'gallery-delivery';
const EASY_TOKEN = 'easy-token-value-aaaaaaaaaaaaaaaaaaa';
const VIEWER_TOKEN = 'viewer-token-value-aaaaaaaaaaaaaaaa';
const REVIEWER_TOKEN = 'reviewer-token-value-aaaaaaaaaaaaaa';
const DELIVERY_TOKEN = 'delivery-token-value-aaaaaaaaaaaaa';

async function signAdminCookie() {
  return new SignJWT({ role: 'admin', ver: 1 })
    .setProtectedHeader({ alg: 'HS256' })
    .setJti('admin-jti')
    .setIssuedAt()
    .setExpirationTime('1d')
    .sign(new TextEncoder().encode(process.env.JWT_SECRET));
}

async function createAccessTables() {
  const { db } = await import('@/db');
  await db.run(sql`
    CREATE TABLE IF NOT EXISTS galleries (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      created_at INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'proof',
      mode TEXT NOT NULL,
      easy_token TEXT UNIQUE,
      viewer_token TEXT UNIQUE,
      reviewer_token TEXT UNIQUE,
      delivery_token TEXT UNIQUE,
      reviewer_password_hash TEXT,
      reviewer_unlock_version INTEGER NOT NULL DEFAULT 1,
      downloads_enabled INTEGER NOT NULL DEFAULT 0,
      watermark_enabled INTEGER NOT NULL DEFAULT 0,
      watermark_text TEXT,
      pick_limit INTEGER,
      source_proof_gallery_id TEXT
    )
  `);
  await db.run(sql`
    CREATE TABLE IF NOT EXISTS admin_auth_state (
      id TEXT PRIMARY KEY NOT NULL,
      token_version INTEGER NOT NULL DEFAULT 1
    )
  `);
  await db.run(sql`
    CREATE TABLE IF NOT EXISTS admin_revoked_tokens (
      jti TEXT PRIMARY KEY NOT NULL,
      expires_at INTEGER NOT NULL
    )
  `);
}

describe('gallery access', () => {
  beforeEach(async () => {
    cookieJar.clear();
    headerJar.clear();
    vi.resetModules();
    process.env.TURSO_CONNECTION_URL = ':memory:';
    process.env.JWT_SECRET = 't'.repeat(32);
    await createAccessTables();
    const { db } = await import('@/db');
    const { galleries, adminAuthState } = await import('@/db/schema');
    await db.delete(galleries);
    await db.delete(adminAuthState);
    await db.insert(adminAuthState).values({ id: 'admin', tokenVersion: 1 });
    await db.insert(galleries).values([
      {
        id: EASY_ID,
        name: 'Easy',
        slug: 'easy',
        mode: 'easy',
        status: 'proof',
        easyToken: EASY_TOKEN,
        downloadsEnabled: 1,
      },
      {
        id: PRO_ID,
        name: 'Pro',
        slug: 'pro',
        mode: 'pro',
        status: 'proof',
        viewerToken: VIEWER_TOKEN,
        reviewerToken: REVIEWER_TOKEN,
        reviewerUnlockVersion: 1,
        downloadsEnabled: 0,
      },
      {
        id: DELIVERY_ID,
        name: 'Delivery',
        slug: 'delivery',
        mode: 'easy',
        status: 'delivery',
        deliveryToken: DELIVERY_TOKEN,
        downloadsEnabled: 1,
      },
    ]);
  });

  afterEach(() => {
    cookieJar.clear();
    headerJar.clear();
  });

  it('returns photographer for a valid admin session', async () => {
    cookieJar.set('admin_token', await signAdminCookie());
    headerJar.set('next-url', '/gallery/easy');
    const { resolveGalleryAccess } = await import('@/data/gallery-access');
    await expect(resolveGalleryAccess({ galleryId: EASY_ID })).resolves.toMatchObject({
      role: 'photographer',
      missingPhotographer: false,
      deniedShare: false,
    });
  });

  it('returns easy when the share cookie matches the gallery token', async () => {
    const { signShareSession } = await import('@/data/share-session');
    cookieJar.set(
      'share_session',
      await signShareSession({ role: 'easy', galleryId: EASY_ID, token: EASY_TOKEN }),
    );
    const { resolveGalleryAccess } = await import('@/data/gallery-access');
    await expect(resolveGalleryAccess({ galleryId: EASY_ID })).resolves.toMatchObject({
      role: 'easy',
      downloadsEnabled: true,
      deniedShare: false,
      missingPhotographer: true,
    });
  });

  it('returns viewer when the share cookie matches the gallery token', async () => {
    const { signShareSession } = await import('@/data/share-session');
    cookieJar.set(
      'share_session',
      await signShareSession({ role: 'viewer', galleryId: PRO_ID, token: VIEWER_TOKEN }),
    );
    const { resolveGalleryAccess } = await import('@/data/gallery-access');
    await expect(resolveGalleryAccess({ galleryId: PRO_ID })).resolves.toMatchObject({
      role: 'viewer',
      downloadsEnabled: false,
      deniedShare: false,
    });
  });

  it('returns delivery when the share cookie matches the gallery token', async () => {
    const { signShareSession } = await import('@/data/share-session');
    cookieJar.set(
      'share_session',
      await signShareSession({
        role: 'delivery',
        galleryId: DELIVERY_ID,
        token: DELIVERY_TOKEN,
      }),
    );
    const { resolveGalleryAccess } = await import('@/data/gallery-access');
    await expect(resolveGalleryAccess({ galleryId: DELIVERY_ID })).resolves.toMatchObject({
      role: 'delivery',
      status: 'delivery',
      mode: 'easy',
      downloadsEnabled: true,
    });
  });

  it('returns reviewer_unlock after a matching unlock cookie', async () => {
    const { signReviewerUnlock } = await import('@/data/share-session');
    cookieJar.set(
      'reviewer_unlock',
      await signReviewerUnlock({
        galleryId: PRO_ID,
        reviewerToken: REVIEWER_TOKEN,
        unlockVersion: 1,
      }),
    );
    const { resolveGalleryAccess } = await import('@/data/gallery-access');
    await expect(resolveGalleryAccess({ galleryId: PRO_ID })).resolves.toMatchObject({
      role: 'reviewer_unlock',
      deniedShare: false,
    });
  });

  it('denies a share cookie issued for another gallery', async () => {
    const { signShareSession } = await import('@/data/share-session');
    cookieJar.set(
      'share_session',
      await signShareSession({ role: 'easy', galleryId: EASY_ID, token: EASY_TOKEN }),
    );
    const { resolveGalleryAccess } = await import('@/data/gallery-access');
    await expect(resolveGalleryAccess({ galleryId: PRO_ID })).resolves.toMatchObject({
      role: 'none',
      deniedShare: true,
    });
  });

  it('denies a share cookie after the gallery token is regenerated', async () => {
    const { signShareSession } = await import('@/data/share-session');
    cookieJar.set(
      'share_session',
      await signShareSession({ role: 'easy', galleryId: EASY_ID, token: EASY_TOKEN }),
    );
    const { db } = await import('@/db');
    const { galleries } = await import('@/db/schema');
    const { eq } = await import('drizzle-orm');
    await db
      .update(galleries)
      .set({ easyToken: 'rotated-easy-token-bbbbbbbbbbbbbbbbbbb' })
      .where(eq(galleries.id, EASY_ID));
    const { resolveGalleryAccess } = await import('@/data/gallery-access');
    await expect(resolveGalleryAccess({ galleryId: EASY_ID })).resolves.toMatchObject({
      role: 'none',
      deniedShare: true,
    });
  });

  it('denies an unlock cookie after reviewerUnlockVersion changes', async () => {
    const { signReviewerUnlock } = await import('@/data/share-session');
    cookieJar.set(
      'reviewer_unlock',
      await signReviewerUnlock({
        galleryId: PRO_ID,
        reviewerToken: REVIEWER_TOKEN,
        unlockVersion: 1,
      }),
    );
    const { db } = await import('@/db');
    const { galleries } = await import('@/db/schema');
    const { eq } = await import('drizzle-orm');
    await db.update(galleries).set({ reviewerUnlockVersion: 2 }).where(eq(galleries.id, PRO_ID));
    const { resolveGalleryAccess } = await import('@/data/gallery-access');
    await expect(resolveGalleryAccess({ galleryId: PRO_ID })).resolves.toMatchObject({
      role: 'none',
      deniedShare: true,
    });
  });

  it('lets photographer win on /gallery even with a matching share cookie', async () => {
    const { signShareSession } = await import('@/data/share-session');
    cookieJar.set('admin_token', await signAdminCookie());
    cookieJar.set(
      'share_session',
      await signShareSession({ role: 'easy', galleryId: EASY_ID, token: EASY_TOKEN }),
    );
    headerJar.set('next-url', '/gallery/easy');
    const { resolveGalleryAccess } = await import('@/data/gallery-access');
    await expect(resolveGalleryAccess({ galleryId: EASY_ID })).resolves.toMatchObject({
      role: 'photographer',
    });
  });

  it('lets the share role win on /v even when the photographer is signed in', async () => {
    const { signShareSession } = await import('@/data/share-session');
    cookieJar.set('admin_token', await signAdminCookie());
    cookieJar.set(
      'share_session',
      await signShareSession({ role: 'viewer', galleryId: PRO_ID, token: VIEWER_TOKEN }),
    );
    headerJar.set('next-url', `/v/${VIEWER_TOKEN}/g`);
    const { resolveGalleryAccess } = await import('@/data/gallery-access');
    await expect(resolveGalleryAccess({ galleryId: PRO_ID })).resolves.toMatchObject({
      role: 'viewer',
      missingPhotographer: false,
    });
  });

  it('represents missing photographer auth and denied share access', async () => {
    headerJar.set('next-url', '/gallery/easy');
    const { resolveGalleryAccess } = await import('@/data/gallery-access');
    await expect(resolveGalleryAccess({ galleryId: EASY_ID })).resolves.toMatchObject({
      role: 'none',
      missingPhotographer: true,
      deniedShare: true,
    });
  });

  it('keeps admin session exports working and rejects share roles as admin', async () => {
    const { verifySession, isValidAdminToken } = await import('@/data/session');
    const { signShareSession } = await import('@/data/share-session');
    cookieJar.set('admin_token', await signAdminCookie());
    await expect(verifySession()).resolves.toEqual({ isAdmin: true, role: 'admin' });
    const share = await signShareSession({
      role: 'easy',
      galleryId: EASY_ID,
      token: EASY_TOKEN,
    });
    await expect(isValidAdminToken(share)).resolves.toBe(false);
  });

  it('mints HS256 share cookies with a distinct role claim', async () => {
    const { decodeProtectedHeader, decodeJwt } = await import('jose');
    const { signShareSession, signReviewerUnlock } = await import('@/data/share-session');
    const share = await signShareSession({
      role: 'viewer',
      galleryId: PRO_ID,
      token: VIEWER_TOKEN,
    });
    const unlock = await signReviewerUnlock({
      galleryId: PRO_ID,
      reviewerToken: REVIEWER_TOKEN,
      unlockVersion: 1,
    });
    expect(decodeProtectedHeader(share).alg).toBe('HS256');
    expect(decodeJwt(share).role).toBe('viewer');
    expect(decodeProtectedHeader(unlock).alg).toBe('HS256');
    expect(decodeJwt(unlock).role).toBe('reviewer_unlock');
  });
});
