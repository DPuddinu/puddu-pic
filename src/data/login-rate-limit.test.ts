import { describe, expect, it } from 'vitest';
import { loginRateLimitKeys } from '@/data/login-rate-limit';

describe('login rate limit', () => {
  it('keys attempts by normalized username and client IP', () => {
    expect(loginRateLimitKeys(' Admin ', '203.0.113.10')).toEqual([
      { key: 'user:admin:203.0.113.10', limit: 8 },
      { key: 'ip:203.0.113.10', limit: 20 },
    ]);
  });
});
