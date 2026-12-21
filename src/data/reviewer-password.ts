import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

export const REVIEWER_PASSWORD_MIN_LENGTH = 6;
export const REVIEWER_PASSWORD_MAX_LENGTH = 128;

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;
const SALT_BYTES = 16;
const SCRYPT_MAXMEM = 64 * 1024 * 1024;

export function isReviewerPasswordLength(password: string) {
  return (
    password.length >= REVIEWER_PASSWORD_MIN_LENGTH &&
    password.length <= REVIEWER_PASSWORD_MAX_LENGTH
  );
}

function deriveKey(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(
      password,
      salt,
      SCRYPT_KEYLEN,
      {
        N: SCRYPT_N,
        r: SCRYPT_R,
        p: SCRYPT_P,
        maxmem: SCRYPT_MAXMEM,
      },
      (err, derivedKey) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(derivedKey);
      },
    );
  });
}

function parseStoredHash(stored: string) {
  const parts = stored.split('$');
  if (parts.length !== 6) return null;
  if (parts[0] !== 'scrypt') return null;
  if (parts[1] !== '16384' || parts[2] !== '8' || parts[3] !== '1') return null;
  const saltHex = parts[4];
  const hashHex = parts[5];
  if (!saltHex || !hashHex) return null;
  if (!/^[0-9a-f]{32}$/.test(saltHex) || !/^[0-9a-f]{128}$/.test(hashHex)) return null;
  const salt = Buffer.from(saltHex, 'hex');
  const hash = Buffer.from(hashHex, 'hex');
  if (salt.length !== SALT_BYTES || hash.length !== SCRYPT_KEYLEN) return null;
  return { salt, hash };
}

export async function hashReviewerPassword(password: string) {
  if (!isReviewerPasswordLength(password)) {
    throw new Error('Reviewer password must be 6 to 128 characters');
  }
  const salt = randomBytes(SALT_BYTES);
  const hash = await deriveKey(password, salt);
  return `scrypt$16384$8$1$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export async function verifyReviewerPassword(password: string, stored: string) {
  const parsed = parseStoredHash(stored);
  if (!parsed) return false;
  const derived = await deriveKey(password, parsed.salt);
  if (derived.length !== parsed.hash.length) return false;
  return timingSafeEqual(derived, parsed.hash);
}
