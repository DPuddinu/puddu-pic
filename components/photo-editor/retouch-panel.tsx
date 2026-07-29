'use client';

import { cn } from '@/lib/utils';
import type { RetouchToolState } from '@/hooks/use-photo-editor';
import type { RetouchLayerTarget } from '@/lib/photo-editor/retouch-fs';
import { RETOUCH_MEDIAN_RADIUS_RANGE } from '@/lib/photo-editor/retouch-fs';
import { SliderRow } from './slider-row';

const LAYERS: readonly { id: RetouchLayerTarget; label: string }[] = [
  { id: 'color', label: 'Color' },
  { id: 'texture', label: 'Texture' },
  { id: 'both', label: 'Both' },
];

interface RetouchPanelProps {
  readonly tool: RetouchToolState;
  readonly hasRetouch: boolean;
  readonly preparing: boolean;
  readonly onToolChange: (patch: Partial<RetouchToolState>) => void;
  readonly onPrepare: () => void;
  readonly onClear: () => void;
}

export function RetouchPanel({
  tool,
  hasRetouch,
  preparing,
  onToolChange,
  onPrepare,
  onClear,
}: RetouchPanelProps) {
  return (
    <div className='space-y-5'>
      <div className='space-y-2'>
        <p className='text-[10px] font-semibold uppercase tracking-wide text-muted-foreground'>
          Frequency separation
        </p>
        <p className='text-[11px] leading-relaxed text-muted-foreground'>
          Splits the image into Color (low frequency) and Texture (high frequency) with a median filter.
          Set a source, then paint to clone.
        </p>
        <SliderRow
          label='Median radius'
          value={tool.medianRadius}
          min={RETOUCH_MEDIAN_RADIUS_RANGE[0]}
          max={RETOUCH_MEDIAN_RADIUS_RANGE[1]}
          onChange={(v) => onToolChange({ medianRadius: Math.round(v) })}
          onCommit={(v) => onToolChange({ medianRadius: Math.round(v) })}
        />
        <div className='flex gap-2'>
          <button
            type='button'
            disabled={preparing}
            onClick={onPrepare}
            className='min-h-9 flex-1 cursor-pointer rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground disabled:opacity-50'
          >
            {preparing ? 'Preparing…' : hasRetouch ? 'Rebuild layers' : 'Prepare layers'}
          </button>
          {hasRetouch ? (
            <button
              type='button'
              onClick={onClear}
              className='min-h-9 cursor-pointer rounded-md bg-muted px-3 text-xs font-semibold text-foreground'
            >
              Clear
            </button>
          ) : null}
        </div>
      </div>

      <div className='space-y-2'>
        <p className='text-[10px] font-semibold uppercase tracking-wide text-muted-foreground'>Layer</p>
        <div className='flex gap-1 rounded-lg bg-muted p-1'>
          {LAYERS.map((layer) => (
            <button
              key={layer.id}
              type='button'
              onClick={() => onToolChange({ layer: layer.id })}
              className={cn(
                'flex min-h-9 flex-1 cursor-pointer items-center justify-center rounded-md text-[11px] font-semibold transition-colors',
                tool.layer === layer.id
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {layer.label}
            </button>
          ))}
        </div>
        <p className='text-[10px] text-muted-foreground'>
          {tool.layer === 'color'
            ? 'Even out tones and color without touching pores.'
            : tool.layer === 'texture'
              ? 'Remove blemishes and texture without shifting color.'
              : 'Clone both color and texture together.'}
        </p>
      </div>

      <div className='space-y-3'>
        <p className='text-[10px] font-semibold uppercase tracking-wide text-muted-foreground'>Clone brush</p>
        <div className='flex gap-1 rounded-lg bg-muted p-1'>
          <button
            type='button'
            disabled={!hasRetouch}
            onClick={() => onToolChange({ pickSource: true })}
            className={cn(
              'flex min-h-9 flex-1 cursor-pointer items-center justify-center rounded-md text-[11px] font-semibold transition-colors disabled:opacity-50',
              tool.pickSource
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            Set source
          </button>
          <button
            type='button'
            disabled={!hasRetouch}
            onClick={() => onToolChange({ pickSource: false })}
            className={cn(
              'flex min-h-9 flex-1 cursor-pointer items-center justify-center rounded-md text-[11px] font-semibold transition-colors disabled:opacity-50',
              !tool.pickSource
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            Paint
          </button>
        </div>
        <SliderRow
          label='Size'
          value={tool.size}
          min={4}
          max={200}
          onChange={(v) => onToolChange({ size: v })}
          onCommit={(v) => onToolChange({ size: v })}
        />
        <SliderRow
          label='Feather'
          value={tool.feather}
          min={0}
          max={100}
          defaultValue={50}
          onChange={(v) => onToolChange({ feather: v })}
          onCommit={(v) => onToolChange({ feather: v })}
        />
        <SliderRow
          label='Opacity'
          value={tool.opacity}
          min={1}
          max={100}
          defaultValue={100}
          onChange={(v) => onToolChange({ opacity: v })}
          onCommit={(v) => onToolChange({ opacity: v })}
        />
        <p className='text-[11px] text-muted-foreground'>
          {tool.pickSource
            ? 'Tap the image to set the clone source.'
            : tool.sourceUv
              ? `Source set — paint to clone.`
              : 'Set a source first, then paint.'}
        </p>
      </div>
    </div>
  );
}
