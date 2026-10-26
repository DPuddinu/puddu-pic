'use client';

import Image from 'next/image';
import { useState } from 'react';
import { Check, Copy, Search, Star } from 'lucide-react';
import { AnimatePresence, LazyMotion, domAnimation, m } from 'motion/react';
import { toast } from 'sonner';
import { StarRating } from '@/features/gallery/components/star-rating';
import { SELECTION_COLORS, type SelectionColorName } from '@/features/gallery/lib/selection-colors';
import { HOME_ROLL } from '@/features/home/lib/home-photos';
import { cn } from '@/shared/lib/utils';
import { Reveal } from '@/shared/components/reveal';

type Sort = 'newest' | 'best';

const SORTS: { value: Sort; label: string }[] = [
  { value: 'newest', label: 'Newest' },
  { value: 'best', label: 'Best rated' },
];

const itemTransition = {
  opacity: { duration: 0.2 },
  scale: { type: 'spring' as const, bounce: 0.15, duration: 0.35 },
  layout: { type: 'spring' as const, bounce: 0.12, duration: 0.45 },
};

export function FeatureFilter() {
  const [query, setQuery] = useState('');
  const [minRating, setMinRating] = useState<number | null>(4);
  const [color, setColor] = useState<SelectionColorName | null>(null);
  const [sort, setSort] = useState<Sort>('best');
  const [copied, setCopied] = useState(false);

  const visible = HOME_ROLL.filter(
    (p) =>
      p.filename.toLowerCase().includes(query.trim().toLowerCase()) &&
      (minRating === null || p.rating >= minRating) &&
      (color === null || p.color === color),
  ).toSorted((a, b) =>
    sort === 'best' ? b.rating - a.rating || a.frame - b.frame : b.frame - a.frame,
  );

  const hasFilter = query.trim() !== '' || minRating !== null || color !== null;

  const clearAll = () => {
    setQuery('');
    setMinRating(null);
    setColor(null);
  };

  const copyFilenames = async () => {
    const list = visible.map((p) => p.filename).join(', ');
    try {
      await navigator.clipboard.writeText(list);
      setCopied(true);
      toast.success(`Copied ${visible.length} filename${visible.length === 1 ? '' : 's'}`, {
        description: list,
      });
      setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error('Couldn’t reach the clipboard. Select the filenames and copy them by hand.');
    }
  };

  return (
    <section className="mx-auto max-w-7xl px-4 py-24 sm:px-6 md:py-32">
      <Reveal className="grid gap-6 lg:grid-cols-12 lg:items-end lg:gap-10">
        <h2 className="font-display text-[clamp(2.25rem,4.4vw,3.75rem)] leading-[1] font-bold tracking-[-0.03em] text-balance font-stretch-expanded lg:col-span-7">
          Four hundred photos down to the twenty for the album.
        </h2>
        <p className="max-w-[52ch] text-lg leading-relaxed text-muted-foreground text-pretty lg:col-span-5">
          Filter by stars or colour, search by filename, sort the best to the top. When the pile
          looks right, copy the list of filenames and send it back to your photographer.
        </p>
      </Reveal>

      <Reveal
        className="mt-12 flex flex-wrap items-center gap-x-6 gap-y-4 border-y border-foreground/10 py-4"
        delay={0.08}
        y={16}
      >
        <label className="relative flex min-w-48 flex-1 items-center sm:max-w-64">
          <span className="sr-only">Search by filename</span>
          <Search
            className="pointer-events-none absolute left-3 size-4 text-muted-foreground"
            aria-hidden
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="DSC_04"
            className="h-10 w-full rounded-md border border-foreground/15 bg-background pr-3 pl-9 font-mono text-sm caret-red-500 placeholder:text-muted-foreground/60 focus-visible:border-foreground focus-visible:outline-none"
          />
        </label>

        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">At least</span>
          <StarRating
            rating={minRating ?? 0}
            onRate={(r) => setMinRating((current) => (current === r ? null : r))}
            size="sm"
            className="gap-2"
          />
        </div>

        <div className="flex items-center gap-2" role="group" aria-label="Filter by colour">
          {SELECTION_COLORS.map((c) => (
            <button
              key={c.name}
              type="button"
              aria-pressed={color === c.name}
              aria-label={`Only ${c.name}`}
              onClick={() => setColor((current) => (current === c.name ? null : c.name))}
              className={cn(
                'size-5 cursor-pointer rounded-full ring-offset-2 ring-offset-background transition-[transform,opacity] duration-150 ease-(--ease-out-strong) active:scale-90',
                c.class,
                color === c.name ? 'ring-2 ring-foreground' : 'opacity-45 hover:opacity-100',
              )}
            />
          ))}
        </div>

        <div className="flex rounded-md bg-muted p-0.5 text-sm" role="group" aria-label="Sort">
          {SORTS.map((s) => (
            <button
              key={s.value}
              type="button"
              aria-pressed={sort === s.value}
              onClick={() => setSort(s.value)}
              className={cn(
                'cursor-pointer rounded-[5px] px-3 py-1.5 transition-colors duration-150',
                sort === s.value
                  ? 'bg-background font-medium text-foreground shadow-[0_1px_2px_oklch(0_0_0/0.08)]'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {s.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void copyFilenames()}
          disabled={visible.length === 0}
          className="ml-auto inline-flex h-10 cursor-pointer items-center gap-2 rounded-md bg-foreground px-4 text-sm font-semibold text-background transition-[transform,opacity] duration-150 ease-(--ease-out-strong) active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40"
        >
          {copied ? (
            <Check className="size-4" aria-hidden />
          ) : (
            <Copy className="size-4" aria-hidden />
          )}
          {`Copy ${visible.length} filename${visible.length === 1 ? '' : 's'}`}
        </button>
      </Reveal>

      <LazyMotion features={domAnimation}>
        <Reveal className="mt-8 min-h-64" delay={0.16} amount={0.15}>
          <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            <AnimatePresence mode="popLayout" initial={false}>
              {visible.map((photo) => {
                const dot = SELECTION_COLORS.find((c) => c.name === photo.color);
                return (
                  <m.li
                    key={photo.id}
                    layout
                    initial={{ opacity: 0, scale: 0.94 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.94 }}
                    transition={itemTransition}
                  >
                    <div className="relative aspect-4/5 overflow-hidden rounded-[3px] bg-muted">
                      <Image
                        src={photo.src}
                        alt={photo.alt}
                        fill
                        sizes="(min-width: 1024px) 200px, 30vw"
                        className="object-cover"
                      />
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-[11px] text-muted-foreground">
                        {photo.filename}
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        <span className="flex items-center gap-0.5 text-[11px] font-medium tabular-nums">
                          {photo.rating}
                          <Star className="size-3 fill-current" aria-label="stars" />
                        </span>
                        {dot && (
                          <span aria-hidden className={cn('size-2 rounded-full', dot.class)} />
                        )}
                      </span>
                    </div>
                  </m.li>
                );
              })}
            </AnimatePresence>
          </ul>
          {visible.length === 0 ? (
            <div className="flex min-h-64 flex-col items-center justify-center gap-3 text-center">
              <p className="text-muted-foreground">Nothing on this roll matches.</p>
              <button
                type="button"
                onClick={clearAll}
                className="cursor-pointer text-sm font-medium underline underline-offset-4"
              >
                Clear filters
              </button>
            </div>
          ) : null}
          {hasFilter && visible.length > 0 && (
            <p className="mt-6 text-sm text-muted-foreground tabular-nums">
              Showing {visible.length} of {HOME_ROLL.length}.{' '}
              <button
                type="button"
                onClick={clearAll}
                className="cursor-pointer font-medium text-foreground underline underline-offset-4"
              >
                Show all
              </button>
            </p>
          )}
        </Reveal>
      </LazyMotion>
    </section>
  );
}
