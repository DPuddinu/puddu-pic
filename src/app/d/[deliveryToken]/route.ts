import { eq } from 'drizzle-orm';
import { redirect } from 'next/navigation';
import { setShareSessionCookie } from '@/data/share-session';
import { db } from '@/db';
import { galleries } from '@/db/schema';

export async function GET(
  _request: Request,
  context: { params: Promise<{ deliveryToken: string }> },
) {
  const { deliveryToken } = await context.params;
  const gallery = await db
    .select()
    .from(galleries)
    .where(eq(galleries.deliveryToken, deliveryToken))
    .then((rows) => rows[0]);
  if (gallery && gallery.status === 'delivery' && gallery.deliveryToken === deliveryToken) {
    await setShareSessionCookie({
      role: 'delivery',
      galleryId: gallery.id,
      token: deliveryToken,
    });
  }
  redirect(`/d/${deliveryToken}/g`);
}
