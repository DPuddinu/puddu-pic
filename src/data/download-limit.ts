import 'server-only';

import { headers } from 'next/headers';
import { ApiError } from '@/data/api-csrf';
import { consumeRequestLimit } from '@/data/request-limit';
import { readClientIp } from '@/data/request-ip';

const WINDOW_MS = 15 * 60 * 1000;

export async function assertDownloadAllowed(
  kind: 'zip' | 'manifest' | 'job' | 'photo' | 'job-status',
  request?: Request,
) {
  const ip = readClientIp(request ?? (await headers()));
  const limit = kind === 'photo' ? 60 : kind === 'job-status' ? 120 : kind === 'job' ? 5 : 10;
  const allowed = await consumeRequestLimit(`download:${kind}:${ip}`, limit, WINDOW_MS);
  if (!allowed) {
    throw new ApiError(429, 'Too many download requests');
  }
}
