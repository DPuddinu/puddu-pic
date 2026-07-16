'use server';

import { SignJWT } from 'jose';
import { cookies } from 'next/headers';
import { getAuth, JWT_SECRET } from '@/lib/auth';

export async function adminLogin(formData: FormData) {
  const username = formData.get('username');
  const password = formData.get('password');

  if (
    username === process.env.ADMIN_USERNAME &&
    password === process.env.ADMIN_PASSWORD
  ) {
    const token = await new SignJWT({ role: 'admin' })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime('24h')
      .sign(JWT_SECRET);

    const cookieStore = await cookies();
    cookieStore.set('admin_token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 60 * 60 * 24, // 24 hours
    });

    return { success: true };
  }

  return { success: false, error: 'Invalid credentials' };
}

export async function adminLogout() {
  await getAuth();
  const cookieStore = await cookies();
  cookieStore.delete('admin_token');
  return { success: true };
}
