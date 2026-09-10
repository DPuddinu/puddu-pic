import { describe, expect, it } from 'vitest';
import {
  compressedOutputName,
  defaultCompressConcurrency,
} from '@/lib/organize/compress-browser';

describe('compress browser helpers', () => {
  it('normalizes compressed output names to jpg', () => {
    expect(compressedOutputName('photo.PNG')).toBe('photo.jpg');
    expect(compressedOutputName('scan.tiff')).toBe('scan.jpg');
  });

  it('caps concurrency between 2 and 8', () => {
    expect(defaultCompressConcurrency()).toBeGreaterThanOrEqual(2);
    expect(defaultCompressConcurrency()).toBeLessThanOrEqual(8);
  });
});
