import { afterEach, describe, expect, it } from 'vitest';
import { jwtSecretBytes, readBearerToken, timingSafeEqualString } from '@/data/auth-crypto';

describe('auth crypto', () => {
  afterEach(() => {
    delete process.env.JWT_SECRET;
  });

  it('reads a bearer token', () => {
    expect(readBearerToken('Bearer abc.def')).toBe('abc.def');
    expect(readBearerToken('bearer xyz')).toBe('xyz');
    expect(readBearerToken('Basic abc')).toBeNull();
    expect(readBearerToken(null)).toBeNull();
  });

  it('compares strings without leaking length through equality', () => {
    process.env.JWT_SECRET = 'a'.repeat(32);
    expect(timingSafeEqualString('admin', 'admin')).toBe(true);
    expect(timingSafeEqualString('admin', 'Admin')).toBe(false);
    expect(timingSafeEqualString('short', 'longer-value')).toBe(false);
  });

  it('requires a long JWT secret', () => {
    delete process.env.JWT_SECRET;
    expect(() => jwtSecretBytes()).toThrow('JWT_SECRET is not set');
    process.env.JWT_SECRET = 'too-short';
    expect(() => jwtSecretBytes()).toThrow('JWT_SECRET is not set');
    process.env.JWT_SECRET = 'b'.repeat(32);
    expect(jwtSecretBytes()).toBeInstanceOf(Uint8Array);
    process.env.JWT_SECRET = 'replace-with-at-least-32-random-characters';
    expect(() => jwtSecretBytes()).toThrow('JWT_SECRET is not set');
  });
});
