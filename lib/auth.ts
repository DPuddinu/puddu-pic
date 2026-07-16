import { jwtVerify } from 'jose';
import { cookies } from 'next/headers';

export const JWT_SECRET = new TextEncoder().encode(
  process.env.JWT_SECRET || 'fallback-secret-key'
);

export async function isAdmin() {
  const cookieStore = await cookies();
  const token = cookieStore.get('admin_token')?.value;

  if (!token) return false;

  try {
    const { payload } = await jwtVerify(token, JWT_SECRET);
    return payload.role === 'admin';
  } catch {
    return false;
  }
}

export async function getAuth() {
  return { isAdmin: await isAdmin() };
}

export async function requireAuth() {
  if (!(await isAdmin())) {
    throw new Error('Unauthorized');
  }
}
