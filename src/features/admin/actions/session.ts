'use server';

import { clearAdminSession } from '@/data/session';

export async function adminLogout() {
  return clearAdminSession();
}
