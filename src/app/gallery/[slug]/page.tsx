import { notFound } from 'next/navigation';
import { resolveGalleryAccess } from '@/data/gallery-access';
import { getGalleryBySlug } from '@/data/galleries';
import { verifySession } from '@/data/session';
import { GalleryView } from '@/features/gallery/components/gallery-view';

export default async function GalleryPage({
  params,
}: Readonly<{
  params: Promise<{ slug: string }>;
}>) {
  const [{ slug }, session] = await Promise.all([params, verifySession()]);
  if (!session.isAdmin) {
    notFound();
  }
  const gallery = await getGalleryBySlug(slug);
  if (!gallery) {
    notFound();
  }
  const access = await resolveGalleryAccess({ galleryId: gallery.id });
  if (access.role !== 'photographer' || access.deniedShare) {
    notFound();
  }
  return (
    <GalleryView
      gallerySlug={slug}
      initialGallery={{ id: gallery.id, _id: gallery.id, name: gallery.name }}
    />
  );
}
