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
export type PresetCategoryId = 'favorites' | BuiltInPresetCategoryId | 'personal';

export interface PresetCategory {
  readonly id: PresetCategoryId;
  readonly name: string;
}

export const PRESET_CATEGORIES: readonly PresetCategory[] = [
  { id: 'favorites', name: 'Favorites' },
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
    exposure: 0.05,
    contrast: 12,
    highlights: -22,
    shadows: 14,
    whites: 10,
    blacks: -10,
    clarity: 14,
    saturation: 6,
    vibrance: 14,
    curves: curves({
      rgb: pts([0, 0], [0.28, 0.24], [0.5, 0.5], [0.72, 0.76], [1, 1]),
    }),
  }),

  preset('soft-portrait', 'Soft Portrait', 'essentials', {
    exposure: 0.08,
    contrast: -6,
    highlights: -16,
    shadows: 20,
    whites: -8,
    blacks: 4,
    clarity: -14,
    vibrance: 10,
    ortonAmount: 18,
    vignetteAmount: 6,
    hsl: hsl({
      orange: band({ saturation: 6, luminance: 6 }),
      red: band({ saturation: 4, luminance: 4 }),
    }),
    colorGrading: grading({
      midtones: wheel(30, 10, 4),
      highlights: wheel(40, 6, 2),
      shadows: wheel(220, 5, -2),
    }),
    curves: curves({
      rgb: pts([0, 0.03], [0.3, 0.32], [0.55, 0.55], [1, 0.98]),
    }),
  }),

  preset('high-contrast', 'High Contrast', 'essentials', {
    contrast: 22,
    highlights: -28,
    shadows: -10,
    whites: 14,
    blacks: -16,
    clarity: 16,
    saturation: 4,
    curves: curves({
      rgb: pts([0, 0], [0.22, 0.16], [0.5, 0.5], [0.78, 0.84], [1, 1]),
    }),
  }),

  preset('matte', 'Matte', 'essentials', {
    contrast: -8,
    highlights: -12,
    shadows: 10,
    whites: -10,
    blacks: 16,
    clarity: -6,
    saturation: -6,
    vibrance: 6,
    curves: curves({
      rgb: pts([0, 0.08], [0.25, 0.28], [0.5, 0.5], [0.75, 0.72], [1, 0.93]),
    }),
    colorGrading: grading({
      shadows: wheel(210, 8, 4),
      highlights: wheel(35, 6, -2),
    }),
  }),

  preset('portra-400', 'Portra 400', 'color-film', {
    exposure: 0.08,
    contrast: -4,
    highlights: -20,
    shadows: 18,
    whites: -6,
    blacks: 4,
    temperature: 10,
    saturation: -6,
    vibrance: 14,
    clarity: -4,
    grainAmount: 14,
    grainSize: 40,
    hsl: hsl({
      orange: band({ hue: 4, saturation: 8, luminance: 6 }),
      red: band({ saturation: -4, luminance: 4 }),
      green: band({ hue: -4, saturation: -10 }),
      aqua: band({ saturation: -6 }),
      yellow: band({ saturation: 4, luminance: 4 }),
    }),
    colorGrading: grading({
      shadows: wheel(35, 12, 2),
      midtones: wheel(28, 8, 4),
      highlights: wheel(45, 6, 2),
      blending: 55,
      balance: -8,
    }),
    curves: curves({
      rgb: pts([0, 0.04], [0.25, 0.28], [0.5, 0.52], [0.78, 0.8], [1, 0.97]),
      r: pts([0, 0], [0.5, 0.52], [1, 1]),
      b: pts([0, 0.02], [0.5, 0.48], [1, 0.97]),
    }),
  }),

  preset('portra-160', 'Portra 160', 'color-film', {
    exposure: 0.05,
    contrast: -2,
    highlights: -14,
    shadows: 12,
    whites: -4,
    temperature: 6,
    saturation: -4,
    vibrance: 8,
    clarity: -4,
    grainAmount: 8,
    grainSize: 30,
    hsl: hsl({
      orange: band({ saturation: 5, luminance: 5 }),
      red: band({ saturation: -3 }),
      green: band({ saturation: -6 }),
    }),
    colorGrading: grading({
      midtones: wheel(25, 6, 2),
      highlights: wheel(40, 5, 0),
      shadows: wheel(200, 5, 0),
    }),
    curves: curves({
      rgb: pts([0, 0.02], [0.3, 0.3], [0.7, 0.72], [1, 0.98]),
    }),
  }),

  preset('kodak-gold', 'Kodak Gold 200', 'color-film', {
    exposure: 0.1,
    contrast: 6,
    highlights: -16,
    shadows: 8,
    temperature: 24,
    saturation: 4,
    vibrance: 12,
    clarity: 4,
    grainAmount: 18,
    grainSize: 45,
    hsl: hsl({
      yellow: band({ hue: 6, saturation: 14, luminance: 4 }),
      orange: band({ hue: 4, saturation: 12 }),
      green: band({ hue: 8, saturation: -8 }),
      blue: band({ saturation: -10 }),
    }),
    colorGrading: grading({
      shadows: wheel(30, 14, -2),
      midtones: wheel(40, 12, 2),
      highlights: wheel(48, 10, 4),
      blending: 50,
      balance: 10,
    }),
    curves: curves({
      rgb: pts([0, 0.02], [0.25, 0.24], [0.5, 0.5], [0.75, 0.76], [1, 1]),
      r: pts([0, 0], [0.5, 0.53], [1, 1]),
      b: pts([0, 0.03], [0.5, 0.47], [1, 0.96]),
    }),
  }),

  preset('ektar-100', 'Ektar 100', 'color-film', {
    contrast: 10,
    highlights: -24,
    shadows: -4,
    whites: 8,
    blacks: -8,
    saturation: 14,
    vibrance: 10,
    clarity: 10,
    grainAmount: 6,
    grainSize: 25,
    hsl: hsl({
      red: band({ saturation: 10 }),
      orange: band({ saturation: 8 }),
      green: band({ saturation: 12, luminance: -4 }),
      blue: band({ saturation: 8 }),
      aqua: band({ saturation: 6 }),
    }),
    colorGrading: grading({
      midtones: wheel(15, 6, 0),
      highlights: wheel(35, 5, 2),
      shadows: wheel(210, 6, -2),
    }),
    curves: curves({
      rgb: pts([0, 0], [0.24, 0.18], [0.5, 0.5], [0.76, 0.82], [1, 1]),
    }),
  }),

  preset('pro-400h', 'Fuji Pro 400H', 'color-film', {
    exposure: 0.06,
    contrast: -6,
    highlights: -18,
    shadows: 16,
    whites: -8,
    blacks: 6,
    temperature: -6,
    saturation: -10,
    vibrance: 8,
    clarity: -8,
    grainAmount: 12,
    grainSize: 38,
    hsl: hsl({
      green: band({ hue: -6, saturation: -6, luminance: 5 }),
      aqua: band({ hue: -4, saturation: -5, luminance: 4 }),
      orange: band({ saturation: -3, luminance: 6 }),
      red: band({ saturation: -6 }),
      yellow: band({ saturation: -5 }),
    }),
    colorGrading: grading({
      shadows: wheel(160, 10, 4),
      midtones: wheel(140, 6, 2),
      highlights: wheel(50, 5, 2),
      blending: 60,
      balance: -12,
    }),
    curves: curves({
      rgb: pts([0, 0.05], [0.28, 0.3], [0.55, 0.55], [1, 0.96]),
      g: pts([0, 0], [0.5, 0.52], [1, 1]),
      r: pts([0, 0.02], [0.5, 0.48], [1, 0.98]),
    }),
  }),

  preset('superia-400', 'Fuji Superia 400', 'color-film', {
    exposure: 0.05,
    contrast: 4,
    highlights: -14,
    shadows: 10,
    temperature: -4,
    saturation: 2,
    vibrance: 10,
    clarity: 3,
    grainAmount: 18,
    grainSize: 48,
    hsl: hsl({
      green: band({ hue: 8, saturation: 8 }),
      aqua: band({ saturation: 5 }),
      red: band({ hue: -4, saturation: 5 }),
      orange: band({ hue: -6 }),
      magenta: band({ saturation: 6 }),
    }),
    colorGrading: grading({
      shadows: wheel(130, 12, 0),
      midtones: wheel(100, 6, 0),
      highlights: wheel(45, 8, 2),
      blending: 50,
      balance: -5,
    }),
    curves: curves({
      rgb: pts([0, 0.02], [0.25, 0.24], [0.5, 0.5], [0.75, 0.76], [1, 1]),
      g: pts([0, 0], [0.5, 0.53], [1, 1]),
    }),
  }),

  preset('velvia-50', 'Fuji Velvia 50', 'color-film', {
    exposure: 0.05,
    contrast: 14,
    highlights: -26,
    shadows: -4,
    whites: 10,
    blacks: -10,
    saturation: 22,
    vibrance: 12,
    clarity: 12,
    grainAmount: 5,
    grainSize: 20,
    hsl: hsl({
      green: band({ saturation: 18, luminance: -4 }),
      aqua: band({ saturation: 12 }),
      blue: band({ saturation: 14, luminance: -2 }),
      red: band({ saturation: 12 }),
      orange: band({ saturation: 8 }),
      yellow: band({ saturation: 12 }),
    }),
    colorGrading: grading({
      shadows: wheel(220, 8, -4),
      midtones: wheel(140, 6, 0),
      highlights: wheel(50, 8, 4),
      blending: 45,
    }),
    curves: curves({
      rgb: pts([0, 0], [0.22, 0.15], [0.5, 0.5], [0.78, 0.86], [1, 1]),
    }),
  }),

  preset('cinestill-800t', 'Cinestill 800T', 'cinema', {
    exposure: -0.05,
    contrast: -4,
    highlights: -22,
    shadows: 14,
    whites: -6,
    blacks: 4,
    temperature: -18,
    saturation: -4,
    vibrance: 6,
    clarity: -3,
    grainAmount: 22,
    grainSize: 55,
    vignetteAmount: 10,
    hsl: hsl({
      orange: band({ hue: 8, saturation: 10, luminance: 5 }),
      red: band({ saturation: 6 }),
      aqua: band({ saturation: 8, luminance: -2 }),
      blue: band({ hue: -4, saturation: 6 }),
      green: band({ saturation: -8 }),
    }),
    colorGrading: grading({
      shadows: wheel(195, 22, -4),
      midtones: wheel(200, 10, 0),
      highlights: wheel(30, 16, 6),
      blending: 55,
      balance: -15,
    }),
    curves: curves({
      rgb: pts([0, 0.03], [0.25, 0.26], [0.5, 0.5], [0.75, 0.74], [1, 0.96]),
      r: pts([0, 0], [0.55, 0.57], [1, 1]),
      b: pts([0, 0.05], [0.4, 0.42], [1, 0.98]),
    }),
  }),

  preset('teal-orange', 'Teal & Orange', 'cinema', {
    contrast: 8,
    highlights: -16,
    shadows: 8,
    temperature: 6,
    saturation: 2,
    vibrance: 12,
    clarity: 6,
    hsl: hsl({
      orange: band({ hue: 6, saturation: 14, luminance: 4 }),
      red: band({ saturation: 8 }),
      aqua: band({ hue: -4, saturation: 12 }),
      blue: band({ saturation: 12, luminance: -4 }),
      green: band({ hue: -10, saturation: -6 }),
    }),
    colorGrading: grading({
      shadows: wheel(185, 26, -2),
      midtones: wheel(30, 8, 0),
      highlights: wheel(28, 18, 4),
      blending: 50,
      balance: -10,
    }),
    curves: curves({
      rgb: pts([0, 0.02], [0.25, 0.22], [0.5, 0.5], [0.75, 0.78], [1, 1]),
    }),
  }),

  preset('bleach-bypass', 'Bleach Bypass', 'cinema', {
    exposure: -0.08,
    contrast: 16,
    highlights: -28,
    shadows: -8,
    whites: 6,
    blacks: -12,
    saturation: -28,
    vibrance: -8,
    clarity: 20,
    texture: 8,
    grainAmount: 16,
    grainSize: 40,
    colorGrading: grading({
      shadows: wheel(210, 10, -6),
      midtones: wheel(40, 5, 0),
      highlights: wheel(45, 6, 4),
    }),
    curves: curves({
      rgb: pts([0, 0], [0.22, 0.12], [0.45, 0.42], [0.7, 0.76], [1, 1]),
    }),
  }),

  preset('night-neon', 'Night Neon', 'cinema', {
    exposure: -0.12,
    contrast: 4,
    highlights: -12,
    shadows: 20,
    blacks: 6,
    temperature: -12,
    saturation: 8,
    vibrance: 14,
    clarity: 5,
    grainAmount: 12,
    grainSize: 35,
    hsl: hsl({
      magenta: band({ saturation: 16, luminance: 4 }),
      purple: band({ saturation: 12 }),
      aqua: band({ saturation: 12 }),
      blue: band({ saturation: 10, luminance: 4 }),
      orange: band({ saturation: 8 }),
    }),
    colorGrading: grading({
      shadows: wheel(270, 20, 4),
      midtones: wheel(300, 12, 0),
      highlights: wheel(40, 12, 6),
      blending: 55,
      balance: -18,
    }),
    curves: curves({
      rgb: pts([0, 0.05], [0.3, 0.32], [0.6, 0.58], [1, 0.95]),
    }),
  }),

  preset('muted-street', 'Monaris Muted Street', 'cinema', {
    exposure: -0.18,
    contrast: 10,
    highlights: -36,
    shadows: 22,
    whites: 6,
    blacks: 12,
    temperature: -10,
    saturation: -16,
    vibrance: 6,
    clarity: -14,
    texture: -4,
    grainAmount: 10,
    grainSize: 42,
    vignetteAmount: 10,
    hsl: hsl({
      orange: band({ hue: 4, saturation: -4, luminance: 6 }),
      red: band({ saturation: -8, luminance: 2 }),
      yellow: band({ saturation: -14, luminance: -4 }),
      green: band({ hue: -6, saturation: -18, luminance: -6 }),
      aqua: band({ hue: -4, saturation: -8 }),
      blue: band({ hue: -6, saturation: -6, luminance: -4 }),
    }),
    colorGrading: grading({
      shadows: wheel(200, 18, -2),
      midtones: wheel(210, 8, 0),
      highlights: wheel(35, 10, 4),
      blending: 58,
      balance: -12,
    }),
    curves: curves({
      rgb: pts([0, 0.06], [0.22, 0.2], [0.48, 0.46], [0.72, 0.74], [1, 0.94]),
      b: pts([0, 0.04], [0.5, 0.52], [1, 0.98]),
      r: pts([0, 0], [0.5, 0.48], [1, 0.97]),
    }),
  }),

  preset('cinematic-stoop', 'Monaris Cinematic Stoop', 'cinema', {
    exposure: -0.1,
    contrast: 12,
    highlights: -28,
    shadows: 16,
    whites: -4,
    blacks: 6,
    temperature: -6,
    saturation: -10,
    vibrance: 8,
    clarity: -8,
    dehaze: 4,
    grainAmount: 12,
    grainSize: 48,
    vignetteAmount: 14,
    hsl: hsl({
      orange: band({ hue: 6, saturation: 2, luminance: 4 }),
      red: band({ hue: -2, saturation: -4 }),
      yellow: band({ saturation: -10 }),
      green: band({ hue: -8, saturation: -16, luminance: -4 }),
      aqua: band({ hue: -6, saturation: 4 }),
      blue: band({ hue: -8, saturation: 6, luminance: -6 }),
    }),
    colorGrading: grading({
      shadows: wheel(195, 24, -4),
      midtones: wheel(25, 8, 2),
      highlights: wheel(32, 14, 6),
      blending: 52,
      balance: -14,
    }),
    curves: curves({
      rgb: pts([0, 0.03], [0.2, 0.14], [0.45, 0.42], [0.7, 0.76], [1, 0.96]),
      r: pts([0, 0], [0.55, 0.56], [1, 1]),
      b: pts([0, 0.05], [0.4, 0.44], [1, 0.97]),
    }),
  }),

  preset('urban-haze', 'Monaris Urban Haze', 'cinema', {
    exposure: -0.08,
    contrast: 10,
    highlights: -26,
    shadows: 14,
    whites: 4,
    blacks: -4,
    temperature: -6,
    saturation: -10,
    vibrance: 6,
    clarity: -4,
    texture: 2,
    dehaze: 6,
    grainAmount: 10,
    grainSize: 45,
    vignetteAmount: 10,
    hsl: hsl({
      orange: band({ saturation: -4, luminance: 4 }),
      red: band({ saturation: -8, luminance: 2 }),
      yellow: band({ saturation: -12, luminance: -2 }),
      green: band({ hue: -6, saturation: -16, luminance: -2 }),
      aqua: band({ saturation: -6 }),
      blue: band({ hue: -4, saturation: -4, luminance: -4 }),
    }),
    colorGrading: grading({
      shadows: wheel(205, 16, -2),
      midtones: wheel(200, 6, 0),
      highlights: wheel(38, 10, 4),
      blending: 55,
      balance: -10,
    }),
    curves: curves({
      rgb: pts([0, 0.02], [0.22, 0.18], [0.48, 0.48], [0.74, 0.78], [1, 0.97]),
      b: pts([0, 0.03], [0.5, 0.52], [1, 0.98]),
      r: pts([0, 0], [0.5, 0.49], [1, 0.97]),
    }),
  }),

  preset('hp5', 'Ilford HP5', 'black-white', {
    contrast: 8,
    highlights: -18,
    shadows: 10,
    whites: 6,
    blacks: -8,
    saturation: -100,
    vibrance: 0,
    clarity: 8,
    texture: 6,
    grainAmount: 28,
    grainSize: 55,
    vignetteAmount: 8,
    curves: curves({
      rgb: pts([0, 0.02], [0.25, 0.22], [0.5, 0.5], [0.75, 0.76], [1, 0.98]),
    }),
  }),

  preset('tri-x', 'Tri-X 400', 'black-white', {
    exposure: -0.05,
    contrast: 16,
    highlights: -24,
    shadows: -6,
    whites: 10,
    blacks: -14,
    saturation: -100,
    clarity: 14,
    texture: 10,
    grainAmount: 34,
    grainSize: 60,
    vignetteAmount: 12,
    curves: curves({
      rgb: pts([0, 0], [0.22, 0.12], [0.45, 0.42], [0.7, 0.78], [1, 1]),
    }),
  }),

  preset('delta-100', 'Delta 100', 'black-white', {
    contrast: 4,
    highlights: -10,
    shadows: 6,
    whites: 4,
    blacks: -4,
    saturation: -100,
    clarity: 3,
    grainAmount: 10,
    grainSize: 28,
    curves: curves({
      rgb: pts([0, 0.01], [0.3, 0.3], [0.7, 0.72], [1, 0.99]),
    }),
  }),

  preset('silver-gelatin', 'Silver Gelatin', 'black-white', {
    contrast: -6,
    highlights: -20,
    shadows: 14,
    whites: -6,
    blacks: 10,
    saturation: -100,
    clarity: -4,
    grainAmount: 20,
    grainSize: 50,
    vignetteAmount: 14,
    curves: curves({
      rgb: pts([0, 0.06], [0.25, 0.26], [0.5, 0.5], [0.75, 0.74], [1, 0.94]),
    }),
  }),
];

export function findBuiltInPreset(id: string): BuiltInPreset | undefined {
  return BUILT_IN_PRESETS.find((item) => item.id === id);
}
