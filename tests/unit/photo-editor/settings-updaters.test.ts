import { describe, expect, it } from 'vitest';
import {
  patchColorGradingGlobal,
  patchColorWheel,
  patchColorWheelLuminance,
  patchMaskColorWheel,
} from '@/lib/photo-editor/settings-updaters';
import { createDefaultSettings, defaultLocalAdjustSettings } from '@/lib/photo-editor/types';

describe('color grading settings updaters', () => {
  it('patches hue independently of saturation and luminance', () => {
    const settings = createDefaultSettings(7);
    const next = patchColorWheel(settings, 'midtones', 210, settings.colorGrading.midtones.saturation);
    expect(next.colorGrading.midtones.hue).toBe(210);
    expect(next.colorGrading.midtones.saturation).toBe(0);
    expect(next.colorGrading.midtones.luminance).toBe(0);
  });

  it('clamps hue and saturation on wheel patch', () => {
    const settings = createDefaultSettings(7);
    const next = patchColorWheel(settings, 'shadows', 400, -20);
    expect(next.colorGrading.shadows.hue).toBe(360);
    expect(next.colorGrading.shadows.saturation).toBe(0);
  });

  it('patches luminance and globals without touching hue', () => {
    const settings = patchColorWheel(createDefaultSettings(7), 'highlights', 45, 30);
    const withLum = patchColorWheelLuminance(settings, 'highlights', 25);
    expect(withLum.colorGrading.highlights.hue).toBe(45);
    expect(withLum.colorGrading.highlights.saturation).toBe(30);
    expect(withLum.colorGrading.highlights.luminance).toBe(25);

    const withBlend = patchColorGradingGlobal(withLum, 'blending', 75);
    expect(withBlend.colorGrading.highlights.hue).toBe(45);
    expect(withBlend.colorGrading.blending).toBe(75);
  });

  it('patches mask color wheel hue', () => {
    const local = defaultLocalAdjustSettings();
    const next = patchMaskColorWheel(local, 'shadows', 180, 40);
    expect(next.colorGrading.shadows.hue).toBe(180);
    expect(next.colorGrading.shadows.saturation).toBe(40);
  });
});
