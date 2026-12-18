import 'server-only';

import { eq, lt } from 'drizzle-orm';
import { db } from '@/db';
import { adminAuthState, adminRevokedTokens } from '@/db/schema';

const STATE_ID = 'admin';

export async function getAdminTokenVersion() {
  const existing = await db
    .select({ tokenVersion: adminAuthState.tokenVersion })
    .from(adminAuthState)
    .where(eq(adminAuthState.id, STATE_ID))
    .then((rows) => rows[0]);

  if (existing) return existing.tokenVersion;

  await db.insert(adminAuthState).values({ id: STATE_ID, tokenVersion: 1 }).onConflictDoNothing();

  const created = await db
    .select({ tokenVersion: adminAuthState.tokenVersion })
    .from(adminAuthState)
    .where(eq(adminAuthState.id, STATE_ID))
    .then((rows) => rows[0]);

  return created?.tokenVersion ?? 1;
}

export async function isAdminTokenRevoked(jti: string) {
  const existing = await db
    .select({ jti: adminRevokedTokens.jti })
    .from(adminRevokedTokens)
    .where(eq(adminRevokedTokens.jti, jti))
    .then((rows) => rows[0]);
  return Boolean(existing);
}

export async function revokeAdminToken(jti: string, expiresAt: Date) {
  await db.delete(adminRevokedTokens).where(lt(adminRevokedTokens.expiresAt, new Date()));
  await db.insert(adminRevokedTokens).values({ jti, expiresAt }).onConflictDoNothing();
}
