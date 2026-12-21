import { eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { setShareSessionCookie } from '@/data/share-session';
import { db } from '@/db';
import { galleries } from '@/db/schema';

export async function GET(
  _request: Request,
  context: { params: Promise<{ viewerToken: string }> },
) {
  const { viewerToken } = await context.params;
  const gallery = await db
    .select()
    .from(galleries)
    .where(eq(galleries.viewerToken, viewerToken))
    .then((rows) => rows[0]);
  if (
    gallery &&
    gallery.mode === 'pro' &&
    gallery.status === 'proof' &&
    gallery.viewerToken === viewerToken
  ) {
    await setShareSessionCookie({
      role: 'viewer',
      galleryId: gallery.id,
      token: viewerToken,
    });
  }
  redirect(`/v/${viewerToken}/g`);
}
