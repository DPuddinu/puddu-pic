import 'server-only';

import { eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { requestLimits } from '@/db/schema';

export async function consumeRequestLimit(
  key: string,
  limit: number,
  windowMs: number,
  now = new Date(),
) {
  const resetAt = new Date(now.getTime() + windowMs);
  await db
    .insert(requestLimits)
    .values({ key, hits: 1, resetAt })
    .onConflictDoUpdate({
      target: requestLimits.key,
      set: {
        hits: sql`CASE WHEN ${requestLimits.resetAt} <= ${now} THEN 1 ELSE ${requestLimits.hits} + 1 END`,
        resetAt: sql`CASE WHEN ${requestLimits.resetAt} <= ${now} THEN ${resetAt} ELSE ${requestLimits.resetAt} END`,
      },
    });

  const row = await db
    .select({ hits: requestLimits.hits })
    .from(requestLimits)
    .where(eq(requestLimits.key, key))
    .then((rows) => rows[0]);

  return (row?.hits ?? 1) <= limit;
}
