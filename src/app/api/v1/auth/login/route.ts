import { handleAdminLogin } from '@/data/admin-login';

export async function POST(request: Request) {
  return handleAdminLogin(request, { includeToken: true });
}
