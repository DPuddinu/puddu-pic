import { NextResponse } from 'next/server';
import { Readable } from 'node:stream';
import { ZipArchive } from 'archiver';
import { getAuth } from '@/lib/auth';
import { getR2ObjectStream } from '@/lib/r2';
import {
  getGalleryDownloadMeta,
  listGalleryDownloadPhotos,
  photoDownloadFilename,
  sanitizeZipBasename,
  uniqueDownloadFilename,
} from '@/lib/gallery-download';
import { parseOptionalNumber } from '@/lib/utils';

type ZipEntry = { r2Key: string; filename: string };

const R2_LOOKAHEAD = 3;

function appendEntry(archive: ZipArchive, source: Readable, name: string) {
  return new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      archive.removeListener('entry', onEntry);
      archive.removeListener('error', onError);
      archive.removeListener('close', onClose);
    };
    const onEntry = () => {
      cleanup();
      resolve();
    };
    const onError = (error: Error) => {
      cleanup();
      reject(error);
    };
    const onClose = () => {
      cleanup();
      reject(new Error(`Archive closed before "${name}" was written`));
    };

    archive.once('entry', onEntry);
    archive.once('error', onError);
    archive.once('close', onClose);
    archive.append(source, { name });
  });
}

type OpenedEntry = { stream: Readable } | { error: unknown };

async function fillArchive(
  archive: ZipArchive,
  entries: ZipEntry[],
  isAborted: () => boolean
) {
  const opening: Array<Promise<OpenedEntry>> = [];
  let nextIndex = 0;

  const openNext = () => {
    const entry = entries[nextIndex];
    if (!entry) return;
    nextIndex += 1;
    opening.push(
      getR2ObjectStream(entry.r2Key).then(
        (stream) => ({ stream }),
        (error: unknown) => ({ error })
      )
    );
  };

  for (let i = 0; i < R2_LOOKAHEAD; i += 1) openNext();

  try {
    for (const entry of entries) {
      if (isAborted()) return;

      const pending = opening.shift();
      if (!pending) break;

      const opened = await pending;
      openNext();

      if ('error' in opened) throw opened.error;
      if (isAborted()) {
        opened.stream.destroy();
        return;
      }

      await appendEntry(archive, opened.stream, entry.filename);
    }

    if (!isAborted()) {
      await archive.finalize();
    }
  } finally {
    await Promise.all(
      opening.map(async (pending) => {
        const opened = await pending;
        if ('stream' in opened) opened.stream.destroy();
      })
    );
  }
}

function galleryZipStream(entries: ZipEntry[]): ReadableStream<Uint8Array> {
  const archive = new ZipArchive({ store: true });
  let aborted = false;

  archive.once('close', () => {
    aborted = true;
  });

  void fillArchive(archive, entries, () => aborted).catch((error: unknown) => {
    aborted = true;
    if (!archive.destroyed) {
      archive.destroy(error instanceof Error ? error : new Error(String(error)));
    }
  });

  return Readable.toWeb(archive) as ReadableStream<Uint8Array>;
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

  const minRatingParam = parseOptionalNumber(body.minRating);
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

  return new NextResponse(galleryZipStream(entries), {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${zipName}"`,
      'Cache-Control': 'no-store',
    },
  });
}
