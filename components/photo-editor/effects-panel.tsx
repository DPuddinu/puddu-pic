'use client';

import { SliderRow } from './slider-row';
import {
  ADJUSTMENT_RANGES,
  EFFECT_RANGES,
  type AdjustmentSettings,
  type AdjustmentKey,
  type EffectSettings,
  type EffectSliderKey,
} from '@/lib/photo-editor/types';

interface EffectsPanelProps {
  readonly adjustments: AdjustmentSettings;
  readonly effects: EffectSettings;
  readonly onAdjustmentChange: (key: AdjustmentKey, value: number) => void;
  readonly onAdjustmentCommit: (key: AdjustmentKey, value: number) => void;
  readonly onEffectChange: (key: EffectSliderKey, value: number) => void;
  readonly onEffectCommit: (key: EffectSliderKey, value: number) => void;
}

const ADJUSTMENT_KEYS: readonly { key: AdjustmentKey; label: string }[] = [
  { key: 'clarity', label: 'Clarity' },
  { key: 'texture', label: 'Texture' },
  { key: 'dehaze', label: 'Dehaze' },
];

const EFFECT_KEYS: readonly { key: EffectSliderKey; label: string; defaultValue?: number }[] = [
  { key: 'vignetteAmount', label: 'Vignette' },
  { key: 'ortonAmount', label: 'Orton Effect' },
  { key: 'grainAmount', label: 'Grain Amount' },
  { key: 'grainSize', label: 'Grain Size', defaultValue: 50 },
];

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
      {ADJUSTMENT_KEYS.map(({ key, label }) => {
        const [min, max] = ADJUSTMENT_RANGES[key];
        return (
          <SliderRow
            key={key}
            label={label}
            value={adjustments[key]}
            min={min}
            max={max}
            onChange={(v) => onAdjustmentChange(key, v)}
            onCommit={(v) => onAdjustmentCommit(key, v)}
          />
        );
      })}
      <div className='h-px bg-border' />
      {EFFECT_KEYS.slice(0, 2).map(({ key, label }) => {
        const [min, max] = EFFECT_RANGES[key];
        return (
          <SliderRow
            key={key}
            label={label}
            value={effects[key]}
            min={min}
            max={max}
            onChange={(v) => onEffectChange(key, v)}
            onCommit={(v) => onEffectCommit(key, v)}
          />
        );
      })}
      <div className='h-px bg-border' />
      {EFFECT_KEYS.slice(2).map(({ key, label, defaultValue }) => {
        const [min, max] = EFFECT_RANGES[key];
        return (
          <SliderRow
            key={key}
            label={label}
            value={effects[key]}
            min={min}
            max={max}
            defaultValue={defaultValue}
            onChange={(v) => onEffectChange(key, v)}
            onCommit={(v) => onEffectCommit(key, v)}
          />
        );
      })}
    </div>
  );
}
