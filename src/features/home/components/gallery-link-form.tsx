'use client';

import { useId, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useTransitionRouter } from 'next-view-transitions';
import { parseGalleryLink } from '@/features/home/lib/parse-gallery-link';
import { cn } from '@/shared/lib/utils';

interface GalleryLinkFormProps {
  readonly label: string;
  readonly className?: string;
}

export function GalleryLinkForm({ label, className }: GalleryLinkFormProps) {
  const router = useTransitionRouter();
  const inputId = useId();
  const errorId = useId();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const slug = parseGalleryLink(value);
    if (!slug) {
      setError(
        'That doesn’t look like a gallery link. Paste the full link, or the name after /gallery/.',
      );
      return;
    }
    router.push(`/gallery/${slug}`);
  };

  return (
    <form onSubmit={handleSubmit} noValidate className={cn('w-full max-w-md', className)}>
      <label htmlFor={inputId} className="mb-2 block text-sm font-medium">
        {label}
      </label>
      <div className="flex gap-2">
        <input
          id={inputId}
          type="text"
          inputMode="url"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="…/gallery/your-gallery-name"
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            if (error) setError(null);
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className="h-12 min-w-0 flex-1 rounded-md border border-foreground/20 bg-background px-4 text-base caret-red-500 transition-[border-color] duration-150 placeholder:text-muted-foreground/70 focus-visible:border-foreground focus-visible:outline-none aria-invalid:border-red-500"
        />
        <button
          type="submit"
          disabled={!value.trim()}
          className="inline-flex h-12 shrink-0 cursor-pointer items-center gap-2 rounded-md bg-foreground px-5 text-sm font-semibold text-background transition-[transform,opacity] duration-150 ease-(--ease-out-strong) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40"
        >
          Open
          <ArrowRight className="size-4" aria-hidden />
        </button>
      </div>
      <p id={errorId} role="alert" className="mt-2 min-h-5 text-sm text-red-600 dark:text-red-400">
        {error}
      </p>
    </form>
  );
}
