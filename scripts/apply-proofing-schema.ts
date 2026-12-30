import { createClient, type Client, type InValue, type Row } from '@libsql/client';
import {
  COPY_ORDER,
  CREATE_CLAIMED,
  CREATE_GALLERIES,
  CREATE_INDEXES,
  CREATE_JOBS,
  CREATE_PHOTOS,
  CREATE_RATINGS,
  DROP_CHILD_ORDER,
  REQUIRED_COUNTS,
  RESTORE_CHILD_ORDER,
  TARGET_HOST_MARK,
} from './proofing-schema-ddl';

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

async function readGallerySnapshots(
  client: Client,
  table = 'galleries',
): Promise<GallerySnapshot[]> {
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
