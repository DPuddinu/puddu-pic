import { NextResponse } from 'next/server';
import { ApiError, jsonError, parseJsonObject, requireAdminRequest, withApiHandler } from '@/data/api-http';
import { requireGalleryName, requireId } from '@/data/api-params';
import { galleryCreateConflict } from '@/data/gallery-name';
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
    try {
      const { slug } = await updateGalleryName(id, name);
      if (!slug) {
        return jsonError(404, 'Gallery not found');
      }
      revalidateGalleryRenamed(slug);
      return NextResponse.json({ gallery: { id, name, slug } });
    } catch (error) {
      const conflict = galleryCreateConflict(error);
      if (conflict) {
        throw new ApiError(conflict.status, conflict.error);
      }
      throw error;
    }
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
