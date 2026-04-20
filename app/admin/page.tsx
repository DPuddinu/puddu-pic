import { isAdmin } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { LoginForm } from '@/components/login-form';
import { Suspense } from 'react';

export default async function AdminLoginPage() {
  return (
    <Suspense>
      <AdminLoginContent />
    </Suspense>
  );
}

async function AdminLoginContent() {
  const admin = await isAdmin();

  if (admin) {
    redirect('/');
  }

  return (
    <div className='flex min-h-[calc(100vh-4rem)] items-center justify-center bg-zinc-50 px-4 dark:bg-black'>
      <div className='w-full max-w-md space-y-8 rounded-2xl border bg-card p-8 shadow-sm'>
        <div className='text-center'>
          <h1 className='text-2xl font-bold tracking-tight'>Admin Login</h1>
          <p className='mt-2 text-sm text-muted-foreground'>Enter your credentials to access admin features</p>
        </div>

        <LoginForm />
      </div>
    </div>
  );
}
