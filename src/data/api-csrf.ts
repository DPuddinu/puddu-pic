import { readBearerToken } from '@/data/auth-crypto';

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function requestHasSessionCookie(request: Request) {
  const cookie = request.headers.get('cookie');
  if (!cookie) return false;
  return /(?:^|;\s*)(?:admin_token|share_session|reviewer_unlock|reviewer_session)=/.test(
    cookie,
  );
}

function requestSourceHost(request: Request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== 'null') {
    try {
      return new URL(origin).host;
    } catch {
      return null;
    }
  }
  const referer = request.headers.get('referer');
  if (!referer) return null;
  try {
    return new URL(referer).host;
  } catch {
    return null;
  }
}

function originMatchesHost(request: Request) {
  const host = request.headers.get('host');
  const sourceHost = requestSourceHost(request);
  if (!host || !sourceHost) return false;
  return sourceHost === host;
}

export async function assertMutationAllowed(request: Request) {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return;
  }
  const bearer = readBearerToken(request.headers.get('authorization'));
  const hasCookie = requestHasSessionCookie(request);
  if (bearer && !hasCookie) {
    return;
  }
  if (bearer && hasCookie) {
    try {
      const { isValidAdminToken } = await import('@/data/session');
      if (await isValidAdminToken(bearer)) {
        return;
      }
    } catch {}
  }
  if (!hasCookie) {
    return;
  }
  if (!originMatchesHost(request)) {
    throw new ApiError(403, 'Invalid request origin');
  }
}
