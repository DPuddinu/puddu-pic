import { NextResponse } from 'next/server';
import { parseJsonObject, requireAdminRequest, withApiHandler } from '@/data/api-http';
import { requireGalleryName } from '@/data/api-params';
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
    const gallery = await createGallery(name);
    revalidateGalleryCreated(gallery.slug);
    return NextResponse.json({ gallery }, { status: 201 });
  });
}
