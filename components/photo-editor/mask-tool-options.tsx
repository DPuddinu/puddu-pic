'use client';

import { Eraser, Paintbrush } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { BrushToolState } from '@/hooks/use-photo-editor';
import type { MaskColorRange, MaskComponent, MaskLuminanceRange } from '@/lib/photo-editor/types';
import { SliderRow } from './slider-row';

interface MaskToolOptionsProps {
  readonly brush: BrushToolState;
  readonly activeComponent: MaskComponent | null;
  readonly onBrushChange: (patch: Partial<BrushToolState>) => void;
  readonly onSetColorRangeParams: (patch: Partial<MaskColorRange>, opts?: { commit?: boolean }) => void;
  readonly onSetLuminanceRangeParams: (patch: Partial<MaskLuminanceRange>, opts?: { commit?: boolean }) => void;
}

export function MaskToolOptions({
  brush,
  activeComponent,
  onBrushChange,
  onSetColorRangeParams,
  onSetLuminanceRangeParams,
}: MaskToolOptionsProps) {
  return (
    <div className='space-y-3 rounded-lg border border-border p-3'>
      <p className='text-[10px] font-semibold uppercase tracking-wide text-muted-foreground'>Tool options</p>

      {brush.tool === 'brush' ? (
        <>
          <div className='flex gap-1'>
            <button
              type='button'
              onClick={() => onBrushChange({ erase: false })}
              className={cn(
                'flex min-h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md text-[11px] font-semibold transition-colors',
                !brush.erase ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Paintbrush className='size-3.5' aria-hidden />
              Paint
            </button>
            <button
              type='button'
              onClick={() => onBrushChange({ erase: true })}
              className={cn(
                'flex min-h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md text-[11px] font-semibold transition-colors',
                brush.erase ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <Eraser className='size-3.5' aria-hidden />
              Erase
            </button>
          </div>
          <SliderRow
            label='Size'
            value={brush.size}
            min={1}
            max={100}
            onChange={(v) => onBrushChange({ size: v })}
            onCommit={(v) => onBrushChange({ size: v })}
          />
          <SliderRow
            label='Flow'
            value={brush.flow}
            min={1}
            max={100}
            onChange={(v) => onBrushChange({ flow: v })}
            onCommit={(v) => onBrushChange({ flow: v })}
          />
        </>
      ) : null}

      <SliderRow
        label='Feather'
        value={brush.feather}
        min={0}
        max={brush.tool === 'linear' ? Math.max(100, Math.ceil(brush.feather)) : 100}
        onChange={(v) => onBrushChange({ feather: v })}
        onCommit={(v) => onBrushChange({ feather: v })}
      />

      {brush.tool === 'linear' ? (
        <p className='text-[10px] text-muted-foreground'>Drag across the image for a soft linear falloff.</p>
      ) : null}
      {brush.tool === 'radial' ? (
        <p className='text-[10px] text-muted-foreground'>Drag from center to set the radial edge.</p>
      ) : null}
      {brush.tool === 'colorRange' ? (
        <p className='text-[10px] text-muted-foreground'>Click the image to sample a color.</p>
      ) : null}
      {brush.tool === 'luminanceRange' ? (
        <p className='text-[10px] text-muted-foreground'>Click the image to sample luminance.</p>
      ) : null}

      {activeComponent?.kind === 'colorRange' && activeComponent.colorRange ? (
        <SliderRow
          label='Range'
          value={activeComponent.colorRange.range}
          min={0}
          max={100}
          onChange={(v) => onSetColorRangeParams({ range: v })}
          onCommit={(v) => onSetColorRangeParams({ range: v }, { commit: true })}
        />
      ) : null}

      {activeComponent?.kind === 'luminanceRange' && activeComponent.luminanceRange ? (
        <>
          <SliderRow
            label='Min'
            value={activeComponent.luminanceRange.min}
            min={0}
            max={100}
            onChange={(v) => onSetLuminanceRangeParams({ min: v })}
            onCommit={(v) => onSetLuminanceRangeParams({ min: v }, { commit: true })}
          />
          <SliderRow
            label='Max'
            value={activeComponent.luminanceRange.max}
            min={0}
            max={100}
            onChange={(v) => onSetLuminanceRangeParams({ max: v })}
            onCommit={(v) => onSetLuminanceRangeParams({ max: v }, { commit: true })}
          />
        </>
      ) : null}
    </div>
  );
}
