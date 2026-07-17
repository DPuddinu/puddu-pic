import type { PhotoEditSettings } from '../types';
import { canonicalDimensions } from './geometry';

function fitWithinLongEdge(width: number, height: number, maxLongEdge: number): { width: number; height: number } {
  const longEdge = Math.max(width, height);
  if (longEdge <= maxLongEdge) {
    return { width: Math.max(2, Math.round(width)), height: Math.max(2, Math.round(height)) };
  }
  const scale = maxLongEdge / longEdge;
  return {
    width: Math.max(2, Math.round(width * scale)),
    height: Math.max(2, Math.round(height * scale)),
  };
}

export function computeCropPixelSize(
  sourceWidth: number,
  sourceHeight: number,
  settings: PhotoEditSettings
): { width: number; height: number } {
  const canonical = canonicalDimensions(sourceWidth, sourceHeight, settings.crop.rotation, settings.crop.straighten);
  return {
    width: canonical.width * settings.crop.width,
    height: canonical.height * settings.crop.height,
  };
}

export function computeRenderOutputSize(
  sourceWidth: number,
  sourceHeight: number,
  settings: PhotoEditSettings,
  maxLongEdge: number
): { width: number; height: number } {
  const { width, height } = computeCropPixelSize(sourceWidth, sourceHeight, settings);
  return fitWithinLongEdge(width, height, maxLongEdge);
}

export function computeCanonicalFrameSize(
  sourceWidth: number,
  sourceHeight: number,
  rotation: PhotoEditSettings['crop']['rotation'],
  straighten: number,
  maxLongEdge: number
): { width: number; height: number } {
  const canonical = canonicalDimensions(sourceWidth, sourceHeight, rotation, straighten);
  return fitWithinLongEdge(canonical.width, canonical.height, maxLongEdge);
}
