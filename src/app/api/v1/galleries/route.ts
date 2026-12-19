import { NextResponse } from 'next/server';
import { ApiError, parseJsonObject, requireAdminRequest, withApiHandler } from '@/data/api-http';
import { requireGalleryName } from '@/data/api-params';
import { galleryCreateConflict } from '@/data/gallery-name';
import { createGallery, getAdminGalleries } from '@/data/galleries';
import { revalidateGalleryCreated } from '@/data/revalidate-gallery';

export async function GET(request: Request) {
  return withApiHandler(request, async () => {
    await requireAdminRequest(request);
    const galleries = await getAdminGalleries();
    return NextResponse.json({ galleries });
  });
}

export async function POST(request: Request) {
  return withApiHandler(request, async () => {
    await requireAdminRequest(request);
    const body = await parseJsonObject(request);
    const name = requireGalleryName(body.name);
    try {
      const gallery = await createGallery(name);
      revalidateGalleryCreated(gallery.slug);
      return NextResponse.json({ gallery }, { status: 201 });
    } catch (error) {
      const conflict = galleryCreateConflict(error);
      if (conflict) {
        throw new ApiError(conflict.status, conflict.error);
      }
      throw error;
    }
  });
}
