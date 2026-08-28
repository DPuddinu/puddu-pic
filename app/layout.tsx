import type { Metadata, Viewport } from 'next';
import { Suspense } from 'react';
import { Geist, Geist_Mono } from 'next/font/google';
import { ViewTransitions } from 'next-view-transitions';
import { Navbar } from '@/components/navbar';
import { ThemeProvider } from '@/components/providers/theme-provider';
import { Toaster } from '@/components/ui/sonner';
import { SwScopeGuard } from '@/components/sw-scope-guard';
import { AdminInitializer, FingerprintInitializer } from '@/lib/admin-initializer';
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

const APP_NAME = 'PudduPics';
const APP_DESCRIPTION = 'Share your best pictures with your clients';

export const metadata: Metadata = {
  applicationName: APP_NAME,
  title: {
    default: APP_NAME,
    template: `%s · ${APP_NAME}`
  },
  description: APP_DESCRIPTION,
  formatDetection: {
    telephone: false
  }
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#0a0a0a' }
  ]
};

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
              <SwScopeGuard />
              <AdminBootstrap />
              <FingerprintInitializer />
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
