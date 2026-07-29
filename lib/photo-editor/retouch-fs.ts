import { uint8ToBase64, base64ToUint8, type FrequencySeparationRetouch } from './types';

export const RETOUCH_MAX_LONG_EDGE = 1024;
export const RETOUCH_MEDIAN_RADIUS_RANGE = [1, 12] as const;

export type RetouchLayerTarget = 'color' | 'texture' | 'both';

export interface RetouchBuffers {
  readonly width: number;
  readonly height: number;
  readonly medianRadius: number;
  readonly lowFreq: Uint8ClampedArray;
  readonly highFreq: Uint8ClampedArray;
}

export function retouchDimensionsForSource(
  sourceWidth: number,
  sourceHeight: number
): { width: number; height: number } {
  const longEdge = Math.max(sourceWidth, sourceHeight, 1);
  if (longEdge <= RETOUCH_MAX_LONG_EDGE) {
    return { width: Math.max(1, sourceWidth), height: Math.max(1, sourceHeight) };
  }
  const scale = RETOUCH_MAX_LONG_EDGE / longEdge;
  return {
    width: Math.max(1, Math.round(sourceWidth * scale)),
    height: Math.max(1, Math.round(sourceHeight * scale)),
  };
}

function clampByte(value: number): number {
  return Math.min(255, Math.max(0, value));
}

function medianOf(values: number[], count: number): number {
  const slice = values.slice(0, count);
  slice.sort((a, b) => a - b);
  return slice[count >> 1] ?? 0;
}

function separableMedianRgba(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number
): Uint8ClampedArray {
  const r = Math.max(1, Math.min(RETOUCH_MEDIAN_RADIUS_RANGE[1], Math.round(radius)));
  const tmp = new Uint8ClampedArray(src.length);
  const out = new Uint8ClampedArray(src.length);
  const windowSize = 2 * r + 1;
  const valsR = new Array<number>(windowSize);
  const valsG = new Array<number>(windowSize);
  const valsB = new Array<number>(windowSize);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let n = 0;
      for (let k = -r; k <= r; k++) {
        const sx = Math.min(width - 1, Math.max(0, x + k));
        const i = (y * width + sx) * 4;
        valsR[n] = src[i] ?? 0;
        valsG[n] = src[i + 1] ?? 0;
        valsB[n] = src[i + 2] ?? 0;
        n += 1;
      }
      const o = (y * width + x) * 4;
      tmp[o] = medianOf(valsR, n);
      tmp[o + 1] = medianOf(valsG, n);
      tmp[o + 2] = medianOf(valsB, n);
      tmp[o + 3] = 255;
    }
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let n = 0;
      for (let k = -r; k <= r; k++) {
        const sy = Math.min(height - 1, Math.max(0, y + k));
        const i = (sy * width + x) * 4;
        valsR[n] = tmp[i] ?? 0;
        valsG[n] = tmp[i + 1] ?? 0;
        valsB[n] = tmp[i + 2] ?? 0;
        n += 1;
      }
      const o = (y * width + x) * 4;
      out[o] = medianOf(valsR, n);
      out[o + 1] = medianOf(valsG, n);
      out[o + 2] = medianOf(valsB, n);
      out[o + 3] = 255;
    }
  }

  return out;
}

export function splitFrequencySeparation(
  sourceRgba: Uint8ClampedArray,
  width: number,
  height: number,
  medianRadius: number
): RetouchBuffers {
  const lowFreq = separableMedianRgba(sourceRgba, width, height, medianRadius);
  const highFreq = new Uint8ClampedArray(sourceRgba.length);
  for (let i = 0; i < sourceRgba.length; i += 4) {
    highFreq[i] = clampByte(((sourceRgba[i] ?? 0) - (lowFreq[i] ?? 0)) / 2 + 128);
    highFreq[i + 1] = clampByte(((sourceRgba[i + 1] ?? 0) - (lowFreq[i + 1] ?? 0)) / 2 + 128);
    highFreq[i + 2] = clampByte(((sourceRgba[i + 2] ?? 0) - (lowFreq[i + 2] ?? 0)) / 2 + 128);
    highFreq[i + 3] = 255;
  }
  return {
    width,
    height,
    medianRadius: Math.max(1, Math.round(medianRadius)),
    lowFreq,
    highFreq,
  };
}

export function recombineFrequencySeparation(
  lowFreq: Uint8ClampedArray,
  highFreq: Uint8ClampedArray
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(lowFreq.length);
  for (let i = 0; i < lowFreq.length; i += 4) {
    out[i] = clampByte((lowFreq[i] ?? 0) + 2 * ((highFreq[i] ?? 128) - 128));
    out[i + 1] = clampByte((lowFreq[i + 1] ?? 0) + 2 * ((highFreq[i + 1] ?? 128) - 128));
    out[i + 2] = clampByte((lowFreq[i + 2] ?? 0) + 2 * ((highFreq[i + 2] ?? 128) - 128));
    out[i + 3] = 255;
  }
  return out;
}

export function encodeRetouchBuffers(buffers: RetouchBuffers): FrequencySeparationRetouch {
  return {
    medianRadius: buffers.medianRadius,
    width: buffers.width,
    height: buffers.height,
    lowFreqBase64: uint8ToBase64(new Uint8Array(buffers.lowFreq)),
    highFreqBase64: uint8ToBase64(new Uint8Array(buffers.highFreq)),
  };
}

export function decodeRetouchBuffers(retouch: FrequencySeparationRetouch): RetouchBuffers {
  return {
    medianRadius: retouch.medianRadius,
    width: retouch.width,
    height: retouch.height,
    lowFreq: new Uint8ClampedArray(base64ToUint8(retouch.lowFreqBase64)),
    highFreq: new Uint8ClampedArray(base64ToUint8(retouch.highFreqBase64)),
  };
}

export interface CloneStampParams {
  readonly size: number;
  readonly feather: number;
  readonly opacity: number;
  readonly layer: RetouchLayerTarget;
}

export function paintCloneStamp(
  lowFreq: Uint8ClampedArray,
  highFreq: Uint8ClampedArray,
  width: number,
  height: number,
  destX: number,
  destY: number,
  sourceX: number,
  sourceY: number,
  params: CloneStampParams
): void {
  const radius = Math.max(0.5, params.size * 0.5);
  const feather = Math.max(0, Math.min(1, params.feather / 100));
  const opacity = Math.max(0, Math.min(1, params.opacity / 100));
  const hardness = 1 - feather;
  const softStart = Math.max(0, radius * hardness);
  const outer2 = radius * radius;
  const inner2 = softStart * softStart;
  const border2 = Math.max(1e-6, outer2 - inner2);
  const minX = Math.max(0, Math.floor(destX - radius - 1));
  const maxX = Math.min(width - 1, Math.ceil(destX + radius + 1));
  const minY = Math.max(0, Math.floor(destY - radius - 1));
  const maxY = Math.min(height - 1, Math.ceil(destY + radius + 1));
  if (minX > maxX || minY > maxY) return;

  const paintColor = params.layer === 'color' || params.layer === 'both';
  const paintTexture = params.layer === 'texture' || params.layer === 'both';

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const dx = x + 0.5 - destX;
      const dy = y + 0.5 - destY;
      const dist2 = dx * dx + dy * dy;
      if (dist2 > outer2) continue;
      let coverage = 1;
      if (dist2 > inner2) {
        const ratio = Math.min(1, Math.max(0, (outer2 - dist2) / border2));
        coverage = ratio * ratio;
      }
      const t = coverage * opacity;
      if (t <= 0) continue;

      const sx = Math.min(width - 1, Math.max(0, Math.round(sourceX + dx)));
      const sy = Math.min(height - 1, Math.max(0, Math.round(sourceY + dy)));
      const di = (y * width + x) * 4;
      const si = (sy * width + sx) * 4;

      if (paintColor) {
        lowFreq[di] = Math.round((lowFreq[di] ?? 0) * (1 - t) + (lowFreq[si] ?? 0) * t);
        lowFreq[di + 1] = Math.round((lowFreq[di + 1] ?? 0) * (1 - t) + (lowFreq[si + 1] ?? 0) * t);
        lowFreq[di + 2] = Math.round((lowFreq[di + 2] ?? 0) * (1 - t) + (lowFreq[si + 2] ?? 0) * t);
      }
      if (paintTexture) {
        highFreq[di] = Math.round((highFreq[di] ?? 128) * (1 - t) + (highFreq[si] ?? 128) * t);
        highFreq[di + 1] = Math.round((highFreq[di + 1] ?? 128) * (1 - t) + (highFreq[si + 1] ?? 128) * t);
        highFreq[di + 2] = Math.round((highFreq[di + 2] ?? 128) * (1 - t) + (highFreq[si + 2] ?? 128) * t);
      }
    }
  }
}

export function downsampleRgbaNearest(
  src: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(dstW * dstH * 4);
  for (let y = 0; y < dstH; y++) {
    const sy = Math.min(srcH - 1, Math.floor(((y + 0.5) * srcH) / dstH));
    for (let x = 0; x < dstW; x++) {
      const sx = Math.min(srcW - 1, Math.floor(((x + 0.5) * srcW) / dstW));
      const si = (sy * srcW + sx) * 4;
      const di = (y * dstW + x) * 4;
      out[di] = src[si] ?? 0;
      out[di + 1] = src[si + 1] ?? 0;
      out[di + 2] = src[si + 2] ?? 0;
      out[di + 3] = 255;
    }
  }
  return out;
}
