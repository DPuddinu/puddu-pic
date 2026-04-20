import { GalleryView } from '@/components/gallery-view';
import { Suspense } from 'react';
import { getCachedGalleryBySlug } from '@/lib/data';

export default async function GalleryPage({
  params,
}: Readonly<{
  params: Promise<{ slug: string }>;
}>) {
  const { slug } = await params;
  const initialGallery = await getCachedGalleryBySlug(slug);

  return (
    <Suspense>
      <GalleryView gallerySlug={slug} initialGallery={initialGallery ?? undefined} />
    </Suspense>
  );
}
