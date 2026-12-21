import { afterEach, describe, expect, it } from 'vitest';
import { decryptR2Secret, encryptR2Secret } from '@/data/r2-secret';

describe('r2 secret encryption', () => {
  afterEach(() => {
    delete process.env.JWT_SECRET;
  });

  it('round-trips a secret', () => {
    process.env.JWT_SECRET = 'a'.repeat(32);
    const ciphertext = encryptR2Secret('r2-secret-value');
    expect(ciphertext).not.toContain('r2-secret-value');
    expect(decryptR2Secret(ciphertext)).toBe('r2-secret-value');
  });

  it('rejects a truncated payload', () => {
    process.env.JWT_SECRET = 'a'.repeat(32);
    expect(() => decryptR2Secret('v1.only')).toThrow('Invalid R2 secret');
  });
});
