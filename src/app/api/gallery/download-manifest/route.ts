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
import { getR2DownloadUrl } from '@/data/r2';
import { CLIENT_ZIP_MAX_PHOTOS } from '@/features/gallery/lib/download-constants';

/*
 * Client ZIP fetches photos directly from R2 using these signed URLs.
 * The R2 bucket MUST allow CORS GET from the app origin, for example:
 *
 * [
 *   {
 *     "AllowedOrigins": [
 *       "https://puddu-pic.vercel.app",
 *       "http://localhost:3000"
 *     ],
 *     "AllowedMethods": ["GET", "HEAD"],
 *     "AllowedHeaders": ["*"],
 *     "ExposeHeaders": ["Content-Length", "Content-Type", "Content-Disposition"],
 *     "MaxAgeSeconds": 3600
 *   }
 * ]
 *
 * Apply via Cloudflare dashboard → R2 → bucket → Settings → CORS Policy.
 * Without this, browser fetches to *.r2.cloudflarestorage.com will fail.
 */

export const maxDuration = 60;

export async function POST(request: Request) {
  await verifySession();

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

  const parsed = parseGalleryDownloadFilters(body);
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

  if (photos.length > CLIENT_ZIP_MAX_PHOTOS) {
    return NextResponse.json(
      { error: 'Too many photos for client ZIP; use background download job' },
      { status: 400 },
    );
  }

  const zipName = `${sanitizeZipBasename(gallery.name)}.zip`;
  const usedFilenames = new Map<string, number>();

  const files = await Promise.all(
    photos.map(async (photo) => {
      const filename = uniqueDownloadFilename(
        photoDownloadFilename(photo.filename, photo.r2Key),
        usedFilenames,
      );
      const url = await getR2DownloadUrl(photo.r2Key, filename);
      return { filename, url };
    }),
  );

  return NextResponse.json({ zipName, files });
}
