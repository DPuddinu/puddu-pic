import { NextResponse } from 'next/server';
import { jsonError, parseJsonObject, requireAdminRequest, withApiHandler } from '@/data/api-http';
import { requireGalleryName, requireId } from '@/data/api-params';
import { deleteGallery, updateGalleryName } from '@/data/galleries';
import { revalidateGalleryDeleted, revalidateGalleryRenamed } from '@/data/revalidate-gallery';

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function PATCH(request: Request, context: RouteContext) {
  return withApiHandler(request, async () => {
    await requireAdminRequest(request);
    const { id: rawId } = await context.params;
    const id = requireId(rawId, 'gallery id');
    const body = await parseJsonObject(request);
    const name = requireGalleryName(body.name);
    const { slug } = await updateGalleryName(id, name);
    if (!slug) {
      return jsonError(404, 'Gallery not found');
    }
    revalidateGalleryRenamed(slug);
    return NextResponse.json({ gallery: { id, name, slug } });
  });
}

export async function DELETE(request: Request, context: RouteContext) {
  return withApiHandler(request, async () => {
    await requireAdminRequest(request);
    const { id: rawId } = await context.params;
    const id = requireId(rawId, 'gallery id');
    const { slug } = await deleteGallery(id);
    if (!slug) {
      return jsonError(404, 'Gallery not found');
    }
    revalidateGalleryDeleted(id, slug);
    return NextResponse.json({ success: true });
  });
}
