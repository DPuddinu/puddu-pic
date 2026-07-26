'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';
import { SliderRow } from './slider-row';
import {
  HSL_BANDS,
  HSL_BAND_HUES,
  HSL_BAND_LABELS,
  type HslBand,
  type HslChannel,
  type HslSettings,
} from '@/lib/photo-editor/types';

type HslView = HslChannel | 'all';

interface HslPanelProps {
  readonly hsl: HslSettings;
  readonly onChange: (band: HslBand, channel: HslChannel, value: number) => void;
  readonly onCommit: (band: HslBand, channel: HslChannel, value: number) => void;
}

const VIEW_TABS: { readonly value: HslView; readonly label: string }[] = [
  { value: 'hue', label: 'Hue' },
  { value: 'saturation', label: 'Sat' },
  { value: 'luminance', label: 'Lum' },
  { value: 'all', label: 'All' },
];

const CHANNEL_LABELS: Record<HslChannel, string> = {
  hue: 'Hue',
  saturation: 'Sat',
  luminance: 'Lum',
};

export function HslPanel({ hsl, onChange, onCommit }: HslPanelProps) {
  const [view, setView] = useState<HslView>('hue');

  return (
    <div className='space-y-5 md:space-y-3'>
      <div className='flex gap-1 rounded-md bg-muted p-1'>
        {VIEW_TABS.map((tab) => (
          <button
            key={tab.value}
            type='button'
            onClick={() => setView(tab.value)}
            className={cn(
              'flex-1 cursor-pointer rounded-sm py-1 text-[10px] font-semibold transition-colors',
              view === tab.value ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {view === 'all' ? (
        <div className='space-y-5 md:space-y-3'>
          {HSL_BANDS.map((band) => (
            <div key={band} className='space-y-5 md:space-y-2'>
              <div className='flex items-center gap-2'>
                <span className='size-2.5 rounded-full' style={{ backgroundColor: `hsl(${HSL_BAND_HUES[band]} 85% 50%)` }} />
                <p className='text-[10px] font-semibold text-foreground'>{HSL_BAND_LABELS[band]}</p>
              </div>
              {(['hue', 'saturation', 'luminance'] as const).map((channel) => (
                <SliderRow
                  key={channel}
                  label={CHANNEL_LABELS[channel]}
                  value={hsl[band][channel]}
                  min={-100}
                  max={100}
                  onChange={(v) => onChange(band, channel, v)}
                  onCommit={(v) => onCommit(band, channel, v)}
                />
              ))}
            </div>
          ))}
        </div>
      ) : (
        <div className='space-y-5 md:space-y-2.5'>
          {HSL_BANDS.map((band) => (
            <div key={band} className='flex items-center gap-2'>
              <span className='size-2.5 shrink-0 rounded-full' style={{ backgroundColor: `hsl(${HSL_BAND_HUES[band]} 85% 50%)` }} />
              <div className='min-w-0 flex-1'>
                <SliderRow
                  label={HSL_BAND_LABELS[band]}
                  value={hsl[band][view]}
                  min={-100}
                  max={100}
                  onChange={(v) => onChange(band, view, v)}
                  onCommit={(v) => onCommit(band, view, v)}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
