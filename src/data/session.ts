import 'server-only';

import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { SignJWT, jwtVerify } from 'jose';
import {
  getAdminTokenVersion,
  isAdminTokenRevoked,
  revokeAdminToken,
} from '@/data/admin-auth-state';
import { jwtSecretBytes, readBearerToken, timingSafeEqualString } from '@/data/auth-crypto';

const TOKEN_TTL_SECONDS = 60 * 60 * 24;

async function readSessionTokens() {
  const headerStore = await headers();
  return {
    bearer: readBearerToken(headerStore.get('authorization')),
    cookie: (await cookies()).get('admin_token')?.value ?? null,
  };
}

async function readAdminPayload(token: string) {
  try {
    const { payload } = await jwtVerify(token, jwtSecretBytes(), { algorithms: ['HS256'] });
    if (payload.role !== 'admin') {
      return null;
    }
    if (typeof payload.jti !== 'string' || !payload.jti) {
      return null;
    }
    const tokenVersion = await getAdminTokenVersion();
    if (payload.ver !== tokenVersion) {
      return null;
    }
    if (await isAdminTokenRevoked(payload.jti)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export const verifySession = cache(async () => {
  const { bearer, cookie } = await readSessionTokens();
  if (bearer && (await readAdminPayload(bearer))) {
    return { isAdmin: true as const, role: 'admin' as const };
  }
  if (cookie && (await readAdminPayload(cookie))) {
    return { isAdmin: true as const, role: 'admin' as const };
  }
  return { isAdmin: false as const };
});

export async function isValidAdminToken(token: string) {
  return Boolean(await readAdminPayload(token));
}

export async function requireAdmin() {
  const session = await verifySession();
  if (!session.isAdmin) {
    throw new Error('Unauthorized');
  }
  return session;
}

export async function createAdminSession(username: string, password: string) {
  const expectedUser = process.env.ADMIN_USERNAME;
  const expectedPassword = process.env.ADMIN_PASSWORD;
  const userOk = Boolean(expectedUser) && timingSafeEqualString(username, expectedUser ?? '');
  const passwordOk =
    Boolean(expectedPassword) && timingSafeEqualString(password, expectedPassword ?? '');
  if (!expectedUser || !expectedPassword || !userOk || !passwordOk) {
    return { ok: false as const };
  }

  const tokenVersion = await getAdminTokenVersion();
  const expiresAt = new Date(Date.now() + TOKEN_TTL_SECONDS * 1000);
  const token = await new SignJWT({ role: 'admin', ver: tokenVersion })
    .setProtectedHeader({ alg: 'HS256' })
    .setJti(crypto.randomUUID())
    .setIssuedAt()
    .setExpirationTime(`${TOKEN_TTL_SECONDS}s`)
    .sign(jwtSecretBytes());

  const cookieStore = await cookies();
  cookieStore.set('admin_token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production' || process.env.VERCEL === '1',
    sameSite: 'lax',
    maxAge: TOKEN_TTL_SECONDS,
  });

  return { ok: true as const, token, expiresAt: expiresAt.toISOString() };
}

export async function clearAdminSession() {
  const { bearer, cookie } = await readSessionTokens();
  await Promise.all(
    [bearer, cookie].map(async (token) => {
      if (!token) return;
      const payload = await readAdminPayload(token);
      if (!payload || typeof payload.jti !== 'string') return;
      const expiresAt =
        typeof payload.exp === 'number'
          ? new Date(payload.exp * 1000)
          : new Date(Date.now() + TOKEN_TTL_SECONDS * 1000);
      await revokeAdminToken(payload.jti, expiresAt);
    }),
  );
  const cookieStore = await cookies();
  cookieStore.delete('admin_token');
  return { success: true as const };
}

export {
  SHARE_SESSION_COOKIE,
  REVIEWER_UNLOCK_COOKIE,
  SHARE_SESSION_TTL_SECONDS,
  REVIEWER_UNLOCK_TTL_SECONDS,
  signShareSession,
  signReviewerUnlock,
  readShareSessionToken,
  readReviewerUnlockToken,
  readShareSession,
  readReviewerUnlock,
  setShareSessionCookie,
  setReviewerUnlockCookie,
  clearShareSessionCookie,
  clearReviewerUnlockCookie,
} from '@/data/share-session';
export type {
  ShareSessionRole,
  ShareSessionPayload,
  ReviewerUnlockPayload,
} from '@/data/share-session';
