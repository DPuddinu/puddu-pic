import { NextResponse } from 'next/server';
import { jsonError, withApiHandler } from '@/data/api-http';
import { requireSlug } from '@/data/api-params';
import { getGalleryBySlug } from '@/data/galleries';

type RouteContext = {
  params: Promise<{ slug: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  return withApiHandler(request, async () => {
    const { slug: rawSlug } = await context.params;
    const slug = requireSlug(rawSlug);
    const gallery = await getGalleryBySlug(slug);
    if (!gallery) {
      return jsonError(404, 'Gallery not found');
    }
    return NextResponse.json({ gallery });
  });
}
