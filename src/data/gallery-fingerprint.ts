import 'server-only';

import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { jwtSecretBytes } from '@/data/auth-crypto';
import { verifySession } from '@/data/session';

const COOKIE_NAME = 'gallery_fp';
const FINGERPRINT_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TOKEN_MAX_AGE = 60 * 60 * 24 * 365;

function signFingerprintId(id: string) {
  return createHmac('sha256', jwtSecretBytes()).update(id).digest('hex');
}

export function createSignedFingerprint() {
  const id = crypto.randomUUID();
  return { id, token: `${id}.${signFingerprintId(id)}` };
}

export function readSignedFingerprintId(token: string) {
  const separator = token.lastIndexOf('.');
  if (separator <= 0) return null;
  const id = token.slice(0, separator);
  const signature = token.slice(separator + 1);
  if (!FINGERPRINT_ID_RE.test(id) || !/^[0-9a-f]{64}$/i.test(signature)) {
    return null;
  }
  const expected = Buffer.from(signFingerprintId(id), 'hex');
  const actual = Buffer.from(signature, 'hex');
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return null;
  }
  return id;
}

export async function readGalleryFingerprintId() {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!token) return undefined;
  return readSignedFingerprintId(token) ?? undefined;
}

export async function issueGalleryFingerprint() {
  const session = await verifySession();
  if (!session.isAdmin) {
    throw new Error('Unauthorized');
  }

  const existing = await readGalleryFingerprintId();
  if (existing) {
    const token = (await cookies()).get(COOKIE_NAME)?.value;
    if (token) return { id: existing, token };
  }

  const issued = createSignedFingerprint();
  (await cookies()).set(COOKIE_NAME, issued.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production' || process.env.VERCEL === '1',
    sameSite: 'lax',
    maxAge: TOKEN_MAX_AGE,
    path: '/',
  });
  return issued;
}
