import { GalleryView } from '@/components/gallery-view';
import { Suspense } from 'react';
import { getCachedGalleryBySlug } from '@/lib/data';

async function GalleryContent({ params }: { readonly params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const initialGallery = await getCachedGalleryBySlug(slug);
  return <GalleryView gallerySlug={slug} initialGallery={initialGallery ?? undefined} />;
}

export default function GalleryPage({
  params,
}: Readonly<{
  params: Promise<{ slug: string }>;
}>) {
  return (
    <Suspense fallback={<GallerySkeleton />}>
      <GalleryContent params={params} />
    </Suspense>
  );
}

function GallerySkeleton() {
  return (
    <div className='flex-1 bg-zinc-50 dark:bg-black'>
      <main className='container mx-auto py-8 px-4'>
        <div className='flex flex-col gap-8'>
          <section className='space-y-4'>
            <div className='h-8 w-48 animate-pulse rounded bg-muted' />
            <div className='grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3'>
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={`skeleton-${i.toString()}`} className="aspect-4/5 w-full animate-pulse rounded-xl bg-muted" />
              ))}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
