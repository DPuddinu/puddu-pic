'use client';

import * as React from 'react';
import { Slider as SliderPrimitive } from '@base-ui/react/slider';

import { cn } from '@/lib/utils';

function Slider({
  className,
  onReset,
  ...props
}: SliderPrimitive.Root.Props<number> & {
  readonly onReset?: () => void;
}) {
  const lastTapRef = React.useRef(0);

  function reset() {
    if (!onReset) return;
    queueMicrotask(() => onReset());
  }

  function handleDoubleClick(event: React.MouseEvent) {
    if (!onReset) return;
    event.preventDefault();
    event.stopPropagation();
    reset();
  }

  function handlePointerUp(event: React.PointerEvent) {
    if (!onReset || event.pointerType === 'mouse') return;
    const now = Date.now();
    if (now - lastTapRef.current < 300) {
      event.preventDefault();
      event.stopPropagation();
      lastTapRef.current = 0;
      reset();
      return;
    }
    lastTapRef.current = now;
  }

  return (
    <SliderPrimitive.Root data-slot='slider' className={cn('relative flex w-full touch-none items-center select-none', className)} {...props}>
      <SliderPrimitive.Control
        className='relative flex w-full touch-none items-center py-2 select-none'
        onDoubleClick={handleDoubleClick}
        onPointerUp={handlePointerUp}
      >
        <SliderPrimitive.Track className='relative h-1.5 w-full grow rounded-full bg-muted'>
          <SliderPrimitive.Indicator className='absolute h-full rounded-full bg-primary' />
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb className='z-10 size-4 rounded-full border-2 border-background bg-foreground shadow-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50' />
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  );
}

export { Slider };
