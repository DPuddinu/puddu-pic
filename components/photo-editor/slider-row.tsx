'use client';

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

export function SliderRow({ label, value, min, max, step = 1, defaultValue = 0, onChange, onCommit }: SliderRowProps) {
  return (
    <div className='space-y-1'>
      <div className='flex items-center justify-between text-xs'>
        <button
          type='button'
          className='font-medium text-foreground/80 hover:text-foreground'
          onDoubleClick={() => onCommit(defaultValue)}
          title='Double-click to reset'
        >
          {label}
        </button>
        <span className='tabular-nums text-muted-foreground'>{Math.round(value * 10) / 10}</span>
      </div>
      <Slider
        value={value}
        min={min}
        max={max}
        step={step}
        onValueChange={(next) => onChange(next)}
        onValueCommitted={(next) => onCommit(next)}
        onReset={() => {
          onChange(defaultValue);
          onCommit(defaultValue);
        }}
      />
    </div>
  );
}
