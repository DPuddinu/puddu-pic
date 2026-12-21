'use server';

import { updateTag } from 'next/cache';
import { addR2Bucket, listAdminR2Buckets } from '@/data/r2-buckets';

export async function listR2BucketsAction() {
  return listAdminR2Buckets();
}

export async function addR2BucketAction(input: {
  label: string;
  bucketName: string;
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
}) {
  const bucket = await addR2Bucket(input);
  updateTag('photos');
  updateTag('galleries');
  return bucket;
}
