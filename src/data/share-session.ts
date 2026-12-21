import 'server-only';

import { cookies } from 'next/headers';
import { SignJWT, jwtVerify } from 'jose';
import { jwtSecretBytes } from '@/data/auth-crypto';

export const SHARE_SESSION_COOKIE = 'share_session';
export const REVIEWER_UNLOCK_COOKIE = 'reviewer_unlock';
export const SHARE_SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
export const REVIEWER_UNLOCK_TTL_SECONDS = 60 * 60 * 12;

export type ShareSessionRole = 'easy' | 'viewer' | 'delivery';

export type ShareSessionPayload = {
  role: ShareSessionRole;
  galleryId: string;
  token: string;
};

export type ReviewerUnlockPayload = {
  role: 'reviewer_unlock';
  galleryId: string;
  reviewerToken: string;
  unlockVersion: number;
};

function cookieSecure() {
  return process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
}

function shareCookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: cookieSecure(),
    sameSite: 'lax' as const,
    path: '/',
    maxAge,
  };
}

function isShareSessionRole(value: unknown): value is ShareSessionRole {
  return value === 'easy' || value === 'viewer' || value === 'delivery';
}

function readStringClaim(value: unknown) {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function readUnlockVersion(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 ? value : null;
}

export async function signShareSession(payload: ShareSessionPayload) {
  return new SignJWT({
    role: payload.role,
    galleryId: payload.galleryId,
    token: payload.token,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${SHARE_SESSION_TTL_SECONDS}s`)
    .sign(jwtSecretBytes());
}

export async function signReviewerUnlock(payload: Omit<ReviewerUnlockPayload, 'role'>) {
  return new SignJWT({
    role: 'reviewer_unlock',
    galleryId: payload.galleryId,
    reviewerToken: payload.reviewerToken,
    unlockVersion: payload.unlockVersion,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${REVIEWER_UNLOCK_TTL_SECONDS}s`)
    .sign(jwtSecretBytes());
}

export async function readShareSessionToken(token: string): Promise<ShareSessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, jwtSecretBytes(), { algorithms: ['HS256'] });
    if (!isShareSessionRole(payload.role)) {
      return null;
    }
    const galleryId = readStringClaim(payload.galleryId);
    const shareToken = readStringClaim(payload.token);
    if (!galleryId || !shareToken) {
      return null;
    }
    return { role: payload.role, galleryId, token: shareToken };
  } catch {
    return null;
  }
}

export async function readReviewerUnlockToken(
  token: string,
): Promise<ReviewerUnlockPayload | null> {
  try {
    const { payload } = await jwtVerify(token, jwtSecretBytes(), { algorithms: ['HS256'] });
    if (payload.role !== 'reviewer_unlock') {
      return null;
    }
    const galleryId = readStringClaim(payload.galleryId);
    const reviewerToken = readStringClaim(payload.reviewerToken);
    const unlockVersion = readUnlockVersion(payload.unlockVersion);
    if (!galleryId || !reviewerToken || unlockVersion === null) {
      return null;
    }
    return { role: 'reviewer_unlock', galleryId, reviewerToken, unlockVersion };
  } catch {
    return null;
  }
}

export async function readShareSession() {
  const token = (await cookies()).get(SHARE_SESSION_COOKIE)?.value;
  if (!token) return null;
  return readShareSessionToken(token);
}

export async function readReviewerUnlock() {
  const token = (await cookies()).get(REVIEWER_UNLOCK_COOKIE)?.value;
  if (!token) return null;
  return readReviewerUnlockToken(token);
}

export async function setShareSessionCookie(payload: ShareSessionPayload) {
  const token = await signShareSession(payload);
  (await cookies()).set(SHARE_SESSION_COOKIE, token, shareCookieOptions(SHARE_SESSION_TTL_SECONDS));
}

export async function setReviewerUnlockCookie(payload: Omit<ReviewerUnlockPayload, 'role'>) {
  const token = await signReviewerUnlock(payload);
  (await cookies()).set(
    REVIEWER_UNLOCK_COOKIE,
    token,
    shareCookieOptions(REVIEWER_UNLOCK_TTL_SECONDS),
  );
}

export async function clearShareSessionCookie() {
  (await cookies()).delete(SHARE_SESSION_COOKIE);
}

export async function clearReviewerUnlockCookie() {
  (await cookies()).delete(REVIEWER_UNLOCK_COOKIE);
}
