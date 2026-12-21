import { eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { setShareSessionCookie } from '@/data/share-session';
import { db } from '@/db';
import { galleries } from '@/db/schema';

export async function GET(_request: Request, context: { params: Promise<{ easyToken: string }> }) {
  const { easyToken } = await context.params;
  const gallery = await db
    .select()
    .from(galleries)
    .where(eq(galleries.easyToken, easyToken))
    .then((rows) => rows[0]);
  if (
    gallery &&
    gallery.mode === 'easy' &&
    gallery.status === 'proof' &&
    gallery.easyToken === easyToken
  ) {
    await setShareSessionCookie({
      role: 'easy',
      galleryId: gallery.id,
      token: easyToken,
    });
  }
  redirect(`/e/${easyToken}/g`);
}
