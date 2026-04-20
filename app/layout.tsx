import type { Metadata } from 'next';

import { Geist, Geist_Mono } from 'next/font/google';
import { Navbar } from '@/components/navbar';
import { ConvexClientProvider } from '@/components/providers/convex-provider';
import { AdminInitializer } from '@/lib/admin-initializer';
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

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <ViewTransitions>
      <html
        lang='en'
        className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
        suppressHydrationWarning
      >
        <body className='min-h-full flex flex-col'>
          <ThemeProvider attribute='class' defaultTheme='system' enableSystem disableTransitionOnChange>
            <ConvexClientProvider>
              <AdminInitializer />
              <Suspense>
                <Navbar />
              </Suspense>
              <Suspense>
                {children}
              </Suspense>
              <Toaster position='top-right' closeButton />
            </ConvexClientProvider>
          </ThemeProvider>
        </body>
      </html>
    </ViewTransitions>
  );
}
