'use client';

import { SliderRow } from './slider-row';
import { EditorCategoryDrawer, type EditorCategory } from './editor-category-drawer';
import { RetouchPanel } from './retouch-panel';
import type { RetouchToolState } from '@/hooks/use-photo-editor';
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
  readonly hasRetouch: boolean;
  readonly retouchTool: RetouchToolState;
  readonly retouchPreparing: boolean;
  readonly onAdjustmentChange: (key: AdjustmentKey, value: number) => void;
  readonly onAdjustmentCommit: (key: AdjustmentKey, value: number) => void;
  readonly onEffectChange: (key: EffectSliderKey, value: number) => void;
  readonly onEffectCommit: (key: EffectSliderKey, value: number) => void;
  readonly onRetouchToolChange: (patch: Partial<RetouchToolState>) => void;
  readonly onPrepareRetouch: () => void;
  readonly onClearRetouch: () => void;
}

const DETAIL_KEYS: readonly { key: AdjustmentKey; label: string }[] = [
  { key: 'clarity', label: 'Clarity' },
  { key: 'texture', label: 'Texture' },
  { key: 'dehaze', label: 'Dehaze' },
];

const CREATIVE_KEYS: readonly { key: EffectSliderKey; label: string }[] = [
  { key: 'vignetteAmount', label: 'Vignette' },
  { key: 'ortonAmount', label: 'Orton Effect' },
];

const GRAIN_KEYS: readonly { key: EffectSliderKey; label: string; defaultValue?: number }[] = [
  { key: 'grainAmount', label: 'Grain Amount' },
  { key: 'grainSize', label: 'Grain Size', defaultValue: 50 },
];

function countNonZero(values: readonly number[]): number {
  return values.filter((value) => Math.abs(value) > 0.001).length;
}

export function EffectsPanel({
  adjustments,
  effects,
  hasRetouch,
  retouchTool,
  retouchPreparing,
  onAdjustmentChange,
  onAdjustmentCommit,
  onEffectChange,
  onEffectCommit,
  onRetouchToolChange,
  onPrepareRetouch,
  onClearRetouch,
}: EffectsPanelProps) {
  const detailActive = countNonZero([adjustments.clarity, adjustments.texture, adjustments.dehaze]);
  const creativeActive = countNonZero([effects.vignetteAmount, effects.ortonAmount]);
  const grainActive = countNonZero([effects.grainAmount, effects.grainSize - 50]);

  const categories: EditorCategory[] = [
    {
      id: 'retouch',
      label: 'Skin Retouch',
      description: 'Frequency separation clone stamp',
      badge: hasRetouch ? 'On' : null,
      content: (
        <RetouchPanel
          tool={retouchTool}
          hasRetouch={hasRetouch}
          preparing={retouchPreparing}
          onToolChange={onRetouchToolChange}
          onPrepare={onPrepareRetouch}
          onClear={onClearRetouch}
        />
      ),
    },
    {
      id: 'detail',
      label: 'Detail',
      description: 'Clarity, texture, and dehaze',
      badge: detailActive > 0 ? String(detailActive) : null,
      content: (
        <div className='space-y-7 md:space-y-4'>
          {DETAIL_KEYS.map(({ key, label }) => {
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
        </div>
      ),
    },
    {
      id: 'creative',
      label: 'Creative',
      description: 'Vignette and Orton soft glow',
      badge: creativeActive > 0 ? String(creativeActive) : null,
      content: (
        <div className='space-y-7 md:space-y-4'>
          {CREATIVE_KEYS.map(({ key, label }) => {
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
        </div>
      ),
    },
    {
      id: 'grain',
      label: 'Grain',
      description: 'Film grain amount and size',
      badge: grainActive > 0 ? String(grainActive) : null,
      content: (
        <div className='space-y-7 md:space-y-4'>
          {GRAIN_KEYS.map(({ key, label, defaultValue }) => {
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
      ),
    },
  ];

  return <EditorCategoryDrawer categories={categories} />;
}
