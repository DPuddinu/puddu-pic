import { describe, expect, it } from 'vitest';
import {
  hashReviewerPassword,
  isReviewerPasswordLength,
  REVIEWER_PASSWORD_MAX_LENGTH,
  REVIEWER_PASSWORD_MIN_LENGTH,
  verifyReviewerPassword,
} from '@/data/reviewer-password';

describe('reviewer password', () => {
  it('accepts lengths from 6 to 128', () => {
    expect(REVIEWER_PASSWORD_MIN_LENGTH).toBe(6);
    expect(REVIEWER_PASSWORD_MAX_LENGTH).toBe(128);
    expect(isReviewerPasswordLength('12345')).toBe(false);
    expect(isReviewerPasswordLength('123456')).toBe(true);
    expect(isReviewerPasswordLength('a'.repeat(128))).toBe(true);
    expect(isReviewerPasswordLength('a'.repeat(129))).toBe(false);
  });

  it('hashes with scrypt and verifies a round-trip', async () => {
    const stored = await hashReviewerPassword('secret1');
    expect(stored).toMatch(/^scrypt\$16384\$8\$1\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    await expect(verifyReviewerPassword('secret1', stored)).resolves.toBe(true);
    await expect(verifyReviewerPassword('secret2', stored)).resolves.toBe(false);
  });

  it('uses a fresh salt for each hash', async () => {
    const first = await hashReviewerPassword('same-password');
    const second = await hashReviewerPassword('same-password');
    expect(first).not.toBe(second);
    await expect(verifyReviewerPassword('same-password', first)).resolves.toBe(true);
    await expect(verifyReviewerPassword('same-password', second)).resolves.toBe(true);
  });

  it('rejects passwords outside the allowed length', async () => {
    await expect(hashReviewerPassword('short')).rejects.toThrow(
      'Reviewer password must be 6 to 128 characters',
    );
    await expect(hashReviewerPassword('a'.repeat(129))).rejects.toThrow(
      'Reviewer password must be 6 to 128 characters',
    );
  });

  it('rejects malformed or truncated stored hashes', async () => {
    const stored = await hashReviewerPassword('secret1');
    await expect(verifyReviewerPassword('secret1', 'not-a-hash')).resolves.toBe(false);
    await expect(verifyReviewerPassword('secret1', stored.slice(0, -2))).resolves.toBe(false);
    await expect(
      verifyReviewerPassword('secret1', stored.replace('$16384$', '$1024$')),
    ).resolves.toBe(false);
  });
});
