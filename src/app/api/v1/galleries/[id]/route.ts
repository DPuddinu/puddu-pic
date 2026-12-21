import { NextResponse } from 'next/server';
import {
  ApiError,
  jsonError,
  parseJsonObject,
  requireAdminRequest,
  withApiHandler,
} from '@/data/api-http';
import { requireGalleryName, requireId } from '@/data/api-params';
import { galleryCreateConflict } from '@/data/gallery-name';
import { createDeliveryGallery, deleteGallery, updateGalleryName } from '@/data/galleries';
import {
  revalidateGalleryCreated,
  revalidateGalleryDeleted,
  revalidateGalleryRenamed,
} from '@/data/revalidate-gallery';

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  return withApiHandler(request, async () => {
    await requireAdminRequest(request);
    const { id: rawId } = await context.params;
    const id = requireId(rawId, 'gallery id');
    try {
      const gallery = await createDeliveryGallery(id);
      revalidateGalleryCreated(gallery.slug, gallery);
      return NextResponse.json({ gallery }, { status: 201 });
    } catch (error) {
      if (error instanceof Error && error.message === 'Gallery not found') {
        return jsonError(404, 'Gallery not found');
      }
      const conflict = galleryCreateConflict(error);
      if (conflict) {
        throw new ApiError(conflict.status, conflict.error);
      }
      throw error;
    }
  });
}

export async function PATCH(request: Request, context: RouteContext) {
  return withApiHandler(request, async () => {
    await requireAdminRequest(request);
    const { id: rawId } = await context.params;
    const id = requireId(rawId, 'gallery id');
    const body = await parseJsonObject(request);
    const name = requireGalleryName(body.name);
    try {
      const gallery = await updateGalleryName(id, name);
      if (!gallery.slug) {
        return jsonError(404, 'Gallery not found');
      }
      revalidateGalleryRenamed(gallery.slug, {
        slug: gallery.slug,
        easyToken: gallery.easyToken,
        viewerToken: gallery.viewerToken,
        reviewerToken: gallery.reviewerToken,
        deliveryToken: gallery.deliveryToken,
      });
      return NextResponse.json({ gallery: { id, name, slug: gallery.slug } });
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
    const gallery = await deleteGallery(id);
    if (!gallery.slug) {
      return jsonError(404, 'Gallery not found');
    }
    revalidateGalleryDeleted(id, gallery.slug, {
      slug: gallery.slug,
      easyToken: gallery.easyToken,
      viewerToken: gallery.viewerToken,
      reviewerToken: gallery.reviewerToken,
      deliveryToken: gallery.deliveryToken,
    });
    return NextResponse.json({ success: true });
  });
}
