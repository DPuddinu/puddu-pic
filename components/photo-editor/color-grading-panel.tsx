'use client';

import { useState } from 'react';
import { ColorWheel } from './color-wheel';
import { SliderRow } from './slider-row';
import { SegmentedControl } from './segmented-control';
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

const WHEELS: { readonly value: ColorWheelRegion; readonly label: string }[] = [
  { value: 'shadows', label: 'Shadows' },
  { value: 'midtones', label: 'Midtones' },
  { value: 'highlights', label: 'Highlights' },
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
      <SegmentedControl options={WHEELS} value={activeRegion} onChange={setActiveRegion} />

      <div className='flex flex-col items-center gap-3'>
        <ColorWheel
          hue={wheel.hue}
          saturation={wheel.saturation}
          label={WHEELS.find((item) => item.value === activeRegion)?.label ?? ''}
          size={168}
          onChange={(hue, saturation) => onWheelChange(activeRegion, hue, saturation)}
          onCommit={(hue, saturation) => onWheelCommit(activeRegion, hue, saturation)}
        />
        <div className='w-full space-y-5 md:space-y-2'>
          <SliderRow
            label='Hue'
            value={wheel.hue}
            min={0}
            max={360}
            defaultValue={0}
            onChange={(v) => onWheelChange(activeRegion, v, wheel.saturation)}
            onCommit={(v) => onWheelCommit(activeRegion, v, wheel.saturation)}
          />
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
