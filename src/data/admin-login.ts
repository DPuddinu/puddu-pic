import { NextResponse } from 'next/server';
import { apiErrorResponse, jsonError, parseJsonObject, readString } from '@/data/api-http';
import { jwtSecretBytes } from '@/data/auth-crypto';
import {
  clearLoginFailures,
  consumeLoginAttempt,
  isLoginRateLimited,
  loginRateLimitKeys,
} from '@/data/login-rate-limit';
import { readClientIp } from '@/data/request-ip';
import { createAdminSession } from '@/data/session';

const MAX_CREDENTIAL_LENGTH = 200;

function hasJsonContentType(request: Request) {
  const contentType = request.headers.get('content-type') ?? '';
  const mediaType = contentType.split(';')[0]?.trim().toLowerCase();
  return mediaType === 'application/json';
}

export async function handleAdminLogin(request: Request, options?: { includeToken?: boolean }) {
  try {
    jwtSecretBytes();

    if (!hasJsonContentType(request)) {
      return jsonError(415, 'Content-Type must be application/json');
    }

    const body = await parseJsonObject(request);
    const username = readString(body.username);
    const password = readString(body.password);
    if (username.length > MAX_CREDENTIAL_LENGTH || password.length > MAX_CREDENTIAL_LENGTH) {
      return NextResponse.json({ success: false, error: 'Invalid credentials' }, { status: 401 });
    }

    const keys = loginRateLimitKeys(username, readClientIp(request));
    if (await isLoginRateLimited(keys)) {
      return jsonError(429, 'Too many login attempts');
    }

    const session = await createAdminSession(username, password);

    if (!session.ok) {
      await consumeLoginAttempt(keys);
      return NextResponse.json({ success: false, error: 'Invalid credentials' }, { status: 401 });
    }

    await clearLoginFailures(keys);
    if (options?.includeToken) {
      return NextResponse.json({
        success: true,
        token: session.token,
        expiresAt: session.expiresAt,
      });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
