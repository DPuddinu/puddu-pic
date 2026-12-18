import { NextResponse } from 'next/server';
import { withApiHandler } from '@/data/api-http';
import { parseColorFilter, parseRatingFilter, parseSearchTerm, requireId } from '@/data/api-params';
import { listPhotoFilenames } from '@/data/photos';

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  return withApiHandler(request, async () => {
    const { id: rawId } = await context.params;
    const galleryId = requireId(rawId, 'gallery id');
    const url = new URL(request.url);
    const filenames = await listPhotoFilenames({
      galleryId,
      minRating: parseRatingFilter(url.searchParams.get('rating')),
      color: parseColorFilter(url.searchParams.get('color')),
      searchTerm: parseSearchTerm(url.searchParams.get('fileName')),
    });
    return NextResponse.json({ filenames });
  });
}
