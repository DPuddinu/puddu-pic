'use client';

import { SliderRow } from './slider-row';
import type { AdjustmentSettings, AdjustmentKey } from '@/lib/photo-editor/types';

interface ColorPanelProps {
  readonly adjustments: AdjustmentSettings;
  readonly onChange: (key: AdjustmentKey, value: number) => void;
  readonly onCommit: (key: AdjustmentKey, value: number) => void;
}

export function ColorPanel({ adjustments, onChange, onCommit }: ColorPanelProps) {
  return (
    <div className='space-y-7 md:space-y-4'>
      <SliderRow
        label='Temperature'
        value={adjustments.temperature}
        min={-100}
        max={100}
        onChange={(v) => onChange('temperature', v)}
        onCommit={(v) => onCommit('temperature', v)}
      />
      <SliderRow
        label='Saturation'
        value={adjustments.saturation}
        min={-100}
        max={100}
        onChange={(v) => onChange('saturation', v)}
        onCommit={(v) => onCommit('saturation', v)}
      />
      <SliderRow
        label='Vibrance'
        value={adjustments.vibrance}
        min={-100}
        max={100}
        onChange={(v) => onChange('vibrance', v)}
        onCommit={(v) => onCommit('vibrance', v)}
      />
    </div>
  );
}
