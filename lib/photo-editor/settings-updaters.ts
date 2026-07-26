import {
  clampAdjustment,
  clampColorGradingGlobal,
  clampColorWheel,
  clampCurvesSettings,
  clampEffect,
  clampHslChannel,
  clampSettings,
  type AdjustmentKey,
  type ColorGradingGlobalKey,
  type ColorWheelRegion,
  type CurveChannel,
  type CurvePoint,
  type EffectSliderKey,
  type HslBand,
  type HslChannel,
  type LocalAdjustSettings,
  type PhotoEditSettings,
} from './types';

export const ADJUSTMENT_LABELS: Record<AdjustmentKey, string> = {
  exposure: 'Exposure',
  contrast: 'Contrast',
  highlights: 'Highlights',
  shadows: 'Shadows',
  whites: 'Whites',
  blacks: 'Blacks',
  temperature: 'Temperature',
  saturation: 'Saturation',
  vibrance: 'Vibrance',
  clarity: 'Clarity',
  texture: 'Texture',
  dehaze: 'Dehaze',
};

export const EFFECT_LABELS: Record<EffectSliderKey, string> = {
  vignetteAmount: 'Vignette',
  ortonAmount: 'Orton',
  grainAmount: 'Grain',
  grainSize: 'Grain size',
};

export function patchAdjustment(settings: PhotoEditSettings, key: AdjustmentKey, value: number): PhotoEditSettings {
  return clampSettings({
    ...settings,
    adjustments: {
      ...settings.adjustments,
      [key]: clampAdjustment(key, value),
    },
  });
}

export function patchEffect(settings: PhotoEditSettings, key: EffectSliderKey, value: number): PhotoEditSettings {
  return clampSettings({
    ...settings,
    effects: {
      ...settings.effects,
      [key]: clampEffect(key, value),
    },
  });
}

export function patchColorWheel(
  settings: PhotoEditSettings,
  region: ColorWheelRegion,
  hue: number,
  saturation: number
): PhotoEditSettings {
  return {
    ...settings,
    colorGrading: {
      ...settings.colorGrading,
      [region]: {
        ...settings.colorGrading[region],
        hue: clampColorWheel('hue', hue),
        saturation: clampColorWheel('saturation', saturation),
      },
    },
  };
}

export function patchColorWheelLuminance(
  settings: PhotoEditSettings,
  region: ColorWheelRegion,
  value: number
): PhotoEditSettings {
  return {
    ...settings,
    colorGrading: {
      ...settings.colorGrading,
      [region]: {
        ...settings.colorGrading[region],
        luminance: clampColorWheel('luminance', value),
      },
    },
  };
}

export function patchColorGradingGlobal(
  settings: PhotoEditSettings,
  key: ColorGradingGlobalKey,
  value: number
): PhotoEditSettings {
  return {
    ...settings,
    colorGrading: {
      ...settings.colorGrading,
      [key]: clampColorGradingGlobal(key, value),
    },
  };
}

export function patchHsl(
  settings: PhotoEditSettings,
  band: HslBand,
  channel: HslChannel,
  value: number
): PhotoEditSettings {
  return {
    ...settings,
    hsl: {
      ...settings.hsl,
      [band]: {
        ...settings.hsl[band],
        [channel]: clampHslChannel(channel, value),
      },
    },
  };
}

export function patchCurvePoints(
  settings: PhotoEditSettings,
  channel: CurveChannel,
  points: readonly CurvePoint[]
): PhotoEditSettings {
  return {
    ...settings,
    curves: clampCurvesSettings({
      ...settings.curves,
      [channel]: points,
    }),
  };
}

export function patchMaskLocal(
  settings: PhotoEditSettings,
  maskId: string,
  updater: (local: LocalAdjustSettings) => LocalAdjustSettings
): PhotoEditSettings {
  return {
    ...settings,
    masks: settings.masks.map((mask) =>
      mask.id === maskId ? { ...mask, settings: updater(mask.settings) } : mask
    ),
  };
}

export function patchMaskAdjustment(
  local: LocalAdjustSettings,
  key: AdjustmentKey,
  value: number
): LocalAdjustSettings {
  return {
    ...local,
    adjustments: { ...local.adjustments, [key]: clampAdjustment(key, value) },
  };
}

export function patchMaskColorWheel(
  local: LocalAdjustSettings,
  region: ColorWheelRegion,
  hue: number,
  saturation: number
): LocalAdjustSettings {
  return {
    ...local,
    colorGrading: {
      ...local.colorGrading,
      [region]: {
        ...local.colorGrading[region],
        hue: clampColorWheel('hue', hue),
        saturation: clampColorWheel('saturation', saturation),
      },
    },
  };
}

export function patchMaskColorWheelLuminance(
  local: LocalAdjustSettings,
  region: ColorWheelRegion,
  value: number
): LocalAdjustSettings {
  return {
    ...local,
    colorGrading: {
      ...local.colorGrading,
      [region]: {
        ...local.colorGrading[region],
        luminance: clampColorWheel('luminance', value),
      },
    },
  };
}

export function patchMaskColorGradingGlobal(
  local: LocalAdjustSettings,
  key: ColorGradingGlobalKey,
  value: number
): LocalAdjustSettings {
  return {
    ...local,
    colorGrading: {
      ...local.colorGrading,
      [key]: clampColorGradingGlobal(key, value),
    },
  };
}

export function patchMaskHsl(
  local: LocalAdjustSettings,
  band: HslBand,
  channel: HslChannel,
  value: number
): LocalAdjustSettings {
  return {
    ...local,
    hsl: {
      ...local.hsl,
      [band]: {
        ...local.hsl[band],
        [channel]: clampHslChannel(channel, value),
      },
    },
  };
}

export function patchMaskCurvePoints(
  local: LocalAdjustSettings,
  channel: CurveChannel,
  points: readonly CurvePoint[]
): LocalAdjustSettings {
  return {
    ...local,
    curves: clampCurvesSettings({
      ...local.curves,
      [channel]: points,
    }),
  };
}

export function patchMaskOrtonAmount(local: LocalAdjustSettings, value: number): LocalAdjustSettings {
  return {
    ...local,
    ortonAmount: clampEffect('ortonAmount', value),
  };
}
