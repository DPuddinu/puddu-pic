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

export async function GET(request: Request) {
  await getAuth();

  const { searchParams } = new URL(request.url);
  const galleryId = searchParams.get('galleryId')?.trim();
  if (!galleryId) {
    return NextResponse.json({ error: 'galleryId is required' }, { status: 400 });
  }

  const minRatingParam = searchParams.get('minRating');
  const minRating = minRatingParam ? Number(minRatingParam) : undefined;
  const color = searchParams.get('color') ?? undefined;
  const searchTerm = searchParams.get('searchTerm') ?? undefined;

  if (minRatingParam && (!Number.isFinite(minRating) || (minRating ?? 0) <= 0)) {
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

  const stream = archiverToWebStream(async (archive) => {
    for (const photo of photos) {
      const objectBody = await getR2Object(photo.r2Key);
      const bytes = await objectBody.transformToByteArray();
      const filename = uniqueDownloadFilename(
        photoDownloadFilename(photo.filename, photo.r2Key),
        usedFilenames
      );
      archive.append(Buffer.from(bytes), { name: filename });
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
