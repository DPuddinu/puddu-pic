import 'server-only';

import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  CopyObjectCommand,
  HeadObjectCommand,
  NotFound,
  ListObjectsV2Command,
  CreateMultipartUploadCommand,
  UploadPartCommand,
  CompleteMultipartUploadCommand,
  AbortMultipartUploadCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Readable } from 'node:stream';

const getR2Client = () => {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;

  if (!accountId || !accessKeyId || !secretAccessKey) {
    throw new Error('R2 environment variables are not set');
  }

  return new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  });
};

function requireBucketName() {
  const bucketName = process.env.R2_BUCKET_NAME;
  if (!bucketName) throw new Error('R2_BUCKET_NAME is not set');
  return bucketName;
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

export async function r2ObjectExists(key: string) {
  return Boolean(await headR2Object(key));
}

export async function headR2Object(key: string) {
  const client = getR2Client();
  const bucketName = requireBucketName();
  try {
    const result = await client.send(
      new HeadObjectCommand({
        Bucket: bucketName,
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

export async function getR2UploadUrl(filename: string, contentType: string, contentLength: number) {
  const client = getR2Client();
  const bucketName = requireBucketName();

  const key = `${Date.now()}-${crypto.randomUUID()}-${filename}`;
  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: key,
    ContentType: contentType,
    ContentLength: contentLength,
  });

  const uploadUrl = await getSignedUrl(client, command, { expiresIn: 3600 });

  return { uploadUrl, key };
}

export async function getR2DownloadUrl(key: string, filename?: string) {
  const client = getR2Client();
  const bucketName = requireBucketName();

  const safeFilename = filename?.replace(/["\\]/g, '_');
  const command = new GetObjectCommand({
    Bucket: bucketName,
    Key: key,
    ResponseContentDisposition: safeFilename
      ? `attachment; filename="${safeFilename}"`
      : 'attachment',
  });

  return await getSignedUrl(client, command, { expiresIn: 3600 });
}

export async function getR2Object(key: string) {
  const client = getR2Client();
  const bucketName = requireBucketName();

  const result = await client.send(
    new GetObjectCommand({
      Bucket: bucketName,
      Key: key,
    }),
  );

  if (!result.Body) {
    throw new Error(`R2 object not found: ${key}`);
  }

  return result.Body;
}

export async function getR2ObjectStream(key: string): Promise<Readable> {
  const body = await getR2Object(key);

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

export async function getR2ObjectPayload(key: string): Promise<R2ObjectPayload | null> {
  const client = getR2Client();
  const bucketName = requireBucketName();
  try {
    const result = await client.send(
      new GetObjectCommand({
        Bucket: bucketName,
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
  key: string,
  body: Buffer | Uint8Array | ArrayBuffer,
  contentType: string,
) {
  const client = getR2Client();
  const bucketName = requireBucketName();

  await client.send(
    new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      Body: body instanceof ArrayBuffer ? new Uint8Array(body) : body,
      ContentType: contentType,
    }),
  );
}

export async function copyR2Object(sourceKey: string, destKey: string) {
  const client = getR2Client();
  const bucketName = requireBucketName();
  const encodedKey = sourceKey
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/');

  await client.send(
    new CopyObjectCommand({
      Bucket: bucketName,
      CopySource: `${bucketName}/${encodedKey}`,
      Key: destKey,
      MetadataDirective: 'COPY',
    }),
  );
}

export async function deleteR2Object(key: string) {
  const client = getR2Client();
  const bucketName = requireBucketName();

  const command = new DeleteObjectCommand({
    Bucket: bucketName,
    Key: key,
  });

  await client.send(command);
}

export async function createR2MultipartUpload(key: string, contentType: string) {
  const client = getR2Client();
  const bucketName = requireBucketName();

  const result = await client.send(
    new CreateMultipartUploadCommand({
      Bucket: bucketName,
      Key: key,
      ContentType: contentType,
    }),
  );

  if (!result.UploadId) {
    throw new Error(`Failed to create multipart upload for ${key}`);
  }

  return { uploadId: result.UploadId, key };
}

export async function uploadR2Part(args: {
  key: string;
  uploadId: string;
  partNumber: number;
  body: Buffer | Uint8Array;
}) {
  const client = getR2Client();
  const bucketName = requireBucketName();

  const result = await client.send(
    new UploadPartCommand({
      Bucket: bucketName,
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

export async function completeR2MultipartUpload(args: {
  key: string;
  uploadId: string;
  parts: R2CompletedPart[];
}) {
  const client = getR2Client();
  const bucketName = requireBucketName();

  await client.send(
    new CompleteMultipartUploadCommand({
      Bucket: bucketName,
      Key: args.key,
      UploadId: args.uploadId,
      MultipartUpload: {
        Parts: [...args.parts].sort((a, b) => a.PartNumber - b.PartNumber),
      },
    }),
  );
}

export async function abortR2MultipartUpload(args: { key: string; uploadId: string }) {
  const client = getR2Client();
  const bucketName = requireBucketName();

  await client.send(
    new AbortMultipartUploadCommand({
      Bucket: bucketName,
      Key: args.key,
      UploadId: args.uploadId,
    }),
  );
}

export async function getR2TotalSizeForKeys(keys: string[]) {
  const uniqueKeys = [...new Set(keys)];
  if (uniqueKeys.length === 0) {
    return 0;
  }

  const client = getR2Client();
  const bucketName = requireBucketName();

  const sizes = await Promise.all(
    uniqueKeys.map(async (key) => {
      try {
        const result = await client.send(
          new HeadObjectCommand({
            Bucket: bucketName,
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

export async function getR2BucketSizeBytes() {
  const client = getR2Client();
  const bucketName = requireBucketName();

  let totalBytes = 0;
  let continuationToken: string | undefined;

  do {
    const result = await client.send(
      new ListObjectsV2Command({
        Bucket: bucketName,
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
