import 'server-only';

import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Readable } from 'node:stream';
import { getR2Client, isR2NotFound, nextR2ObjectKey, type R2BucketAccess } from '@/data/r2-client';

export { nextR2ObjectKey, type R2BucketAccess } from '@/data/r2-client';
export {
  abortR2MultipartUpload,
  completeR2MultipartUpload,
  createR2MultipartUpload,
  getR2BucketSizeBytes,
  getR2TotalSizeForKeys,
  uploadR2Part,
  type R2CompletedPart,
} from '@/data/r2-multipart';

export async function verifyR2BucketAccess(bucket: R2BucketAccess) {
  const client = getR2Client(bucket);
  await client.send(
    new HeadBucketCommand({
      Bucket: bucket.bucketName,
    }),
  );
}

export async function r2ObjectExists(bucket: R2BucketAccess, key: string) {
  return Boolean(await headR2Object(bucket, key));
}

export async function headR2Object(bucket: R2BucketAccess, key: string) {
  const client = getR2Client(bucket);
  try {
    const result = await client.send(
      new HeadObjectCommand({
        Bucket: bucket.bucketName,
        Key: key,
      }),
    );
    return {
      contentLength: result.ContentLength ?? 0,
      contentType: result.ContentType ?? '',
    };
  } catch (error) {
    if (isR2NotFound(error)) return null;
    throw error;
  }
}

export async function getR2UploadUrl(
  bucket: R2BucketAccess,
  filename: string,
  contentType: string,
  contentLength: number,
) {
  const client = getR2Client(bucket);
  const key = nextR2ObjectKey(filename);
  const command = new PutObjectCommand({
    Bucket: bucket.bucketName,
    Key: key,
    ContentType: contentType,
    ContentLength: contentLength,
  });

  const uploadUrl = await getSignedUrl(client, command, { expiresIn: 3600 });

  return { uploadUrl, key, bucketId: bucket.id };
}

export async function getR2DownloadUrl(bucket: R2BucketAccess, key: string, filename?: string) {
  const client = getR2Client(bucket);
  const safeFilename = filename?.replace(/["\\]/g, '_');
  const command = new GetObjectCommand({
    Bucket: bucket.bucketName,
    Key: key,
    ResponseContentDisposition: safeFilename
      ? `attachment; filename="${safeFilename}"`
      : 'attachment',
  });

  return await getSignedUrl(client, command, { expiresIn: 3600 });
}

export async function getR2Object(bucket: R2BucketAccess, key: string) {
  const client = getR2Client(bucket);
  const result = await client.send(
    new GetObjectCommand({
      Bucket: bucket.bucketName,
      Key: key,
    }),
  );

  if (!result.Body) {
    throw new Error(`R2 object not found: ${key}`);
  }

  return result.Body;
}

export async function getR2ObjectStream(bucket: R2BucketAccess, key: string): Promise<Readable> {
  const body = await getR2Object(bucket, key);

  if (body instanceof Readable) {
    return body;
  }

  if (typeof body.transformToWebStream === 'function') {
    return Readable.fromWeb(
      body.transformToWebStream() as import('node:stream/web').ReadableStream,
    );
  }

  throw new Error(`R2 object body is not a readable stream: ${key}`);
}

export type R2ObjectPayload = {
  body: ReadableStream;
  contentType: string;
  contentLength: number | undefined;
};

function r2BodyToWebStream(body: unknown, key: string): ReadableStream {
  if (body instanceof Readable) {
    return Readable.toWeb(body) as ReadableStream;
  }
  if (
    typeof body === 'object' &&
    body !== null &&
    'transformToWebStream' in body &&
    typeof body.transformToWebStream === 'function'
  ) {
    return body.transformToWebStream() as ReadableStream;
  }
  throw new Error(`R2 object body is not a readable stream: ${key}`);
}

export async function getR2ObjectPayload(
  bucket: R2BucketAccess,
  key: string,
): Promise<R2ObjectPayload | null> {
  const client = getR2Client(bucket);
  try {
    const result = await client.send(
      new GetObjectCommand({
        Bucket: bucket.bucketName,
        Key: key,
      }),
    );
    if (!result.Body) return null;
    return {
      body: r2BodyToWebStream(result.Body, key),
      contentType: result.ContentType ?? '',
      contentLength: result.ContentLength,
    };
  } catch (error) {
    if (isR2NotFound(error)) return null;
    throw error;
  }
}

export async function putR2Object(
  bucket: R2BucketAccess,
  key: string,
  body: Buffer | Uint8Array | ArrayBuffer,
  contentType: string,
) {
  const client = getR2Client(bucket);

  await client.send(
    new PutObjectCommand({
      Bucket: bucket.bucketName,
      Key: key,
      Body: body instanceof ArrayBuffer ? new Uint8Array(body) : body,
      ContentType: contentType,
    }),
  );
}

async function readObjectBytes(bucket: R2BucketAccess, key: string) {
  const body = await getR2Object(bucket, key);
  if (typeof body.transformToByteArray === 'function') {
    return Buffer.from(await body.transformToByteArray());
  }
  if (body instanceof Readable) {
    const chunks: Buffer[] = [];
    for await (const chunk of body) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  }
  throw new Error(`R2 object body is not readable: ${key}`);
}

export async function copyR2Object(
  sourceBucket: R2BucketAccess,
  sourceKey: string,
  destBucket: R2BucketAccess,
  destKey: string,
) {
  if (sourceBucket.id === destBucket.id) {
    const client = getR2Client(sourceBucket);
    const encodedKey = sourceKey
      .split('/')
      .map((part) => encodeURIComponent(part))
      .join('/');

    await client.send(
      new CopyObjectCommand({
        Bucket: destBucket.bucketName,
        CopySource: `${sourceBucket.bucketName}/${encodedKey}`,
        Key: destKey,
        MetadataDirective: 'COPY',
      }),
    );
    return;
  }

  const head = await headR2Object(sourceBucket, sourceKey);
  if (!head) {
    throw new Error(`R2 object not found: ${sourceKey}`);
  }
  const bytes = await readObjectBytes(sourceBucket, sourceKey);
  await putR2Object(destBucket, destKey, bytes, head.contentType || 'application/octet-stream');
}

export async function deleteR2Object(bucket: R2BucketAccess, key: string) {
  const client = getR2Client(bucket);

  const command = new DeleteObjectCommand({
    Bucket: bucket.bucketName,
    Key: key,
  });

  await client.send(command);
}
