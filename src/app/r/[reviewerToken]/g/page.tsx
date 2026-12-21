import { notFound } from 'next/navigation';
import { readReviewerUnlock } from '@/data/share-session';
import { GalleryView } from '@/features/gallery/components/gallery-view';
import { getShareGalleryAction } from '@/features/gallery/actions/get-share-gallery';

export default async function ReviewerShareGalleryPage({
  params,
}: Readonly<{
  params: Promise<{ reviewerToken: string }>;
}>) {
  const [{ reviewerToken }, unlock] = await Promise.all([params, readReviewerUnlock()]);
  if (!unlock || unlock.reviewerToken !== reviewerToken) {
    notFound();
  }
  const gallery = await getShareGalleryAction({ token: reviewerToken, kind: 'reviewer' });
  if (!gallery || gallery.id !== unlock.galleryId) {
    notFound();
  }
  return (
    <GalleryView
      gallerySlug={gallery.slug}
      initialGallery={{ id: gallery.id, _id: gallery.id, name: gallery.name }}
    />
  );
}
