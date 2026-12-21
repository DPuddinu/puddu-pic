import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { createClient } from '@libsql/client';
import { and, eq, isNotNull, isNull } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/libsql';
import sharp from 'sharp';
import { claimedStorageKeys, photos } from '../src/db/schema';
import {
  assertStorageKey,
  filenameFromStorageKey,
  sanitizeUploadFilename,
} from '../src/data/upload-validation';

const PREVIEW_MAX_EDGE = 2560;
const PREVIEW_JPEG_QUALITY = 85;
const MAX_UPLOAD_BYTES = 200 * 1024 * 1024;

function requireEnv(name: string, fallbackName?: string) {
  const value = process.env[name] || (fallbackName ? process.env[fallbackName] : undefined);
  if (!value) {
    throw new Error(`${name} is not set`);
  }
  return value;
}

function previewFilename(filename: string) {
  const safeFilename = sanitizeUploadFilename(filename);
  const dot = safeFilename.lastIndexOf('.');
  const stem = dot > 0 ? safeFilename.slice(0, dot) : safeFilename;
  return sanitizeUploadFilename(`${stem || 'preview'}_preview.jpg`);
}

function getR2Client() {
  return new S3Client({
    region: 'auto',
    endpoint: `https://${requireEnv('R2_ACCOUNT_ID')}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: requireEnv('R2_ACCESS_KEY_ID'),
      secretAccessKey: requireEnv('R2_SECRET_ACCESS_KEY'),
    },
  });
}

async function readR2ObjectBytes(client: S3Client, bucketName: string, key: string) {
  const result = await client.send(
    new GetObjectCommand({
      Bucket: bucketName,
      Key: key,
    }),
  );
  if (!result.Body || typeof result.Body.transformToByteArray !== 'function') {
    throw new Error(`R2 object body is not readable: ${key}`);
  }
  return Buffer.from(await result.Body.transformToByteArray());
}

async function encodeJpegPreview(input: Buffer) {
  return sharp(input, { failOn: 'none' })
    .rotate()
    .resize({
      width: PREVIEW_MAX_EDGE,
      height: PREVIEW_MAX_EDGE,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .jpeg({ quality: PREVIEW_JPEG_QUALITY })
    .toBuffer();
}

async function main() {
  const dbUrl = requireEnv('TURSO_CONNECTION_URL', 'tursodburl');
  const db = drizzle(
    createClient({
      url: dbUrl,
      authToken: process.env.TURSO_AUTH_TOKEN || process.env.turso_key,
    }),
  );
  const bucketName = requireEnv('R2_BUCKET_NAME');
  const r2 = getR2Client();

  const missing = await db
    .select({
      id: photos.id,
      r2Key: photos.r2Key,
      filename: photos.filename,
    })
    .from(photos)
    .where(and(isNull(photos.previewR2Key), isNotNull(photos.r2Key)));

  let created = 0;
  let skipped = 0;
  let failed = 0;

  for (const photo of missing) {
    const originalKey = photo.r2Key;
    if (!originalKey) {
      skipped += 1;
      continue;
    }

    try {
      assertStorageKey(originalKey);
      const head = await r2.send(
        new HeadObjectCommand({
          Bucket: bucketName,
          Key: originalKey,
        }),
      );
      const contentLength = head.ContentLength ?? 0;
      if (contentLength < 1 || contentLength > MAX_UPLOAD_BYTES) {
        failed += 1;
        console.error(`Skipped ${photo.id}: invalid original size`);
        continue;
      }

      const originalBytes = await readR2ObjectBytes(r2, bucketName, originalKey);
      const previewBytes = await encodeJpegPreview(originalBytes);
      if (previewBytes.length < 1 || previewBytes.length > MAX_UPLOAD_BYTES) {
        failed += 1;
        console.error(`Skipped ${photo.id}: invalid preview size`);
        continue;
      }

      const sourceName = photo.filename
        ? sanitizeUploadFilename(photo.filename)
        : sanitizeUploadFilename(filenameFromStorageKey(originalKey));
      const previewKey = `${Date.now()}-${crypto.randomUUID()}-${previewFilename(sourceName)}`;
      assertStorageKey(previewKey);

      await r2.send(
        new PutObjectCommand({
          Bucket: bucketName,
          Key: previewKey,
          Body: previewBytes,
          ContentType: 'image/jpeg',
        }),
      );

      const updated = await db.transaction(async (tx) => {
        const current = await tx
          .select({ previewR2Key: photos.previewR2Key })
          .from(photos)
          .where(eq(photos.id, photo.id))
          .then((rows) => rows[0]);
        if (!current || current.previewR2Key) {
          return false;
        }
        await tx.update(photos).set({ previewR2Key: previewKey }).where(eq(photos.id, photo.id));
        await tx.insert(claimedStorageKeys).values({ key: previewKey, photoId: photo.id });
        return true;
      });

      if (updated) {
        created += 1;
      } else {
        skipped += 1;
      }
    } catch (error) {
      failed += 1;
      console.error(`Failed to backfill preview for ${photo.id}:`, error);
    }
  }

  console.log(
    `Preview backfill finished: created=${created} skipped=${skipped} failed=${failed} scanned=${missing.length}`,
  );
  if (failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
