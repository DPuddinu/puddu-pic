'use client';

import Image from 'next/image';
import { useRef, useState } from 'react';
import { Check, Download, FileArchive } from 'lucide-react';
import {
  LazyMotion,
  animate,
  domAnimation,
  m,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useTransform,
  type AnimationPlaybackControls,
  type MotionValue,
} from 'motion/react';
import { HOME_ROLL, type HomePhoto } from '@/features/home/lib/home-photos';
import { Reveal } from '@/shared/components/reveal';
import { cn } from '@/shared/lib/utils';

const PICKS = HOME_ROLL.filter((p) => p.color === 'red' || p.color === 'yellow');

type Phase = 'idle' | 'running' | 'done';

function FannedPick({
  photo,
  index,
  spread,
}: {
  readonly photo: HomePhoto;
  readonly index: number;
  readonly spread: MotionValue<number>;
}) {
  const x = useTransform(spread, [0, 1], [`${index * -75}%`, '0%']);
  const rotate = useTransform(spread, [0, 1], [0, index % 2 === 0 ? -2 : 2]);

  return (
    <m.div
      style={{ zIndex: PICKS.length - index, x, rotate }}
      className="relative aspect-4/5 w-1/4 max-w-36 overflow-hidden rounded-[3px] bg-muted shadow-[0_8px_24px_-12px_oklch(0_0_0/0.5)] outline-4 outline-background"
    >
      <Image src={photo.src} alt={photo.alt} fill sizes="144px" className="object-cover" />
    </m.div>
  );
}

export function FeatureDownload() {
  const reduceMotion = useReducedMotion();
  const progress = useMotionValue(0);
  const controlsRef = useRef<AnimationPlaybackControls | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [done, setDone] = useState(0);
  const fanRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: fanRef, offset: ['start 0.95', 'start 0.45'] });
  const staticSpread = useMotionValue(1);
  const fanProgress = reduceMotion ? staticSpread : scrollYProgress;

  const start = () => {
    if (phase === 'running') return;
    controlsRef.current?.stop();
    progress.set(0);
    setPhase('running');
    setDone(0);
    controlsRef.current = animate(progress, 1, {
      duration: reduceMotion ? 0.4 : 1.8,
      ease: 'linear',
      onUpdate: (value) => setDone(Math.floor(value * PICKS.length)),
      onComplete: () => {
        setDone(PICKS.length);
        setPhase('done');
      },
    });
  };

  const label =
    phase === 'idle'
      ? `Download ${PICKS.length} photos`
      : phase === 'running'
        ? `Downloading ${done}/${PICKS.length}…`
        : 'Download complete';

  return (
    <section className="border-t border-foreground/10">
      <div className="mx-auto grid max-w-7xl gap-14 px-4 py-24 sm:px-6 md:py-32 lg:grid-cols-12 lg:gap-10">
        <Reveal className="lg:col-span-5">
          <h2 className="font-display text-[clamp(2.25rem,4.4vw,3.75rem)] leading-[1] font-bold tracking-[-0.03em] text-balance font-stretch-expanded">
            Take them home, full size.
          </h2>
          <p className="mt-6 max-w-[48ch] text-lg leading-relaxed text-muted-foreground text-pretty">
            Save one photo straight from the grid, or everything you’ve filtered as a single ZIP.
            Small sets are zipped right in your browser; big ones are packed on the server first, so
            even the whole wedding comes down in one file.
          </p>
        </Reveal>

        <div className="lg:col-span-6 lg:col-start-7 lg:pt-4">
          <LazyMotion features={domAnimation}>
            <div ref={fanRef} className="flex -space-x-6">
              {PICKS.map((photo, i) => (
                <FannedPick key={photo.id} photo={photo} index={i} spread={fanProgress} />
              ))}
            </div>
          </LazyMotion>

          <div className="mt-10 max-w-md">
            <button
              type="button"
              onClick={start}
              aria-disabled={phase === 'running'}
              className="group relative inline-flex h-12 w-full cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-md bg-foreground px-5 text-sm font-semibold text-background transition-transform duration-150 ease-(--ease-out-strong) active:scale-[0.98] aria-disabled:cursor-progress"
            >
              <LazyMotion features={domAnimation}>
                <m.div
                  aria-hidden
                  style={{ scaleX: progress, transformOrigin: 'left' }}
                  className={cn(
                    'absolute inset-0 bg-red-500 transition-opacity duration-300',
                    phase === 'idle' ? 'opacity-0' : 'opacity-100',
                  )}
                />
              </LazyMotion>
              <span className="relative flex items-center gap-2 tabular-nums" aria-live="polite">
                {phase === 'done' ? (
                  <Check className="size-4" aria-hidden />
                ) : (
                  <Download className="size-4" aria-hidden />
                )}
                {label}
              </span>
            </button>
            <div
              className={cn(
                'mt-3 flex items-center gap-2 text-sm text-muted-foreground transition-opacity duration-300',
                phase === 'done' ? 'opacity-100' : 'opacity-0',
              )}
              inert={phase !== 'done'}
            >
              <FileArchive className="size-4" aria-hidden />
              <span className="font-mono text-[13px]">giulia-and-marco.zip</span>
              <span>· {PICKS.length} photos</span>
              <button
                type="button"
                onClick={start}
                className="ml-auto cursor-pointer font-medium text-foreground underline underline-offset-4"
              >
                Again
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
