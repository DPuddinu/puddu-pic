'use client';

import { SubmitEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { adminLogin } from './actions';
import { Button } from '@/components/ui/button';
import { usePhotoStore } from '@/lib/store';

export default function AdminLoginPage() {
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const router = useRouter();
  const setIsAdmin = usePhotoStore((state) => state.setIsAdmin);

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsLoading(true);
    setError(null);

    const formData = new FormData(event.currentTarget);
    const result = await adminLogin(formData);

    if (result.success) {
      setIsAdmin(true);
      router.push('/galleries');
    } else {
      setError(result.error || 'Login failed');
    }
    setIsLoading(false);
  }

  return (
    <div className='flex min-h-[calc(100vh-4rem)] items-center justify-center bg-zinc-50 px-4 dark:bg-black'>
      <div className='w-full max-w-md space-y-8 rounded-2xl border bg-card p-8 shadow-sm'>
        <div className='text-center'>
          <h1 className='text-2xl font-bold tracking-tight'>Admin Login</h1>
          <p className='mt-2 text-sm text-muted-foreground'>
            Enter your credentials to access admin features
          </p>
        </div>

        <form onSubmit={handleSubmit} className='mt-8 space-y-6'>
          <div className='space-y-4 rounded-md'>
            <div>
              <label htmlFor='username' className='text-sm font-medium'>
                Username
              </label>
              <input
                id='username'
                name='username'
                type='text'
                required
                className='mt-1 block w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2'
                placeholder='Enter your username'
              />
            </div>
            <div>
              <label htmlFor='password' className='text-sm font-medium'>
                Password
              </label>
              <input
                id='password'
                name='password'
                type='password'
                required
                className='mt-1 block w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2'
                placeholder='••••••••'
              />
            </div>
          </div>

          {error && (
            <div className='rounded-md bg-destructive/10 p-3 text-sm text-destructive'>
              {error}
            </div>
          )}

          <Button type='submit' className='w-full' disabled={isLoading}>
            {isLoading ? 'Logging in...' : 'Login'}
          </Button>
        </form>
      </div>
    </div>
  );
}
