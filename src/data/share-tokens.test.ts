import { describe, expect, it } from 'vitest';
import { createShareToken, SHARE_TOKEN_BYTES } from '@/data/share-tokens';

describe('share tokens', () => {
  it('mints 32 random bytes as unpadded base64url', () => {
    const token = createShareToken();
    expect(SHARE_TOKEN_BYTES).toBe(32);
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(token.includes('=')).toBe(false);
    expect(Buffer.from(token, 'base64url')).toHaveLength(32);
    expect(token).toHaveLength(43);
  });

  it('mints distinct case-sensitive tokens', () => {
    const tokens = new Set(Array.from({ length: 32 }, () => createShareToken()));
    expect(tokens.size).toBe(32);
  });
});
