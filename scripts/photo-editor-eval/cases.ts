import fs from 'node:fs';
import path from 'node:path';
import {
  createDefaultSettings,
  createEmptyMask,
  createColorRangeComponent,
  createLinearComponent,
  createLuminanceRangeComponent,
  createRadialComponent,
  defaultLocalAdjustSettings,
  serializePhotoEditSettings,
  type PhotoEditSettings,
} from '../../lib/photo-editor/types';
import { fillLinearMask, fillRadialMask } from '../../lib/photo-editor/mask-shapes';
import { bakeColorRangeAlpha, bakeLuminanceRangeAlpha } from '../../lib/photo-editor/mask-range';
import { uint8ToBase64 } from '../../lib/photo-editor/types';
import { withRecomposedAlpha } from '../../lib/photo-editor/mask-compose';

export const FIXTURES_ROOT = path.resolve(process.cwd(), 'fixtures/photo-editor');
export const SOURCE_PATH = path.join(FIXTURES_ROOT, 'source', 'color-chart-256.jpg');
export const CASES_DIR = path.join(FIXTURES_ROOT, 'cases');
export const GOLDENS_DIR = path.join(FIXTURES_ROOT, 'goldens');
export const MANIFEST_PATH = path.join(FIXTURES_ROOT, 'manifest.json');

export const FIXED_GRAIN_SEED = 42;

export interface EvalCaseMeta {
  readonly name: string;
  readonly settingsPath: string;
  readonly goldenPath: string;
}

export function listEvalCases(): EvalCaseMeta[] {
  if (!fs.existsSync(CASES_DIR)) return [];
  return fs
    .readdirSync(CASES_DIR)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => {
      const base = name.replace(/\.json$/, '');
      return {
        name: base,
        settingsPath: path.join(CASES_DIR, name),
        goldenPath: path.join(GOLDENS_DIR, `${base}.png`),
      };
    });
}

export function loadCaseSettings(settingsPath: string): PhotoEditSettings {
  const raw = fs.readFileSync(settingsPath, 'utf8');
  return JSON.parse(raw) as PhotoEditSettings;
}

function withFixedSeed(settings: PhotoEditSettings): PhotoEditSettings {
  return {
    ...settings,
    effects: {
      ...settings.effects,
      grainSeed: FIXED_GRAIN_SEED,
      grainAmount: 0,
    },
  };
}

function writeCase(name: string, settings: PhotoEditSettings) {
  fs.mkdirSync(CASES_DIR, { recursive: true });
  fs.writeFileSync(path.join(CASES_DIR, `${name}.json`), serializePhotoEditSettings(withFixedSeed(settings)));
}

function maskAlphaFromLinear(width: number, height: number) {
  const alpha = new Uint8Array(width * height);
  fillLinearMask(alpha, width, height, width * 0.5, height * 0.5, 0, 1, 35);
  return alpha;
}

function maskAlphaFromRadial(width: number, height: number) {
  const alpha = new Uint8Array(width * height);
  fillRadialMask(alpha, width, height, width * 0.5, height * 0.5, Math.min(width, height) * 0.35, 40);
  return alpha;
}

export function generateEvalCases() {
  const base = createDefaultSettings(FIXED_GRAIN_SEED);

  writeCase('identity', base);

  writeCase('exposure-plus', {
    ...base,
    adjustments: { ...base.adjustments, exposure: 1 },
  });

  writeCase('exposure-minus', {
    ...base,
    adjustments: { ...base.adjustments, exposure: -1 },
  });

  writeCase('tone-combo', {
    ...base,
    adjustments: {
      ...base.adjustments,
      contrast: 40,
      highlights: -30,
      shadows: 35,
    },
  });

  writeCase('temperature-sat', {
    ...base,
    adjustments: {
      ...base.adjustments,
      temperature: 40,
      saturation: 25,
      vibrance: 20,
    },
  });

  writeCase('curves-s', {
    ...base,
    curves: {
      ...base.curves,
      rgb: [
        { x: 0, y: 0 },
        { x: 0.25, y: 0.18 },
        { x: 0.75, y: 0.82 },
        { x: 1, y: 1 },
      ],
    },
  });

  writeCase('hsl-red', {
    ...base,
    hsl: {
      ...base.hsl,
      red: { hue: 20, saturation: 30, luminance: -10 },
    },
  });

  writeCase('grading-shadows', {
    ...base,
    colorGrading: {
      ...base.colorGrading,
      shadows: { hue: 210, saturation: 45, luminance: -15 },
      blending: 60,
    },
  });

  writeCase('vignette', {
    ...base,
    effects: { ...base.effects, vignetteAmount: 60, grainSeed: FIXED_GRAIN_SEED, grainAmount: 0 },
  });

  writeCase('crop-rotate', {
    ...base,
    crop: {
      ...base.crop,
      x: 0.1,
      y: 0.1,
      width: 0.7,
      height: 0.7,
      rotation: 90,
      straighten: 5,
    },
  });

  const maskW = 64;
  const maskH = 64;
  const linearAlpha = maskAlphaFromLinear(maskW, maskH);
  const radialAlpha = maskAlphaFromRadial(maskW, maskH);

  const linearMask = {
    ...createEmptyMask('mask_linear', 'Linear', maskW, maskH),
    alphaBase64: uint8ToBase64(linearAlpha),
    components: [
      createLinearComponent('comp_linear', 'Linear', 'add', {
        originX: maskW * 0.5,
        originY: maskH * 0.5,
        dirX: 0,
        dirY: 1,
        feather: 35,
      }),
    ],
    settings: {
      ...defaultLocalAdjustSettings(),
      adjustments: {
        ...defaultLocalAdjustSettings().adjustments,
        exposure: 0.8,
      },
    },
  };

  const radialMask = {
    ...createEmptyMask('mask_radial', 'Radial', maskW, maskH),
    alphaBase64: uint8ToBase64(radialAlpha),
    components: [
      createRadialComponent('comp_radial', 'Radial', 'add', {
        cx: maskW * 0.5,
        cy: maskH * 0.5,
        radius: Math.min(maskW, maskH) * 0.35,
        feather: 40,
      }),
    ],
    settings: {
      ...defaultLocalAdjustSettings(),
      adjustments: {
        ...defaultLocalAdjustSettings().adjustments,
        exposure: -0.6,
        saturation: 20,
      },
    },
  };

  writeCase('masks-local-exposure', {
    ...base,
    masks: [linearMask, radialMask],
  });

  const chartRgba = new Uint8ClampedArray(maskW * maskH * 4);
  for (let y = 0; y < maskH; y++) {
    for (let x = 0; x < maskW; x++) {
      const i = (y * maskW + x) * 4;
      const hx = x / Math.max(1, maskW - 1);
      const hy = y / Math.max(1, maskH - 1);
      chartRgba[i] = Math.round(hx * 255);
      chartRgba[i + 1] = Math.round((1 - hx) * hy * 255);
      chartRgba[i + 2] = Math.round((1 - hy) * 255);
      chartRgba[i + 3] = 255;
    }
  }

  const colorRange = {
    hue: 0,
    saturation: 70,
    luminance: 45,
    range: 45,
    softness: 30,
  };
  const colorAlpha = bakeColorRangeAlpha(chartRgba, maskW, maskH, colorRange);
  const colorMask = withRecomposedAlpha({
    ...createEmptyMask('mask_color', 'Color', maskW, maskH),
    components: [
      createColorRangeComponent(
        'comp_color',
        'Color 1',
        'add',
        maskW,
        maskH,
        colorRange,
        uint8ToBase64(colorAlpha)
      ),
    ],
    settings: {
      ...defaultLocalAdjustSettings(),
      adjustments: {
        ...defaultLocalAdjustSettings().adjustments,
        exposure: 0.7,
        saturation: 25,
      },
    },
  });

  const luminanceRange = { min: 15, max: 45, softness: 18 };
  const lumaAlpha = bakeLuminanceRangeAlpha(chartRgba, maskW, maskH, luminanceRange);
  const lumaMask = withRecomposedAlpha({
    ...createEmptyMask('mask_luma', 'Luminance', maskW, maskH),
    components: [
      createLuminanceRangeComponent(
        'comp_luma',
        'Luminance 1',
        'add',
        maskW,
        maskH,
        luminanceRange,
        uint8ToBase64(lumaAlpha)
      ),
    ],
    settings: {
      ...defaultLocalAdjustSettings(),
      adjustments: {
        ...defaultLocalAdjustSettings().adjustments,
        exposure: -0.5,
        contrast: 20,
      },
    },
  });

  writeCase('masks-color-luminance', {
    ...base,
    masks: [colorMask, lumaMask],
  });
}
