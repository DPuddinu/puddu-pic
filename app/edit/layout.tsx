import type { Metadata } from 'next';

export const metadata: Metadata = {
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'PudduPics',
  },
};

export default function EditLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
