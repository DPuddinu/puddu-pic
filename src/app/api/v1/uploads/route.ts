import { NextResponse } from 'next/server';
import { ApiError } from '@/data/api-csrf';
import { parseJsonObject, readString, requireAdminRequest, withApiHandler } from '@/data/api-http';
import { createPhotoUpload } from '@/data/uploads';

export async function POST(request: Request) {
  return withApiHandler(request, async () => {
    await requireAdminRequest(request);
    const body = await parseJsonObject(request);
    const filename = readString(body.filename);
    const contentType = readString(body.contentType);
    const contentLength = typeof body.contentLength === 'number' ? body.contentLength : undefined;
    if (contentLength === undefined) {
      throw new ApiError(400, 'contentLength is required');
    }
    try {
      const upload = await createPhotoUpload(filename, contentType, contentLength);
      return NextResponse.json(upload, { headers: { 'Cache-Control': 'no-store' } });
    } catch (error) {
      if (
        error instanceof Error &&
        (error.message === 'Invalid filename' ||
          error.message === 'Unsupported upload type' ||
          error.message === 'Invalid upload size' ||
          error.message === 'All storage buckets are full')
      ) {
        throw new ApiError(400, error.message);
      }
      throw error;
    }
  });
}
