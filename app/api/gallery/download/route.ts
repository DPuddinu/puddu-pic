import { NextResponse } from 'next/server';
import { ZipArchive } from 'archiver';
import { getAuth } from '@/lib/auth';
import { getR2Object } from '@/lib/r2';
import {
  getGalleryDownloadMeta,
  listGalleryDownloadPhotos,
  photoDownloadFilename,
  sanitizeZipBasename,
  uniqueDownloadFilename,
} from '@/lib/gallery-download';

function archiverToWebStream(
  fill: (archive: ZipArchive) => Promise<void>
): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      const archive = new ZipArchive({ store: true });

      archive.on('data', (chunk: Buffer) => {
        controller.enqueue(new Uint8Array(chunk));
      });
      archive.on('end', () => controller.close());
      archive.on('error', (error: Error) => controller.error(error));

      void fill(archive).catch((error: unknown) => controller.error(error));
    },
  });
}

type DownloadBody = {
  galleryId?: unknown;
  minRating?: unknown;
  color?: unknown;
  searchTerm?: unknown;
};

export async function POST(request: Request) {
  await getAuth();

  let body: DownloadBody;
  try {
    const raw: unknown = await request.json();
    if (typeof raw !== 'object' || raw === null) {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }
    body = raw;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const galleryId = typeof body.galleryId === 'string' ? body.galleryId.trim() : '';
  if (!galleryId) {
    return NextResponse.json({ error: 'galleryId is required' }, { status: 400 });
  }

  const minRatingParam =
    typeof body.minRating === 'number'
      ? body.minRating
      : typeof body.minRating === 'string'
        ? Number(body.minRating)
        : undefined;
  const minRating = minRatingParam !== undefined && Number.isFinite(minRatingParam) ? minRatingParam : undefined;
  const color = typeof body.color === 'string' ? body.color : undefined;
  const searchTerm = typeof body.searchTerm === 'string' ? body.searchTerm : undefined;

  if (body.minRating !== undefined && body.minRating !== null && (minRating === undefined || minRating <= 0)) {
    return NextResponse.json({ error: 'Invalid minRating' }, { status: 400 });
  }

  const gallery = await getGalleryDownloadMeta(galleryId);
  if (!gallery) {
    return NextResponse.json({ error: 'Gallery not found' }, { status: 404 });
  }

  const photos = await listGalleryDownloadPhotos({
    galleryId,
    minRating,
    color,
    searchTerm,
  });

  if (photos.length === 0) {
    return NextResponse.json({ error: 'No photos to download' }, { status: 404 });
  }

  const zipName = `${sanitizeZipBasename(gallery.name)}.zip`;
  const usedFilenames = new Map<string, number>();

  const entries = photos.map((photo) => ({
    r2Key: photo.r2Key,
    filename: uniqueDownloadFilename(
      photoDownloadFilename(photo.filename, photo.r2Key),
      usedFilenames
    ),
  }));

  const stream = archiverToWebStream(async (archive) => {
    const files = await Promise.all(
      entries.map(async (entry) => {
        const objectBody = await getR2Object(entry.r2Key);
        const bytes = await objectBody.transformToByteArray();
        return { filename: entry.filename, bytes };
      })
    );

    for (const file of files) {
      archive.append(Buffer.from(file.bytes), { name: file.filename });
    }

    await archive.finalize();
  });

  return new NextResponse(stream, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${zipName}"`,
      'Cache-Control': 'no-store',
    },
  });
}
