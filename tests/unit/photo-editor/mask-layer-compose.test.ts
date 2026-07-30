import { describe, expect, it } from 'vitest';
import { combineMaskCoverage, maskLayerBlendWeight } from '@/lib/photo-editor/mask-compose';

describe('mask layer compose', () => {
  it('intersects prior mask coverage with the current mask', () => {
    const accumulator = new Uint8Array([255, 128, 0, 64]);
    const raw = new Uint8Array([200, 0, 255, 64]);
    const weight = maskLayerBlendWeight(accumulator, raw, 'intersect');
    expect(Array.from(weight)).toEqual([200, 0, 0, 16]);
    expect(Array.from(accumulator)).toEqual([200, 0, 0, 16]);
  });

  it('keeps add layer blend weight as the raw mask', () => {
    const accumulator = new Uint8Array([255, 0, 0, 0]);
    const raw = new Uint8Array([0, 255, 128, 0]);
    const weight = maskLayerBlendWeight(accumulator, raw, 'add');
    expect(Array.from(weight)).toEqual([0, 255, 128, 0]);
    expect(Array.from(accumulator)).toEqual([255, 255, 128, 0]);
  });

  it('matches component-level intersect coverage', () => {
    expect(combineMaskCoverage(1, 0.5, 'intersect')).toBe(0.5);
    expect(combineMaskCoverage(0.5, 1, 'intersect')).toBe(0.5);
  });
});
