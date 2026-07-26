'use client';

import { useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { cn } from '@/lib/utils';

interface ColorWheelProps {
  readonly hue: number;
  readonly saturation: number;
  readonly label: string;
  readonly size?: number;
  readonly onChange: (hue: number, saturation: number) => void;
  readonly onCommit: (hue: number, saturation: number) => void;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function pointerToWheel(
  clientX: number,
  clientY: number,
  rect: DOMRect
): { hue: number; saturation: number } {
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const dx = clientX - cx;
  const dy = clientY - cy;
  const radius = Math.min(rect.width, rect.height) / 2;
  const distance = Math.sqrt(dx * dx + dy * dy);
  const saturation = clamp((distance / radius) * 100, 0, 100);
  let hue = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
  if (hue < 0) hue += 360;
  if (hue >= 360) hue -= 360;
  return { hue, saturation };
}

export function ColorWheel({ hue, saturation, label, size = 96, onChange, onCommit }: ColorWheelProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const radius = size / 2;
  const angleRad = ((hue - 90) * Math.PI) / 180;
  const satRadius = (saturation / 100) * (radius - 6);
  const handleX = radius + Math.cos(angleRad) * satRadius;
  const handleY = radius + Math.sin(angleRad) * satRadius;

  function updateFromEvent(event: PointerEvent | ReactPointerEvent, commit: boolean) {
    const el = rootRef.current;
    if (!el) return;
    const next = pointerToWheel(event.clientX, event.clientY, el.getBoundingClientRect());
    if (commit) onCommit(next.hue, next.saturation);
    else onChange(next.hue, next.saturation);
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    event.preventDefault();
    draggingRef.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    updateFromEvent(event, false);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    updateFromEvent(event, false);
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    updateFromEvent(event, true);
  }

  function handleDoubleClick() {
    onCommit(0, 0);
  }

  return (
    <div className='flex flex-col items-center gap-1.5'>
      <div
        ref={rootRef}
        role='slider'
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(saturation)}
        tabIndex={0}
        className={cn('relative touch-none select-none rounded-full', 'cursor-crosshair outline-none focus-visible:ring-2 focus-visible:ring-ring')}
        style={{
          width: size,
          height: size,
          background: `conic-gradient(
            from 0deg,
            hsl(0 100% 50%),
            hsl(60 100% 50%),
            hsl(120 100% 50%),
            hsl(180 100% 50%),
            hsl(240 100% 50%),
            hsl(300 100% 50%),
            hsl(360 100% 50%)
          )`,
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleDoubleClick}
      >
        <div
          className='pointer-events-none absolute inset-[18%] rounded-full'
          style={{
            background: `radial-gradient(circle, hsl(0 0% 100% / 0.95) 0%, hsl(0 0% 100% / 0.35) 55%, transparent 72%)`,
          }}
        />
        <div
          className='pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-md'
          style={{
            left: handleX,
            top: handleY,
            backgroundColor: `hsl(${hue} ${Math.max(saturation, 8)}% 50%)`,
          }}
        />
      </div>
      <button type='button' className='cursor-pointer text-[10px] font-medium text-muted-foreground hover:text-foreground' onDoubleClick={handleDoubleClick}>
        {label}
      </button>
    </div>
  );
}
