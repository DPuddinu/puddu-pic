import { Readable } from 'node:stream';
import { ZipArchive } from 'archiver';
import { getR2BucketAccess } from '@/data/r2-buckets';
import { getR2ObjectStream } from '@/data/r2';

export type ZipEntry = { r2Key: string; bucketId: string | null; filename: string };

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

export async function fillArchive(
  archive: ZipArchive,
  entries: ZipEntry[],
  isAborted: () => boolean,
  onEntryDone?: (index: number) => void | Promise<void>,
) {
  const opening: Array<Promise<OpenedEntry>> = [];
  let nextIndex = 0;

  const openNext = () => {
    const entry = entries[nextIndex];
    if (!entry) return;
    nextIndex += 1;
    opening.push(
      getR2BucketAccess(entry.bucketId)
        .then((bucket) => getR2ObjectStream(bucket, entry.r2Key))
        .then(
          (stream) => ({ stream }),
          (error: unknown) => ({ error }),
        ),
    );
  };

  for (let i = 0; i < R2_LOOKAHEAD; i += 1) openNext();

  try {
    let completed = 0;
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
      completed += 1;
      if (onEntryDone) await onEntryDone(completed);
    }

    if (!isAborted()) {
      await archive.finalize();
    }
  } finally {
    await Promise.all(
      opening.map(async (pending) => {
        const opened = await pending;
        if ('stream' in opened) opened.stream.destroy();
      }),
    );
  }
}

export function galleryZipStream(entries: ZipEntry[]): ReadableStream<Uint8Array> {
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
