import { defaultColorGradingSettings, defaultHslSettings, type PresetSettings } from './types';

export interface BuiltInPreset {
  readonly id: string;
  readonly name: string;
  readonly builtIn: true;
  readonly settings: PresetSettings;
}

function preset(id: string, name: string, settings: Partial<PresetSettings>): BuiltInPreset {
  return {
    id,
    name,
    builtIn: true,
    settings: {
      exposure: 0,
      highlights: 0,
      shadows: 0,
      whites: 0,
      blacks: 0,
      temperature: 0,
      saturation: 0,
      vibrance: 0,
      clarity: 0,
      texture: 0,
      vignetteAmount: 0,
      ortonAmount: 0,
      grainAmount: 0,
      grainSize: 50,
      colorGrading: defaultColorGradingSettings(),
      hsl: defaultHslSettings(),
      ...settings,
    },
  };
}

export const BUILT_IN_PRESETS: readonly BuiltInPreset[] = [
  preset('none', 'None', {}),
  preset('punchy', 'Punchy', {
    exposure: 0.15,
    highlights: -20,
    shadows: 20,
    clarity: 25,
    saturation: 10,
    vibrance: 20,
  }),
  preset('soft-portrait', 'Soft Portrait', {
    highlights: -10,
    shadows: 15,
    whites: -5,
    clarity: -15,
    vibrance: 10,
    ortonAmount: 25,
    vignetteAmount: 10,
  }),
  preset('warm-film', 'Warm Film', {
    temperature: 25,
    shadows: 10,
    whites: -10,
    saturation: -10,
    vibrance: 15,
    grainAmount: 20,
    grainSize: 35,
  }),
  preset('cool-matte', 'Cool Matte', {
    temperature: -20,
    blacks: 15,
    whites: -15,
    clarity: -10,
    saturation: -15,
  }),
  preset('vintage-grain', 'Vintage Grain', {
    exposure: -0.1,
    highlights: -15,
    shadows: 10,
    temperature: 12,
    saturation: -20,
    texture: 10,
    grainAmount: 45,
    grainSize: 60,
    vignetteAmount: 25,
  }),
  preset('high-contrast', 'High Contrast', {
    highlights: -30,
    shadows: -20,
    whites: 15,
    blacks: -15,
    clarity: 20,
    saturation: 5,
  }),
];

export function findBuiltInPreset(id: string): BuiltInPreset | undefined {
  return BUILT_IN_PRESETS.find((item) => item.id === id);
}
