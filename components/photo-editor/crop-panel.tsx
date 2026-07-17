'use client';

import { RotateCcw, RotateCw } from 'lucide-react';
import { Slider } from '@/components/ui/slider';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { CropAspect } from '@/lib/photo-editor/types';

const ASPECT_OPTIONS: { readonly value: CropAspect; readonly label: string }[] = [
  { value: 'free', label: 'Free' },
  { value: 'original', label: 'Original' },
  { value: '1:1', label: '1:1' },
  { value: '4:5', label: '4:5' },
  { value: '3:2', label: '3:2' },
  { value: '16:9', label: '16:9' },
];

interface CropPanelProps {
  readonly aspect: CropAspect;
  readonly straighten: number;
  readonly constrain: boolean;
  readonly onAspectChange: (aspect: CropAspect) => void;
  readonly onRotateLeft: () => void;
  readonly onRotateRight: () => void;
  readonly onStraightenChange: (value: number) => void;
  readonly onStraightenCommit: (value: number) => void;
  readonly onConstrainChange: (value: boolean) => void;
  readonly onApply: () => void;
}

export function CropPanel({
  aspect,
  straighten,
  constrain,
  onAspectChange,
  onRotateLeft,
  onRotateRight,
  onStraightenChange,
  onStraightenCommit,
  onConstrainChange,
  onApply,
}: CropPanelProps) {
  return (
    <div className='space-y-5'>
      <div className='space-y-2'>
        <p className='text-xs font-medium text-foreground/80'>Aspect ratio</p>
        <div className='flex flex-wrap gap-1.5'>
          {ASPECT_OPTIONS.map((option) => (
            <button
              key={option.value}
              type='button'
              onClick={() => onAspectChange(option.value)}
              className={cn(
                'rounded-md border px-2.5 py-1 text-xs transition-colors',
                aspect === option.value ? 'border-primary bg-primary text-primary-foreground' : 'border-input hover:bg-muted'
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div className='space-y-2'>
        <p className='text-xs font-medium text-foreground/80'>Rotate</p>
        <div className='flex gap-2'>
          <button
            type='button'
            onClick={onRotateLeft}
            className='flex flex-1 items-center justify-center gap-2 rounded-md border border-input py-1.5 text-xs hover:bg-muted'
          >
            <RotateCcw className='size-3.5' />
            90°
          </button>
          <button
            type='button'
            onClick={onRotateRight}
            className='flex flex-1 items-center justify-center gap-2 rounded-md border border-input py-1.5 text-xs hover:bg-muted'
          >
            <RotateCw className='size-3.5' />
            90°
          </button>
        </div>
      </div>

      <div className='space-y-1'>
        <div className='flex items-center justify-between text-xs'>
          <span className='font-medium text-foreground/80'>Straighten</span>
          <span className='tabular-nums text-muted-foreground'>{straighten.toFixed(1)}°</span>
        </div>
        <Slider
          value={straighten}
          min={-45}
          max={45}
          step={0.1}
          onValueChange={onStraightenChange}
          onValueCommitted={onStraightenCommit}
        />
      </div>

      <label className='flex items-center justify-between gap-2 text-xs'>
        <span className='font-medium text-foreground/80'>Constrain (no empty corners)</span>
        <input
          type='checkbox'
          checked={constrain}
          onChange={(event) => onConstrainChange(event.target.checked)}
          className='size-4 accent-primary'
        />
      </label>

      <Button type='button' className='w-full' onClick={onApply}>
        Apply
      </Button>
    </div>
  );
}
