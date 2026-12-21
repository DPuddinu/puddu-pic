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
import { getR2BucketAccess } from '@/data/r2-buckets';
import { getR2DownloadUrl } from '@/data/r2';
import { CLIENT_ZIP_MAX_PHOTOS } from '@/features/gallery/lib/download-constants';
import { assertDownloadAllowed } from '@/data/download-limit';

export const maxDuration = 60;

export async function POST(request: Request) {
  return withApiHandler(request, async () => {
    await assertDownloadAllowed('manifest', request);
    const body = await parseJsonObject(request);
    const parsed = parseGalleryDownloadFilters(body);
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
        const bucket = await getR2BucketAccess(photo.bucketId);
        const url = await getR2DownloadUrl(bucket, photo.r2Key, filename);
        return { filename, url };
      }),
    );

    return NextResponse.json({ zipName, files }, { headers: { 'Cache-Control': 'no-store' } });
  });
}
