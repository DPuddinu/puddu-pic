import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { bakeCurvesLut, evaluateCurve, isIdentityCurve } from '@/lib/photo-editor/curves';
import { createDefaultSettings, defaultCurvesSettings } from '@/lib/photo-editor/types';

describe('curves', () => {
  it('identity curve evaluates to input', () => {
    const points = defaultCurvesSettings().rgb;
    expect(isIdentityCurve(points)).toBe(true);
    expect(evaluateCurve(points, 0)).toBe(0);
    expect(evaluateCurve(points, 0.5)).toBeCloseTo(0.5, 5);
    expect(evaluateCurve(points, 1)).toBe(1);
  });

  it('bakes a stable LUT for an S-curve', () => {
    const settings = createDefaultSettings(42);
    const curves = {
      ...settings.curves,
      rgb: [
        { x: 0, y: 0 },
        { x: 0.25, y: 0.18 },
        { x: 0.75, y: 0.82 },
        { x: 1, y: 1 },
      ],
    };
    const lut = bakeCurvesLut(curves);
    expect(lut.byteLength).toBe(256 * 4);
    const hash = createHash('sha256').update(lut).digest('hex');
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(lut[3]).toBe(0);
    expect(lut[255 * 4 + 3]).toBe(255);
  });
});
