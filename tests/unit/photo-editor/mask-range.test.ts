import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  bakeColorRangeAlpha,
  bakeLuminanceRangeAlpha,
  colorRangeCoverage,
  defaultColorRangeFromSample,
  defaultLuminanceRangeFromSample,
  fillColorRangeMask,
  fillLuminanceRangeMask,
  hueDistanceDegrees,
  luminanceRangeCoverage,
  rgbLuminance,
  rgbToHsl,
  sampleRgbaAtUv,
} from '@/lib/photo-editor/mask-range';
import {
  clampSettings,
  createColorRangeComponent,
  createDefaultSettings,
  createEmptyMask,
  createLuminanceRangeComponent,
  parsePhotoEditSettings,
  serializePhotoEditSettings,
  uint8ToBase64,
} from '@/lib/photo-editor/types';
import {
  composeMaskAlpha,
  nextComponentName,
  rasterizeComponent,
  replaceMaskComponent,
  upsertMaskComponent,
} from '@/lib/photo-editor/mask-compose';

function makeStripeRgba(width: number, height: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const t = x / Math.max(1, width - 1);
      if (t < 0.33) {
        rgba[i] = 255;
        rgba[i + 1] = 0;
        rgba[i + 2] = 0;
      } else if (t < 0.66) {
        rgba[i] = 0;
        rgba[i + 1] = 255;
        rgba[i + 2] = 0;
      } else {
        rgba[i] = 0;
        rgba[i + 1] = 0;
        rgba[i + 2] = 255;
      }
      rgba[i + 3] = 255;
    }
  }
  return rgba;
}

function makeLumaRampRgba(width: number, height: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const v = Math.round((x / Math.max(1, width - 1)) * 255);
      rgba[i] = v;
      rgba[i + 1] = v;
      rgba[i + 2] = v;
      rgba[i + 3] = 255;
    }
  }
  return rgba;
}

describe('mask range helpers', () => {
  it('converts rgb to hsl and luminance', () => {
    expect(rgbToHsl(1, 0, 0).h).toBeCloseTo(0, 5);
    expect(rgbToHsl(0, 1, 0).h).toBeCloseTo(120, 5);
    expect(rgbToHsl(0, 0, 1).h).toBeCloseTo(240, 5);
    expect(rgbToHsl(0.5, 0.5, 0.5).s).toBeCloseTo(0, 5);
    expect(rgbLuminance(1, 1, 1)).toBeCloseTo(100, 5);
    expect(rgbLuminance(0, 0, 0)).toBeCloseTo(0, 5);
  });

  it('computes circular hue distance', () => {
    expect(hueDistanceDegrees(10, 350)).toBeCloseTo(20, 5);
    expect(hueDistanceDegrees(0, 180)).toBeCloseTo(180, 5);
    expect(hueDistanceDegrees(0, 0)).toBeCloseTo(0, 5);
  });

  it('samples rgba at uv', () => {
    const rgba = new Uint8ClampedArray([10, 20, 30, 255, 40, 50, 60, 255, 70, 80, 90, 255, 100, 110, 120, 255]);
    expect(sampleRgbaAtUv(rgba, 2, 2, 0, 0)).toEqual({ r: 10 / 255, g: 20 / 255, b: 30 / 255 });
    expect(sampleRgbaAtUv(rgba, 2, 2, 0.99, 0.99)).toEqual({ r: 100 / 255, g: 110 / 255, b: 120 / 255 });
    expect(sampleRgbaAtUv(rgba, 2, 2, -1, -1)).toEqual({ r: 10 / 255, g: 20 / 255, b: 30 / 255 });
  });

  it('covers color range with softness falloff', () => {
    expect(colorRangeCoverage(0, 40, 40)).toBe(1);
    expect(colorRangeCoverage(1, 40, 40)).toBe(0);
    expect(colorRangeCoverage(0.28, 40, 40)).toBeGreaterThan(0);
    expect(colorRangeCoverage(0.28, 40, 40)).toBeLessThan(1);
  });

  it('covers luminance range inside and outside band', () => {
    const range = { min: 20, max: 60, softness: 20 };
    expect(luminanceRangeCoverage(40, range)).toBe(1);
    expect(luminanceRangeCoverage(10, range)).toBe(0);
    expect(luminanceRangeCoverage(15, range)).toBeGreaterThan(0);
    expect(luminanceRangeCoverage(15, range)).toBeLessThan(1);
    expect(luminanceRangeCoverage(70, range)).toBe(0);
    expect(luminanceRangeCoverage(65, range)).toBeGreaterThan(0);
    expect(luminanceRangeCoverage(65, range)).toBeLessThan(1);
  });

  it('defaults sample helpers', () => {
    const color = defaultColorRangeFromSample(1, 0, 0);
    expect(color.hue).toBeCloseTo(0, 5);
    expect(color.range).toBe(40);
    expect(color.softness).toBe(40);
    const luma = defaultLuminanceRangeFromSample(0.5, 0.5, 0.5);
    expect(luma.min).toBeLessThan(luma.max);
    expect(luma.softness).toBe(20);
  });

  it('bakes color range alpha preferring sampled hue', () => {
    const width = 9;
    const height = 1;
    const rgba = makeStripeRgba(width, height);
    const colorRange = defaultColorRangeFromSample(1, 0, 0);
    const alpha = bakeColorRangeAlpha(rgba, width, height, colorRange);
    expect(alpha[0]).toBeGreaterThan(200);
    expect(alpha[4]).toBeLessThan(alpha[0]!);
    expect(alpha[8]).toBeLessThan(alpha[0]!);
  });

  it('wider color range selects more pixels', () => {
    const width = 9;
    const height = 1;
    const rgba = makeStripeRgba(width, height);
    const tight = bakeColorRangeAlpha(rgba, width, height, {
      hue: 0,
      saturation: 100,
      luminance: 50,
      range: 15,
      softness: 10,
    });
    const wide = bakeColorRangeAlpha(rgba, width, height, {
      hue: 0,
      saturation: 100,
      luminance: 50,
      range: 100,
      softness: 10,
    });
    const tightSum = tight.reduce((sum, value) => sum + value, 0);
    const wideSum = wide.reduce((sum, value) => sum + value, 0);
    expect(wideSum).toBeGreaterThan(tightSum);
  });

  it('bakes luminance range alpha from ramp', () => {
    const width = 11;
    const height = 1;
    const rgba = makeLumaRampRgba(width, height);
    const luminanceRange = { min: 40, max: 60, softness: 0 };
    const alpha = bakeLuminanceRangeAlpha(rgba, width, height, luminanceRange);
    expect(alpha[0]).toBe(0);
    expect(alpha[5]).toBe(255);
    expect(alpha[10]).toBe(0);
  });

  it('fill helpers match bake helpers', () => {
    const width = 4;
    const height = 2;
    const rgba = makeStripeRgba(width, height);
    const colorRange = defaultColorRangeFromSample(0, 1, 0);
    const filled = new Uint8Array(width * height);
    fillColorRangeMask(filled, width, height, rgba, colorRange);
    expect(filled).toEqual(bakeColorRangeAlpha(rgba, width, height, colorRange));

    const ramp = makeLumaRampRgba(width, height);
    const luminanceRange = { min: 20, max: 80, softness: 10 };
    const filledLuma = new Uint8Array(width * height);
    fillLuminanceRangeMask(filledLuma, width, height, ramp, luminanceRange);
    expect(filledLuma).toEqual(bakeLuminanceRangeAlpha(ramp, width, height, luminanceRange));
  });

  it('produces stable checksums for range fills', () => {
    const w = 32;
    const h = 32;
    const stripes = makeStripeRgba(w, h);
    const ramp = makeLumaRampRgba(w, h);
    const color = bakeColorRangeAlpha(stripes, w, h, {
      hue: 0,
      saturation: 100,
      luminance: 50,
      range: 35,
      softness: 25,
    });
    const luma = bakeLuminanceRangeAlpha(ramp, w, h, { min: 25, max: 75, softness: 15 });
    const colorHash = createHash('sha256').update(color).digest('hex');
    const lumaHash = createHash('sha256').update(luma).digest('hex');
    expect(colorHash).toMatch(/^[a-f0-9]{64}$/);
    expect(lumaHash).toMatch(/^[a-f0-9]{64}$/);
    expect(colorHash).not.toBe(lumaHash);
  });
});

describe('mask range compose / clamp / serialize', () => {
  it('creates and clamps color/luminance components', () => {
    const base = createDefaultSettings(42);
    const empty = createEmptyMask('mask_1', 'Mask 1', 8, 8);
    const colorAlpha = uint8ToBase64(new Uint8Array(64).fill(255));
    const lumaAlpha = uint8ToBase64(new Uint8Array(64).fill(128));
    const color = createColorRangeComponent(
      'comp_color',
      nextComponentName([], 'colorRange'),
      'add',
      8,
      8,
      { hue: 400, saturation: -10, luminance: 120, range: 150, softness: -5 },
      colorAlpha
    );
    const luma = createLuminanceRangeComponent(
      'comp_luma',
      nextComponentName([color], 'luminanceRange'),
      'add',
      8,
      8,
      { min: 80, max: 10, softness: 200 },
      lumaAlpha
    );
    let mask = upsertMaskComponent(empty, color);
    mask = upsertMaskComponent(mask, luma);
    const clamped = clampSettings({ ...base, masks: [mask] });
    const clampedMask = clamped.masks[0]!;
    const clampedColor = clampedMask.components[0]!;
    const clampedLuma = clampedMask.components[1]!;
    expect(clampedColor.name).toBe('Color 1');
    expect(clampedLuma.name).toBe('Luminance 1');
    expect(clampedColor.kind).toBe('colorRange');
    expect(clampedColor.colorRange?.hue).toBe(360);
    expect(clampedColor.colorRange?.saturation).toBe(0);
    expect(clampedColor.colorRange?.luminance).toBe(100);
    expect(clampedColor.colorRange?.range).toBe(100);
    expect(clampedColor.colorRange?.softness).toBe(0);
    expect(clampedLuma.kind).toBe('luminanceRange');
    expect(clampedLuma.luminanceRange?.min).toBe(10);
    expect(clampedLuma.luminanceRange?.max).toBe(80);
    expect(clampedLuma.luminanceRange?.softness).toBe(100);
    expect(composeMaskAlpha(clampedMask.components, 8, 8).length).toBe(64);
  });

  it('rasterizes baked alpha and respects invert', () => {
    const alpha = new Uint8Array([0, 64, 128, 255]);
    const component = createColorRangeComponent(
      'comp_color',
      'Color 1',
      'add',
      2,
      2,
      { hue: 0, saturation: 100, luminance: 50, range: 40, softness: 20 },
      uint8ToBase64(alpha)
    );
    const normal = rasterizeComponent(component, 2, 2);
    expect(Array.from(normal)).toEqual([0, 64, 128, 255]);
    const inverted = rasterizeComponent({ ...component, invert: true }, 2, 2);
    expect(Array.from(inverted)).toEqual([255, 191, 127, 0]);
  });

  it('composes color and luminance components with combine modes', () => {
    const color = createColorRangeComponent(
      'comp_color',
      'Color 1',
      'add',
      2,
      2,
      { hue: 0, saturation: 100, luminance: 50, range: 40, softness: 20 },
      uint8ToBase64(new Uint8Array([255, 255, 0, 0]))
    );
    const luma = createLuminanceRangeComponent(
      'comp_luma',
      'Luminance 1',
      'intersect',
      2,
      2,
      { min: 0, max: 100, softness: 0 },
      uint8ToBase64(new Uint8Array([255, 0, 255, 0]))
    );
    const composed = composeMaskAlpha([color, luma], 2, 2);
    expect(Array.from(composed)).toEqual([255, 0, 0, 0]);
  });

  it('recomposes after replacing color range params alpha', () => {
    const empty = createEmptyMask('mask_1', 'Mask 1', 2, 2);
    const firstAlpha = uint8ToBase64(new Uint8Array([255, 0, 0, 0]));
    const secondAlpha = uint8ToBase64(new Uint8Array([0, 255, 0, 0]));
    const component = createColorRangeComponent(
      'comp_color',
      'Color 1',
      'add',
      2,
      2,
      { hue: 0, saturation: 100, luminance: 50, range: 40, softness: 20 },
      firstAlpha
    );
    const mask = upsertMaskComponent(empty, component);
    const next = replaceMaskComponent(mask, component.id, (current) => ({
      ...current,
      colorRange: { ...current.colorRange!, range: 80 },
      alphaBase64: secondAlpha,
    }));
    expect(next.components[0]?.colorRange?.range).toBe(80);
    const composed = composeMaskAlpha(next.components, 2, 2);
    expect(Array.from(composed)).toEqual([0, 255, 0, 0]);
  });

  it('round-trips settings with color and luminance range components', () => {
    const base = createDefaultSettings(42);
    const empty = createEmptyMask('mask_range', 'Range', 4, 4);
    const color = createColorRangeComponent(
      'comp_color',
      'Color 1',
      'add',
      4,
      4,
      { hue: 120, saturation: 80, luminance: 45, range: 35, softness: 25 },
      uint8ToBase64(new Uint8Array(16).fill(200))
    );
    const luma = createLuminanceRangeComponent(
      'comp_luma',
      'Luminance 1',
      'subtract',
      4,
      4,
      { min: 10, max: 40, softness: 15 },
      uint8ToBase64(new Uint8Array(16).fill(90))
    );
    let mask = upsertMaskComponent(empty, color);
    mask = upsertMaskComponent(mask, luma);
    const settings = clampSettings({ ...base, masks: [mask] });
    const parsed = parsePhotoEditSettings(serializePhotoEditSettings(settings));
    expect(parsed).toEqual(settings);
    expect(parsed?.masks[0]?.components[0]?.kind).toBe('colorRange');
    expect(parsed?.masks[0]?.components[1]?.kind).toBe('luminanceRange');
  });
});
