import { createClient, type Client, type InValue, type Row } from '@libsql/client';

const TARGET_HOST_MARK = 'puddupics-pitr-20261221';

const REQUIRED_COUNTS = {
  galleries: 3,
  photos: 41,
  ratings: 54,
  claimed_storage_keys: 41,
  gallery_download_jobs: 0,
} as const;

const COPY_ORDER = [
  'galleries',
  'photos',
  'ratings',
  'claimed_storage_keys',
  'gallery_download_jobs',
] as const;

const DROP_CHILD_ORDER = [
  'ratings',
  'claimed_storage_keys',
  'gallery_download_jobs',
  'photos',
] as const;

const RESTORE_CHILD_ORDER = [
  'photos',
  'ratings',
  'claimed_storage_keys',
  'gallery_download_jobs',
] as const;

const CREATE_GALLERIES = `CREATE TABLE galleries (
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

const CREATE_PHOTOS = `CREATE TABLE photos (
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

const CREATE_RATINGS = `CREATE TABLE ratings (
	id text PRIMARY KEY NOT NULL,
	photo_id text NOT NULL,
	rating integer NOT NULL,
	client_fingerprint text NOT NULL,
	FOREIGN KEY (photo_id) REFERENCES photos(id) ON UPDATE no action ON DELETE cascade
)`;

const CREATE_CLAIMED = `CREATE TABLE claimed_storage_keys (
	key text PRIMARY KEY NOT NULL,
	photo_id text NOT NULL,
	FOREIGN KEY (photo_id) REFERENCES photos(id) ON UPDATE no action ON DELETE cascade
)`;

const CREATE_JOBS = `CREATE TABLE gallery_download_jobs (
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

const CREATE_INDEXES = [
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

type ColumnInfo = {
  name: string;
  notnull: number;
  dflt_value: string | null;
};

type GallerySnapshot = {
  id: string;
  name: string;
  slug: string;
  createdAt: number;
  mode: string;
};

function requireEnv(name: string, fallbackName?: string) {
  const value = process.env[name] || (fallbackName ? process.env[fallbackName] : undefined);
  if (!value) {
    throw new Error(`${name} is not set`);
  }
  return value;
}

function asString(value: unknown, field: string): string {
  if (typeof value !== 'string') {
    throw new Error(`${field} is not a string`);
  }
  return value;
}

function asNumber(value: unknown, field: string): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'bigint') {
    return Number(value);
  }
  throw new Error(`${field} is not a number`);
}

function asNullableString(value: unknown, field: string): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  return asString(value, field);
}

function asInValue(value: unknown, field: string): InValue {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'bigint' ||
    typeof value === 'boolean' ||
    value instanceof ArrayBuffer ||
    value instanceof Uint8Array
  ) {
    return value;
  }
  throw new Error(`${field} is not a sqlite value`);
}

function copyTableName(table: string) {
  return `${table}_rebuild_copy`;
}

function readColumnInfo(row: Row): ColumnInfo {
  return {
    name: asString(row.name, 'column.name'),
    notnull: asNumber(row.notnull, 'column.notnull'),
    dflt_value: asNullableString(row.dflt_value, 'column.dflt_value'),
  };
}

async function tableExists(client: Client, name: string) {
  const result = await client.execute({
    sql: "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
    args: [name],
  });
  return result.rows.length > 0;
}

async function readColumns(client: Client, table: string) {
  const result = await client.execute(`PRAGMA table_info(${table})`);
  return result.rows.map(readColumnInfo);
}

async function readCount(client: Client, table: string) {
  const result = await client.execute(`SELECT COUNT(*) AS n FROM ${table}`);
  const row = result.rows[0];
  if (!row) {
    throw new Error(`missing count for ${table}`);
  }
  return asNumber(row.n, `${table}.n`);
}

async function readGallerySnapshots(client: Client, table = 'galleries'): Promise<GallerySnapshot[]> {
  const result = await client.execute(
    `SELECT id, name, slug, created_at, mode FROM ${table} ORDER BY id`,
  );
  return result.rows.map((row) => ({
    id: asString(row.id, `${table}.id`),
    name: asString(row.name, `${table}.name`),
    slug: asString(row.slug, `${table}.slug`),
    createdAt: asNumber(row.created_at, `${table}.created_at`),
    mode: asString(row.mode, `${table}.mode`),
  }));
}

function snapshotsMatch(before: GallerySnapshot[], after: GallerySnapshot[]) {
  if (before.length !== after.length) {
    return false;
  }
  const afterById = new Map(after.map((row) => [row.id, row]));
  return before.every((row) => {
    const next = afterById.get(row.id);
    return (
      next !== undefined &&
      next.name === row.name &&
      next.slug === row.slug &&
      next.createdAt === row.createdAt &&
      next.mode === 'easy' &&
      row.mode === 'easy'
    );
  });
}

async function copyTableAside(client: Client, table: string) {
  const copy = copyTableName(table);
  if (await tableExists(client, copy)) {
    throw new Error(`${copy} already exists`);
  }
  await client.execute(`CREATE TABLE ${copy} AS SELECT * FROM ${table}`);
  const sourceCount = await readCount(client, table);
  const copyCount = await readCount(client, copy);
  if (sourceCount !== copyCount) {
    throw new Error(`${copy} count does not match ${table}`);
  }
}

async function restoreTable(client: Client, table: string) {
  const copy = copyTableName(table);
  const columns = (await readColumns(client, copy)).map((column) => column.name);
  if (columns.length === 0) {
    throw new Error(`missing columns for ${copy}`);
  }
  const rows = await client.execute(`SELECT * FROM ${copy}`);
  const placeholders = columns.map(() => '?').join(', ');
  for (const row of rows.rows) {
    await client.execute({
      sql: `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})`,
      args: columns.map((column) => asInValue(row[column] ?? null, `${copy}.${column}`)),
    });
  }
}

async function recreateChildTables(client: Client) {
  await client.execute(CREATE_PHOTOS);
  await client.execute(CREATE_RATINGS);
  await client.execute(CREATE_CLAIMED);
  await client.execute(CREATE_JOBS);
}

async function assertChildTablesGone(client: Client) {
  for (const table of DROP_CHILD_ORDER) {
    if (await tableExists(client, table)) {
      throw new Error(`${table} still exists before DROP TABLE galleries`);
    }
  }
}

async function rebuild(client: Client) {
  const beforeGalleries = await readGallerySnapshots(client);
  if (beforeGalleries.some((row) => row.mode !== 'easy')) {
    throw new Error('a gallery mode is not easy before rebuild');
  }

  for (const table of COPY_ORDER) {
    await copyTableAside(client, table);
  }

  for (const table of DROP_CHILD_ORDER) {
    await client.execute(`DROP TABLE ${table}`);
  }

  await assertChildTablesGone(client);
  await client.execute('DROP TABLE galleries');
  await client.execute(CREATE_GALLERIES);
  await restoreTable(client, 'galleries');
  for (const sql of CREATE_INDEXES.slice(0, 5)) {
    await client.execute(sql);
  }

  await recreateChildTables(client);
  for (const table of RESTORE_CHILD_ORDER) {
    await restoreTable(client, table);
  }
  for (const sql of CREATE_INDEXES.slice(5)) {
    await client.execute(sql);
  }

  const afterGalleries = await readGallerySnapshots(client);
  if (!snapshotsMatch(beforeGalleries, afterGalleries)) {
    throw new Error('gallery ids, names, slugs, created_at, or mode changed');
  }

  for (const [table, expected] of Object.entries(REQUIRED_COUNTS)) {
    const actual = await readCount(client, table);
    if (actual !== expected) {
      throw new Error(`${table} count changed during rebuild`);
    }
  }

  const mode = (await readColumns(client, 'galleries')).find((column) => column.name === 'mode');
  if (!mode || mode.notnull !== 1) {
    throw new Error('live mode is not NOT NULL after rebuild');
  }
  if (mode.dflt_value !== null) {
    throw new Error('live mode has a DEFAULT after rebuild');
  }

  const fkCheck = await client.execute('PRAGMA foreign_key_check');
  if (fkCheck.rows.length > 0) {
    throw new Error('foreign_key_check returned rows');
  }

  for (const table of COPY_ORDER) {
    await client.execute(`DROP TABLE ${copyTableName(table)}`);
  }
}

async function main() {
  const url = requireEnv('TURSO_CONNECTION_URL', 'tursodburl');
  if (!url.includes(TARGET_HOST_MARK)) {
    throw new Error('target database is not puddupics-pitr-20261221');
  }

  const client = createClient({
    url,
    authToken: process.env.TURSO_AUTH_TOKEN || process.env.turso_key,
  });

  for (const [table, expected] of Object.entries(REQUIRED_COUNTS)) {
    const actual = await readCount(client, table);
    if (actual !== expected) {
      throw new Error(`${table} count is ${actual}, expected ${expected}`);
    }
  }

  const nullMode = await client.execute('SELECT COUNT(*) AS n FROM galleries WHERE mode IS NULL');
  const nullRow = nullMode.rows[0];
  if (!nullRow || asNumber(nullRow.n, 'galleries.null_mode') !== 0) {
    throw new Error('a gallery mode is null before rebuild');
  }

  const mode = (await readColumns(client, 'galleries')).find((column) => column.name === 'mode');
  if (mode && mode.notnull === 1 && mode.dflt_value === null) {
    return;
  }

  await rebuild(client);
}

await main();
