import { createHmac, timingSafeEqual } from 'node:crypto';

const MIN_JWT_SECRET_LENGTH = 32;
const BLOCKED_JWT_SECRETS = new Set([
  'fallback-secret-key',
  'replace-with-at-least-32-random-characters',
  'changemechangemechangemechangeme',
  'generate-at-least-32-random-characters',
]);

export function jwtSecretBytes() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < MIN_JWT_SECRET_LENGTH || BLOCKED_JWT_SECRETS.has(secret)) {
    throw new Error('JWT_SECRET is not set');
  }
  return new TextEncoder().encode(secret);
}

export function timingSafeEqualString(left: string, right: string) {
  const secret = process.env.JWT_SECRET || 'timing-safe-compare';
  const leftDigest = createHmac('sha256', secret).update(left).digest();
  const rightDigest = createHmac('sha256', secret).update(right).digest();
  return timingSafeEqual(leftDigest, rightDigest);
}

export function readBearerToken(authorization: string | null) {
  if (!authorization) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(authorization.trim());
  return match?.[1] ?? null;
}
