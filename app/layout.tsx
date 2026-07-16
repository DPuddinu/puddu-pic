import type { Metadata } from 'next';

import { Geist, Geist_Mono } from 'next/font/google';
import { Navbar } from '@/components/navbar';
import { AdminInitializer } from '@/lib/admin-initializer';
import { isAdmin } from '@/lib/auth';
import './globals.css';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin']
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin']
});

export const metadata: Metadata = {
  title: 'PudduPics',
  description: 'Share your best pictures with your clients'
};

import { ThemeProvider } from '@/components/providers/theme-provider';
import { Toaster } from '@/components/ui/sonner';
import { Suspense } from 'react';

import { ViewTransitions } from 'next-view-transitions';

async function AdminBootstrap() {
  const admin = await isAdmin();
  return <AdminInitializer isAdmin={admin} />;
}

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang='en'
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className='min-h-full flex flex-col'>
        <ThemeProvider attribute='class' defaultTheme='system' enableSystem disableTransitionOnChange>
          <Suspense>
            <ViewTransitions>
              <AdminBootstrap />
              <Navbar />
              {children}
              <Toaster position='top-right' closeButton />
            </ViewTransitions>
          </Suspense>
        </ThemeProvider>
      </body>
    </html>
  );
}
