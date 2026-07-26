'use client';

import { SliderRow } from './slider-row';
import type { AdjustmentSettings, AdjustmentKey, EffectSettings, EffectSliderKey } from '@/lib/photo-editor/types';

interface EffectsPanelProps {
  readonly adjustments: AdjustmentSettings;
  readonly effects: EffectSettings;
  readonly onAdjustmentChange: (key: AdjustmentKey, value: number) => void;
  readonly onAdjustmentCommit: (key: AdjustmentKey, value: number) => void;
  readonly onEffectChange: (key: EffectSliderKey, value: number) => void;
  readonly onEffectCommit: (key: EffectSliderKey, value: number) => void;
}

export function EffectsPanel({
  adjustments,
  effects,
  onAdjustmentChange,
  onAdjustmentCommit,
  onEffectChange,
  onEffectCommit,
}: EffectsPanelProps) {
  return (
    <div className='space-y-7 md:space-y-4'>
      <SliderRow
        label='Clarity'
        value={adjustments.clarity}
        min={-100}
        max={100}
        onChange={(v) => onAdjustmentChange('clarity', v)}
        onCommit={(v) => onAdjustmentCommit('clarity', v)}
      />
      <SliderRow
        label='Texture'
        value={adjustments.texture}
        min={-100}
        max={100}
        onChange={(v) => onAdjustmentChange('texture', v)}
        onCommit={(v) => onAdjustmentCommit('texture', v)}
      />
      <SliderRow
        label='Dehaze'
        value={adjustments.dehaze}
        min={-100}
        max={100}
        onChange={(v) => onAdjustmentChange('dehaze', v)}
        onCommit={(v) => onAdjustmentCommit('dehaze', v)}
      />
      <div className='h-px bg-border' />
      <SliderRow
        label='Vignette'
        value={effects.vignetteAmount}
        min={-100}
        max={100}
        onChange={(v) => onEffectChange('vignetteAmount', v)}
        onCommit={(v) => onEffectCommit('vignetteAmount', v)}
      />
      <SliderRow
        label='Orton Effect'
        value={effects.ortonAmount}
        min={0}
        max={100}
        onChange={(v) => onEffectChange('ortonAmount', v)}
        onCommit={(v) => onEffectCommit('ortonAmount', v)}
      />
      <div className='h-px bg-border' />
      <SliderRow
        label='Grain Amount'
        value={effects.grainAmount}
        min={0}
        max={100}
        onChange={(v) => onEffectChange('grainAmount', v)}
        onCommit={(v) => onEffectCommit('grainAmount', v)}
      />
      <SliderRow
        label='Grain Size'
        value={effects.grainSize}
        min={0}
        max={100}
        defaultValue={50}
        onChange={(v) => onEffectChange('grainSize', v)}
        onCommit={(v) => onEffectCommit('grainSize', v)}
      />
    </div>
  );
}
