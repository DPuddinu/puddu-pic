import {
  defaultColorGradingSettings,
  defaultCurvesSettings,
  defaultHslSettings,
  type ColorGradingSettings,
  type ColorWheelSettings,
  type CurvePoint,
  type CurvesSettings,
  type HslBandSettings,
  type HslSettings,
  type PresetSettings,
} from './types';

export type BuiltInPresetCategoryId = 'essentials' | 'color-film' | 'cinema' | 'black-white';
export type PresetCategoryId = BuiltInPresetCategoryId | 'personal';

export interface PresetCategory {
  readonly id: PresetCategoryId;
  readonly name: string;
}

export const PRESET_CATEGORIES: readonly PresetCategory[] = [
  { id: 'essentials', name: 'Essentials' },
  { id: 'color-film', name: 'Color Film' },
  { id: 'cinema', name: 'Cinema' },
  { id: 'black-white', name: 'Black & White' },
  { id: 'personal', name: 'Personal' },
];

export interface BuiltInPreset {
  readonly id: string;
  readonly name: string;
  readonly category: BuiltInPresetCategoryId;
  readonly builtIn: true;
  readonly settings: PresetSettings;
}

function pts(...pairs: readonly (readonly [number, number])[]): readonly CurvePoint[] {
  return pairs.map(([x, y]) => ({ x, y }));
}

function curves(partial: Partial<CurvesSettings> = {}): CurvesSettings {
  return { ...defaultCurvesSettings(), ...partial };
}

function wheel(hue: number, saturation: number, luminance = 0): ColorWheelSettings {
  return { hue, saturation, luminance };
}

function grading(partial: Partial<ColorGradingSettings>): ColorGradingSettings {
  return { ...defaultColorGradingSettings(), ...partial };
}

function band(partial: Partial<HslBandSettings> = {}): HslBandSettings {
  return { hue: 0, saturation: 0, luminance: 0, ...partial };
}

function hsl(partial: Partial<HslSettings>): HslSettings {
  return { ...defaultHslSettings(), ...partial };
}

function preset(
  id: string,
  name: string,
  category: BuiltInPresetCategoryId,
  settings: Partial<PresetSettings>
): BuiltInPreset {
  return {
    id,
    name,
    category,
    builtIn: true,
    settings: {
      exposure: 0,
      contrast: 0,
      highlights: 0,
      shadows: 0,
      whites: 0,
      blacks: 0,
      temperature: 0,
      saturation: 0,
      vibrance: 0,
      clarity: 0,
      texture: 0,
      dehaze: 0,
      vignetteAmount: 0,
      ortonAmount: 0,
      grainAmount: 0,
      grainSize: 50,
      colorGrading: defaultColorGradingSettings(),
      hsl: defaultHslSettings(),
      curves: defaultCurvesSettings(),
      ...settings,
    },
  };
}

export const BUILT_IN_PRESETS: readonly BuiltInPreset[] = [
  preset('none', 'None', 'essentials', {}),

  preset('punchy', 'Punchy', 'essentials', {
    exposure: 0.1,
    highlights: -18,
    shadows: 18,
    whites: 8,
    blacks: -8,
    clarity: 22,
    saturation: 8,
    vibrance: 18,
    curves: curves({
      rgb: pts([0, 0], [0.25, 0.2], [0.5, 0.5], [0.75, 0.82], [1, 1]),
    }),
  }),

  preset('soft-portrait', 'Soft Portrait', 'essentials', {
    highlights: -12,
    shadows: 18,
    whites: -6,
    clarity: -18,
    vibrance: 12,
    ortonAmount: 22,
    vignetteAmount: 8,
    hsl: hsl({
      orange: band({ saturation: 8, luminance: 6 }),
      red: band({ saturation: 4, luminance: 4 }),
    }),
    colorGrading: grading({
      midtones: wheel(30, 12, 4),
      highlights: wheel(40, 8, 2),
      shadows: wheel(220, 6, -2),
    }),
    curves: curves({
      rgb: pts([0, 0.04], [0.3, 0.32], [0.55, 0.55], [1, 0.97]),
    }),
  }),

  preset('high-contrast', 'High Contrast', 'essentials', {
    highlights: -28,
    shadows: -18,
    whites: 16,
    blacks: -18,
    clarity: 24,
    saturation: 6,
    curves: curves({
      rgb: pts([0, 0], [0.2, 0.12], [0.5, 0.5], [0.8, 0.88], [1, 1]),
    }),
  }),

  preset('matte', 'Matte', 'essentials', {
    highlights: -10,
    shadows: 12,
    whites: -12,
    blacks: 18,
    clarity: -8,
    saturation: -8,
    vibrance: 6,
    curves: curves({
      rgb: pts([0, 0.1], [0.25, 0.28], [0.5, 0.5], [0.75, 0.72], [1, 0.92]),
    }),
    colorGrading: grading({
      shadows: wheel(210, 10, 4),
      highlights: wheel(35, 8, -2),
    }),
  }),

  preset('portra-400', 'Portra 400', 'color-film', {
    exposure: 0.05,
    highlights: -16,
    shadows: 22,
    whites: -8,
    blacks: 6,
    temperature: 12,
    saturation: -8,
    vibrance: 16,
    clarity: -6,
    grainAmount: 18,
    grainSize: 40,
    hsl: hsl({
      orange: band({ hue: 4, saturation: 10, luminance: 8 }),
      red: band({ saturation: -6, luminance: 4 }),
      green: band({ hue: -4, saturation: -12 }),
      aqua: band({ saturation: -8 }),
      yellow: band({ saturation: 6, luminance: 4 }),
    }),
    colorGrading: grading({
      shadows: wheel(35, 14, 2),
      midtones: wheel(28, 10, 4),
      highlights: wheel(45, 8, 2),
      blending: 55,
      balance: -8,
    }),
    curves: curves({
      rgb: pts([0, 0.05], [0.25, 0.28], [0.5, 0.52], [0.78, 0.8], [1, 0.97]),
      r: pts([0, 0], [0.5, 0.52], [1, 1]),
      b: pts([0, 0.02], [0.5, 0.48], [1, 0.97]),
    }),
  }),

  preset('portra-160', 'Portra 160', 'color-film', {
    highlights: -10,
    shadows: 14,
    whites: -4,
    temperature: 6,
    saturation: -4,
    vibrance: 10,
    clarity: -4,
    grainAmount: 10,
    grainSize: 30,
    hsl: hsl({
      orange: band({ saturation: 6, luminance: 6 }),
      red: band({ saturation: -4 }),
      green: band({ saturation: -8 }),
    }),
    colorGrading: grading({
      midtones: wheel(25, 8, 2),
      highlights: wheel(40, 6, 0),
      shadows: wheel(200, 6, 0),
    }),
    curves: curves({
      rgb: pts([0, 0.02], [0.3, 0.3], [0.7, 0.72], [1, 0.98]),
    }),
  }),

  preset('kodak-gold', 'Kodak Gold 200', 'color-film', {
    exposure: 0.08,
    highlights: -12,
    shadows: 10,
    temperature: 28,
    saturation: 6,
    vibrance: 14,
    clarity: 6,
    grainAmount: 22,
    grainSize: 45,
    hsl: hsl({
      yellow: band({ hue: 6, saturation: 18, luminance: 4 }),
      orange: band({ hue: 4, saturation: 14 }),
      green: band({ hue: 8, saturation: -10 }),
      blue: band({ saturation: -12 }),
    }),
    colorGrading: grading({
      shadows: wheel(30, 18, -2),
      midtones: wheel(40, 16, 2),
      highlights: wheel(48, 14, 4),
      blending: 50,
      balance: 10,
    }),
    curves: curves({
      rgb: pts([0, 0.03], [0.25, 0.24], [0.5, 0.5], [0.75, 0.78], [1, 1]),
      r: pts([0, 0], [0.5, 0.54], [1, 1]),
      b: pts([0, 0.04], [0.5, 0.46], [1, 0.96]),
    }),
  }),

  preset('ektar-100', 'Ektar 100', 'color-film', {
    highlights: -20,
    shadows: -8,
    whites: 10,
    blacks: -10,
    saturation: 18,
    vibrance: 12,
    clarity: 14,
    grainAmount: 8,
    grainSize: 25,
    hsl: hsl({
      red: band({ saturation: 12 }),
      orange: band({ saturation: 10 }),
      green: band({ saturation: 14, luminance: -4 }),
      blue: band({ saturation: 10 }),
      aqua: band({ saturation: 8 }),
    }),
    colorGrading: grading({
      midtones: wheel(15, 8, 0),
      highlights: wheel(35, 6, 2),
      shadows: wheel(210, 8, -2),
    }),
    curves: curves({
      rgb: pts([0, 0], [0.22, 0.16], [0.5, 0.5], [0.78, 0.84], [1, 1]),
    }),
  }),

  preset('pro-400h', 'Fuji Pro 400H', 'color-film', {
    highlights: -14,
    shadows: 20,
    whites: -10,
    blacks: 8,
    temperature: -8,
    saturation: -12,
    vibrance: 10,
    clarity: -10,
    grainAmount: 16,
    grainSize: 38,
    hsl: hsl({
      green: band({ hue: -6, saturation: -8, luminance: 6 }),
      aqua: band({ hue: -4, saturation: -6, luminance: 4 }),
      orange: band({ saturation: -4, luminance: 8 }),
      red: band({ saturation: -8 }),
      yellow: band({ saturation: -6 }),
    }),
    colorGrading: grading({
      shadows: wheel(160, 12, 4),
      midtones: wheel(140, 8, 2),
      highlights: wheel(50, 6, 2),
      blending: 60,
      balance: -12,
    }),
    curves: curves({
      rgb: pts([0, 0.06], [0.28, 0.3], [0.55, 0.55], [1, 0.96]),
      g: pts([0, 0], [0.5, 0.53], [1, 1]),
      r: pts([0, 0.02], [0.5, 0.48], [1, 0.98]),
    }),
  }),

  preset('superia-400', 'Fuji Superia 400', 'color-film', {
    exposure: 0.05,
    highlights: -10,
    shadows: 12,
    temperature: -4,
    saturation: 4,
    vibrance: 12,
    clarity: 4,
    grainAmount: 24,
    grainSize: 48,
    hsl: hsl({
      green: band({ hue: 8, saturation: 10 }),
      aqua: band({ saturation: 6 }),
      red: band({ hue: -4, saturation: 6 }),
      orange: band({ hue: -6 }),
      magenta: band({ saturation: 8 }),
    }),
    colorGrading: grading({
      shadows: wheel(130, 16, 0),
      midtones: wheel(100, 8, 0),
      highlights: wheel(45, 10, 2),
      blending: 50,
      balance: -5,
    }),
    curves: curves({
      rgb: pts([0, 0.02], [0.25, 0.24], [0.5, 0.5], [0.75, 0.76], [1, 1]),
      g: pts([0, 0], [0.5, 0.54], [1, 1]),
    }),
  }),

  preset('velvia-50', 'Fuji Velvia 50', 'color-film', {
    exposure: 0.05,
    highlights: -22,
    shadows: -6,
    whites: 12,
    blacks: -12,
    saturation: 28,
    vibrance: 16,
    clarity: 16,
    grainAmount: 6,
    grainSize: 20,
    hsl: hsl({
      green: band({ saturation: 22, luminance: -4 }),
      aqua: band({ saturation: 16 }),
      blue: band({ saturation: 18, luminance: -2 }),
      red: band({ saturation: 14 }),
      orange: band({ saturation: 10 }),
      yellow: band({ saturation: 16 }),
    }),
    colorGrading: grading({
      shadows: wheel(220, 10, -4),
      midtones: wheel(140, 8, 0),
      highlights: wheel(50, 10, 4),
      blending: 45,
    }),
    curves: curves({
      rgb: pts([0, 0], [0.2, 0.12], [0.5, 0.5], [0.8, 0.88], [1, 1]),
    }),
  }),

  preset('cinestill-800t', 'Cinestill 800T', 'cinema', {
    exposure: -0.05,
    highlights: -18,
    shadows: 16,
    whites: -8,
    blacks: 4,
    temperature: -22,
    saturation: -6,
    vibrance: 8,
    clarity: -4,
    grainAmount: 28,
    grainSize: 55,
    vignetteAmount: 12,
    hsl: hsl({
      orange: band({ hue: 8, saturation: 12, luminance: 6 }),
      red: band({ saturation: 8 }),
      aqua: band({ saturation: 10, luminance: -2 }),
      blue: band({ hue: -4, saturation: 8 }),
      green: band({ saturation: -10 }),
    }),
    colorGrading: grading({
      shadows: wheel(195, 28, -4),
      midtones: wheel(200, 12, 0),
      highlights: wheel(30, 22, 6),
      blending: 55,
      balance: -15,
    }),
    curves: curves({
      rgb: pts([0, 0.04], [0.25, 0.26], [0.5, 0.5], [0.75, 0.74], [1, 0.96]),
      r: pts([0, 0], [0.55, 0.58], [1, 1]),
      b: pts([0, 0.06], [0.4, 0.42], [1, 0.98]),
    }),
  }),

  preset('teal-orange', 'Teal & Orange', 'cinema', {
    highlights: -12,
    shadows: 10,
    temperature: 8,
    saturation: 4,
    vibrance: 14,
    clarity: 10,
    hsl: hsl({
      orange: band({ hue: 6, saturation: 18, luminance: 4 }),
      red: band({ saturation: 10 }),
      aqua: band({ hue: -4, saturation: 16 }),
      blue: band({ saturation: 14, luminance: -4 }),
      green: band({ hue: -10, saturation: -8 }),
    }),
    colorGrading: grading({
      shadows: wheel(185, 32, -2),
      midtones: wheel(30, 10, 0),
      highlights: wheel(28, 24, 4),
      blending: 50,
      balance: -10,
    }),
    curves: curves({
      rgb: pts([0, 0.02], [0.25, 0.22], [0.5, 0.5], [0.75, 0.8], [1, 1]),
    }),
  }),

  preset('bleach-bypass', 'Bleach Bypass', 'cinema', {
    exposure: -0.1,
    highlights: -25,
    shadows: -10,
    whites: 8,
    blacks: -15,
    saturation: -35,
    vibrance: -10,
    clarity: 30,
    texture: 12,
    grainAmount: 20,
    grainSize: 40,
    colorGrading: grading({
      shadows: wheel(210, 12, -6),
      midtones: wheel(40, 6, 0),
      highlights: wheel(45, 8, 4),
    }),
    curves: curves({
      rgb: pts([0, 0], [0.2, 0.1], [0.45, 0.42], [0.7, 0.78], [1, 1]),
    }),
  }),

  preset('night-neon', 'Night Neon', 'cinema', {
    exposure: -0.15,
    highlights: -8,
    shadows: 25,
    blacks: 8,
    temperature: -15,
    saturation: 10,
    vibrance: 18,
    clarity: 8,
    grainAmount: 15,
    grainSize: 35,
    hsl: hsl({
      magenta: band({ saturation: 20, luminance: 4 }),
      purple: band({ saturation: 16 }),
      aqua: band({ saturation: 14 }),
      blue: band({ saturation: 12, luminance: 4 }),
      orange: band({ saturation: 10 }),
    }),
    colorGrading: grading({
      shadows: wheel(270, 24, 4),
      midtones: wheel(300, 14, 0),
      highlights: wheel(40, 16, 6),
      blending: 55,
      balance: -18,
    }),
    curves: curves({
      rgb: pts([0, 0.06], [0.3, 0.32], [0.6, 0.58], [1, 0.95]),
    }),
  }),

  preset('hp5', 'Ilford HP5', 'black-white', {
    highlights: -15,
    shadows: 12,
    whites: 6,
    blacks: -8,
    saturation: -100,
    vibrance: 0,
    clarity: 12,
    texture: 8,
    grainAmount: 35,
    grainSize: 55,
    vignetteAmount: 10,
    curves: curves({
      rgb: pts([0, 0.02], [0.25, 0.22], [0.5, 0.5], [0.75, 0.78], [1, 0.98]),
    }),
  }),

  preset('tri-x', 'Tri-X 400', 'black-white', {
    exposure: -0.05,
    highlights: -22,
    shadows: -8,
    whites: 12,
    blacks: -16,
    saturation: -100,
    clarity: 22,
    texture: 14,
    grainAmount: 42,
    grainSize: 60,
    vignetteAmount: 14,
    curves: curves({
      rgb: pts([0, 0], [0.2, 0.1], [0.45, 0.42], [0.7, 0.8], [1, 1]),
    }),
  }),

  preset('delta-100', 'Delta 100', 'black-white', {
    highlights: -8,
    shadows: 8,
    whites: 4,
    blacks: -4,
    saturation: -100,
    clarity: 4,
    grainAmount: 12,
    grainSize: 28,
    curves: curves({
      rgb: pts([0, 0.01], [0.3, 0.3], [0.7, 0.72], [1, 0.99]),
    }),
  }),

  preset('silver-gelatin', 'Silver Gelatin', 'black-white', {
    highlights: -18,
    shadows: 16,
    whites: -6,
    blacks: 10,
    saturation: -100,
    clarity: -6,
    grainAmount: 25,
    grainSize: 50,
    vignetteAmount: 18,
    curves: curves({
      rgb: pts([0, 0.08], [0.25, 0.26], [0.5, 0.5], [0.75, 0.74], [1, 0.94]),
    }),
  }),
];

export function findBuiltInPreset(id: string): BuiltInPreset | undefined {
  return BUILT_IN_PRESETS.find((item) => item.id === id);
}

export function builtInPresetsByCategory(category: BuiltInPresetCategoryId): readonly BuiltInPreset[] {
  return BUILT_IN_PRESETS.filter((item) => item.category === category);
}
