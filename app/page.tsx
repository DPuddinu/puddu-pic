import { isAdmin } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { GalleriesList } from '@/components/galleries-list';
import { getCachedGalleries } from '@/lib/data';
import { Suspense } from 'react';

export default async function Home() {
  return (
    <Suspense fallback={<GalleriesListSkeleton />}>
      <AuthenticatedHome />
    </Suspense>
  );
}

async function AuthenticatedHome() {
  const admin = await isAdmin();

  if (!admin) {
    redirect('/admin');
  }

  const initialGalleries = await getCachedGalleries();

  return <GalleriesList initialGalleries={initialGalleries} />;
}

function GalleriesListSkeleton() {
  return (
    <div className='flex-1 bg-zinc-50 dark:bg-black p-8'>
      <div className='container mx-auto max-w-5xl space-y-8 animate-pulse'>
        <div className='h-8 w-64 bg-muted rounded' />
        <div className='grid grid-cols-1 md:grid-cols-3 gap-6'>
          <div className='md:col-span-2 h-32 bg-muted rounded' />
          <div className='h-32 bg-muted rounded' />
        </div>
        <div className='grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6'>
          {[1, 2, 3].map((i) => (
            <div key={i} className='aspect-video bg-muted rounded' />
          ))}
        </div>
      </div>
    </div>
  );
}
