import { isAdmin } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { GalleriesList } from '@/components/galleries-list';
import { getCachedGalleries, getCachedStorageUsage } from '@/lib/data';
import { Suspense } from 'react';

async function HomeContent() {
  const admin = await isAdmin();

  if (!admin) {
    redirect('/admin');
  }

  const [initialGalleries, initialStorageUsage] = await Promise.all([
    getCachedGalleries(),
    getCachedStorageUsage()
  ]);

  return <GalleriesList initialGalleries={initialGalleries} initialStorageUsage={initialStorageUsage} />;
}

export default function Home() {
  return (
    <Suspense fallback={<GalleriesSkeleton />}>
      <HomeContent />
    </Suspense>
  );
}

function GalleriesSkeleton() {
  return (
    <div className="container mx-auto py-8 px-4">
      <div className="flex flex-col gap-8">
        <div className="h-8 w-48 animate-pulse rounded bg-muted" />
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={`gallery-skeleton-${i.toString()}`} className="aspect-video w-full animate-pulse rounded-xl bg-muted" />
          ))}
        </div>
      </div>
    </div>
  );
}
