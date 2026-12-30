export const TARGET_HOST_MARK = 'puddupics-pitr-20261221';

export const REQUIRED_COUNTS = {
  galleries: 3,
  photos: 41,
  ratings: 54,
  claimed_storage_keys: 41,
  gallery_download_jobs: 0,
} as const;

export const COPY_ORDER = [
  'galleries',
  'photos',
  'ratings',
  'claimed_storage_keys',
  'gallery_download_jobs',
] as const;

export const DROP_CHILD_ORDER = [
  'ratings',
  'claimed_storage_keys',
  'gallery_download_jobs',
  'photos',
] as const;

export const RESTORE_CHILD_ORDER = [
  'photos',
  'ratings',
  'claimed_storage_keys',
  'gallery_download_jobs',
] as const;

export const CREATE_GALLERIES = `CREATE TABLE galleries (
	id text PRIMARY KEY NOT NULL,
	name text NOT NULL,
	slug text NOT NULL,
	created_at integer NOT NULL,
	status text DEFAULT 'proof' NOT NULL,
	mode text NOT NULL,
	easy_token text,
	viewer_token text,
	reviewer_token text,
	delivery_token text,
	reviewer_password_hash text,
	reviewer_unlock_version integer DEFAULT 1 NOT NULL,
	downloads_enabled integer DEFAULT 0 NOT NULL,
	watermark_enabled integer DEFAULT 0 NOT NULL,
	watermark_text text,
	pick_limit integer,
	source_proof_gallery_id text,
	FOREIGN KEY (source_proof_gallery_id) REFERENCES galleries(id) ON UPDATE no action ON DELETE set null
)`;

export const CREATE_PHOTOS = `CREATE TABLE photos (
	id text PRIMARY KEY NOT NULL,
	storage_id text,
	r2_key text,
	gallery_id text,
	caption text,
	filename text,
	color text,
	source_kind text DEFAULT 'raster',
	preview_r2_key text,
	blur_data_url text,
	float_cache_r2_key text,
	avg_rating real DEFAULT 0,
	total_ratings integer DEFAULT 0,
	created_at integer NOT NULL,
	FOREIGN KEY (gallery_id) REFERENCES galleries(id) ON UPDATE no action ON DELETE cascade
)`;

export const CREATE_RATINGS = `CREATE TABLE ratings (
	id text PRIMARY KEY NOT NULL,
	photo_id text NOT NULL,
	rating integer NOT NULL,
	client_fingerprint text NOT NULL,
	FOREIGN KEY (photo_id) REFERENCES photos(id) ON UPDATE no action ON DELETE cascade
)`;

export const CREATE_CLAIMED = `CREATE TABLE claimed_storage_keys (
	key text PRIMARY KEY NOT NULL,
	photo_id text NOT NULL,
	FOREIGN KEY (photo_id) REFERENCES photos(id) ON UPDATE no action ON DELETE cascade
)`;

export const CREATE_JOBS = `CREATE TABLE gallery_download_jobs (
	id text PRIMARY KEY NOT NULL,
	gallery_id text NOT NULL,
	filters_json text NOT NULL,
	status text DEFAULT 'pending' NOT NULL,
	r2_key text,
	zip_name text NOT NULL,
	error text,
	photo_count integer DEFAULT 0 NOT NULL,
	processed_count integer DEFAULT 0 NOT NULL,
	next_index integer DEFAULT 0 NOT NULL,
	multipart_upload_id text,
	multipart_parts_json text,
	lease_id text,
	created_at integer NOT NULL,
	updated_at integer NOT NULL,
	expires_at integer NOT NULL,
	FOREIGN KEY (gallery_id) REFERENCES galleries(id) ON UPDATE no action ON DELETE cascade
)`;

export const CREATE_INDEXES = [
  'CREATE UNIQUE INDEX galleries_slug_unique ON galleries (slug)',
  'CREATE UNIQUE INDEX galleries_easy_token_unique ON galleries (easy_token)',
  'CREATE UNIQUE INDEX galleries_viewer_token_unique ON galleries (viewer_token)',
  'CREATE UNIQUE INDEX galleries_reviewer_token_unique ON galleries (reviewer_token)',
  'CREATE UNIQUE INDEX galleries_delivery_token_unique ON galleries (delivery_token)',
  'CREATE UNIQUE INDEX photos_r2_key ON photos (r2_key)',
  'CREATE UNIQUE INDEX photos_preview_r2_key ON photos (preview_r2_key)',
  'CREATE INDEX photos_gallery_id_created_at ON photos (gallery_id, created_at)',
  'CREATE UNIQUE INDEX ratings_photo_fingerprint ON ratings (photo_id, client_fingerprint)',
];
