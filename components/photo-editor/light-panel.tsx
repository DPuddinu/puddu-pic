'use client';

import { SliderRow } from './slider-row';
import type { AdjustmentSettings, AdjustmentKey } from '@/lib/photo-editor/types';

interface LightPanelProps {
  readonly adjustments: AdjustmentSettings;
  readonly onChange: (key: AdjustmentKey, value: number) => void;
  readonly onCommit: (key: AdjustmentKey, value: number) => void;
}

export function LightPanel({ adjustments, onChange, onCommit }: LightPanelProps) {
  return (
    <div className='space-y-7 md:space-y-4'>
      <SliderRow
        label='Exposure'
        value={adjustments.exposure}
        min={-3}
        max={3}
        step={0.05}
        onChange={(v) => onChange('exposure', v)}
        onCommit={(v) => onCommit('exposure', v)}
      />
      <SliderRow
        label='Contrast'
        value={adjustments.contrast}
        min={-100}
        max={100}
        onChange={(v) => onChange('contrast', v)}
        onCommit={(v) => onCommit('contrast', v)}
      />
      <SliderRow
        label='Highlights'
        value={adjustments.highlights}
        min={-100}
        max={100}
        onChange={(v) => onChange('highlights', v)}
        onCommit={(v) => onCommit('highlights', v)}
      />
      <SliderRow
        label='Shadows'
        value={adjustments.shadows}
        min={-100}
        max={100}
        onChange={(v) => onChange('shadows', v)}
        onCommit={(v) => onCommit('shadows', v)}
      />
      <SliderRow
        label='Whites'
        value={adjustments.whites}
        min={-100}
        max={100}
        onChange={(v) => onChange('whites', v)}
        onCommit={(v) => onCommit('whites', v)}
      />
      <SliderRow
        label='Blacks'
        value={adjustments.blacks}
        min={-100}
        max={100}
        onChange={(v) => onChange('blacks', v)}
        onCommit={(v) => onCommit('blacks', v)}
      />
    </div>
  );
}
