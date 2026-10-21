import { GalleryView } from '@/features/gallery/components/gallery-view';

export default async function GalleryPage({
  params,
}: Readonly<{
  params: Promise<{ slug: string }>;
}>) {
  const { slug } = await params;
  return <GalleryView gallerySlug={slug} />;
}
