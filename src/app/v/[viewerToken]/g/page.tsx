import { notFound } from 'next/navigation';
import { readShareSession } from '@/data/share-session';
import { GalleryView } from '@/features/gallery/components/gallery-view';
import { getShareGalleryAction } from '@/features/gallery/actions/get-share-gallery';

export default async function ViewerShareGalleryPage({
  params,
}: Readonly<{
  params: Promise<{ viewerToken: string }>;
}>) {
  const [{ viewerToken }, session] = await Promise.all([params, readShareSession()]);
  if (!session || session.role !== 'viewer' || session.token !== viewerToken) {
    notFound();
  }
  const gallery = await getShareGalleryAction({ token: viewerToken, kind: 'viewer' });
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
