import { GalleryView } from '@/components/gallery-view';
import { Suspense } from 'react';

export default async function GalleryPage({
  params,
}: Readonly<{
  params: Promise<{ slug: string }>;
}>) {
  const { slug } = await params;
  return (
    <Suspense>
      <GalleryView gallerySlug={slug} />
    </Suspense>
  );
}
