import type { LocalAdjustSettings, PhotoEditSettings } from './types';
import {
  clampAdjustment,
  clampEffect,
  createDefaultSettings,
  type AdjustmentKey,
  ADJUSTMENT_RANGES,
} from './types';
import { isIdentityCurve } from './curves';
import type { EditMask } from './types';

function isIdentityColorGrading(local: LocalAdjustSettings['colorGrading']): boolean {
  return (
    local.shadows.saturation === 0 &&
    local.midtones.saturation === 0 &&
    local.highlights.saturation === 0 &&
    local.shadows.luminance === 0 &&
    local.midtones.luminance === 0 &&
    local.highlights.luminance === 0 &&
    local.blending === 50 &&
    local.balance === 0
  );
}

function isIdentityHsl(local: LocalAdjustSettings['hsl']): boolean {
  return Object.values(local).every((band) => band.hue === 0 && band.saturation === 0 && band.luminance === 0);
}

export function maskHasLocalEffect(mask: EditMask): boolean {
  const { adjustments, curves, colorGrading, hsl, ortonAmount } = mask.settings;
  const hasAdj = (Object.keys(ADJUSTMENT_RANGES) as AdjustmentKey[]).some((key) => Math.abs(adjustments[key]) > 1e-6);
  const hasCurves =
    !isIdentityCurve(curves.rgb) || !isIdentityCurve(curves.r) || !isIdentityCurve(curves.g) || !isIdentityCurve(curves.b);
  return (
    hasAdj ||
    hasCurves ||
    !isIdentityColorGrading(colorGrading) ||
    !isIdentityHsl(hsl) ||
    ortonAmount > 1e-6
  );
}

export function mergeGlobalWithLocal(global: PhotoEditSettings, local: LocalAdjustSettings): PhotoEditSettings {
  const adjustments = { ...global.adjustments };
  for (const key of Object.keys(ADJUSTMENT_RANGES) as AdjustmentKey[]) {
    adjustments[key] = clampAdjustment(key, global.adjustments[key] + local.adjustments[key]);
  }

  const useLocalCurves =
    !isIdentityCurve(local.curves.rgb) ||
    !isIdentityCurve(local.curves.r) ||
    !isIdentityCurve(local.curves.g) ||
    !isIdentityCurve(local.curves.b);

  adjustments.clarity = global.adjustments.clarity;
  adjustments.texture = global.adjustments.texture;

  return {
    ...global,
    adjustments,
    curves: useLocalCurves ? local.curves : global.curves,
    colorGrading: isIdentityColorGrading(local.colorGrading) ? global.colorGrading : local.colorGrading,
    hsl: isIdentityHsl(local.hsl)
      ? global.hsl
      : {
          red: {
            hue: clampAdjustment('saturation', global.hsl.red.hue + local.hsl.red.hue),
            saturation: clampAdjustment('saturation', global.hsl.red.saturation + local.hsl.red.saturation),
            luminance: clampAdjustment('saturation', global.hsl.red.luminance + local.hsl.red.luminance),
          },
          orange: {
            hue: clampAdjustment('saturation', global.hsl.orange.hue + local.hsl.orange.hue),
            saturation: clampAdjustment('saturation', global.hsl.orange.saturation + local.hsl.orange.saturation),
            luminance: clampAdjustment('saturation', global.hsl.orange.luminance + local.hsl.orange.luminance),
          },
          yellow: {
            hue: clampAdjustment('saturation', global.hsl.yellow.hue + local.hsl.yellow.hue),
            saturation: clampAdjustment('saturation', global.hsl.yellow.saturation + local.hsl.yellow.saturation),
            luminance: clampAdjustment('saturation', global.hsl.yellow.luminance + local.hsl.yellow.luminance),
          },
          green: {
            hue: clampAdjustment('saturation', global.hsl.green.hue + local.hsl.green.hue),
            saturation: clampAdjustment('saturation', global.hsl.green.saturation + local.hsl.green.saturation),
            luminance: clampAdjustment('saturation', global.hsl.green.luminance + local.hsl.green.luminance),
          },
          aqua: {
            hue: clampAdjustment('saturation', global.hsl.aqua.hue + local.hsl.aqua.hue),
            saturation: clampAdjustment('saturation', global.hsl.aqua.saturation + local.hsl.aqua.saturation),
            luminance: clampAdjustment('saturation', global.hsl.aqua.luminance + local.hsl.aqua.luminance),
          },
          blue: {
            hue: clampAdjustment('saturation', global.hsl.blue.hue + local.hsl.blue.hue),
            saturation: clampAdjustment('saturation', global.hsl.blue.saturation + local.hsl.blue.saturation),
            luminance: clampAdjustment('saturation', global.hsl.blue.luminance + local.hsl.blue.luminance),
          },
          purple: {
            hue: clampAdjustment('saturation', global.hsl.purple.hue + local.hsl.purple.hue),
            saturation: clampAdjustment('saturation', global.hsl.purple.saturation + local.hsl.purple.saturation),
            luminance: clampAdjustment('saturation', global.hsl.purple.luminance + local.hsl.purple.luminance),
          },
          magenta: {
            hue: clampAdjustment('saturation', global.hsl.magenta.hue + local.hsl.magenta.hue),
            saturation: clampAdjustment('saturation', global.hsl.magenta.saturation + local.hsl.magenta.saturation),
            luminance: clampAdjustment('saturation', global.hsl.magenta.luminance + local.hsl.magenta.luminance),
          },
        },
    effects: {
      ...global.effects,
      ortonAmount: clampEffect('ortonAmount', global.effects.ortonAmount + local.ortonAmount),
    },
    masks: [],
  };
}

export function globalSettingsWithoutMasks(settings: PhotoEditSettings): PhotoEditSettings {
  return { ...settings, masks: [] };
}

export function emptyPhotoSettingsSeed(seed: number): PhotoEditSettings {
  return createDefaultSettings(seed);
}
