'use client';

import { useRef, useState, type FormEvent } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { unlockReviewerGallery } from '@/features/gallery/actions/unlock-reviewer-gallery';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';

export function ReviewerPasswordForm({
  token,
  galleryName,
  limited = false,
}: {
  readonly token: string;
  readonly galleryName: string;
  readonly limited?: boolean;
}) {
  const passwordRef = useRef<HTMLInputElement>(null);
  const requestIdRef = useRef(0);
  const [pending, setPending] = useState(false);
  const [wrong, setWrong] = useState(false);
  const [rateLimited, setRateLimited] = useState(limited);
  const title = galleryName.trim() === '' ? 'Reviewer gallery' : galleryName;
  const showLimited = rateLimited;
  const showWrong = !showLimited && wrong;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (showLimited || pending) return;
    const password = passwordRef.current?.value ?? '';
    if (!password) return;

    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    setPending(true);
    setWrong(false);

    let result: Awaited<ReturnType<typeof unlockReviewerGallery>> | undefined;
    let submitError: unknown;
    try {
      result = await unlockReviewerGallery({ token, password });
    } catch (error) {
      submitError = error;
    }

    if (requestId !== requestIdRef.current) return;

    if (submitError !== undefined) {
      setPending(false);
      unstable_rethrow(submitError);
      return;
    }

    if (result?.status === 429) {
      setRateLimited(true);
      setPending(false);
      return;
    }
    setWrong(true);
    passwordRef.current?.focus();
    setPending(false);
  }

  return (
    <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center bg-zinc-50 px-4 dark:bg-black">
      <div className="w-full max-w-96 space-y-6">
        <div className="space-y-2 text-center">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="text-muted-foreground text-sm">
            Enter the reviewer password from your photographer.
          </p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="password" className="text-sm font-medium">
              Password
            </label>
            <Input
              ref={passwordRef}
              id="password"
              name="password"
              type="password"
              required
              autoComplete="current-password"
              autoFocus={showWrong}
              disabled={showLimited || pending}
              className="mt-1 text-base"
            />
          </div>
          {showWrong ? (
            <p className="text-destructive text-sm" role="alert">
              That password is wrong.
            </p>
          ) : null}
          {showLimited ? (
            <p className="text-destructive text-sm" role="alert">
              Too many attempts. Try again later.
            </p>
          ) : null}
          <Button type="submit" disabled={showLimited || pending} className="h-11 w-full md:w-auto">
            Continue
          </Button>
        </form>
      </div>
    </div>
  );
}
