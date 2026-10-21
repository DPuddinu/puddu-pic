import 'server-only';

import { cache } from 'react';
import { cookies } from 'next/headers';
import { SignJWT, jwtVerify } from 'jose';

function jwtSecret() {
  return new TextEncoder().encode(process.env.JWT_SECRET || 'fallback-secret-key');
}

export const verifySession = cache(async () => {
  const token = (await cookies()).get('admin_token')?.value;
  if (!token) {
    return { isAdmin: false as const };
  }

  try {
    const { payload } = await jwtVerify(token, jwtSecret());
    if (payload.role !== 'admin') {
      return { isAdmin: false as const };
    }
    return { isAdmin: true as const, role: 'admin' as const };
  } catch {
    return { isAdmin: false as const };
  }
});

export async function requireAdmin() {
  const session = await verifySession();
  if (!session.isAdmin) {
    throw new Error('Unauthorized');
  }
  return session;
}

export async function createAdminSession(username: string, password: string) {
  const expectedUser = process.env.ADMIN_USERNAME;
  const expectedPassword = process.env.ADMIN_PASSWORD;
  if (
    !expectedUser ||
    !expectedPassword ||
    username !== expectedUser ||
    password !== expectedPassword
  ) {
    return { ok: false as const };
  }

  const token = await new SignJWT({ role: 'admin' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('24h')
    .sign(jwtSecret());

  const cookieStore = await cookies();
  cookieStore.set('admin_token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 60 * 60 * 24,
  });

  return { ok: true as const };
}

export async function clearAdminSession() {
  await verifySession();
  const cookieStore = await cookies();
  cookieStore.delete('admin_token');
  return { success: true as const };
}
