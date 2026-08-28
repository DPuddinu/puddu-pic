import Link from 'next/link';
import { isAdmin } from '@/lib/auth';

export default async function OfflinePage() {
  const admin = await isAdmin();

  return (
    <main className='mx-auto flex min-h-[70vh] w-full max-w-lg flex-col items-center justify-center gap-4 px-6 text-center'>
      <h1 className='text-2xl font-semibold tracking-tight'>You&apos;re offline</h1>
      <p className='text-sm text-muted-foreground'>
        {admin
          ? 'Galleries need a connection. Local photo editing still works from files on this device.'
          : 'Galleries need a connection. Try again when you are back online.'}
      </p>
      {admin && (
        <Link
          href='/edit'
          className='inline-flex h-10 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground'
        >
          Open editor
        </Link>
      )}
    </main>
  );
}
