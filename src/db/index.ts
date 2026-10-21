import 'server-only';

import { drizzle } from 'drizzle-orm/libsql';
import { createClient } from '@libsql/client';
import * as schema from './schema';

const url = process.env.TURSO_CONNECTION_URL || process.env.tursodburl;
const authToken = process.env.TURSO_AUTH_TOKEN || process.env.turso_key;

if (!url) {
  throw new Error('TURSO_CONNECTION_URL or tursodburl is not set');
}

const client = createClient({
  url,
  authToken,
});

export const db = drizzle(client, { schema });
