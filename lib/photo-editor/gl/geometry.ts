import type { CropAspect, CropSettings } from '../types';
import { CROP_ASPECT_RATIOS } from '../types';

export interface RotatedFrameDimensions {
  readonly rotatedWidth: number;
  readonly rotatedHeight: number;
}

export function rotatedFrameDimensions(
  sourceWidth: number,
  sourceHeight: number,
  rotation: CropSettings['rotation']
): RotatedFrameDimensions {
  const swapped = rotation === 90 || rotation === 270;
  return {
    rotatedWidth: swapped ? sourceHeight : sourceWidth,
    rotatedHeight: swapped ? sourceWidth : sourceHeight,
  };
}

export interface CanonicalDimensions extends RotatedFrameDimensions {
  readonly width: number;
  readonly height: number;
}

export function canonicalDimensions(
  sourceWidth: number,
  sourceHeight: number,
  rotation: CropSettings['rotation'],
  straightenDegrees: number
): CanonicalDimensions {
  const { rotatedWidth, rotatedHeight } = rotatedFrameDimensions(sourceWidth, sourceHeight, rotation);
  const theta = (straightenDegrees * Math.PI) / 180;
  const cos = Math.abs(Math.cos(theta));
  const sin = Math.abs(Math.sin(theta));
  return {
    rotatedWidth,
    rotatedHeight,
    width: rotatedWidth * cos + rotatedHeight * sin,
    height: rotatedWidth * sin + rotatedHeight * cos,
  };
}

export function effectiveAspectRatio(aspect: CropAspect, sourceWidth: number, sourceHeight: number, currentRatio: number): number {
  if (aspect === 'original') return sourceWidth / sourceHeight;
  if (aspect === 'free') return currentRatio;
  return CROP_ASPECT_RATIOS[aspect];
}

export function maxInscribedRect(
  rotatedWidth: number,
  rotatedHeight: number,
  straightenDegrees: number,
  aspectRatio: number
): { width: number; height: number } {
  const theta = (straightenDegrees * Math.PI) / 180;
  const cos = Math.abs(Math.cos(theta));
  const sin = Math.abs(Math.sin(theta));

  if (cos < 1e-6 || sin < 1e-6) {
    const maxWidthAtCos = rotatedWidth / Math.max(cos, 1e-6);
    const maxHeightAtCos = rotatedHeight / Math.max(cos, 1e-6);
    const height = Math.min(maxHeightAtCos, maxWidthAtCos / aspectRatio, rotatedHeight, rotatedWidth / aspectRatio);
    return { width: height * aspectRatio, height };
  }

  const heightFromWidthBound = rotatedWidth / (aspectRatio * cos + sin);
  const heightFromHeightBound = rotatedHeight / (aspectRatio * sin + cos);
  const height = Math.min(heightFromWidthBound, heightFromHeightBound);
  return { width: height * aspectRatio, height };
}

export interface GeometryUniforms {
  readonly rotationSin: number;
  readonly rotationCos: number;
  readonly straightenSin: number;
  readonly straightenCos: number;
  readonly rotatedWidth: number;
  readonly rotatedHeight: number;
  readonly canonicalWidth: number;
  readonly canonicalHeight: number;
}

const ROTATION_QUARTER_TURNS: Record<CropSettings['rotation'], number> = {
  0: 0,
  90: 1,
  180: 2,
  270: 3,
};

export function rotationQuarterTurns(rotation: CropSettings['rotation']): number {
  return ROTATION_QUARTER_TURNS[rotation];
}

export function centeredCropRect(width: number, height: number): Pick<CropSettings, 'x' | 'y' | 'width' | 'height'> {
  return {
    x: (1 - width) / 2,
    y: (1 - height) / 2,
    width,
    height,
  };
}
