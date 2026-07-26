import { describe, expect, it } from 'vitest';
import {
  ADJUSTMENT_RANGES,
  COLOR_GRADING_GLOBAL_RANGES,
  COLOR_WHEEL_RANGES,
  EFFECT_RANGES,
  HSL_CHANNEL_RANGES,
  clampAdjustment,
  clampColorGradingGlobal,
  clampColorWheel,
  clampEffect,
  clampHslChannel,
  clampSettings,
  createDefaultSettings,
  type AdjustmentKey,
  type ColorGradingGlobalKey,
  type ColorWheelKey,
  type EffectSliderKey,
  type HslChannel,
} from '@/lib/photo-editor/types';

const FIXED_SEED = 42;

describe('slider range contracts', () => {
  it('clamps every adjustment key to its range', () => {
    for (const key of Object.keys(ADJUSTMENT_RANGES) as AdjustmentKey[]) {
      const [min, max] = ADJUSTMENT_RANGES[key];
      expect(clampAdjustment(key, min)).toBe(min);
      expect(clampAdjustment(key, max)).toBe(max);
      expect(clampAdjustment(key, (min + max) / 2)).toBe((min + max) / 2);
      expect(clampAdjustment(key, min - 1000)).toBe(min);
      expect(clampAdjustment(key, max + 1000)).toBe(max);
      expect(clampAdjustment(key, Number.NaN)).toBe(0);
    }
  });

  it('clamps every effect slider key to its range', () => {
    for (const key of Object.keys(EFFECT_RANGES) as EffectSliderKey[]) {
      const [min, max] = EFFECT_RANGES[key];
      expect(clampEffect(key, min)).toBe(min);
      expect(clampEffect(key, max)).toBe(max);
      expect(clampEffect(key, min - 1000)).toBe(min);
      expect(clampEffect(key, max + 1000)).toBe(max);
    }
  });

  it('clamps color wheel and grading globals', () => {
    expect(COLOR_WHEEL_RANGES.hue).toEqual([0, 360]);
    expect(COLOR_WHEEL_RANGES.saturation).toEqual([0, 100]);
    expect(COLOR_WHEEL_RANGES.luminance).toEqual([-100, 100]);
    for (const key of Object.keys(COLOR_WHEEL_RANGES) as ColorWheelKey[]) {
      const [min, max] = COLOR_WHEEL_RANGES[key];
      expect(clampColorWheel(key, min - 1)).toBe(min);
      expect(clampColorWheel(key, max + 1)).toBe(max);
    }
    for (const key of Object.keys(COLOR_GRADING_GLOBAL_RANGES) as ColorGradingGlobalKey[]) {
      const [min, max] = COLOR_GRADING_GLOBAL_RANGES[key];
      expect(clampColorGradingGlobal(key, min - 1)).toBe(min);
      expect(clampColorGradingGlobal(key, max + 1)).toBe(max);
    }
    for (const key of Object.keys(HSL_CHANNEL_RANGES) as HslChannel[]) {
      const [min, max] = HSL_CHANNEL_RANGES[key];
      expect(clampHslChannel(key, min - 1)).toBe(min);
      expect(clampHslChannel(key, max + 1)).toBe(max);
    }
  });

  it('clampSettings keeps in-range defaults and clamps extremes', () => {
    const base = createDefaultSettings(FIXED_SEED);
    expect(clampSettings(base)).toEqual(base);

    const wild = clampSettings({
      ...base,
      adjustments: { ...base.adjustments, exposure: 99, contrast: -999 },
      effects: { ...base.effects, vignetteAmount: 500, grainSeed: FIXED_SEED },
    });
    expect(wild.adjustments.exposure).toBe(3);
    expect(wild.adjustments.contrast).toBe(-100);
    expect(wild.effects.vignetteAmount).toBe(100);
  });
});
