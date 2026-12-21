import 'server-only';

import type { Readable } from 'node:stream';
import {
  abortR2MultipartUpload,
  completeR2MultipartUpload,
  createR2MultipartUpload,
  uploadR2Part,
  type R2BucketAccess,
  type R2CompletedPart,
} from '@/data/r2';
import { MULTIPART_PART_SIZE_BYTES } from '@/features/gallery/lib/download-constants';

export async function pipeReadableToR2Multipart(args: {
  bucket: R2BucketAccess;
  key: string;
  contentType: string;
  source: Readable;
}) {
  const { uploadId, key } = await createR2MultipartUpload(args.bucket, args.key, args.contentType);
  const parts: R2CompletedPart[] = [];
  let partNumber = 1;
  const chunks: Buffer[] = [];
  let bufferedBytes = 0;

  const takeBuffer = (size: number) => {
    const out = Buffer.allocUnsafe(size);
    let offset = 0;
    while (offset < size) {
      const head = chunks[0];
      if (!head) break;
      const needed = size - offset;
      if (head.length <= needed) {
        head.copy(out, offset);
        offset += head.length;
        chunks.shift();
      } else {
        head.copy(out, offset, 0, needed);
        chunks[0] = head.subarray(needed);
        offset += needed;
      }
    }
    bufferedBytes -= size;
    return out;
  };

  const flush = async (force: boolean) => {
    while (bufferedBytes >= MULTIPART_PART_SIZE_BYTES || (force && bufferedBytes > 0)) {
      const size =
        force && bufferedBytes < MULTIPART_PART_SIZE_BYTES
          ? bufferedBytes
          : Math.min(MULTIPART_PART_SIZE_BYTES, bufferedBytes);
      const body = takeBuffer(size);
      const part = await uploadR2Part(args.bucket, {
        key,
        uploadId,
        partNumber,
        body,
      });
      parts.push(part);
      partNumber += 1;
    }
  };

  try {
    for await (const chunk of args.source) {
      const piece = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      chunks.push(piece);
      bufferedBytes += piece.length;
      await flush(false);
    }
    await flush(true);

    if (parts.length === 0) {
      const part = await uploadR2Part(args.bucket, {
        key,
        uploadId,
        partNumber: 1,
        body: Buffer.alloc(0),
      });
      parts.push(part);
    }

    await completeR2MultipartUpload(args.bucket, { key, uploadId, parts });
    return { key };
  } catch (error) {
    try {
      await abortR2MultipartUpload(args.bucket, { key, uploadId });
    } catch {
      // keep original error
    }
    throw error;
  }
}
