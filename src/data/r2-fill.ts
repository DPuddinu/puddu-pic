export const STORAGE_LIMIT_BYTES = 10 * 1024 * 1024 * 1024;

export function pickFillBucket<T extends { id: string }>(
  buckets: readonly T[],
  usedBytesById: ReadonlyMap<string, number>,
  incomingBytes: number,
  limitBytes = STORAGE_LIMIT_BYTES,
): T | null {
  for (const bucket of buckets) {
    const usedBytes = usedBytesById.get(bucket.id) ?? 0;
    if (usedBytes + incomingBytes <= limitBytes) {
      return bucket;
    }
  }
  return null;
}

export type EnvR2Bucket = {
  label: string;
  bucketName: string;
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
};

export function readEnvR2Bucket(): EnvR2Bucket {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucketName = process.env.R2_BUCKET_NAME;
  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName) {
    throw new Error('R2 environment variables are not set');
  }
  return {
    label: bucketName,
    bucketName,
    accountId,
    accessKeyId,
    secretAccessKey,
  };
}
