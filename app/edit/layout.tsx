import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { isAdmin } from '@/lib/auth';

export const metadata: Metadata = {
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'PudduPics',
  },
};

export default async function EditLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  if (!(await isAdmin())) {
    redirect('/admin');
  }

  return children;
}
