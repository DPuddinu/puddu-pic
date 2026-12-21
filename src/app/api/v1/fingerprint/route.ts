import { NextResponse } from 'next/server';
import { ApiError } from '@/data/api-csrf';
import { withApiHandler } from '@/data/api-http';
import { issueGalleryFingerprint, readGalleryFingerprintId } from '@/data/gallery-fingerprint';
import { consumeRequestLimit } from '@/data/request-limit';
import { readClientIp } from '@/data/request-ip';
import { verifySession } from '@/data/session';

export async function POST(request: Request) {
  return withApiHandler(request, async () => {
    const session = await verifySession();
    if (!session.isAdmin) {
      throw new ApiError(401, 'Unauthorized');
    }
    const existingId = await readGalleryFingerprintId();
    if (!existingId) {
      const allowed = await consumeRequestLimit(
        `fingerprint:${readClientIp(request)}`,
        10,
        24 * 60 * 60 * 1000,
      );
      if (!allowed) {
        throw new ApiError(429, 'Too many fingerprint requests');
      }
    }
    const issued = await issueGalleryFingerprint();
    return NextResponse.json(
      { fingerprint: issued.token },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  });
}
