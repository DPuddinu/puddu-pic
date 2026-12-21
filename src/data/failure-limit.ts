import 'server-only';

import { eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { requestLimits } from '@/db/schema';

export async function isFailureLimited(key: string, limit: number, now = new Date()) {
  const row = await db
    .select({ hits: requestLimits.hits, resetAt: requestLimits.resetAt })
    .from(requestLimits)
    .where(eq(requestLimits.key, key))
    .then((rows) => rows[0]);

  if (!row) return false;
  if (row.resetAt.getTime() <= now.getTime()) return false;
  return row.hits >= limit;
}

export async function consumeFailureLimit(
  key: string,
  limit: number,
  windowMs: number,
  now = new Date(),
) {
  const resetAt = new Date(now.getTime() + windowMs);
  const nowSec = Math.floor(now.getTime() / 1000);
  const resetAtSec = Math.floor(resetAt.getTime() / 1000);
  await db
    .insert(requestLimits)
    .values({ key, hits: 1, resetAt })
    .onConflictDoUpdate({
      target: requestLimits.key,
      set: {
        hits: sql`CASE WHEN ${requestLimits.resetAt} <= ${nowSec} THEN 1 ELSE ${requestLimits.hits} + 1 END`,
        resetAt: sql`CASE WHEN ${requestLimits.resetAt} <= ${nowSec} THEN ${resetAtSec} ELSE ${requestLimits.resetAt} END`,
      },
    });

  const row = await db
    .select({ hits: requestLimits.hits })
    .from(requestLimits)
    .where(eq(requestLimits.key, key))
    .then((rows) => rows[0]);

  return (row?.hits ?? 1) <= limit;
}

export async function clearFailureLimit(key: string) {
  await db.delete(requestLimits).where(eq(requestLimits.key, key));
}
