import type { CropSettings } from '../types';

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
