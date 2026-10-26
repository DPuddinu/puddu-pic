'use client';

import Image from 'next/image';
import { useId, useState } from 'react';
import {
  AnimatePresence,
  LazyMotion,
  domAnimation,
  m,
  useReducedMotion,
  useScroll,
  useTransform,
} from 'motion/react';
import { SELECTION_COLORS, type SelectionColorName } from '@/features/gallery/lib/selection-colors';
import { HOME_ROLL, type HomePhoto } from '@/features/home/lib/home-photos';
import { MARK_TEXT_CLASS } from '@/features/home/lib/mark-colors';
import { cn } from '@/shared/lib/utils';

type Marks = Partial<Record<string, SelectionColorName>>;

const INITIAL_MARKS: Marks = { walk: 'red', petals: 'red', shadows: 'yellow' };
const STRIP_SIZE = 4;
const STRIP_TILT = ['-rotate-[0.6deg]', 'rotate-[0.4deg]', '-rotate-[0.2deg]'];
const MARK_TILT = ['-rotate-2', 'rotate-1', '-rotate-1', 'rotate-2'];

const STRIPS = Array.from({ length: Math.ceil(HOME_ROLL.length / STRIP_SIZE) }, (_, i) =>
  HOME_ROLL.slice(i * STRIP_SIZE, i * STRIP_SIZE + STRIP_SIZE),
);

function Sprockets() {
  return (
    <div
      aria-hidden
      className="h-1.5 bg-[repeating-linear-gradient(90deg,oklch(0.93_0.01_80/0.85)_0_7px,transparent_7px_17px)] bg-position-[4px_0] rounded-[1px]"
    />
  );
}

const INITIAL_ORDER = Object.keys(INITIAL_MARKS);

function PencilMark({
  color,
  index,
  delay,
}: {
  color: SelectionColorName;
  index: number;
  delay: number;
}) {
  const reduceMotion = useReducedMotion();

  return (
    <m.svg
      aria-hidden
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className={cn(
        'pointer-events-none absolute -inset-1.5 size-[calc(100%+0.75rem)] overflow-visible',
        MARK_TEXT_CLASS[color],
        MARK_TILT[index % MARK_TILT.length],
      )}
      exit={{ opacity: 0, transition: { duration: 0.12 } }}
    >
      <m.rect
        x="1"
        y="1"
        width="98"
        height="98"
        rx="5"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
        initial={reduceMotion ? { opacity: 0 } : { pathLength: 0, opacity: 1 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{
          pathLength: { duration: 0.45, ease: [0.23, 1, 0.32, 1], delay },
          opacity: { duration: 0.2, delay: reduceMotion ? delay : 0 },
        }}
      />
    </m.svg>
  );
}

function Frame({
  photo,
  mark,
  index,
  markDelay,
  onToggle,
}: {
  photo: HomePhoto;
  mark?: SelectionColorName;
  index: number;
  markDelay: number;
  onToggle: () => void;
}) {
  return (
    <div className="relative">
      <div className="mb-1 flex justify-between font-mono text-[9px] leading-none tracking-wider text-film-edge/80 tabular-nums select-none">
        <span>{photo.frame}</span>
        <span className="hidden sm:inline">▸{photo.frame}A</span>
      </div>
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={mark !== undefined}
        aria-label={`Frame ${photo.frame}: ${photo.alt}${mark ? `, marked ${mark}` : ''}`}
        className="group/frame relative block aspect-3/2 w-full cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-film-edge focus-visible:ring-offset-2 focus-visible:ring-offset-film"
      >
        <span className="absolute inset-0 overflow-hidden bg-neutral-800">
          <Image
            src={photo.src}
            alt=""
            fill
            sizes="(min-width: 1024px) 180px, 25vw"
            className="object-cover transition-[filter] duration-200 [@media(hover:hover)]:group-hover/frame:brightness-110"
            priority={index < 4}
          />
        </span>
        <AnimatePresence>
          {mark && <PencilMark key={mark} color={mark} index={index} delay={markDelay} />}
        </AnimatePresence>
      </button>
    </div>
  );
}

export function ContactSheet({ className }: { className?: string }) {
  const [marks, setMarks] = useState<Marks>(INITIAL_MARKS);
  const [pencil, setPencil] = useState<SelectionColorName>('red');
  const [touched, setTouched] = useState(false);
  const pencilLabelId = useId();
  const reduceMotion = useReducedMotion();
  const { scrollY } = useScroll();
  const sheetY = useTransform(scrollY, [0, 600], reduceMotion ? [0, 0] : [0, -40]);

  const markedCount = Object.values(marks).filter(Boolean).length;

  const markDelayFor = (id: string) => {
    const order = INITIAL_ORDER.indexOf(id);
    return touched || order === -1 ? 0 : 0.5 + order * 0.2;
  };

  const toggle = (id: string) => {
    setTouched(true);
    setMarks((current) => ({ ...current, [id]: current[id] === pencil ? undefined : pencil }));
  };

  return (
    <LazyMotion features={domAnimation}>
      <figure className={cn('w-full', className)}>
        <m.div
          style={{ y: sheetY }}
          className="space-y-3 rounded-sm bg-[oklch(0.96_0.004_85)] p-3 shadow-[0_1px_2px_oklch(0_0_0/0.06),0_12px_32px_-12px_oklch(0_0_0/0.25)] sm:p-5 dark:bg-[oklch(0.22_0.004_85)]"
        >
          {STRIPS.map((strip, stripIndex) => (
            <div
              key={strip[0].id}
              className={cn('space-y-2 bg-film px-2 py-2 sm:px-3', STRIP_TILT[stripIndex])}
            >
              <Sprockets />
              <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
                {strip.map((photo, i) => (
                  <Frame
                    key={photo.id}
                    photo={photo}
                    mark={marks[photo.id]}
                    index={stripIndex * STRIP_SIZE + i}
                    markDelay={markDelayFor(photo.id)}
                    onToggle={() => toggle(photo.id)}
                  />
                ))}
              </div>
              <Sprockets />
            </div>
          ))}
        </m.div>

        <figcaption className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 text-sm">
          <div className="flex items-center gap-3">
            <span className="text-muted-foreground" id={pencilLabelId}>
              Pencil
            </span>
            <div role="radiogroup" aria-labelledby={pencilLabelId} className="flex gap-1.5">
              {SELECTION_COLORS.map((c) => (
                <button
                  key={c.name}
                  type="button"
                  role="radio"
                  aria-checked={pencil === c.name}
                  aria-label={c.name}
                  onClick={() => setPencil(c.name)}
                  className={cn(
                    'size-6 cursor-pointer rounded-full ring-offset-2 ring-offset-background transition-[transform,box-shadow] duration-150 ease-(--ease-out-strong) active:scale-90',
                    c.class,
                    pencil === c.name ? 'ring-2 ring-foreground' : 'ring-0',
                  )}
                />
              ))}
            </div>
          </div>
          <p aria-live="polite" className="text-muted-foreground tabular-nums">
            {markedCount === 0
              ? 'Tap a frame to mark it'
              : `${markedCount} of ${HOME_ROLL.length} frames marked`}
          </p>
        </figcaption>
      </figure>
    </LazyMotion>
  );
}
