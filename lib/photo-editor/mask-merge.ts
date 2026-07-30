import type { LocalAdjustSettings, PhotoEditSettings } from './types';
import {
  clampAdjustment,
  clampEffect,
  type AdjustmentKey,
  ADJUSTMENT_RANGES,
  HSL_BANDS,
  type HslSettings,
} from './types';
import { isIdentityCurve } from './curves';
import type { EditMask } from './types';

function mergeHsl(global: HslSettings, local: HslSettings): HslSettings {
  const next = {} as Record<(typeof HSL_BANDS)[number], HslSettings[(typeof HSL_BANDS)[number]]>;
  for (const band of HSL_BANDS) {
    next[band] = {
      hue: clampAdjustment('saturation', global[band].hue + local[band].hue),
      saturation: clampAdjustment('saturation', global[band].saturation + local[band].saturation),
      luminance: clampAdjustment('saturation', global[band].luminance + local[band].luminance),
    };
  }
  return next as HslSettings;
}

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

  return {
    ...global,
    adjustments,
    curves: useLocalCurves ? local.curves : global.curves,
    colorGrading: isIdentityColorGrading(local.colorGrading) ? global.colorGrading : local.colorGrading,
    hsl: isIdentityHsl(local.hsl) ? global.hsl : mergeHsl(global.hsl, local.hsl),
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

export function cumulativeSettingsThroughMasks(
  base: PhotoEditSettings,
  masks: readonly Pick<EditMask, 'settings'>[],
  throughIndex: number
): PhotoEditSettings {
  let accumulated = base;
  const last = Math.min(throughIndex, masks.length - 1);
  for (let i = 0; i <= last; i++) {
    accumulated = mergeGlobalWithLocal(accumulated, masks[i]!.settings);
  }
  return accumulated;
}
