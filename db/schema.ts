import { sqliteTable, text, integer, real } from 'drizzle-orm/sqlite-core';
import { createId } from '@paralleldrive/cuid2';

export const galleries = sqliteTable('galleries', {
  id: text('id').primaryKey().$defaultFn(() => createId()),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
});

export const photos = sqliteTable('photos', {
  id: text('id').primaryKey().$defaultFn(() => createId()),
  storageId: text('storage_id'), // Convex legacy
  r2Key: text('r2_key'),
  galleryId: text('gallery_id').references(() => galleries.id, { onDelete: 'cascade' }),
  caption: text('caption'),
  filename: text('filename'),
  color: text('color'),
  sourceKind: text('source_kind').default('raster'),
  previewR2Key: text('preview_r2_key'),
  floatCacheR2Key: text('float_cache_r2_key'),
  avgRating: real('avg_rating').default(0),
  totalRatings: integer('total_ratings').default(0),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
});

export const ratings = sqliteTable('ratings', {
  id: text('id').primaryKey().$defaultFn(() => createId()),
  photoId: text('photo_id').notNull().references(() => photos.id, { onDelete: 'cascade' }),
  rating: integer('rating').notNull(), // 1 to 5
  clientFingerprint: text('client_fingerprint').notNull(),
});

export const photoPresets = sqliteTable('photo_presets', {
  id: text('id').primaryKey().$defaultFn(() => createId()),
  name: text('name').notNull(),
  settingsJson: text('settings_json').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
});

export const photoPresetFavorites = sqliteTable('photo_preset_favorites', {
  presetId: text('preset_id').primaryKey(),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
});

export const photoEdits = sqliteTable('photo_edits', {
  photoId: text('photo_id')
    .primaryKey()
    .references(() => photos.id, { onDelete: 'cascade' }),
  historyJson: text('history_json').notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
});

export const photoEditSnapshots = sqliteTable('photo_edit_snapshots', {
  id: text('id').primaryKey().$defaultFn(() => createId()),
  photoId: text('photo_id')
    .notNull()
    .references(() => photos.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  settingsJson: text('settings_json').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull().$defaultFn(() => new Date()),
});
