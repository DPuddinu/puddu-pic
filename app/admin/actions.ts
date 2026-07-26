'use server';

import { cookies } from 'next/headers';
import { getAuth } from '@/lib/auth';

export async function adminLogout() {
  await getAuth();
  const cookieStore = await cookies();
  cookieStore.delete('admin_token');
  return { success: true };
}
