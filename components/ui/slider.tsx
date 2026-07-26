'use client';

import * as React from 'react';
import { Slider as SliderPrimitive } from '@base-ui/react/slider';

import { cn } from '@/lib/utils';

function Slider({
  className,
  onReset,
  onValueChange,
  onValueCommitted,
  ...props
}: SliderPrimitive.Root.Props<number> & {
  readonly onReset?: () => void;
}) {
  const lastTapRef = React.useRef(0);
  const ignoreInteractionRef = React.useRef(false);

  function armIgnore() {
    ignoreInteractionRef.current = true;
    window.setTimeout(() => {
      ignoreInteractionRef.current = false;
    }, 50);
  }

  function reset() {
    if (!onReset) return;
    armIgnore();
    onReset();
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
    <SliderPrimitive.Root
      data-slot='slider'
      className={cn('relative flex w-full touch-none items-center select-none', className)}
      {...props}
      onValueChange={(value, details) => {
        if (ignoreInteractionRef.current) return;
        onValueChange?.(value, details);
      }}
      onValueCommitted={(value, details) => {
        if (ignoreInteractionRef.current) return;
        onValueCommitted?.(value, details);
      }}
    >
      <SliderPrimitive.Control
        className='relative flex w-full touch-none items-center py-1.5 select-none'
        onDoubleClick={handleDoubleClick}
        onPointerUp={handlePointerUp}
      >
        <SliderPrimitive.Track className='relative h-1.5 w-full grow rounded-full bg-muted'>
          <SliderPrimitive.Indicator className='h-full rounded-full bg-primary' />
          <SliderPrimitive.Thumb className='z-10 size-4 cursor-grab rounded-full border-2 border-background bg-foreground shadow-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing disabled:pointer-events-none disabled:opacity-50' />
        </SliderPrimitive.Track>
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  );
}

export { Slider };
