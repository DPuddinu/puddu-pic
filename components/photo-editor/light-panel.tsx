'use client';

import { SliderRow } from './slider-row';
import { ADJUSTMENT_RANGES, type AdjustmentSettings, type AdjustmentKey } from '@/lib/photo-editor/types';

interface LightPanelProps {
  readonly adjustments: AdjustmentSettings;
  readonly onChange: (key: AdjustmentKey, value: number) => void;
  readonly onCommit: (key: AdjustmentKey, value: number) => void;
}

const LIGHT_KEYS: readonly { key: AdjustmentKey; label: string; step?: number }[] = [
  { key: 'exposure', label: 'Exposure', step: 0.05 },
  { key: 'contrast', label: 'Contrast' },
  { key: 'highlights', label: 'Highlights' },
  { key: 'shadows', label: 'Shadows' },
  { key: 'whites', label: 'Whites' },
  { key: 'blacks', label: 'Blacks' },
];

export function LightPanel({ adjustments, onChange, onCommit }: LightPanelProps) {
  return (
    <div className='space-y-7 md:space-y-4'>
      {LIGHT_KEYS.map(({ key, label, step }) => {
        const [min, max] = ADJUSTMENT_RANGES[key];
        return (
          <SliderRow
            key={key}
            label={label}
            value={adjustments[key]}
            min={min}
            max={max}
            step={step}
            onChange={(v) => onChange(key, v)}
            onCommit={(v) => onCommit(key, v)}
          />
        );
      })}
    </div>
  );
}
