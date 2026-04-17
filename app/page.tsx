import { isAdmin } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { GalleriesList } from '@/components/galleries-list';

export default async function Home() {
  const admin = await isAdmin();

  if (!admin) {
    redirect('/admin');
  }

  return <GalleriesList />;
}
