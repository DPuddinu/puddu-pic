'use server';

import { isAdmin } from './auth';

export async function checkIsAdmin() {
  return await isAdmin();
}
