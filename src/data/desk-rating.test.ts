import { describe, expect, it } from 'vitest';
import { DESK_RATING_FINGERPRINT } from '@/data/desk-rating';

describe('desk rating fingerprint', () => {
  it('uses a stable admin fingerprint', () => {
    expect(DESK_RATING_FINGERPRINT).toBe('puddupic-desk');
    expect(/^[A-Za-z0-9._:-]+$/.test(DESK_RATING_FINGERPRINT)).toBe(true);
  });
});
