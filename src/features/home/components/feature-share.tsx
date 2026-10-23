'use client';

import Image from 'next/image';
import { useState } from 'react';
import { ChevronDown, Link2 } from 'lucide-react';
import { AnimatePresence, LazyMotion, domAnimation, m, useReducedMotion } from 'motion/react';
import { HOME_ROLL } from '@/features/home/lib/home-photos';
import { cn } from '@/shared/lib/utils';

const PREVIEW = HOME_ROLL.slice(0, 6);
const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1];

export function FeatureShare() {
  const [open, setOpen] = useState(true);
  const reduceMotion = useReducedMotion();

  return (
    <section className="mx-auto grid max-w-7xl gap-12 px-4 pt-12 pb-24 sm:px-6 md:pt-16 md:pb-32 lg:grid-cols-12 lg:gap-10">
      <div className="lg:col-span-6 lg:pt-6">
        <h2 className="font-display text-[clamp(2.25rem,4.4vw,3.75rem)] leading-[1] font-bold tracking-[-0.03em] text-balance font-stretch-expanded">
          One link. No app, no account, no password.
        </h2>
        <p className="mt-6 max-w-[52ch] text-lg leading-relaxed text-muted-foreground text-pretty">
          Your photographer sends a single link. Open it on your phone at the reception or on the
          laptop a week later; it goes straight to your photos, and anyone you forward it to sees
          the same gallery.
        </p>
      </div>

      <LazyMotion features={domAnimation}>
        <div className="lg:col-span-5 lg:col-start-8">
          <div className="max-w-md rounded-2xl rounded-bl-sm bg-muted px-5 py-4">
            <p className="text-[15px] leading-relaxed">
              They’re ready! Have a look and mark the ones you want for the album.
            </p>
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              className="mt-3 flex w-full cursor-pointer items-center gap-3 rounded-lg border border-foreground/10 bg-background px-3 py-2.5 text-left transition-transform duration-150 ease-(--ease-out-strong) active:scale-[0.98]"
            >
              <Link2 className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1 truncate font-mono text-[13px]">
                /gallery/giulia-and-marco
              </span>
              <ChevronDown
                aria-hidden
                className={cn(
                  'size-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-(--ease-out-strong)',
                  open && 'rotate-180',
                )}
              />
            </button>
          </div>

          <AnimatePresence initial={false}>
            {open && (
              <m.div
                key="preview"
                initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.15 } }}
                transition={{ duration: 0.3, ease: EASE_OUT }}
                style={{ transformOrigin: 'top left' }}
                className="mt-4 max-w-md overflow-hidden rounded-xl border border-foreground/10 bg-background shadow-[0_16px_40px_-20px_oklch(0_0_0/0.35)]"
              >
                <div className="flex items-baseline justify-between px-4 pt-4 pb-3">
                  <p className="font-display font-bold tracking-[-0.02em] font-stretch-expanded">
                    Giulia &amp; Marco
                  </p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {HOME_ROLL.length} photos
                  </p>
                </div>
                <div className="grid grid-cols-3 gap-1 px-1 pb-1">
                  {PREVIEW.map((photo, i) => (
                    <m.div
                      key={photo.id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ duration: 0.25, delay: 0.08 + i * 0.04 }}
                      className="relative aspect-4/5 overflow-hidden rounded-[3px] bg-muted"
                    >
                      <Image
                        src={photo.src}
                        alt={photo.alt}
                        fill
                        sizes="150px"
                        className="object-cover"
                      />
                    </m.div>
                  ))}
                </div>
              </m.div>
            )}
          </AnimatePresence>
        </div>
      </LazyMotion>
    </section>
  );
}
