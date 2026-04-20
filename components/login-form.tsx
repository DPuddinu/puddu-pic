'use client';

import { useState } from 'react';
import { useTransitionRouter } from 'next-view-transitions';
import { adminLogin } from '@/app/admin/actions';
import { Button } from '@/components/ui/button';
import { usePhotoStore } from '@/lib/store';
import { Input } from '@/components/ui/input';
import { to } from '@/lib/utils';
import { toast } from 'sonner';

export function LoginForm() {
  const [isLoading, setIsLoading] = useState(false);
  const router = useTransitionRouter();
  const setIsAdmin = usePhotoStore((state) => state.setIsAdmin);

  async function handleSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsLoading(true);

    const formData = new FormData(event.currentTarget);
    const { data, error } = await to(adminLogin(formData));

    if (error) {
      // toast.error is already called inside to()
    } else if (data?.success) {
      setIsAdmin(true);
      router.push('/');
      router.refresh();
    } else {
      toast.error(data?.error || 'Login failed');
    }
    setIsLoading(false);
  }

  return (
    <form onSubmit={handleSubmit} className='mt-8 space-y-6' suppressHydrationWarning>
      <div className='space-y-4 rounded-md'>
        <div>
          <label htmlFor='username' className='text-sm font-medium'>
            Username
          </label>
          <Input
            id='username'
            name='username'
            type='text'
            required
            className='mt-1'
            placeholder='Enter your username'
            suppressHydrationWarning
          />
        </div>
        <div>
          <label htmlFor='password' className='text-sm font-medium'>
            Password
          </label>
          <Input
            id='password'
            name='password'
            type='password'
            required
            className='mt-1'
            placeholder='••••••••'
            suppressHydrationWarning
          />
        </div>
      </div>

      <Button type='submit' className='w-full' disabled={isLoading} suppressHydrationWarning>
        {isLoading ? 'Logging in...' : 'Login'}
      </Button>
    </form>
  );
}
