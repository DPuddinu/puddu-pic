import { NextResponse } from 'next/server';
import { ApiError, jsonError, withApiHandler } from '@/data/api-http';
import { requireSlug } from '@/data/api-params';
import { getCachedGalleryBySlug } from '@/data/gallery-cache';
import { resolveGalleryAccess } from '@/data/gallery-access';
import { getGalleryBySlug } from '@/data/galleries';
import { verifySession } from '@/data/session';

type RouteContext = {
  params: Promise<{ slug: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  return withApiHandler(request, async () => {
    const { slug: rawSlug } = await context.params;
    const slug = requireSlug(rawSlug);
    const session = await verifySession();
    const cached = await getCachedGalleryBySlug(slug);
    if (!cached) {
      if (!session.isAdmin) {
        throw new ApiError(401, 'Unauthorized');
      }
      return jsonError(404, 'Gallery not found');
    }
    const access = await resolveGalleryAccess({ galleryId: cached.id });
    if (access.role !== 'photographer') {
      if (access.role !== 'none') {
        return jsonError(404, 'Gallery not found');
      }
      if (access.missingPhotographer) {
        throw new ApiError(401, 'Unauthorized');
      }
      return jsonError(404, 'Gallery not found');
    }
    const gallery = await getGalleryBySlug(slug);
    if (!gallery) {
      return jsonError(404, 'Gallery not found');
    }
    return NextResponse.json({ gallery });
  });
}
