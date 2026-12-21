import { notFound } from 'next/navigation';
import { readShareSession } from '@/data/share-session';
import { GalleryView } from '@/features/gallery/components/gallery-view';
import { getShareGalleryAction } from '@/features/gallery/actions/get-share-gallery';

export default async function DeliveryShareGalleryPage({
  params,
}: Readonly<{
  params: Promise<{ deliveryToken: string }>;
}>) {
  const [{ deliveryToken }, session] = await Promise.all([params, readShareSession()]);
  if (!session || session.role !== 'delivery' || session.token !== deliveryToken) {
    notFound();
  }
  const gallery = await getShareGalleryAction({ token: deliveryToken, kind: 'delivery' });
  if (!gallery || gallery.id !== session.galleryId) {
    notFound();
  }
  return (
    <GalleryView
      gallerySlug={gallery.slug}
      initialGallery={{ id: gallery.id, _id: gallery.id, name: gallery.name }}
    />
  );
}
