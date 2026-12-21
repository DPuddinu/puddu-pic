import type { Metadata, Viewport } from 'next';
import { Suspense } from 'react';
import { Archivo, Geist, Geist_Mono } from 'next/font/google';
import { ViewTransitions } from 'next-view-transitions';
import { Navbar } from '@/shared/components/navbar';
import { ThemeProvider } from '@/shared/components/providers/theme-provider';
import { Toaster } from '@/shared/ui/sonner';
import { ClientSessionProvider } from '@/shared/components/providers/client-session';
import { verifySession } from '@/data/session';
import { readGalleryFingerprintId } from '@/data/gallery-fingerprint';
import './globals.css';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

const archivo = Archivo({
  variable: '--font-archivo',
  subsets: ['latin'],
  axes: ['wdth'],
});

const APP_NAME = 'PudduPics';
const APP_DESCRIPTION =
  'Share an Easy gallery with one link, or a Pro gallery with a viewer link and a reviewer link.';

export const metadata: Metadata = {
  applicationName: APP_NAME,
  title: {
    default: 'PudduPics · Private proof galleries',
    template: `%s · ${APP_NAME}`,
  },
  description: APP_DESCRIPTION,
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#0a0a0a' },
  ],
};

async function SessionBoundary({ children }: Readonly<{ children: React.ReactNode }>) {
  const { isAdmin } = await verifySession();
  const fingerprint = (await readGalleryFingerprintId()) ?? null;
  return (
    <ClientSessionProvider isAdmin={isAdmin} fingerprint={fingerprint}>
      {children}
    </ClientSessionProvider>
  );
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${archivo.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col">
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <Suspense>
            <ViewTransitions>
              <SessionBoundary>
                <Navbar />
                {children}
                <Toaster position="top-right" closeButton />
              </SessionBoundary>
            </ViewTransitions>
          </Suspense>
        </ThemeProvider>
      </body>
    </html>
  );
}
