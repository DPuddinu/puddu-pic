import 'server-only';

import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  CopyObjectCommand,
  HeadObjectCommand,
  HeadBucketCommand,
  NotFound,
  ListObjectsV2Command,
  CreateMultipartUploadCommand,
  UploadPartCommand,
  CompleteMultipartUploadCommand,
  AbortMultipartUploadCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Readable } from 'node:stream';

export type R2BucketAccess = {
  id: string;
  bucketName: string;
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
};

const clients = new Map<string, S3Client>();

function clientCacheKey(bucket: R2BucketAccess) {
  return `${bucket.id}:${bucket.accountId}:${bucket.accessKeyId}`;
}

function getR2Client(bucket: R2BucketAccess) {
  const cacheKey = clientCacheKey(bucket);
  const cached = clients.get(cacheKey);
  if (cached) return cached;
  const client = new S3Client({
    region: 'auto',
    endpoint: `https://${bucket.accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: bucket.accessKeyId,
      secretAccessKey: bucket.secretAccessKey,
    },
  });
  clients.set(cacheKey, client);
  return client;
}

export function nextR2ObjectKey(filename: string) {
  return `${Date.now()}-${crypto.randomUUID()}-${filename}`;
}

export type R2CompletedPart = { ETag: string; PartNumber: number };

function isR2NotFound(error: unknown) {
  if (error instanceof NotFound) return true;
  if (typeof error !== 'object' || error === null) return false;
  if ('name' in error && (error.name === 'NotFound' || error.name === 'NoSuchKey')) {
    return true;
  }
  if (!('$metadata' in error) || typeof error.$metadata !== 'object' || error.$metadata === null) {
    return false;
  }
  return 'httpStatusCode' in error.$metadata && error.$metadata.httpStatusCode === 404;
}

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

export async function createR2MultipartUpload(
  bucket: R2BucketAccess,
  key: string,
  contentType: string,
) {
  const client = getR2Client(bucket);

  const result = await client.send(
    new CreateMultipartUploadCommand({
      Bucket: bucket.bucketName,
      Key: key,
      ContentType: contentType,
    }),
  );

  if (!result.UploadId) {
    throw new Error(`Failed to create multipart upload for ${key}`);
  }

  return { uploadId: result.UploadId, key };
}

export async function uploadR2Part(
  bucket: R2BucketAccess,
  args: {
    key: string;
    uploadId: string;
    partNumber: number;
    body: Buffer | Uint8Array;
  },
) {
  const client = getR2Client(bucket);

  const result = await client.send(
    new UploadPartCommand({
      Bucket: bucket.bucketName,
      Key: args.key,
      UploadId: args.uploadId,
      PartNumber: args.partNumber,
      Body: args.body,
    }),
  );

  if (!result.ETag) {
    throw new Error(`Missing ETag for part ${args.partNumber} of ${args.key}`);
  }

  return { ETag: result.ETag, PartNumber: args.partNumber } satisfies R2CompletedPart;
}

export async function completeR2MultipartUpload(
  bucket: R2BucketAccess,
  args: {
    key: string;
    uploadId: string;
    parts: R2CompletedPart[];
  },
) {
  const client = getR2Client(bucket);

  await client.send(
    new CompleteMultipartUploadCommand({
      Bucket: bucket.bucketName,
      Key: args.key,
      UploadId: args.uploadId,
      MultipartUpload: {
        Parts: [...args.parts].sort((a, b) => a.PartNumber - b.PartNumber),
      },
    }),
  );
}

export async function abortR2MultipartUpload(
  bucket: R2BucketAccess,
  args: { key: string; uploadId: string },
) {
  const client = getR2Client(bucket);

  await client.send(
    new AbortMultipartUploadCommand({
      Bucket: bucket.bucketName,
      Key: args.key,
      UploadId: args.uploadId,
    }),
  );
}

export async function getR2TotalSizeForKeys(bucket: R2BucketAccess, keys: string[]) {
  const uniqueKeys = [...new Set(keys)];
  if (uniqueKeys.length === 0) {
    return 0;
  }

  const client = getR2Client(bucket);

  const sizes = await Promise.all(
    uniqueKeys.map(async (key) => {
      try {
        const result = await client.send(
          new HeadObjectCommand({
            Bucket: bucket.bucketName,
            Key: key,
          }),
        );
        return result.ContentLength ?? 0;
      } catch {
        return 0;
      }
    }),
  );

  return sizes.reduce((total, size) => total + size, 0);
}

export async function getR2BucketSizeBytes(bucket: R2BucketAccess) {
  const client = getR2Client(bucket);

  let totalBytes = 0;
  let continuationToken: string | undefined;

  do {
    const result = await client.send(
      new ListObjectsV2Command({
        Bucket: bucket.bucketName,
        ContinuationToken: continuationToken,
      }),
    );

    for (const object of result.Contents ?? []) {
      totalBytes += object.Size ?? 0;
    }

    continuationToken = result.IsTruncated ? result.NextContinuationToken : undefined;
  } while (continuationToken);

  return totalBytes;
}
