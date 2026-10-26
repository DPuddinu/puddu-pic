'use client';

import { useState } from 'react';
import { useTransitionRouter } from 'next-view-transitions';
import { Button } from '@/shared/ui/button';
import { useClientSession } from '@/shared/components/providers/client-session';
import { Input } from '@/shared/ui/input';
import { toast } from 'sonner';

export function LoginForm() {
  const [isLoading, setIsLoading] = useState(false);
  const router = useTransitionRouter();
  const { setIsAdmin } = useClientSession();

  async function handleSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsLoading(true);

    const formData = new FormData(event.currentTarget);
    const username = String(formData.get('username') ?? '');
    const password = String(formData.get('password') ?? '');

    const outcome = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    })
      .then(async (response) => {
        if (!response.ok) {
          const payload = (await response.json().catch(() => null)) as { error?: string } | null;
          return { ok: false as const, error: payload?.error || 'Login failed' };
        }
        const payload = (await response.json()) as { success?: boolean; error?: string };
        if (!payload.success) {
          return { ok: false as const, error: payload.error || 'Login failed' };
        }
        return { ok: true as const };
      })
      .catch(() => ({ ok: false as const, error: 'Login failed' }))
      .finally(() => {
        setIsLoading(false);
      });

    if (!outcome.ok) {
      toast.error(outcome.error);
      return;
    }

    setIsAdmin(true);
    router.push('/admin');
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="mt-8 space-y-6" suppressHydrationWarning>
      <div className="space-y-4 rounded-md">
        <div>
          <label htmlFor="username" className="text-sm font-medium">
            Username
          </label>
          <Input
            id="username"
            name="username"
            type="text"
            required
            className="mt-1"
            placeholder="Enter your username"
            suppressHydrationWarning
          />
        </div>
        <div>
          <label htmlFor="password" className="text-sm font-medium">
            Password
          </label>
          <Input
            id="password"
            name="password"
            type="password"
            required
            className="mt-1"
            placeholder="Enter your password"
            suppressHydrationWarning
          />
        </div>
      </div>

      <Button type="submit" className="w-full" disabled={isLoading}>
        {isLoading ? 'Signing in…' : 'Sign in'}
      </Button>
    </form>
  );
}
