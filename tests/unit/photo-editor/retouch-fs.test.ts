import { describe, expect, it } from 'vitest';
import {
  paintCloneStamp,
  recombineFrequencySeparation,
  splitFrequencySeparation,
} from '@/lib/photo-editor/retouch-fs';

function solidRgba(width: number, height: number, r: number, g: number, b: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < out.length; i += 4) {
    out[i] = r;
    out[i + 1] = g;
    out[i + 2] = b;
    out[i + 3] = 255;
  }
  return out;
}

describe('frequency separation', () => {
  it('recombines to the original on a flat field', () => {
    const src = solidRgba(32, 32, 140, 110, 95);
    const { lowFreq, highFreq } = splitFrequencySeparation(src, 32, 32, 3);
    const out = recombineFrequencySeparation(lowFreq, highFreq);
    for (let i = 0; i < src.length; i += 4) {
      expect(Math.abs((out[i] ?? 0) - (src[i] ?? 0))).toBeLessThanOrEqual(1);
      expect(Math.abs((out[i + 1] ?? 0) - (src[i + 1] ?? 0))).toBeLessThanOrEqual(1);
      expect(Math.abs((out[i + 2] ?? 0) - (src[i + 2] ?? 0))).toBeLessThanOrEqual(1);
    }
  });

  it('clones color without changing texture on a two-tone field', () => {
    const src = solidRgba(64, 64, 100, 80, 70);
    for (let y = 0; y < 64; y++) {
      for (let x = 32; x < 64; x++) {
        const i = (y * 64 + x) * 4;
        src[i] = 180;
        src[i + 1] = 150;
        src[i + 2] = 130;
      }
    }
    const { lowFreq, highFreq } = splitFrequencySeparation(src, 64, 64, 4);
    const beforeHf = highFreq.slice();
    paintCloneStamp(lowFreq, highFreq, 64, 64, 48, 32, 16, 32, {
      size: 20,
      feather: 40,
      opacity: 100,
      layer: 'color',
    });
    for (let i = 0; i < highFreq.length; i++) {
      expect(highFreq[i]).toBe(beforeHf[i]);
    }
  });
});
