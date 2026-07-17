'use client';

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
  return (
    <div className='space-y-4'>
      <div className='flex justify-between gap-2'>
        {WHEELS.map(({ region, label }) => {
          const wheel = colorGrading[region];
          return (
            <div key={region} className='flex flex-1 flex-col items-center gap-2'>
              <ColorWheel
                hue={wheel.hue}
                saturation={wheel.saturation}
                label={label}
                size={84}
                onChange={(hue, saturation) => onWheelChange(region, hue, saturation)}
                onCommit={(hue, saturation) => onWheelCommit(region, hue, saturation)}
              />
              <div className='w-full px-0.5'>
                <SliderRow
                  label='Lum'
                  value={wheel.luminance}
                  min={-100}
                  max={100}
                  onChange={(v) => onLuminanceChange(region, v)}
                  onCommit={(v) => onLuminanceCommit(region, v)}
                />
              </div>
            </div>
          );
        })}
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
