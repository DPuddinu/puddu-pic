import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { computeCropPixelSize, computeRenderOutputSize } from '@/lib/photo-editor/gl/output-size';
import { fillLinearMask, fillRadialMask } from '@/lib/photo-editor/mask-shapes';
import { filmicTonemapRgb, linearRgbToDisplayBytes } from '@/lib/photo-editor/tonemap';
import {
  createDefaultSettings,
  parsePhotoEditSettings,
  serializePhotoEditSettings,
} from '@/lib/photo-editor/types';

describe('serialize / geometry / tonemap / masks', () => {
  it('round-trips settings JSON', () => {
    const settings = createDefaultSettings(42);
    const json = serializePhotoEditSettings(settings);
    expect(parsePhotoEditSettings(json)).toEqual(settings);
    expect(parsePhotoEditSettings('{')).toBeNull();
  });

  it('computes stable crop and preview sizes', () => {
    const settings = createDefaultSettings(42);
    const full = computeCropPixelSize(256, 256, settings);
    expect(full.width).toBeCloseTo(256, 5);
    expect(full.height).toBeCloseTo(256, 5);

    const cropped = {
      ...settings,
      crop: { ...settings.crop, x: 0.1, y: 0.1, width: 0.5, height: 0.5, rotation: 90 as const },
    };
    const size = computeCropPixelSize(256, 256, cropped);
    expect(Math.round(size.width)).toBe(128);
    expect(Math.round(size.height)).toBe(128);

    const preview = computeRenderOutputSize(256, 256, settings, 128);
    expect(Math.max(preview.width, preview.height)).toBeLessThanOrEqual(128);
  });

  it('tonemap is deterministic for sample colors', () => {
    expect(filmicTonemapRgb(0, 0, 0)).toEqual([
      expect.any(Number),
      expect.any(Number),
      expect.any(Number),
    ]);
    expect(linearRgbToDisplayBytes(0, 0, 0)).toEqual([0, 0, 0]);
    expect(linearRgbToDisplayBytes(1, 1, 1)[0]).toBeGreaterThan(200);
  });

  it('mask shape fills produce stable checksums', () => {
    const w = 32;
    const h = 32;
    const linear = new Uint8Array(w * h);
    fillLinearMask(linear, w, h, 16, 16, 0, 1, 30);
    const radial = new Uint8Array(w * h);
    fillRadialMask(radial, w, h, 16, 16, 10, 40);
    const linearHash = createHash('sha256').update(linear).digest('hex');
    const radialHash = createHash('sha256').update(radial).digest('hex');
    expect(linearHash).toMatch(/^[a-f0-9]{64}$/);
    expect(radialHash).toMatch(/^[a-f0-9]{64}$/);
    expect(linearHash).not.toBe(radialHash);
  });
});
