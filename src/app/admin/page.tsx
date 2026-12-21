import { verifySession } from '@/data/session';
import { LoginForm } from '@/features/admin/components/login-form';
import { Suspense } from 'react';
import { getAdminGalleries } from '@/data/galleries';
import { getAdminStorageUsage } from '@/data/storage';
import { listAdminR2Buckets } from '@/data/r2-buckets';
import { GalleriesList } from '@/features/admin/components/galleries-list';

export default function AdminPage() {
  return (
    <Suspense fallback={<AdminPageSkeleton />}>
      <AdminPageContent />
    </Suspense>
  );
}

async function AdminPageContent() {
  const admin = (await verifySession()).isAdmin;

  if (admin) {
    return <AdminContentPage />;
  }

  return <AdminLoginContent />;
}

function AdminContentPage() {
  return (
    <Suspense fallback={<GalleriesSkeleton />}>
      <AdminContent />
    </Suspense>
  );
}

async function AdminContent() {
  const [initialGalleries, initialStorageUsage, initialBuckets] = await Promise.all([
    getAdminGalleries(),
    getAdminStorageUsage(),
    listAdminR2Buckets(),
  ]);

  return (
    <GalleriesList
      initialGalleries={initialGalleries}
      initialStorageUsage={initialStorageUsage}
      initialBuckets={initialBuckets}
    />
  );
}

function AdminLoginContent() {
  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center bg-zinc-50 px-4 dark:bg-black">
      <div className="w-full max-w-md space-y-8 rounded-2xl border bg-card p-8 shadow-sm">
        <div className="text-center">
          <h1 className="text-2xl font-bold tracking-tight">Admin Login</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Enter your credentials to access admin features
          </p>
        </div>

        <LoginForm />
      </div>
    </div>
  );
}

function AdminPageSkeleton() {
  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center bg-zinc-50 px-4 dark:bg-black">
      <div className="w-full max-w-md space-y-8 rounded-2xl border bg-card p-8 shadow-sm">
        <div className="space-y-2 text-center">
          <div className="mx-auto h-8 w-40 rounded skeleton" />
          <div className="mx-auto h-4 w-64 rounded skeleton" />
        </div>
        <div className="mt-8 space-y-6">
          <div className="space-y-4">
            <div className="h-4 w-20 rounded skeleton" />
            <div className="h-10 w-full rounded skeleton" />
            <div className="h-4 w-20 rounded skeleton" />
            <div className="h-10 w-full rounded skeleton" />
          </div>
          <div className="h-10 w-full rounded skeleton" />
        </div>
      </div>
    </div>
  );
}

function GalleriesSkeleton() {
  return (
    <div className="container mx-auto py-8 px-4">
      <div className="flex flex-col gap-8">
        <div className="h-8 w-48 rounded skeleton" />
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={`gallery-skeleton-${i.toString()}`}
              className="aspect-video w-full rounded-xl skeleton"
            />
          ))}
        </div>
      </div>
    </div>
  );
}
