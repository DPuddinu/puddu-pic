import { NextResponse } from 'next/server';
import { parseJsonObject, withApiHandler } from '@/data/api-http';
import { parseGalleryDownloadFilters } from '@/features/gallery/lib/gallery-download-params';
import {
  assertGalleryDownloadAccess,
  getGalleryDownloadMeta,
  listGalleryDownloadPhotos,
  photoDownloadFilename,
  sanitizeZipBasename,
  uniqueDownloadFilename,
} from '@/data/downloads';
import { galleryZipStream } from '@/features/gallery/lib/gallery-zip-stream';
import { assertDownloadAllowed } from '@/data/download-limit';

export const maxDuration = 300;

async function buildZipResponse(input: {
  galleryId?: unknown;
  minRating?: unknown;
  color?: unknown;
  searchTerm?: unknown;
}) {
  const parsed = parseGalleryDownloadFilters(input);
  if ('error' in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  const { filters } = parsed;
  await assertGalleryDownloadAccess(filters.galleryId);
  const gallery = await getGalleryDownloadMeta(filters.galleryId);
  if (!gallery) {
    return NextResponse.json({ error: 'Gallery not found' }, { status: 404 });
  }

  const photos = await listGalleryDownloadPhotos(filters);
  if (photos.length === 0) {
    return NextResponse.json({ error: 'No photos to download' }, { status: 404 });
  }

  if (photos.length > 100) {
    return NextResponse.json(
      { error: 'Too many photos for streamed ZIP; use a download job' },
      { status: 400 },
    );
  }

  const zipName = `${sanitizeZipBasename(gallery.name)}.zip`;
  const usedFilenames = new Map<string, number>();
  const entries = photos.map((photo) => ({
    r2Key: photo.r2Key,
    bucketId: photo.bucketId,
    filename: uniqueDownloadFilename(
      photoDownloadFilename(photo.filename, photo.r2Key),
      usedFilenames,
    ),
  }));

  return new NextResponse(galleryZipStream(entries), {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${zipName}"`,
      'Cache-Control': 'no-store',
    },
  });
}

export async function GET(request: Request) {
  return withApiHandler(request, async () => {
    await assertDownloadAllowed('zip', request);
    const { searchParams } = new URL(request.url);
    return buildZipResponse({
      galleryId: searchParams.get('galleryId'),
      minRating: searchParams.get('minRating'),
      color: searchParams.get('color'),
      searchTerm: searchParams.get('searchTerm'),
    });
  });
}

export async function POST(request: Request) {
  return withApiHandler(request, async () => {
    await assertDownloadAllowed('zip', request);
    const body = await parseJsonObject(request);
    return buildZipResponse({
      galleryId: body.galleryId,
      minRating: body.minRating,
      color: body.color,
      searchTerm: body.searchTerm,
    });
  });
}
