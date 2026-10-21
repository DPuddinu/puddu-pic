import { NextResponse } from 'next/server';
import { verifySession } from '@/data/session';
import { parseGalleryDownloadFilters } from '@/features/gallery/lib/gallery-download-params';
import {
  getGalleryDownloadMeta,
  listGalleryDownloadPhotos,
  photoDownloadFilename,
  sanitizeZipBasename,
  uniqueDownloadFilename,
} from '@/data/downloads';
import { galleryZipStream } from '@/features/gallery/lib/gallery-zip-stream';

export const maxDuration = 300;

async function buildZipResponse(input: {
  galleryId?: unknown;
  minRating?: unknown;
  color?: unknown;
  searchTerm?: unknown;
}) {
  await verifySession();

  const parsed = parseGalleryDownloadFilters(input);
  if ('error' in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  const { filters } = parsed;
  const gallery = await getGalleryDownloadMeta(filters.galleryId);
  if (!gallery) {
    return NextResponse.json({ error: 'Gallery not found' }, { status: 404 });
  }

  const photos = await listGalleryDownloadPhotos(filters);
  if (photos.length === 0) {
    return NextResponse.json({ error: 'No photos to download' }, { status: 404 });
  }

  const zipName = `${sanitizeZipBasename(gallery.name)}.zip`;
  const usedFilenames = new Map<string, number>();
  const entries = photos.map((photo) => ({
    r2Key: photo.r2Key,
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
  const { searchParams } = new URL(request.url);
  return buildZipResponse({
    galleryId: searchParams.get('galleryId'),
    minRating: searchParams.get('minRating'),
    color: searchParams.get('color'),
    searchTerm: searchParams.get('searchTerm'),
  });
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    const raw: unknown = await request.json();
    if (typeof raw !== 'object' || raw === null) {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }
    body = raw as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  return buildZipResponse({
    galleryId: body.galleryId,
    minRating: body.minRating,
    color: body.color,
    searchTerm: body.searchTerm,
  });
}
