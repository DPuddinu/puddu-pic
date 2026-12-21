import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { sql } from 'drizzle-orm';

vi.mock('server-only', () => ({}));

process.env.TURSO_CONNECTION_URL = ':memory:';

const WINDOW_MS = 15 * 60 * 1000;
const LIMIT = 8;

describe('failure limit', () => {
  beforeAll(async () => {
    const { db } = await import('@/db');
    await db.run(sql`
      CREATE TABLE IF NOT EXISTS request_limits (
        key TEXT PRIMARY KEY NOT NULL,
        hits INTEGER NOT NULL DEFAULT 0,
        reset_at INTEGER NOT NULL
      )
    `);
    await db.run(sql`
      CREATE TABLE IF NOT EXISTS admin_login_limits (
        key TEXT PRIMARY KEY NOT NULL,
        failures INTEGER NOT NULL DEFAULT 0,
        reset_at INTEGER NOT NULL
      )
    `);
  });

  afterEach(async () => {
    const { db } = await import('@/db');
    await db.run(sql`DELETE FROM request_limits`);
    await db.run(sql`DELETE FROM admin_login_limits`);
  });

  it('does not increment when only checking the limit', async () => {
    const { isFailureLimited } = await import('@/data/failure-limit');
    const { db } = await import('@/db');
    const { requestLimits } = await import('@/db/schema');

    await expect(isFailureLimited('reviewer-pw:g1:1.1.1.1', LIMIT)).resolves.toBe(false);
    const rows = await db.select().from(requestLimits);
    expect(rows).toHaveLength(0);
  });

  it('increments only on failure and blocks after 8 failures', async () => {
    const { consumeFailureLimit, isFailureLimited } = await import('@/data/failure-limit');
    const key = 'reviewer-pw:g1:203.0.113.10';
    const now = new Date('2026-12-21T12:00:00.000Z');

    for (let i = 0; i < LIMIT; i += 1) {
      await expect(isFailureLimited(key, LIMIT, now)).resolves.toBe(false);
      await expect(consumeFailureLimit(key, LIMIT, WINDOW_MS, now)).resolves.toBe(true);
    }

    await expect(isFailureLimited(key, LIMIT, now)).resolves.toBe(true);
    await expect(consumeFailureLimit(key, LIMIT, WINDOW_MS, now)).resolves.toBe(false);
  });

  it('clears the failure row on success', async () => {
    const { clearFailureLimit, consumeFailureLimit, isFailureLimited } = await import(
      '@/data/failure-limit'
    );
    const { db } = await import('@/db');
    const { requestLimits } = await import('@/db/schema');
    const key = 'reviewer-pw:g2:203.0.113.11';
    const now = new Date('2026-12-21T12:00:00.000Z');

    await consumeFailureLimit(key, LIMIT, WINDOW_MS, now);
    await consumeFailureLimit(key, LIMIT, WINDOW_MS, now);
    await clearFailureLimit(key);

    await expect(isFailureLimited(key, LIMIT, now)).resolves.toBe(false);
    const rows = await db.select().from(requestLimits);
    expect(rows).toHaveLength(0);

    await expect(consumeFailureLimit(key, LIMIT, WINDOW_MS, now)).resolves.toBe(true);
  });

  it('stores failures in request_limits under the caller key', async () => {
    const { consumeFailureLimit } = await import('@/data/failure-limit');
    const { db } = await import('@/db');
    const { adminLoginLimits, requestLimits } = await import('@/db/schema');
    const key = 'reviewer-pw-fail:gallery-9:198.51.100.4';
    const now = new Date('2026-12-21T12:00:00.000Z');

    await consumeFailureLimit(key, LIMIT, WINDOW_MS, now);

    const requestRows = await db.select().from(requestLimits);
    expect(requestRows).toEqual([
      expect.objectContaining({
        key,
        hits: 1,
      }),
    ]);
    const adminRows = await db.select().from(adminLoginLimits);
    expect(adminRows).toHaveLength(0);
  });

  it('resets the window after it expires', async () => {
    const { consumeFailureLimit, isFailureLimited } = await import('@/data/failure-limit');
    const key = 'reviewer-pw:g3:203.0.113.12';
    const start = new Date('2026-12-21T12:00:00.000Z');

    for (let i = 0; i < LIMIT; i += 1) {
      await consumeFailureLimit(key, LIMIT, WINDOW_MS, start);
    }
    await expect(isFailureLimited(key, LIMIT, start)).resolves.toBe(true);

    const later = new Date(start.getTime() + WINDOW_MS);
    await expect(isFailureLimited(key, LIMIT, later)).resolves.toBe(false);
    await expect(consumeFailureLimit(key, LIMIT, WINDOW_MS, later)).resolves.toBe(true);
    await expect(isFailureLimited(key, LIMIT, later)).resolves.toBe(false);
  });
});
