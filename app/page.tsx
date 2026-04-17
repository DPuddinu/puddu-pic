import { isAdmin } from '@/lib/auth';
import { notFound } from 'next/navigation';
import { GalleriesList } from '@/components/galleries-list';

export default async function Home() {
  const admin = await isAdmin();

  if (!admin) {
    notFound();
  }

  return <GalleriesList />;
}
