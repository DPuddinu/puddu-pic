import { createClient } from '@libsql/client';
import { count, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/libsql';
import { createShareToken } from '../src/data/share-tokens';
import { galleries, photos, ratings } from '../src/db/schema';

function requireEnv(name: string, fallbackName?: string) {
  const value = process.env[name] || (fallbackName ? process.env[fallbackName] : undefined);
  if (!value) {
    throw new Error(`${name} is not set`);
  }
  return value;
}

function isMissingToken(value: string | null) {
  return value === null || value === '';
}

function isGalleryMode(value: string): value is 'easy' | 'pro' {
  return value === 'easy' || value === 'pro';
}

function isGalleryStatus(value: string): value is 'proof' | 'delivery' {
  return value === 'proof' || value === 'delivery';
}

function mintUniqueToken(used: Set<string>) {
  for (let attempt = 0; attempt < 16; attempt += 1) {
    const token = createShareToken();
    if (!used.has(token)) {
      used.add(token);
      return token;
    }
  }
  throw new Error('Failed to mint a unique share token');
}

async function readCount(
  db: ReturnType<typeof drizzle>,
  table: typeof photos | typeof ratings,
) {
  const rows = await db.select({ n: count() }).from(table);
  return rows[0]?.n ?? 0;
}

async function main() {
  const dbUrl = requireEnv('TURSO_CONNECTION_URL', 'tursodburl');
  const db = drizzle(
    createClient({
      url: dbUrl,
      authToken: process.env.TURSO_AUTH_TOKEN || process.env.turso_key,
    }),
  );

  const photosBefore = await readCount(db, photos);
  const ratingsBefore = await readCount(db, ratings);

  const rows = await db.select().from(galleries);
  const usedTokens = new Set<string>();
  for (const row of rows) {
    for (const token of [row.easyToken, row.viewerToken, row.reviewerToken, row.deliveryToken]) {
      if (token) {
        usedTokens.add(token);
      }
    }
  }

  let updated = 0;
  await db.transaction(async (tx) => {
    for (const row of rows) {
      const status = isGalleryStatus(row.status) ? row.status : 'proof';
      const mode = isGalleryMode(row.mode) ? row.mode : 'easy';
      const watermarkText =
        row.watermarkText && row.watermarkText.trim() !== '' ? row.watermarkText : row.name;

      let easyToken = row.easyToken;
      let viewerToken = row.viewerToken;
      let reviewerToken = row.reviewerToken;
      let deliveryToken = row.deliveryToken;
      let downloadsEnabled = row.downloadsEnabled;

      if (status === 'delivery') {
        if (isMissingToken(deliveryToken)) {
          deliveryToken = mintUniqueToken(usedTokens);
        }
        downloadsEnabled = mode === 'easy' ? 1 : 0;
      } else if (mode === 'easy') {
        if (isMissingToken(easyToken)) {
          easyToken = mintUniqueToken(usedTokens);
        }
        downloadsEnabled = 1;
      } else {
        if (isMissingToken(viewerToken)) {
          viewerToken = mintUniqueToken(usedTokens);
        }
        if (isMissingToken(reviewerToken)) {
          reviewerToken = mintUniqueToken(usedTokens);
        }
        downloadsEnabled = 0;
      }

      const changed =
        status !== row.status ||
        mode !== row.mode ||
        easyToken !== row.easyToken ||
        viewerToken !== row.viewerToken ||
        reviewerToken !== row.reviewerToken ||
        deliveryToken !== row.deliveryToken ||
        downloadsEnabled !== row.downloadsEnabled ||
        watermarkText !== row.watermarkText;

      if (!changed) {
        continue;
      }

      await tx
        .update(galleries)
        .set({
          status,
          mode,
          easyToken,
          viewerToken,
          reviewerToken,
          deliveryToken,
          downloadsEnabled,
          watermarkText,
        })
        .where(eq(galleries.id, row.id));
      updated += 1;
    }
  });

  const photosAfter = await readCount(db, photos);
  const ratingsAfter = await readCount(db, ratings);
  if (photosAfter !== photosBefore || ratingsAfter !== ratingsBefore) {
    throw new Error(
      `Child counts changed: photos ${photosBefore}->${photosAfter}, ratings ${ratingsBefore}->${ratingsAfter}`,
    );
  }

  console.log(
    `Proofing migrate finished: galleries=${rows.length} updated=${updated} photos=${photosAfter} ratings=${ratingsAfter}`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
