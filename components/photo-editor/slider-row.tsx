'use client';

import { useEffect, useRef } from 'react';
import { Slider } from '@/components/ui/slider';

interface SliderRowProps {
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step?: number;
  readonly defaultValue?: number;
  readonly onChange: (value: number) => void;
  readonly onCommit: (value: number) => void;
}

function toFiniteNumber(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (Array.isArray(value)) {
    const first = value[0];
    if (typeof first === 'number' && Number.isFinite(first)) return first;
  }
  return fallback;
}

export function SliderRow({ label, value, min, max, step = 1, defaultValue = 0, onChange, onCommit }: SliderRowProps) {
  const safeValue = Math.min(max, Math.max(min, toFiniteNumber(value, defaultValue)));
  const displayValue = Math.round(safeValue * 10) / 10;
  const latestRef = useRef(safeValue);
  const dirtyRef = useRef(false);
  const committedRef = useRef(false);

  useEffect(() => {
    if (!dirtyRef.current) {
      latestRef.current = safeValue;
    }
  }, [safeValue]);

  function clamp(next: unknown): number {
    return Math.min(max, Math.max(min, toFiniteNumber(next, defaultValue)));
  }

  function emit(next: unknown) {
    const nextValue = clamp(next);
    latestRef.current = nextValue;
    dirtyRef.current = true;
    committedRef.current = false;
    onChange(nextValue);
  }

  function emitCommit(next?: unknown) {
    if (committedRef.current) return;
    const nextValue = next === undefined ? latestRef.current : clamp(next);
    latestRef.current = nextValue;
    committedRef.current = true;
    dirtyRef.current = false;
    onCommit(nextValue);
  }

  function commitIfDirty() {
    if (!dirtyRef.current || committedRef.current) return;
    emitCommit();
  }

  return (
    <div
      className='space-y-1'
      onPointerUp={commitIfDirty}
      onPointerCancel={commitIfDirty}
      onLostPointerCapture={commitIfDirty}
    >
      <div className='flex items-center justify-between text-xs'>
        <button
          type='button'
          className='cursor-pointer font-medium text-foreground/80 hover:text-foreground'
          onDoubleClick={() => {
            emit(defaultValue);
            emitCommit(defaultValue);
          }}
          title='Double-click to reset'
        >
          {label}
        </button>
        <span className='tabular-nums text-muted-foreground'>{displayValue}</span>
      </div>
      <Slider
        value={safeValue}
        min={min}
        max={max}
        step={step}
        onValueChange={emit}
        onValueCommitted={(next) => emitCommit(next)}
        onReset={() => {
          emit(defaultValue);
          emitCommit(defaultValue);
        }}
      />
    </div>
  );
}
