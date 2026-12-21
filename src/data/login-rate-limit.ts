import { inArray, sql } from 'drizzle-orm';

const WINDOW_MS = 15 * 60 * 1000;
const MAX_USER_IP_FAILURES = 8;
const MAX_IP_FAILURES = 20;

export function loginRateLimitKeys(username: string, ip: string) {
  const normalized = username.trim().toLowerCase().slice(0, 200) || 'unknown';
  const safeIp = ip.trim().slice(0, 128) || 'unknown';
  return [
    { key: `user:${normalized}:${safeIp}`, limit: MAX_USER_IP_FAILURES },
    { key: `ip:${safeIp}`, limit: MAX_IP_FAILURES },
  ];
}

async function stores() {
  const [{ eq }, { db }, { adminLoginLimits }] = await Promise.all([
    import('drizzle-orm'),
    import('@/db'),
    import('@/db/schema'),
  ]);
  return { eq, db, adminLoginLimits };
}

export async function isLoginRateLimited(
  keys: readonly { key: string; limit: number }[],
  now = new Date(),
) {
  const { eq, db, adminLoginLimits } = await stores();
  for (const entry of keys) {
    const existing = await db
      .select()
      .from(adminLoginLimits)
      .where(eq(adminLoginLimits.key, entry.key))
      .then((rows) => rows[0]);
    if (
      existing &&
      existing.resetAt.getTime() > now.getTime() &&
      existing.failures >= entry.limit
    ) {
      return true;
    }
  }
  return false;
}

export async function consumeLoginAttempt(
  keys: readonly { key: string; limit: number }[],
  now = new Date(),
) {
  const { eq, db, adminLoginLimits } = await stores();
  const resetAt = new Date(now.getTime() + WINDOW_MS);
  let limited = false;

  await db.transaction(async (tx) => {
    const results = await Promise.all(
      keys.map(async (entry) => {
        await tx
          .insert(adminLoginLimits)
          .values({
            key: entry.key,
            failures: 1,
            resetAt,
          })
          .onConflictDoUpdate({
            target: adminLoginLimits.key,
            set: {
              failures: sql`CASE WHEN ${adminLoginLimits.resetAt} <= ${now} THEN 1 ELSE ${adminLoginLimits.failures} + 1 END`,
              resetAt: sql`CASE WHEN ${adminLoginLimits.resetAt} <= ${now} THEN ${resetAt} ELSE ${adminLoginLimits.resetAt} END`,
            },
          });

        const row = await tx
          .select({ failures: adminLoginLimits.failures })
          .from(adminLoginLimits)
          .where(eq(adminLoginLimits.key, entry.key))
          .then((rows) => rows[0]);
        return (row?.failures ?? 1) > entry.limit;
      }),
    );
    limited = results.some(Boolean);
  });

  return limited;
}

export async function clearLoginFailures(keys: readonly { key: string; limit: number }[]) {
  const { db, adminLoginLimits } = await stores();
  const keyValues = keys.map((entry) => entry.key);
  if (keyValues.length === 0) return;
  await db.delete(adminLoginLimits).where(inArray(adminLoginLimits.key, keyValues));
}
