import 'server-only';

import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  UploadPartCommand,
} from '@aws-sdk/client-s3';
import { getR2Client, type R2BucketAccess } from '@/data/r2-client';

export type R2CompletedPart = { ETag: string; PartNumber: number };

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
