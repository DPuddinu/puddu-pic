import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Readable } from "node:stream";

const getR2Client = () => {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;

  if (!accountId || !accessKeyId || !secretAccessKey) {
    throw new Error("R2 environment variables are not set");
  }

  return new S3Client({
    region: "auto",
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  });
};

export async function getR2UploadUrl(filename: string, contentType: string) {
  const client = getR2Client();
  const bucketName = process.env.R2_BUCKET_NAME;
  
  if (!bucketName) throw new Error("R2_BUCKET_NAME is not set");

  const key = `${Date.now()}-${filename}`;
  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: key,
    ContentType: contentType,
  });

  const uploadUrl = await getSignedUrl(client, command, { expiresIn: 3600 });
  
  return { uploadUrl, key };
}

export async function getR2DownloadUrl(key: string, filename?: string) {
  const client = getR2Client();
  const bucketName = process.env.R2_BUCKET_NAME;
  
  if (!bucketName) throw new Error("R2_BUCKET_NAME is not set");

  const safeFilename = filename?.replace(/["\\]/g, "_");
  const command = new GetObjectCommand({
    Bucket: bucketName,
    Key: key,
    ResponseContentDisposition: safeFilename
      ? `attachment; filename="${safeFilename}"`
      : "attachment",
  });

  return await getSignedUrl(client, command, { expiresIn: 3600 });
}

export async function getR2Object(key: string) {
  const client = getR2Client();
  const bucketName = process.env.R2_BUCKET_NAME;

  if (!bucketName) throw new Error("R2_BUCKET_NAME is not set");

  const result = await client.send(
    new GetObjectCommand({
      Bucket: bucketName,
      Key: key,
    })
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
      body.transformToWebStream() as import('node:stream/web').ReadableStream
    );
  }

  throw new Error(`R2 object body is not a readable stream: ${key}`);
}

export async function putR2Object(key: string, body: Buffer | Uint8Array | ArrayBuffer, contentType: string) {
  const client = getR2Client();
  const bucketName = process.env.R2_BUCKET_NAME;
  if (!bucketName) throw new Error("R2_BUCKET_NAME is not set");

  await client.send(
    new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      Body: body instanceof ArrayBuffer ? new Uint8Array(body) : body,
      ContentType: contentType,
    })
  );
}

export async function deleteR2Object(key: string) {
  const client = getR2Client();
  const bucketName = process.env.R2_BUCKET_NAME;
  if (!bucketName) throw new Error("R2_BUCKET_NAME is not set");

  const command = new DeleteObjectCommand({
    Bucket: bucketName,
    Key: key,
  });

  await client.send(command);
}

export async function getR2BucketSizeBytes() {
  const client = getR2Client();
  const bucketName = process.env.R2_BUCKET_NAME;
  if (!bucketName) throw new Error("R2_BUCKET_NAME is not set");

  let totalBytes = 0;
  let continuationToken: string | undefined;

  do {
    const result = await client.send(
      new ListObjectsV2Command({
        Bucket: bucketName,
        ContinuationToken: continuationToken,
      })
    );

    for (const object of result.Contents ?? []) {
      totalBytes += object.Size ?? 0;
    }

    continuationToken = result.IsTruncated ? result.NextContinuationToken : undefined;
  } while (continuationToken);

  return totalBytes;
}
