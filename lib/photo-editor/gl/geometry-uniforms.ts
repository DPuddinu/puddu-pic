import type { PhotoEditSettings } from '../types';
import { canonicalDimensions, rotatedFrameDimensions, rotationQuarterTurns } from './geometry';

export function buildGeometryUniforms(
  settings: PhotoEditSettings,
  sourceWidth: number,
  sourceHeight: number,
  sourceIsLinear: boolean,
  outputWidth: number,
  outputHeight: number,
  fullWidth: number,
  fullHeight: number,
  originX: number,
  originY: number
) {
  const { rotatedWidth, rotatedHeight } = rotatedFrameDimensions(
    sourceWidth,
    sourceHeight,
    settings.crop.rotation
  );
  const canonical = canonicalDimensions(
    sourceWidth,
    sourceHeight,
    settings.crop.rotation,
    settings.crop.straighten
  );
  const straightenRad = (settings.crop.straighten * Math.PI) / 180;

  return {
    uCropOffset: [settings.crop.x, settings.crop.y] as const,
    uCropSize: [settings.crop.width, settings.crop.height] as const,
    uRotationSteps: rotationQuarterTurns(settings.crop.rotation),
    uStraightenSin: Math.sin(straightenRad),
    uStraightenCos: Math.cos(straightenRad),
    uRotatedSize: [rotatedWidth, rotatedHeight] as const,
    uCanonicalSize: [canonical.width, canonical.height] as const,
    uSourceLinear: sourceIsLinear ? 1 : 0,
    uExposure: settings.adjustments.exposure ?? 0,
    uContrast: settings.adjustments.contrast ?? 0,
    uHighlights: settings.adjustments.highlights ?? 0,
    uShadows: settings.adjustments.shadows ?? 0,
    uWhites: settings.adjustments.whites ?? 0,
    uBlacks: settings.adjustments.blacks ?? 0,
    uTemperature: settings.adjustments.temperature ?? 0,
    uSaturation: settings.adjustments.saturation ?? 0,
    uVibrance: settings.adjustments.vibrance ?? 0,
    uDehaze: settings.adjustments.dehaze ?? 0,
    uVignetteAmount: settings.effects.vignetteAmount,
    uOutputResolution: [outputWidth, outputHeight] as const,
    uFullOutputResolution: [fullWidth, fullHeight] as const,
    uVignetteUvOrigin: [originX / fullWidth, originY / fullHeight] as const,
    uVignetteUvSize: [outputWidth / fullWidth, outputHeight / fullHeight] as const,
    uGradeShadows: [settings.colorGrading.shadows.hue, 0, 0] as const,
    uGradeMidtones: [settings.colorGrading.midtones.hue, 0, 0] as const,
    uGradeHighlights: [settings.colorGrading.highlights.hue, 0, 0] as const,
    uGradeShadowsSat: settings.colorGrading.shadows.saturation,
    uGradeMidtonesSat: settings.colorGrading.midtones.saturation,
    uGradeHighlightsSat: settings.colorGrading.highlights.saturation,
    uGradeShadowsLum: settings.colorGrading.shadows.luminance,
    uGradeMidtonesLum: settings.colorGrading.midtones.luminance,
    uGradeHighlightsLum: settings.colorGrading.highlights.luminance,
    uGradeBlending: settings.colorGrading.blending,
    uGradeBalance: settings.colorGrading.balance,
    uHslHueA: [
      settings.hsl.red.hue / 100,
      settings.hsl.orange.hue / 100,
      settings.hsl.yellow.hue / 100,
      settings.hsl.green.hue / 100,
    ] as const,
    uHslHueB: [
      settings.hsl.aqua.hue / 100,
      settings.hsl.blue.hue / 100,
      settings.hsl.purple.hue / 100,
      settings.hsl.magenta.hue / 100,
    ] as const,
    uHslSatA: [
      settings.hsl.red.saturation / 100,
      settings.hsl.orange.saturation / 100,
      settings.hsl.yellow.saturation / 100,
      settings.hsl.green.saturation / 100,
    ] as const,
    uHslSatB: [
      settings.hsl.aqua.saturation / 100,
      settings.hsl.blue.saturation / 100,
      settings.hsl.purple.saturation / 100,
      settings.hsl.magenta.saturation / 100,
    ] as const,
    uHslLumA: [
      settings.hsl.red.luminance / 100,
      settings.hsl.orange.luminance / 100,
      settings.hsl.yellow.luminance / 100,
      settings.hsl.green.luminance / 100,
    ] as const,
    uHslLumB: [
      settings.hsl.aqua.luminance / 100,
      settings.hsl.blue.luminance / 100,
      settings.hsl.purple.luminance / 100,
      settings.hsl.magenta.luminance / 100,
    ] as const,
  };
}
