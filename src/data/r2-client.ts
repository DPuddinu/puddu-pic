import 'server-only';

import { NotFound, S3Client } from '@aws-sdk/client-s3';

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

export function getR2Client(bucket: R2BucketAccess) {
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

export function isR2NotFound(error: unknown) {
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
