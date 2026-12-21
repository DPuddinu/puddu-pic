import {
  sqliteTable,
  text,
  integer,
  real,
  uniqueIndex,
  index,
  type AnySQLiteColumn,
} from 'drizzle-orm/sqlite-core';
import { createId } from '@paralleldrive/cuid2';

export const r2Buckets = sqliteTable('r2_buckets', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => createId()),
  label: text('label').notNull(),
  bucketName: text('bucket_name').notNull(),
  accountId: text('account_id').notNull(),
  accessKeyId: text('access_key_id').notNull(),
  secretCiphertext: text('secret_ciphertext').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const galleries = sqliteTable('galleries', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => createId()),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  createdAt: integer('created_at', { mode: 'timestamp' })
    .notNull()
    .$defaultFn(() => new Date()),
  status: text('status').notNull().default('proof'),
  mode: text('mode').notNull(),
  easyToken: text('easy_token').unique(),
  viewerToken: text('viewer_token').unique(),
  reviewerToken: text('reviewer_token').unique(),
  deliveryToken: text('delivery_token').unique(),
  reviewerPasswordHash: text('reviewer_password_hash'),
  reviewerUnlockVersion: integer('reviewer_unlock_version').notNull().default(1),
  downloadsEnabled: integer('downloads_enabled').notNull().default(0),
  watermarkEnabled: integer('watermark_enabled').notNull().default(0),
  watermarkText: text('watermark_text'),
  pickLimit: integer('pick_limit'),
  sourceProofGalleryId: text('source_proof_gallery_id').references(
    (): AnySQLiteColumn => galleries.id,
    { onDelete: 'set null' },
  ),
});

export const photos = sqliteTable(
  'photos',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    storageId: text('storage_id'), // Convex legacy
    r2Key: text('r2_key'),
    bucketId: text('bucket_id').references(() => r2Buckets.id, { onDelete: 'restrict' }),
    galleryId: text('gallery_id').references(() => galleries.id, { onDelete: 'cascade' }),
    caption: text('caption'),
    filename: text('filename'),
    color: text('color'),
    sourceKind: text('source_kind').default('raster'),
    previewR2Key: text('preview_r2_key'),
    blurDataUrl: text('blur_data_url'),
    floatCacheR2Key: text('float_cache_r2_key'),
    avgRating: real('avg_rating').default(0),
    totalRatings: integer('total_ratings').default(0),
    createdAt: integer('created_at', { mode: 'timestamp' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (table) => [
    uniqueIndex('photos_r2_key').on(table.r2Key),
    uniqueIndex('photos_preview_r2_key').on(table.previewR2Key),
    index('photos_gallery_id_created_at').on(table.galleryId, table.createdAt),
  ],
);

export const ratings = sqliteTable(
  'ratings',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => createId()),
    photoId: text('photo_id')
      .notNull()
      .references(() => photos.id, { onDelete: 'cascade' }),
    rating: integer('rating').notNull(), // 1 to 5
    clientFingerprint: text('client_fingerprint').notNull(),
  },
  (table) => [uniqueIndex('ratings_photo_fingerprint').on(table.photoId, table.clientFingerprint)],
);

export const adminLoginLimits = sqliteTable('admin_login_limits', {
  key: text('key').primaryKey(),
  failures: integer('failures').notNull().default(0),
  resetAt: integer('reset_at', { mode: 'timestamp' }).notNull(),
});

export const adminAuthState = sqliteTable('admin_auth_state', {
  id: text('id').primaryKey(),
  tokenVersion: integer('token_version').notNull().default(1),
});

export const adminRevokedTokens = sqliteTable('admin_revoked_tokens', {
  jti: text('jti').primaryKey(),
  expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
});

export const requestLimits = sqliteTable('request_limits', {
  key: text('key').primaryKey(),
  hits: integer('hits').notNull().default(0),
  resetAt: integer('reset_at', { mode: 'timestamp' }).notNull(),
});

export const claimedStorageKeys = sqliteTable('claimed_storage_keys', {
  key: text('key').primaryKey(),
  photoId: text('photo_id')
    .notNull()
    .references(() => photos.id, { onDelete: 'cascade' }),
});

export const galleryDownloadJobs = sqliteTable('gallery_download_jobs', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => createId()),
  galleryId: text('gallery_id')
    .notNull()
    .references(() => galleries.id, { onDelete: 'cascade' }),
  filtersJson: text('filters_json').notNull(),
  status: text('status').notNull().default('pending'),
  r2Key: text('r2_key'),
  bucketId: text('bucket_id').references(() => r2Buckets.id, { onDelete: 'restrict' }),
  zipName: text('zip_name').notNull(),
  error: text('error'),
  photoCount: integer('photo_count').notNull().default(0),
  processedCount: integer('processed_count').notNull().default(0),
  nextIndex: integer('next_index').notNull().default(0),
  multipartUploadId: text('multipart_upload_id'),
  multipartPartsJson: text('multipart_parts_json'),
  leaseId: text('lease_id'),
  createdAt: integer('created_at', { mode: 'timestamp' })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer('updated_at', { mode: 'timestamp' })
    .notNull()
    .$defaultFn(() => new Date()),
  expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
});
