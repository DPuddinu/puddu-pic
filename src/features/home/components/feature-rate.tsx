'use client';

import Image from 'next/image';
import { useRef, useState } from 'react';
import {
  AnimatePresence,
  LazyMotion,
  domAnimation,
  m,
  useReducedMotion,
  useScroll,
  useTransform,
} from 'motion/react';
import { Reveal } from '@/shared/components/reveal';
import { StarRating } from '@/features/gallery/components/star-rating';
import { SELECTION_COLORS, type SelectionColorName } from '@/features/gallery/lib/selection-colors';
import { HOME_FEATURE_PHOTO, HOME_ROLL } from '@/features/home/lib/home-photos';
import { cn } from '@/shared/lib/utils';

const OTHER_RATINGS = [5, 4, 5, 5, 4];

export function FeatureRate() {
  const [rating, setRating] = useState(0);
  const [color, setColor] = useState<SelectionColorName | undefined>('red');

  const all = rating > 0 ? [...OTHER_RATINGS, rating] : OTHER_RATINGS;
  const average = all.reduce((sum, r) => sum + r, 0) / all.length;
  const activeColor = SELECTION_COLORS.find((c) => c.name === color);

  const reduceMotion = useReducedMotion();
  const frameRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: frameRef, offset: ['start end', 'end start'] });
  const photoY = useTransform(scrollYProgress, [0, 1], reduceMotion ? ['0%', '0%'] : ['-6%', '6%']);

  return (
    <section className="dark bg-film text-foreground">
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-24 sm:px-6 md:py-32 lg:grid-cols-12 lg:gap-16">
        <LazyMotion features={domAnimation}>
          <Reveal className="relative mx-auto w-full max-w-sm lg:col-span-5 lg:max-w-none">
            <div
              ref={frameRef}
              className="relative aspect-2/3 overflow-hidden rounded-sm bg-neutral-900"
            >
              <m.div style={{ y: photoY }} className="absolute inset-x-0 -inset-y-[8%]">
                <Image
                  src={HOME_FEATURE_PHOTO.src}
                  alt={HOME_FEATURE_PHOTO.alt}
                  fill
                  sizes="(min-width: 1024px) 40vw, 90vw"
                  className="object-cover"
                />
              </m.div>
              <AnimatePresence>
                {activeColor && (
                  <m.span
                    key={activeColor.name}
                    aria-hidden
                    initial={{ opacity: 0, scale: 0.6 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.8, transition: { duration: 0.12 } }}
                    transition={{ type: 'spring', duration: 0.35, bounce: 0.3 }}
                    className={cn(
                      'absolute top-4 right-4 size-5 rounded-full shadow-[0_1px_3px_oklch(0_0_0/0.4)] ring-2 ring-white/90',
                      activeColor.class,
                    )}
                  />
                )}
              </AnimatePresence>
            </div>
            <div className="mt-3 flex items-center justify-between font-mono text-xs text-muted-foreground">
              <span>{HOME_FEATURE_PHOTO.filename}</span>
              <span className="tabular-nums">1 / {HOME_ROLL.length}</span>
            </div>
          </Reveal>
        </LazyMotion>

        <Reveal className="lg:col-span-6 lg:col-start-7" delay={0.12}>
          <h2 className="font-display text-[clamp(2.25rem,4.4vw,3.75rem)] leading-[1] font-bold tracking-[-0.03em] text-balance font-stretch-expanded">
            Star it. Tag it. Come back to it.
          </h2>
          <p className="mt-6 max-w-[52ch] text-lg leading-relaxed text-muted-foreground text-pretty">
            Open any photo full screen, swipe through the set, pinch to zoom in on faces. Stars are
            saved on your device, so there’s nothing to sign up for, and everyone who rates adds to
            the photo’s average.
          </p>

          <div className="mt-10 space-y-8 border-t border-white/10 pt-8">
            <div>
              <p className="text-sm text-muted-foreground">Your stars</p>
              <div className="mt-1 flex flex-wrap items-center gap-x-6 gap-y-2">
                <StarRating
                  rating={rating}
                  onRate={(r) => setRating((current) => (current === r ? 0 : r))}
                  size="lg"
                  className="-ml-1.5"
                />
                <p aria-live="polite" className="text-sm text-muted-foreground tabular-nums">
                  {average.toFixed(1)} average from {all.length} people
                </p>
              </div>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Colour tag, shared with everyone</p>
              <div className="mt-3 flex gap-3">
                {SELECTION_COLORS.map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    aria-pressed={color === c.name}
                    aria-label={`Tag ${c.name}`}
                    onClick={() => setColor((current) => (current === c.name ? undefined : c.name))}
                    className={cn(
                      'size-8 cursor-pointer rounded-full ring-offset-2 ring-offset-film transition-[transform,opacity] duration-150 ease-(--ease-out-strong) active:scale-90',
                      c.class,
                      color === c.name ? 'ring-2 ring-white' : 'opacity-50 hover:opacity-100',
                    )}
                  />
                ))}
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
