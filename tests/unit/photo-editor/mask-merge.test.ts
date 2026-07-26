import { describe, expect, it } from 'vitest';
import { globalSettingsWithoutMasks, maskHasLocalEffect, mergeGlobalWithLocal } from '@/lib/photo-editor/mask-merge';
import {
  createDefaultSettings,
  createEmptyMask,
  defaultLocalAdjustSettings,
} from '@/lib/photo-editor/types';

describe('mask-merge', () => {
  it('adds local adjustments into global and clears masks', () => {
    const global = {
      ...createDefaultSettings(42),
      adjustments: {
        ...createDefaultSettings(42).adjustments,
        clarity: 10,
        texture: 5,
      },
    };
    const local = {
      ...defaultLocalAdjustSettings(),
      adjustments: {
        ...defaultLocalAdjustSettings().adjustments,
        exposure: 1,
        saturation: 20,
        clarity: 20,
        texture: -10,
      },
    };
    const merged = mergeGlobalWithLocal(global, local);
    expect(merged.adjustments.exposure).toBe(1);
    expect(merged.adjustments.saturation).toBe(20);
    expect(merged.masks).toEqual([]);
    expect(merged.adjustments.clarity).toBe(30);
    expect(merged.adjustments.texture).toBe(-5);
  });

  it('detects local effect and strips masks', () => {
    const mask = createEmptyMask('m1', 'Mask', 8, 8);
    expect(maskHasLocalEffect(mask)).toBe(false);
    const withExposure = {
      ...mask,
      settings: {
        ...mask.settings,
        adjustments: { ...mask.settings.adjustments, exposure: 0.5 },
      },
    };
    expect(maskHasLocalEffect(withExposure)).toBe(true);

    const withClarity = {
      ...mask,
      settings: {
        ...mask.settings,
        adjustments: { ...mask.settings.adjustments, clarity: 15 },
      },
    };
    expect(maskHasLocalEffect(withClarity)).toBe(true);

    const settings = { ...createDefaultSettings(42), masks: [mask] };
    expect(globalSettingsWithoutMasks(settings).masks).toEqual([]);
  });

  it('merges HSL bands with clamp', () => {
    const global = createDefaultSettings(42);
    const local = {
      ...defaultLocalAdjustSettings(),
      hsl: {
        ...defaultLocalAdjustSettings().hsl,
        red: { hue: 80, saturation: 90, luminance: -90 },
      },
    };
    const merged = mergeGlobalWithLocal(global, local);
    expect(merged.hsl.red.hue).toBe(80);
    expect(merged.hsl.red.saturation).toBe(90);
    expect(merged.hsl.red.luminance).toBe(-90);
  });
});
