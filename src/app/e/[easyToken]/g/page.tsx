import { notFound } from 'next/navigation';
import { readShareSession } from '@/data/share-session';
import { GalleryView } from '@/features/gallery/components/gallery-view';
import { getShareGalleryAction } from '@/features/gallery/actions/get-share-gallery';

export default async function EasyShareGalleryPage({
  params,
}: Readonly<{
  params: Promise<{ easyToken: string }>;
}>) {
  const [{ easyToken }, session] = await Promise.all([params, readShareSession()]);
  if (!session || session.role !== 'easy' || session.token !== easyToken) {
    notFound();
  }
  const gallery = await getShareGalleryAction({ token: easyToken, kind: 'easy' });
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
