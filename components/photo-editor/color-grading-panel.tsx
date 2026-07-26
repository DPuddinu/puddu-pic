'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';
import { ColorWheel } from './color-wheel';
import { SliderRow } from './slider-row';
import type { ColorGradingSettings, ColorWheelRegion } from '@/lib/photo-editor/types';

interface ColorGradingPanelProps {
  readonly colorGrading: ColorGradingSettings;
  readonly onWheelChange: (region: ColorWheelRegion, hue: number, saturation: number) => void;
  readonly onWheelCommit: (region: ColorWheelRegion, hue: number, saturation: number) => void;
  readonly onLuminanceChange: (region: ColorWheelRegion, value: number) => void;
  readonly onLuminanceCommit: (region: ColorWheelRegion, value: number) => void;
  readonly onGlobalChange: (key: 'blending' | 'balance', value: number) => void;
  readonly onGlobalCommit: (key: 'blending' | 'balance', value: number) => void;
}

const WHEELS: { readonly region: ColorWheelRegion; readonly label: string }[] = [
  { region: 'shadows', label: 'Shadows' },
  { region: 'midtones', label: 'Midtones' },
  { region: 'highlights', label: 'Highlights' },
];

export function ColorGradingPanel({
  colorGrading,
  onWheelChange,
  onWheelCommit,
  onLuminanceChange,
  onLuminanceCommit,
  onGlobalChange,
  onGlobalCommit,
}: ColorGradingPanelProps) {
  const [activeRegion, setActiveRegion] = useState<ColorWheelRegion>('midtones');
  const wheel = colorGrading[activeRegion];

  return (
    <div className='space-y-7 md:space-y-4'>
      <div className='flex gap-1 rounded-md bg-muted p-1'>
        {WHEELS.map(({ region, label }) => (
          <button
            key={region}
            type='button'
            onClick={() => setActiveRegion(region)}
            className={cn(
              'flex-1 cursor-pointer rounded-sm py-1 text-[10px] font-semibold transition-colors',
              activeRegion === region ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className='flex flex-col items-center gap-3'>
        <ColorWheel
          hue={wheel.hue}
          saturation={wheel.saturation}
          label={WHEELS.find((item) => item.region === activeRegion)?.label ?? ''}
          size={168}
          onChange={(hue, saturation) => onWheelChange(activeRegion, hue, saturation)}
          onCommit={(hue, saturation) => onWheelCommit(activeRegion, hue, saturation)}
        />
        <div className='w-full space-y-5 md:space-y-2'>
          <SliderRow
            label='Sat'
            value={wheel.saturation}
            min={0}
            max={100}
            defaultValue={0}
            onChange={(v) => onWheelChange(activeRegion, wheel.hue, v)}
            onCommit={(v) => onWheelCommit(activeRegion, wheel.hue, v)}
          />
          <SliderRow
            label='Lum'
            value={wheel.luminance}
            min={-100}
            max={100}
            onChange={(v) => onLuminanceChange(activeRegion, v)}
            onCommit={(v) => onLuminanceCommit(activeRegion, v)}
          />
        </div>
      </div>

      <SliderRow
        label='Blending'
        value={colorGrading.blending}
        min={0}
        max={100}
        defaultValue={50}
        onChange={(v) => onGlobalChange('blending', v)}
        onCommit={(v) => onGlobalCommit('blending', v)}
      />
      <SliderRow
        label='Balance'
        value={colorGrading.balance}
        min={-100}
        max={100}
        onChange={(v) => onGlobalChange('balance', v)}
        onCommit={(v) => onGlobalCommit('balance', v)}
      />
    </div>
  );
}
