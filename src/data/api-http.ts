import { NextResponse } from 'next/server';
import { ApiError, assertMutationAllowed } from '@/data/api-csrf';
import { requireAdmin, verifySession } from '@/data/session';

export { ApiError, assertMutationAllowed };

export function jsonError(status: number, error: string) {
  return NextResponse.json({ error }, { status });
}

export function apiErrorResponse(error: unknown) {
  if (error instanceof ApiError) {
    return jsonError(error.status, error.message);
  }
  if (error instanceof Error && error.message === 'Unauthorized') {
    return jsonError(401, 'Unauthorized');
  }
  if (error instanceof Error && error.message === 'JWT_SECRET is not set') {
    return jsonError(500, 'Server auth is not configured');
  }
  return jsonError(500, 'Internal server error');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export async function parseJsonObject(request: Request) {
  try {
    const raw: unknown = await request.json();
    if (!isRecord(raw)) {
      throw new ApiError(400, 'Invalid JSON body');
    }
    return raw;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, 'Invalid JSON body');
  }
}

export function readString(value: unknown) {
  return typeof value === 'string' ? value : '';
}

export async function requireAdminRequest(request: Request) {
  await assertMutationAllowed(request);
  await requireAdmin();
}

export async function readSession() {
  return verifySession();
}

export async function withApiHandler(request: Request, handler: () => Promise<Response>) {
  try {
    await assertMutationAllowed(request);
    return await handler();
  } catch (error) {
    return apiErrorResponse(error);
  }
}
