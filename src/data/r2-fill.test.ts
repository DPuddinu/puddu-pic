import { afterEach, describe, expect, it } from 'vitest';
import { pickFillBucket, readEnvR2Bucket, STORAGE_LIMIT_BYTES } from '@/data/r2-fill';

describe('pickFillBucket', () => {
  const buckets = [{ id: 'a' }, { id: 'b' }];

  it('uses the first bucket that still has room', () => {
    const used = new Map([
      ['a', STORAGE_LIMIT_BYTES - 10],
      ['b', 0],
    ]);
    expect(pickFillBucket(buckets, used, 10)?.id).toBe('a');
    expect(pickFillBucket(buckets, used, 11)?.id).toBe('b');
  });

  it('returns null when every bucket is full', () => {
    const used = new Map([
      ['a', STORAGE_LIMIT_BYTES],
      ['b', STORAGE_LIMIT_BYTES],
    ]);
    expect(pickFillBucket(buckets, used, 1)).toBeNull();
  });
});

describe('readEnvR2Bucket', () => {
  afterEach(() => {
    delete process.env.R2_ACCOUNT_ID;
    delete process.env.R2_ACCESS_KEY_ID;
    delete process.env.R2_SECRET_ACCESS_KEY;
    delete process.env.R2_BUCKET_NAME;
  });

  it('reads the original env bucket', () => {
    process.env.R2_ACCOUNT_ID = 'account';
    process.env.R2_ACCESS_KEY_ID = 'key';
    process.env.R2_SECRET_ACCESS_KEY = 'secret';
    process.env.R2_BUCKET_NAME = 'photos';
    expect(readEnvR2Bucket()).toEqual({
      label: 'photos',
      bucketName: 'photos',
      accountId: 'account',
      accessKeyId: 'key',
      secretAccessKey: 'secret',
    });
  });

  it('requires every env value', () => {
    expect(() => readEnvR2Bucket()).toThrow('R2 environment variables are not set');
  });
});
