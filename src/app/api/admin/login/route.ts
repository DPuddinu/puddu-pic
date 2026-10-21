import { NextResponse } from 'next/server';
import { createAdminSession } from '@/data/session';

export async function POST(request: Request) {
  const body = (await request.json()) as { username?: unknown; password?: unknown };
  const username = typeof body.username === 'string' ? body.username : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const session = await createAdminSession(username, password);

  if (!session.ok) {
    return NextResponse.json({ success: false, error: 'Invalid credentials' }, { status: 401 });
  }

  return NextResponse.json({ success: true });
}
