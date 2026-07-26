'use client';

import { SliderRow } from './slider-row';
import { ADJUSTMENT_RANGES, type AdjustmentSettings, type AdjustmentKey } from '@/lib/photo-editor/types';

interface ColorPanelProps {
  readonly adjustments: AdjustmentSettings;
  readonly onChange: (key: AdjustmentKey, value: number) => void;
  readonly onCommit: (key: AdjustmentKey, value: number) => void;
}

const COLOR_KEYS: readonly { key: AdjustmentKey; label: string }[] = [
  { key: 'temperature', label: 'Temperature' },
  { key: 'saturation', label: 'Saturation' },
  { key: 'vibrance', label: 'Vibrance' },
];

export function ColorPanel({ adjustments, onChange, onCommit }: ColorPanelProps) {
  return (
    <div className='space-y-7 md:space-y-4'>
      {COLOR_KEYS.map(({ key, label }) => {
        const [min, max] = ADJUSTMENT_RANGES[key];
        return (
          <SliderRow
            key={key}
            label={label}
            value={adjustments[key]}
            min={min}
            max={max}
            onChange={(v) => onChange(key, v)}
            onCommit={(v) => onCommit(key, v)}
          />
        );
      })}
    </div>
  );
}
