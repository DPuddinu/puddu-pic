import { action } from "./_generated/server";
import { v } from "convex/values";
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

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

export const getUploadUrl = action({
  args: { 
    filename: v.string(),
    contentType: v.string(),
  },
  handler: async (_, args) => {
    const client = getR2Client();
    const bucketName = process.env.R2_BUCKET_NAME;
    
    if (!bucketName) throw new Error("R2_BUCKET_NAME is not set");

    const key = `${Date.now()}-${args.filename}`;
    const command = new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      ContentType: args.contentType,
    });

    const uploadUrl = await getSignedUrl(client, command, { expiresIn: 3600 });
    
    return { uploadUrl, key };
  },
});

export const getDownloadUrl = action({
  args: { key: v.string() },
  handler: async (_, args) => {
    const client = getR2Client();
    const bucketName = process.env.R2_BUCKET_NAME;
    
    if (!bucketName) throw new Error("R2_BUCKET_NAME is not set");

    const command = new GetObjectCommand({
      Bucket: bucketName,
      Key: args.key,
    });

    return await getSignedUrl(client, command, { expiresIn: 3600 });
  },
});

export const deleteObject = action({
  args: { key: v.string() },
  handler: async (_, args) => {
    const client = getR2Client();
    const bucketName = process.env.R2_BUCKET_NAME;
    if (!bucketName) throw new Error("R2_BUCKET_NAME is not set");

    const command = new DeleteObjectCommand({
      Bucket: bucketName,
      Key: args.key,
    });

    await client.send(command);
  },
});
