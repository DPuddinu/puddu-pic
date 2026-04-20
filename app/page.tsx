import { isAdmin } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { GalleriesList } from '@/components/galleries-list';
import { getCachedGalleries } from '@/lib/data';

export default async function Home() {
  const admin = await isAdmin();

  if (!admin) {
    redirect('/admin');
  }

  const initialGalleries = await getCachedGalleries();

  return <GalleriesList initialGalleries={initialGalleries} />;
}
